import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

export interface AuthUser {
  uid: string;
  email: string;
  displayName: string;
  photoURL?: string;
  provider: 'email' | 'github';
  createdAtIso: string;
  lastLoginAtIso: string;
}

interface PendingOtp {
  normalizedEmail: string;
  rawEmail: string;
  codeHash: string;
  expiresAtMs: number;
  createdAtMs: number;
  attempts: number;
}

const DISPOSABLE_DOMAINS = new Set([
  'mailinator.com',
  'tempmail.com',
  'temp-mail.org',
  'guerrillamail.com',
  '10minutemail.com',
  'yopmail.com',
  'trashmail.com',
  'sharklasers.com',
  'throwawaymail.com',
  'getnada.com',
  'dispostable.com',
  'maildrop.cc',
]);

const OTP_TTL_MS = 10 * 60 * 1000;
const OTP_COOLDOWN_MS = 45 * 1000;
const OTP_MAX_ATTEMPTS = 5;
const SESSION_TTL_SEC = 30 * 24 * 3600;

export const SESSION_COOKIE_NAME = 'lc_session';

export function isValidEmail(email: string): boolean {
  const trimmed = String(email || '').trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(trimmed) && trimmed.length <= 254;
}

export function isDisposableEmail(email: string): boolean {
  const domain = String(email || '').trim().toLowerCase().split('@')[1] || '';
  return DISPOSABLE_DOMAINS.has(domain);
}

/**
 * Normalizes email for identity & $1.00 welcome-credit anti-abuse
 * (strips +alias tags and Gmail dots).
 */
export function normalizeEmailForIdentity(email: string): string {
  const clean = String(email || '').trim().toLowerCase();
  const [localPart = '', domain = ''] = clean.split('@');
  if (!localPart || !domain) return clean;
  const withoutPlus = localPart.split('+')[0] || localPart;
  const normalizedLocal =
    domain === 'gmail.com' || domain === 'googlemail.com'
      ? withoutPlus.replace(/\./g, '')
      : withoutPlus;
  const normalizedDomain = domain === 'googlemail.com' ? 'gmail.com' : domain;
  return `${normalizedLocal}@${normalizedDomain}`;
}

export function deriveUserIdFromEmail(email: string): string {
  const canonical = normalizeEmailForIdentity(email);
  const hash = crypto.createHash('sha256').update(canonical).digest('hex').slice(0, 16);
  return `usr_${hash}`;
}

function hashOtpCode(normalizedEmail: string, code: string): string {
  return crypto.createHash('sha256').update(`${normalizedEmail}:${code.trim()}`).digest('hex');
}

export function signSessionToken(user: AuthUser, secret: string): string {
  const payload = {
    uid: user.uid,
    email: user.email,
    displayName: user.displayName,
    photoURL: user.photoURL || '',
    provider: user.provider,
    exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SEC,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf-8').toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifySessionToken(token: string | undefined | null, secret: string): AuthUser | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;
  const expectedSig = crypto.createHmac('sha256', secret).update(encoded).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf-8')) as {
      uid?: string;
      email?: string;
      displayName?: string;
      photoURL?: string;
      provider?: 'email' | 'github';
      exp?: number;
    };
    if (!parsed.uid || !parsed.email || !parsed.exp) return null;
    if (parsed.exp < Math.floor(Date.now() / 1000)) return null;
    return {
      uid: parsed.uid,
      email: parsed.email,
      displayName: parsed.displayName || parsed.email.split('@')[0] || 'Maker',
      photoURL: parsed.photoURL || undefined,
      provider: parsed.provider === 'github' ? 'github' : 'email',
      createdAtIso: '',
      lastLoginAtIso: '',
    };
  } catch {
    return null;
  }
}

export function parseCookieHeader(cookieHeader: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      try {
        result[key] = decodeURIComponent(val);
      } catch {
        result[key] = val;
      }
    }
  }
  return result;
}

export class AuthStore {
  private readonly filePath: string;
  private usersByUid = new Map<string, AuthUser>();
  private pendingOtps = new Map<string, PendingOtp>();

  constructor(filePath: string) {
    this.filePath = filePath;
    this.loadFromDisk();
  }

  private loadFromDisk(): void {
    try {
      if (!fs.existsSync(this.filePath)) return;
      const raw = JSON.parse(fs.readFileSync(this.filePath, 'utf-8')) as { users?: AuthUser[] };
      for (const u of raw.users || []) {
        if (u?.uid && u?.email) {
          this.usersByUid.set(u.uid, u);
        }
      }
    } catch {
      // Ignore corrupt/empty store on boot
    }
  }

  private persist(): void {
    try {
      fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
      const payload = JSON.stringify(
        { users: Array.from(this.usersByUid.values()) },
        null,
        2
      );
      fs.writeFileSync(this.filePath, payload, 'utf-8');
    } catch {
      // Non-fatal in read-only test environments
    }
  }

  getUserByUid(uid: string): AuthUser | null {
    return this.usersByUid.get(uid) || null;
  }

  createOtp(rawEmail: string, nowMs = Date.now()): { ok: true; code: string; normalizedEmail: string } | { ok: false; error: string; status: number } {
    const trimmed = String(rawEmail || '').trim().toLowerCase();
    if (!isValidEmail(trimmed)) {
      return { ok: false, error: 'Please enter a valid email address.', status: 400 };
    }
    if (isDisposableEmail(trimmed)) {
      return { ok: false, error: 'Disposable email addresses are not supported.', status: 400 };
    }
    const normalizedEmail = normalizeEmailForIdentity(trimmed);
    const existing = this.pendingOtps.get(normalizedEmail);
    if (existing && nowMs - existing.createdAtMs < OTP_COOLDOWN_MS) {
      const waitSec = Math.ceil((OTP_COOLDOWN_MS - (nowMs - existing.createdAtMs)) / 1000);
      return {
        ok: false,
        error: `Please wait ${waitSec}s before requesting another verification code.`,
        status: 429,
      };
    }
    const code = String(crypto.randomInt(100000, 1000000));
    this.pendingOtps.set(normalizedEmail, {
      normalizedEmail,
      rawEmail: trimmed,
      codeHash: hashOtpCode(normalizedEmail, code),
      expiresAtMs: nowMs + OTP_TTL_MS,
      createdAtMs: nowMs,
      attempts: 0,
    });
    return { ok: true, code, normalizedEmail };
  }

  verifyOtp(rawEmail: string, code: string, nowMs = Date.now()): { ok: true; user: AuthUser } | { ok: false; error: string; status: number } {
    const trimmed = String(rawEmail || '').trim().toLowerCase();
    const cleanCode = String(code || '').trim();
    if (!isValidEmail(trimmed) || !/^\d{6}$/.test(cleanCode)) {
      return { ok: false, error: 'Enter the 6-digit verification code sent to your email.', status: 400 };
    }
    const normalizedEmail = normalizeEmailForIdentity(trimmed);
    const pending = this.pendingOtps.get(normalizedEmail);
    if (!pending) {
      return { ok: false, error: 'No active verification code found. Please request a new code.', status: 400 };
    }
    if (nowMs > pending.expiresAtMs) {
      this.pendingOtps.delete(normalizedEmail);
      return { ok: false, error: 'Verification code expired. Please request a new code.', status: 400 };
    }
    if (pending.attempts >= OTP_MAX_ATTEMPTS) {
      this.pendingOtps.delete(normalizedEmail);
      return { ok: false, error: 'Too many invalid attempts. Please request a new code.', status: 429 };
    }

    const expectedHash = pending.codeHash;
    const actualHash = hashOtpCode(normalizedEmail, cleanCode);
    if (!crypto.timingSafeEqual(Buffer.from(expectedHash), Buffer.from(actualHash))) {
      pending.attempts += 1;
      return { ok: false, error: 'Invalid verification code.', status: 400 };
    }

    this.pendingOtps.delete(normalizedEmail);
    const user = this.upsertUser({
      email: trimmed,
      displayName: trimmed.split('@')[0] || 'Maker',
      provider: 'email',
    });
    return { ok: true, user };
  }

  upsertUser(input: {
    email: string;
    displayName?: string;
    photoURL?: string;
    provider: 'email' | 'github';
  }): AuthUser {
    const cleanEmail = String(input.email || '').trim().toLowerCase();
    const uid = deriveUserIdFromEmail(cleanEmail);
    const nowIso = new Date().toISOString();
    const existing = this.usersByUid.get(uid);
    const user: AuthUser = {
      uid,
      email: cleanEmail,
      displayName: (input.displayName || existing?.displayName || cleanEmail.split('@')[0] || 'Maker').trim(),
      photoURL: input.photoURL || existing?.photoURL,
      provider: input.provider,
      createdAtIso: existing?.createdAtIso || nowIso,
      lastLoginAtIso: nowIso,
    };
    this.usersByUid.set(uid, user);
    this.persist();
    return user;
  }
}

export async function deliverOtpEmail(email: string, code: string): Promise<{ delivery: 'resend' | 'console'; devCode?: string }> {
  const resendKey = process.env.RESEND_API_KEY?.trim();
  const fromAddress = process.env.RESEND_FROM_EMAIL?.trim() || 'LaunchCraft <onboarding@resend.dev>';

  if (resendKey) {
    const resp = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${resendKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: fromAddress,
        to: [email],
        subject: `${code} is your LaunchCraft Studio sign-in code`,
        html: `
          <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;background:#0E0E10;color:#F5F5F7;padding:36px;max-width:480px;margin:0 auto;border-radius:16px;">
            <p style="font-size:12px;letter-spacing:0.14em;text-transform:uppercase;color:#A1A1AA;margin:0 0 12px;">LAUNCHCRAFT STUDIO</p>
            <h1 style="font-size:22px;font-weight:600;margin:0 0 16px;color:#FFFFFF;">Sign in to your Studio</h1>
            <p style="font-size:14px;line-height:1.6;color:#D4D4D8;margin:0 0 24px;">Enter this 6-digit verification code to sign in and claim your <strong>$1.00 welcome MCP credit</strong>. Valid for 10 minutes.</p>
            <div style="font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:32px;font-weight:700;letter-spacing:0.24em;background:#18181B;border:1px solid rgba(255,255,255,0.12);border-radius:12px;padding:18px 24px;text-align:center;color:#FFFFFF;">${code}</div>
            <p style="font-size:12px;color:#71717A;margin:24px 0 0;">If you did not request this code, you can safely ignore this email.</p>
          </div>
        `,
      }),
    });

    if (!resp.ok) {
      const errText = await resp.text().catch(() => '');
      throw new Error(`Email delivery failed (${resp.status}): ${errText.slice(0, 180)}`);
    }
    return { delivery: 'resend' };
  }

  console.log(`[LaunchCraft Auth] OTP for ${email}: ${code} (set RESEND_API_KEY to send real emails)`);
  const isProd = process.env.NODE_ENV === 'production';
  return {
    delivery: 'console',
    devCode: isProd ? undefined : code,
  };
}

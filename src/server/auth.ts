import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import express, { type Request, type RequestHandler, type Response } from 'express';
import { SignJWT, createRemoteJWKSet, jwtVerify } from 'jose';
import {
  SESSION_COOKIE_NAME,
  extractAccountToken,
  parseCookieHeader,
  type AccountIdentity,
} from '../utils/accountAuth';
import {
  hashPassword,
  normalizeEmail,
  verifyPassword,
  type D1Store,
  type UserRecord,
} from './d1Store';
import { MailNotConfiguredError, type MailService } from './mailService';

export interface AuthSecrets {
  authJwtSecret: string;
  otpPepper: string;
  mcpKeyEncSecret: string;
}

export interface AuthUserPayload {
  uid: string;
  email: string;
  displayName: string;
  photoURL?: string;
  balanceCents: number;
  authProvider: 'email' | 'google';
  hasPassword?: boolean;
}

export type GoogleTokenVerifier = (
  credential: string,
  clientId: string
) => Promise<{
  sub: string;
  email: string;
  name?: string;
  picture?: string;
  email_verified: boolean;
}>;

const DEFAULT_ALLOWED_PUBLIC_HOSTS = [
  'launch.loopcrafts.app',
  'launch.zhongbei.tech',
  'localhost',
  '127.0.0.1',
];

const SESSION_MAX_AGE_SECONDS = 30 * 24 * 60 * 60; // 30 days
const OTP_TTL_SECONDS = 10 * 60; // 10 minutes
const OTP_RESEND_COOLDOWN_SECONDS = 60;

let cachedDevSecrets: AuthSecrets | null = null;

export function resolveAuthSecrets(env: NodeJS.ProcessEnv = process.env): AuthSecrets {
  const isProd = String(env.NODE_ENV || '').trim() === 'production';
  const authJwtSecret = String(env.AUTH_JWT_SECRET || '').trim();
  const otpPepper = String(env.OTP_PEPPER || '').trim();
  const mcpKeyEncSecret = String(env.MCP_KEY_ENC_SECRET || '').trim();

  if (isProd) {
    const missing: string[] = [];
    if (authJwtSecret.length < 32) missing.push('AUTH_JWT_SECRET');
    if (otpPepper.length < 32) missing.push('OTP_PEPPER');
    if (mcpKeyEncSecret.length < 32) missing.push('MCP_KEY_ENC_SECRET');
    if (missing.length > 0) {
      throw new Error(
        `Missing or weak production secret(s): ${missing.join(', ')} (each must be at least 32 characters).`
      );
    }
    return { authJwtSecret, otpPepper, mcpKeyEncSecret };
  }

  if (!cachedDevSecrets) {
    cachedDevSecrets = {
      authJwtSecret:
        authJwtSecret.length >= 16 ? authJwtSecret : crypto.randomBytes(32).toString('hex'),
      otpPepper: otpPepper.length >= 16 ? otpPepper : crypto.randomBytes(32).toString('hex'),
      mcpKeyEncSecret:
        mcpKeyEncSecret.length >= 16 ? mcpKeyEncSecret : crypto.randomBytes(32).toString('hex'),
    };
  }

  return {
    authJwtSecret: authJwtSecret || cachedDevSecrets.authJwtSecret,
    otpPepper: otpPepper || cachedDevSecrets.otpPepper,
    mcpKeyEncSecret: mcpKeyEncSecret || cachedDevSecrets.mcpKeyEncSecret,
  };
}

export function getAllowedPublicHosts(env: NodeJS.ProcessEnv = process.env): Set<string> {
  const extra = String(env.ALLOWED_PUBLIC_HOSTS || '')
    .split(',')
    .map((h) => h.trim().toLowerCase())
    .filter(Boolean);
  const appUrlHost = (() => {
    try {
      return env.APP_URL ? new URL(env.APP_URL).hostname.toLowerCase() : '';
    } catch {
      return '';
    }
  })();
  return new Set([
    ...DEFAULT_ALLOWED_PUBLIC_HOSTS,
    ...extra,
    ...(appUrlHost ? [appUrlHost] : []),
  ]);
}

function parseHostHeader(rawHost: string | undefined): { host: string; hostname: string } | null {
  if (!rawHost) return null;
  const first = rawHost.split(',')[0].trim();
  if (!first || first.length > 255) return null;
  if (!/^[a-zA-Z0-9.-]+(:\d{1,5})?$/.test(first)) return null;
  const hostname = first.split(':')[0].toLowerCase();
  return { host: first, hostname };
}

export function getClientIp(req: Request): string {
  const cfRay = String(req.get('cf-ray') || '').trim();
  const cfIp = String(req.get('cf-connecting-ip') || '').trim();
  if (cfRay && cfIp) return cfIp;
  return String(req.ip || req.socket?.remoteAddress || '').trim();
}

export function isHttpsRequest(req: Request): boolean {
  if (req.secure) return true;
  const xfProto = String(req.get('x-forwarded-proto') || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  return xfProto === 'https';
}

export function getTrustedRequestOrigin(
  req: Request,
  env: NodeJS.ProcessEnv = process.env
): string {
  const allowedHosts = getAllowedPublicHosts(env);
  const xfHost = parseHostHeader(req.get('x-forwarded-host'));
  const directHost = parseHostHeader(req.get('host'));
  const candidate = xfHost || directHost;

  if (candidate && allowedHosts.has(candidate.hostname)) {
    const isLoopback = candidate.hostname === 'localhost' || candidate.hostname === '127.0.0.1';
    const proto = isLoopback ? (isHttpsRequest(req) ? 'https' : 'http') : 'https';
    return `${proto}://${candidate.host}`;
  }

  const fallback = String(env.APP_URL || '').trim().replace(/\/+$/, '');
  if (fallback) return fallback;
  return 'https://launch.loopcrafts.app';
}

export async function signSessionJwt(
  input: {
    uid: string;
    email: string;
    displayName: string;
    authProvider?: 'email' | 'google';
  },
  jwtSecret: string
): Promise<string> {
  const key = new TextEncoder().encode(jwtSecret);
  return new SignJWT({
    email: input.email,
    name: input.displayName,
    email_verified: true,
    auth_provider: input.authProvider || 'email',
  })
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
    .setSubject(input.uid)
    .setIssuedAt()
    .setExpirationTime(`${SESSION_MAX_AGE_SECONDS}s`)
    .sign(key);
}

export async function verifySessionJwt(
  token: string,
  jwtSecret: string
): Promise<AccountIdentity & { authProvider?: 'email' | 'google' }> {
  const key = new TextEncoder().encode(jwtSecret);
  const { payload } = await jwtVerify(token, key, { algorithms: ['HS256'] });
  const uid = String(payload.sub || '').trim();
  if (!uid || payload.email_verified !== true) {
    throw new Error('Invalid session token');
  }
  return {
    uid,
    email: typeof payload.email === 'string' ? payload.email : undefined,
    name: typeof payload.name === 'string' ? payload.name : undefined,
    email_verified: true,
    authProvider: payload.auth_provider === 'google' ? 'google' : 'email',
  };
}

export function setSessionCookie(req: Request, res: Response, token: string): void {
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'HttpOnly',
    'Path=/',
    'SameSite=Lax',
    `Max-Age=${SESSION_MAX_AGE_SECONDS}`,
  ];
  if (isHttpsRequest(req)) {
    parts.push('Secure');
  }
  res.append('Set-Cookie', parts.join('; '));
}

export function clearSessionCookie(req: Request, res: Response): void {
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    'HttpOnly',
    'Path=/',
    'SameSite=Lax',
    'Max-Age=0',
  ];
  if (isHttpsRequest(req)) {
    parts.push('Secure');
  }
  res.append('Set-Cookie', parts.join('; '));
}

export function createCsrfCookieGuard(env: NodeJS.ProcessEnv = process.env): RequestHandler {
  const mutatingMethods = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
  const allowedHosts = getAllowedPublicHosts(env);

  return (req, res, next) => {
    if (!mutatingMethods.has(req.method.toUpperCase())) {
      return next();
    }

    // Only enforce Origin/Referer CSRF check on browser cookie-authenticated requests
    // (Requests carrying Authorization: Bearer or API keys are immune to browser CSRF).
    if (
      req.get('authorization') ||
      req.get('x-launchcraft-key') ||
      req.get('x-api-key') ||
      req.get('x-internal-mcp-token') ||
      req.get('x-dsh-mcp-secret')
    ) {
      return next();
    }

    const cookies = parseCookieHeader(req.get('cookie'));
    if (!cookies[SESSION_COOKIE_NAME]) {
      return next();
    }

    const rawOrigin = req.get('origin');
    const rawReferer = req.get('referer');
    let requestOrigin: string | null = null;
    if (rawOrigin && rawOrigin !== 'null') {
      try {
        requestOrigin = new URL(rawOrigin).origin;
      } catch {
        requestOrigin = null;
      }
    } else if (rawReferer) {
      try {
        requestOrigin = new URL(rawReferer).origin;
      } catch {
        requestOrigin = null;
      }
    }

    if (!requestOrigin) {
      return res.status(403).json({ error: 'CSRF check failed: missing Origin or Referer.' });
    }

    const parsedOrigin = new URL(requestOrigin);
    if (!allowedHosts.has(parsedOrigin.hostname.toLowerCase())) {
      return res.status(403).json({ error: 'CSRF check failed: untrusted request origin.' });
    }

    const expectedOrigin = getTrustedRequestOrigin(req, env);
    if (parsedOrigin.host !== new URL(expectedOrigin).host) {
      return res.status(403).json({ error: 'CSRF check failed: origin mismatch.' });
    }

    return next();
  };
}

let cachedGoogleJwks: ReturnType<typeof createRemoteJWKSet> | null = null;
function getGoogleJwks() {
  if (!cachedGoogleJwks) {
    cachedGoogleJwks = createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'));
  }
  return cachedGoogleJwks;
}

export const verifyGoogleIdToken: GoogleTokenVerifier = async (credential, clientId) => {
  const { payload } = await jwtVerify(credential, getGoogleJwks(), {
    issuer: ['https://accounts.google.com', 'accounts.google.com'],
    audience: clientId,
  });
  const sub = String(payload.sub || '').trim();
  const email = String(payload.email || '').trim();
  const emailVerified = payload.email_verified === true;
  if (!sub || !email || !emailVerified) {
    throw new Error('Google account email is missing or unverified.');
  }
  return {
    sub,
    email,
    name: typeof payload.name === 'string' ? payload.name : undefined,
    picture: typeof payload.picture === 'string' ? payload.picture : undefined,
    email_verified: true,
  };
};

export function resolveGoogleClientId(env: NodeJS.ProcessEnv = process.env): string {
  const fromEnv = String(env.GOOGLE_CLIENT_ID || '').trim();
  if (fromEnv) return fromEnv;
  try {
    const __dirname = path.dirname(fileURLToPath(import.meta.url));
    const cfgPath = path.resolve(__dirname, '..', '..', 'firebase-applet-config.json');
    if (fs.existsSync(cfgPath)) {
      const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf-8')) as { oAuthClientId?: string };
      if (parsed?.oAuthClientId) return String(parsed.oAuthClientId).trim();
    }
  } catch {
    // Optional legacy config fallback
  }
  return '';
}

function formatAuthUser(user: UserRecord, authProvider: 'email' | 'google'): AuthUserPayload {
  return {
    uid: user.id,
    email: user.email,
    displayName: user.displayName,
    photoURL: user.photoURL || undefined,
    balanceCents: user.balanceCents,
    authProvider,
    hasPassword: user.hasPassword,
  };
}

function validatePassword(raw: unknown): { ok: true; password: string } | { ok: false; error: string } {
  if (typeof raw !== 'string') {
    return { ok: false, error: 'Password must be between 8 and 128 characters.' };
  }
  if (raw.length < 8 || raw.length > 128) {
    return { ok: false, error: 'Password must be between 8 and 128 characters.' };
  }
  return { ok: true, password: raw };
}

function isValidEmailFormat(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 254) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed);
}

class SlidingWindowRateLimiter {
  private readonly hits = new Map<string, number[]>();
  private readonly maxAttempts: number;
  private readonly windowMs: number;
  private readonly maxKeys = 5000;

  constructor(maxAttempts: number, windowMs: number) {
    this.maxAttempts = maxAttempts;
    this.windowMs = windowMs;
  }

  checkAndRecord(key: string, nowMs = Date.now()): { allowed: boolean; retryAfterSeconds: number } {
    if (!key) return { allowed: true, retryAfterSeconds: 0 };
    const cutoff = nowMs - this.windowMs;
    const recent = (this.hits.get(key) || []).filter((ts) => ts > cutoff);
    if (recent.length >= this.maxAttempts) {
      const oldest = recent[0];
      const retryAfterSeconds = Math.max(1, Math.ceil((oldest + this.windowMs - nowMs) / 1000));
      this.hits.set(key, recent);
      return { allowed: false, retryAfterSeconds };
    }
    recent.push(nowMs);
    this.hits.set(key, recent);

    if (this.hits.size > this.maxKeys) {
      for (const [k, list] of this.hits) {
        if (list.every((ts) => ts <= cutoff)) {
          this.hits.delete(k);
        }
        if (this.hits.size <= this.maxKeys * 0.8) break;
      }
    }
    return { allowed: true, retryAfterSeconds: 0 };
  }
}

export interface CreateAuthRouterOptions {
  store: D1Store;
  mailService: MailService;
  secrets: AuthSecrets;
  googleClientId?: string;
  googleTokenVerifier?: GoogleTokenVerifier;
}

export function createAuthRouter(options: CreateAuthRouterOptions): express.Router {
  const router = express.Router();
  const googleClientId = options.googleClientId ?? resolveGoogleClientId();
  const googleVerifier = options.googleTokenVerifier ?? verifyGoogleIdToken;
  const verifyIpLimiter = new SlidingWindowRateLimiter(30, 15 * 60_000);
  const passwordLoginIpLimiter = new SlidingWindowRateLimiter(20, 15 * 60_000);
  const passwordLoginEmailLimiter = new SlidingWindowRateLimiter(10, 15 * 60_000);

  router.get('/config', (_req, res) => {
    res.set('Cache-Control', 'no-store');
    res.json({
      googleClientId,
      googleEnabled: Boolean(googleClientId),
      emailOtpEnabled: true,
      passwordEnabled: true,
      mailConfigured: options.mailService.isConfigured,
    });
  });

  router.get('/me', async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    const { token } = extractAccountToken(req);
    if (!token) {
      return res.json({ authenticated: false, user: null });
    }
    try {
      const identity = await verifySessionJwt(token, options.secrets.authJwtSecret);
      const user = await options.store.getUserById(identity.uid);
      if (!user) {
        return res.json({ authenticated: false, user: null });
      }
      return res.json({
        authenticated: true,
        user: formatAuthUser(user, identity.authProvider || 'email'),
      });
    } catch {
      return res.json({ authenticated: false, user: null });
    }
  });

  router.post('/email/send-otp', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const email = String(req.body?.email || '').trim();
    if (!isValidEmailFormat(email)) {
      return res.status(400).json({ error: 'Please enter a valid email address.' });
    }
    const emailNormalized = normalizeEmail(email);
    const requestIp = getClientIp(req);

    try {
      const rateLimit = await options.store.checkOtpSendRateLimits(emailNormalized, requestIp);
      if (!rateLimit.allowed) {
        return res.status(429).json({
          error: rateLimit.reason || 'Too many verification code requests.',
          retryAfterSeconds: rateLimit.retryAfterSeconds ?? OTP_RESEND_COOLDOWN_SECONDS,
        });
      }

      if (!options.mailService.isConfigured) {
        return res.status(503).json({ error: 'Mail delivery not configured.' });
      }

      const code = crypto.randomInt(0, 1_000_000).toString().padStart(6, '0');
      const created = await options.store.createEmailOtp({
        emailNormalized,
        code,
        pepper: options.secrets.otpPepper,
        requestIp,
        ttlSeconds: OTP_TTL_SECONDS,
      });

      try {
        await options.mailService.sendOtpEmail({
          to: email,
          code,
          expiresMinutes: OTP_TTL_SECONDS / 60,
        });
      } catch (mailErr) {
        await options.store.deleteEmailOtp(created.id).catch(() => {});
        if (mailErr instanceof MailNotConfiguredError) {
          return res.status(503).json({ error: 'Mail delivery not configured.' });
        }
        return res.status(502).json({ error: 'Failed to send verification code email. Please try again.' });
      }

      return res.json({
        ok: true,
        resendAfterSeconds: OTP_RESEND_COOLDOWN_SECONDS,
        expiresInSeconds: OTP_TTL_SECONDS,
      });
    } catch (err) {
      return res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to send verification code.',
      });
    }
  });

  router.post('/email/verify', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const email = String(req.body?.email || '').trim();
    const code = String(req.body?.code || '').trim();
    if (!isValidEmailFormat(email)) {
      return res.status(400).json({ error: 'Please enter a valid email address.' });
    }
    if (!/^\d{6}$/.test(code)) {
      return res.status(400).json({ error: 'Please enter the 6-digit verification code.' });
    }

    const requestIp = getClientIp(req);
    const ipGate = verifyIpLimiter.checkAndRecord(requestIp);
    if (!ipGate.allowed) {
      return res.status(429).json({
        error: 'Too many verification attempts. Please try again later.',
        retryAfterSeconds: ipGate.retryAfterSeconds,
      });
    }

    const emailNormalized = normalizeEmail(email);
    try {
      const outcome = await options.store.consumeEmailOtp({
        emailNormalized,
        code,
        pepper: options.secrets.otpPepper,
      });

      if (!outcome.ok) {
        if (outcome.reason === 'locked') {
          return res.status(429).json({
            error: 'Too many incorrect attempts. Please request a new verification code.',
          });
        }
        if (outcome.reason === 'expired') {
          return res.status(400).json({
            error: 'Verification code has expired. Please request a new code.',
          });
        }
        if (outcome.reason === 'not_found' || outcome.reason === 'already_used') {
          return res.status(400).json({
            error: 'Verification code is invalid or has already been used.',
          });
        }
        return res.status(400).json({
          error: 'Invalid verification code.',
          attemptsRemaining: outcome.attemptsRemaining,
        });
      }

      const user = await options.store.upsertUserFromEmail(email);
      const token = await signSessionJwt(
        {
          uid: user.id,
          email: user.email,
          displayName: user.displayName,
          authProvider: 'email',
        },
        options.secrets.authJwtSecret
      );
      setSessionCookie(req, res, token);

      return res.json({
        ok: true,
        user: formatAuthUser(user, 'email'),
        token,
      });
    } catch (err) {
      return res.status(500).json({
        error: err instanceof Error ? err.message : 'Verification failed.',
      });
    }
  });

  router.post('/password/register', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const email = String(req.body?.email || '').trim();
    const code = String(req.body?.code || '').trim();
    const displayName =
      typeof req.body?.displayName === 'string' ? req.body.displayName.trim().slice(0, 120) : undefined;
    if (!isValidEmailFormat(email)) {
      return res.status(400).json({ error: 'Please enter a valid email address.' });
    }
    if (!/^\d{6}$/.test(code)) {
      return res.status(400).json({ error: 'Please enter the 6-digit verification code.' });
    }
    const pwCheck = validatePassword(req.body?.password);
    if (!pwCheck.ok) {
      return res.status(400).json({ error: pwCheck.error });
    }

    const requestIp = getClientIp(req);
    const ipGate = verifyIpLimiter.checkAndRecord(requestIp);
    if (!ipGate.allowed) {
      return res.status(429).json({
        error: 'Too many verification attempts. Please try again later.',
        retryAfterSeconds: ipGate.retryAfterSeconds,
      });
    }

    const emailNormalized = normalizeEmail(email);
    try {
      const outcome = await options.store.consumeEmailOtp({
        emailNormalized,
        code,
        pepper: options.secrets.otpPepper,
      });

      if (!outcome.ok) {
        if (outcome.reason === 'locked') {
          return res.status(429).json({
            error: 'Too many incorrect attempts. Please request a new verification code.',
          });
        }
        if (outcome.reason === 'expired') {
          return res.status(400).json({
            error: 'Verification code has expired. Please request a new code.',
          });
        }
        if (outcome.reason === 'not_found' || outcome.reason === 'already_used') {
          return res.status(400).json({
            error: 'Verification code is invalid or has already been used.',
          });
        }
        return res.status(400).json({
          error: 'Invalid verification code.',
          attemptsRemaining: outcome.attemptsRemaining,
        });
      }

      const passwordHash = await hashPassword(pwCheck.password);
      const reg = await options.store.createUserWithPassword({
        email,
        passwordHash,
        displayName,
      });

      if (!reg.ok) {
        return res.status(409).json({
          error: 'This email is already registered. Please sign in instead.',
        });
      }

      const token = await signSessionJwt(
        {
          uid: reg.user.id,
          email: reg.user.email,
          displayName: reg.user.displayName,
          authProvider: 'email',
        },
        options.secrets.authJwtSecret
      );
      setSessionCookie(req, res, token);

      return res.json({
        ok: true,
        user: formatAuthUser(reg.user, 'email'),
        token,
      });
    } catch (err) {
      return res.status(500).json({
        error: err instanceof Error ? err.message : 'Registration failed.',
      });
    }
  });

  router.post('/password/login', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const email = String(req.body?.email || '').trim();
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!isValidEmailFormat(email)) {
      return res.status(400).json({ error: 'Please enter a valid email address.' });
    }
    if (!password || password.length > 128) {
      return res.status(400).json({ error: 'Please enter your password.' });
    }

    const requestIp = getClientIp(req);
    const emailNormalized = normalizeEmail(email);
    const ipGate = passwordLoginIpLimiter.checkAndRecord(requestIp);
    if (!ipGate.allowed) {
      return res.status(429).json({
        error: 'Too many sign-in attempts. Please try again later.',
        retryAfterSeconds: ipGate.retryAfterSeconds,
      });
    }
    const emailGate = passwordLoginEmailLimiter.checkAndRecord(emailNormalized);
    if (!emailGate.allowed) {
      return res.status(429).json({
        error: 'Too many sign-in attempts for this email. Please try again later.',
        retryAfterSeconds: emailGate.retryAfterSeconds,
      });
    }

    try {
      const user = await options.store.getUserByEmail(emailNormalized);
      const valid = await verifyPassword(password, user?.passwordHash);
      if (!user || !valid) {
        return res.status(401).json({
          error: 'Invalid email or password.',
        });
      }

      const token = await signSessionJwt(
        {
          uid: user.id,
          email: user.email,
          displayName: user.displayName,
          authProvider: 'email',
        },
        options.secrets.authJwtSecret
      );
      setSessionCookie(req, res, token);

      return res.json({
        ok: true,
        user: formatAuthUser(user, 'email'),
        token,
      });
    } catch (err) {
      return res.status(500).json({
        error: err instanceof Error ? err.message : 'Sign-in failed.',
      });
    }
  });

  router.post('/password/reset', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const email = String(req.body?.email || '').trim();
    const code = String(req.body?.code || '').trim();
    if (!isValidEmailFormat(email)) {
      return res.status(400).json({ error: 'Please enter a valid email address.' });
    }
    if (!/^\d{6}$/.test(code)) {
      return res.status(400).json({ error: 'Please enter the 6-digit verification code.' });
    }
    const pwCheck = validatePassword(req.body?.password);
    if (!pwCheck.ok) {
      return res.status(400).json({ error: pwCheck.error });
    }

    const requestIp = getClientIp(req);
    const ipGate = verifyIpLimiter.checkAndRecord(requestIp);
    if (!ipGate.allowed) {
      return res.status(429).json({
        error: 'Too many verification attempts. Please try again later.',
        retryAfterSeconds: ipGate.retryAfterSeconds,
      });
    }

    const emailNormalized = normalizeEmail(email);
    try {
      const outcome = await options.store.consumeEmailOtp({
        emailNormalized,
        code,
        pepper: options.secrets.otpPepper,
      });

      if (!outcome.ok) {
        if (outcome.reason === 'locked') {
          return res.status(429).json({
            error: 'Too many incorrect attempts. Please request a new verification code.',
          });
        }
        if (outcome.reason === 'expired') {
          return res.status(400).json({
            error: 'Verification code has expired. Please request a new code.',
          });
        }
        if (outcome.reason === 'not_found' || outcome.reason === 'already_used') {
          return res.status(400).json({
            error: 'Verification code is invalid or has already been used.',
          });
        }
        return res.status(400).json({
          error: 'Invalid verification code.',
          attemptsRemaining: outcome.attemptsRemaining,
        });
      }

      const passwordHash = await hashPassword(pwCheck.password);
      const result = await options.store.resetPasswordByEmail(email, passwordHash);
      if (!result.ok) {
        return res.status(404).json({
          error: 'No account found for this email. Please register first.',
        });
      }

      const token = await signSessionJwt(
        {
          uid: result.user.id,
          email: result.user.email,
          displayName: result.user.displayName,
          authProvider: 'email',
        },
        options.secrets.authJwtSecret
      );
      setSessionCookie(req, res, token);

      return res.json({
        ok: true,
        user: formatAuthUser(result.user, 'email'),
        token,
      });
    } catch (err) {
      return res.status(500).json({
        error: err instanceof Error ? err.message : 'Password reset failed.',
      });
    }
  });

  router.post('/password/change', async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    const { token } = extractAccountToken(req);
    if (!token) {
      return res.status(401).json({ error: 'Sign in to change your password.' });
    }

    let identity: AccountIdentity & { authProvider?: 'email' | 'google' };
    try {
      identity = await verifySessionJwt(token, options.secrets.authJwtSecret);
    } catch {
      return res.status(401).json({ error: 'Please sign in again.' });
    }

    const requestIp = getClientIp(req);
    const ipGate = passwordLoginIpLimiter.checkAndRecord(`change:${requestIp}`);
    if (!ipGate.allowed) {
      return res.status(429).json({
        error: 'Too many password change attempts. Please try again later.',
        retryAfterSeconds: ipGate.retryAfterSeconds,
      });
    }

    const newPwCheck = validatePassword(req.body?.newPassword);
    if (!newPwCheck.ok) {
      return res.status(400).json({ error: newPwCheck.error });
    }

    try {
      const user = await options.store.getUserById(identity.uid);
      if (!user) {
        return res.status(401).json({ error: 'Account not found. Please sign in again.' });
      }

      if (user.hasPassword) {
        const currentPassword =
          typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
        if (!currentPassword || currentPassword.length > 128) {
          return res.status(400).json({ error: 'Please enter your current password.' });
        }
        const matches = await verifyPassword(currentPassword, user.passwordHash);
        if (!matches) {
          return res.status(401).json({ error: 'Current password is incorrect.' });
        }
        if (currentPassword === newPwCheck.password) {
          return res.status(400).json({
            error: 'New password must be different from your current password.',
          });
        }
      }

      const nextHash = await hashPassword(newPwCheck.password);
      const updated = await options.store.updateUserPassword(user.id, nextHash);
      if (!updated) {
        return res.status(500).json({ error: 'Failed to update password.' });
      }

      return res.json({
        ok: true,
        user: formatAuthUser(updated, identity.authProvider || 'email'),
      });
    } catch (err) {
      return res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to update password.',
      });
    }
  });

  router.post('/google', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    if (!googleClientId) {
      return res.status(503).json({ error: 'Google sign-in is not configured.' });
    }
    const credential = String(req.body?.credential || '').trim();
    if (!credential) {
      return res.status(400).json({ error: 'Missing Google credential token.' });
    }

    try {
      const verified = await googleVerifier(credential, googleClientId);
      const user = await options.store.upsertUserFromGoogle({
        sub: verified.sub,
        email: verified.email,
        displayName: verified.name,
        photoURL: verified.picture,
      });

      const token = await signSessionJwt(
        {
          uid: user.id,
          email: user.email,
          displayName: user.displayName,
          authProvider: 'google',
        },
        options.secrets.authJwtSecret
      );
      setSessionCookie(req, res, token);

      return res.json({
        ok: true,
        user: formatAuthUser(user, 'google'),
        token,
      });
    } catch (err) {
      return res.status(401).json({
        error: err instanceof Error ? err.message : 'Invalid Google credential.',
      });
    }
  });

  router.post('/logout', (req, res) => {
    res.set('Cache-Control', 'no-store');
    clearSessionCookie(req, res);
    res.json({ ok: true });
  });

  return router;
}

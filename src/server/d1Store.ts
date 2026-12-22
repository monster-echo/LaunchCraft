import crypto from 'crypto';
import type { ListingProject, StoreTemplate } from '../types/storeListing';
import {
  WELCOME_CREDIT_CENTS,
  generateMcpKey,
  hashMcpKey,
  type CreditTransaction,
  type McpKeyRecord,
} from '../utils/mcpKeyStore';
import type { DatabaseClient } from './db';
import { getActiveBillingProvider } from '../utils/billingProvider';
import {
  debitGenerationWallet,
  ensureGenerationWallet,
  getGenerationWalletBalance,
  reverseGenerationWallet,
} from '../utils/creemCredits';

export interface UserRecord {
  id: string;
  email: string;
  emailNormalized: string;
  emailVerified: boolean;
  displayName: string;
  photoURL: string;
  googleSub: string | null;
  firebaseUid: string | null;
  passwordHash: string | null;
  hasPassword: boolean;
  defaultDeveloperName: string;
  defaultSupportEmail: string;
  defaultMarketingUrl: string;
  defaultPrivacyUrl: string;
  grantedCents: number;
  balanceCents: number;
  spentCents: number;
  creemCustomerId: string | null;
  creemCreditAccountId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface EmailOtpRow {
  id: string;
  email_normalized: string;
  code_hash: string;
  attempts: number;
  max_attempts: number;
  expires_at: string;
  used_at: string | null;
  request_ip: string;
  created_at: string;
}

export interface D1BillingRecord extends McpKeyRecord {
  mcpKeyId: string | null;
  userId: string;
}

export interface ChargeCreditsResult {
  ok: boolean;
  insufficientBalance?: boolean;
  userNotFound?: boolean;
  balanceCents: number;
  spentCents: number;
  providerTxnId?: string;
}

export interface TopUpCreditsResult {
  ok: boolean;
  duplicate: boolean;
  userId: string;
  balanceCents: number;
  grantedCents: number;
}

export interface OtpRateLimitResult {
  allowed: boolean;
  retryAfterSeconds?: number;
  reason?: string;
}

export interface ConsumeOtpResult {
  ok: boolean;
  reason?: 'not_found' | 'expired' | 'locked' | 'invalid_code' | 'already_used';
  attemptsRemaining?: number;
}

interface RawUserRow {
  id: string;
  email: string;
  email_normalized: string;
  email_verified: number;
  display_name: string;
  photo_url: string;
  google_sub: string | null;
  firebase_uid: string | null;
  password_hash?: string | null;
  default_developer_name: string;
  default_support_email: string;
  default_marketing_url: string;
  default_privacy_url: string;
  granted_cents: number;
  balance_cents: number;
  spent_cents: number;
  creem_customer_id?: string | null;
  creem_credit_account_id?: string | null;
  created_at: string;
  updated_at: string;
}

interface RawMcpKeyJoinedRow {
  id: string;
  user_id: string;
  key_hash: string;
  key_prefix: string;
  key_encrypted: string;
  call_count: number;
  last_used_at: string | null;
  revoked: number;
  created_at: string;
  email: string;
  display_name: string;
  granted_cents: number;
  balance_cents: number;
  spent_cents: number;
}

interface RawCreditTxRow {
  id: string;
  user_id: string;
  mcp_key_id: string | null;
  action: string;
  cost_cents: number;
  balance_after_cents: number;
  created_at: string;
}

interface RawProjectRow {
  id: string;
  owner_id: string;
  name: string;
  slug: string;
  product_type: 'game' | 'app';
  visual_track: 'game_popout' | 'app_editorial';
  repo_url: string;
  selected_template_id: string;
  mcp_package_id: string;
  data_json: string;
  is_published_mcp: number;
  created_at: string;
  updated_at: string;
}

interface RawTemplateRow {
  id: string;
  owner_id: string;
  name: string;
  source_app_name: string;
  track: 'game_popout' | 'app_editorial';
  palette_json: string;
  typography_style: string;
  layout_notes: string;
  prompt_recipe: string;
  preview_url: string;
  created_at: string;
  updated_at: string;
}

export function normalizeEmail(email: string): string {
  return String(email || '').trim().toLowerCase();
}

export function hashOtpCode(emailNormalized: string, code: string, pepper: string): string {
  return crypto
    .createHash('sha256')
    .update(`${pepper}:${emailNormalized}:${code.trim()}`)
    .digest('hex');
}

const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const SCRYPT_KEYLEN = 64;

function scryptAsync(
  password: string,
  salt: Buffer,
  keylen: number,
  options: crypto.ScryptOptions
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    crypto.scrypt(password, salt, keylen, options, (err, derivedKey) => {
      if (err) reject(err);
      else resolve(derivedKey);
    });
  });
}

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.randomBytes(16);
  const derived = await scryptAsync(password, salt, SCRYPT_KEYLEN, {
    N: SCRYPT_N,
    r: SCRYPT_R,
    p: SCRYPT_P,
  });
  return `scrypt$${SCRYPT_N}$${SCRYPT_R}$${SCRYPT_P}$${salt.toString('hex')}$${derived.toString('hex')}`;
}

export async function verifyPassword(
  password: string,
  storedHash: string | null | undefined
): Promise<boolean> {
  if (!storedHash || typeof storedHash !== 'string') {
    // Perform dummy scrypt derivation to normalize timing against user enumeration
    await scryptAsync(password || 'dummy', Buffer.alloc(16, 0x5a), SCRYPT_KEYLEN, {
      N: SCRYPT_N,
      r: SCRYPT_R,
      p: SCRYPT_P,
    });
    return false;
  }
  const parts = storedHash.split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') {
    return false;
  }
  const n = Number(parts[1]);
  const r = Number(parts[2]);
  const p = Number(parts[3]);
  const saltHex = parts[4];
  const expectedHex = parts[5];
  if (
    !Number.isFinite(n) ||
    !Number.isFinite(r) ||
    !Number.isFinite(p) ||
    n < 1024 ||
    n > 131072 ||
    !saltHex ||
    !expectedHex
  ) {
    return false;
  }
  const salt = Buffer.from(saltHex, 'hex');
  const expected = Buffer.from(expectedHex, 'hex');
  if (salt.length < 8 || expected.length === 0) {
    return false;
  }
  const derived = await scryptAsync(password, salt, expected.length, { N: n, r, p });
  return derived.length === expected.length && crypto.timingSafeEqual(derived, expected);
}

function deriveEncryptionKey(secret: string): Buffer {
  return crypto.createHash('sha256').update(`launchcraft-mcp-key:${secret}`).digest();
}

export function encryptMcpKey(rawKey: string, secret: string): string {
  const key = deriveEncryptionKey(secret);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(rawKey, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
}

export function decryptMcpKey(payload: string, secret: string): string {
  const parts = String(payload || '').split(':');
  if (parts.length !== 3) {
    throw new Error('Malformed encrypted MCP key');
  }
  const [ivHex, tagHex, dataHex] = parts;
  const key = deriveEncryptionKey(secret);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivHex, 'hex'));
  decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
  const decrypted = Buffer.concat([decipher.update(Buffer.from(dataHex, 'hex')), decipher.final()]);
  return decrypted.toString('utf8');
}

function mapUserRow(row: RawUserRow): UserRecord {
  return {
    id: row.id,
    email: row.email,
    emailNormalized: row.email_normalized,
    emailVerified: Boolean(row.email_verified),
    displayName: row.display_name,
    photoURL: row.photo_url,
    googleSub: row.google_sub,
    firebaseUid: row.firebase_uid,
    passwordHash: row.password_hash ?? null,
    hasPassword: Boolean(row.password_hash),
    defaultDeveloperName: row.default_developer_name,
    defaultSupportEmail: row.default_support_email,
    defaultMarketingUrl: row.default_marketing_url,
    defaultPrivacyUrl: row.default_privacy_url,
    grantedCents: Number(row.granted_cents),
    balanceCents: Number(row.balance_cents),
    spentCents: Number(row.spent_cents),
    creemCustomerId: row.creem_customer_id ?? null,
    creemCreditAccountId: row.creem_credit_account_id ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function sanitizeId(raw: string): string {
  const cleaned = String(raw || '')
    .replace(/[^a-zA-Z0-9_-]/g, '-')
    .slice(0, 80);
  return cleaned || `id-${crypto.randomBytes(6).toString('hex')}`;
}

function sanitizeSlug(raw: string): string {
  const cleaned = String(raw || '')
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 72);
  return cleaned || 'my-app';
}

function compactUrl(url?: string): string {
  if (!url) return '';
  const trimmed = String(url).trim();
  if (trimmed.startsWith('data:')) return '';
  return trimmed.slice(0, 500);
}

export function sanitizeProjectForStorage(
  project: ListingProject,
  ownerId: string,
  nowIso = new Date().toISOString()
): ListingProject {
  const docId = sanitizeId(project.id);
  const name = String(project.name || '').trim().slice(0, 80) || 'Untitled App';
  const slug = sanitizeSlug(project.slug || name);
  const productType = project.productType === 'app' ? 'app' : 'game';
  const visualTrack = project.visualTrack === 'app_editorial' ? 'app_editorial' : 'game_popout';
  const mcpPackageId = sanitizeId(project.mcpPackageId || `pkg-${slug}`);

  const compactSlot = (s: ListingProject['apple']['screenshots'][number]) => ({
    ...s,
    imageUrl: compactUrl(s.imageUrl),
    ...(Array.isArray(s.decomposedLayers)
      ? {
          decomposedLayers: s.decomposedLayers.slice(0, 12).map((layer) => ({
            ...layer,
            imageUrl: compactUrl(layer.imageUrl),
          })),
        }
      : {}),
  });

  const compactApple = {
    ...project.apple,
    iconUrl: compactUrl(project.apple?.iconUrl),
    headerUrl: compactUrl(project.apple?.headerUrl),
    searchBannerUrl: compactUrl(project.apple?.searchBannerUrl),
    screenshots: Array.isArray(project.apple?.screenshots)
      ? project.apple.screenshots.slice(0, 10).map(compactSlot)
      : [],
  };

  const compactPlay = {
    ...project.googlePlay,
    iconUrl: compactUrl(project.googlePlay?.iconUrl),
    featureGraphicUrl: compactUrl(project.googlePlay?.featureGraphicUrl),
    screenshots: Array.isArray(project.googlePlay?.screenshots)
      ? project.googlePlay.screenshots.slice(0, 8).map(compactSlot)
      : [],
  };

  const compactHarmony = {
    ...project.harmonyOs,
    iconUrl: compactUrl(project.harmonyOs?.iconUrl),
    screenshots: Array.isArray(project.harmonyOs?.screenshots)
      ? project.harmonyOs.screenshots.slice(0, 10).map(compactSlot)
      : [],
  };

  const compactBrandIngredients = project.brandIngredients
    ? {
        enabled: Boolean(project.brandIngredients.enabled),
        appIconUrl: compactUrl(project.brandIngredients.appIconUrl),
        heroStyleRefUrl: compactUrl(project.brandIngredients.heroStyleRefUrl),
        extraRefUrls: Array.isArray(project.brandIngredients.extraRefUrls)
          ? project.brandIngredients.extraRefUrls
              .slice(0, 3)
              .map((u) => compactUrl(u))
              .filter(Boolean)
          : [],
        brandPalette: Array.isArray(project.brandIngredients.brandPalette)
          ? project.brandIngredients.brandPalette.slice(0, 5).map((c) => String(c).slice(0, 32))
          : [],
        ...(project.brandIngredients.styleDirective !== undefined
          ? { styleDirective: String(project.brandIngredients.styleDirective).slice(0, 500) }
          : {}),
      }
    : undefined;

  const compactTranslations = project.translations
    ? Object.fromEntries(
        Object.entries(project.translations)
          .filter(([, bundle]) => bundle && typeof bundle === 'object')
          .map(([localeKey, bundle]) => [
            localeKey,
            {
              ...bundle,
              locale: String(bundle.locale || localeKey).slice(0, 24),
              dir: bundle.dir === 'rtl' ? ('rtl' as const) : ('ltr' as const),
              slots: Array.isArray(bundle.slots) ? bundle.slots.slice(0, 10) : [],
            },
          ])
      )
    : undefined;

  return {
    ...project,
    id: docId,
    ownerId,
    name,
    slug,
    productType,
    visualTrack,
    repoUrl: String(project.repoUrl || '').slice(0, 300),
    selectedTemplateId: String(project.selectedTemplateId || '').slice(0, 80),
    mcpPackageId,
    sellingPoints: Array.isArray(project.sellingPoints) ? project.sellingPoints.slice(0, 20) : [],
    uploadedRawScreenshots: [],
    apple: compactApple,
    googlePlay: compactPlay,
    harmonyOs: compactHarmony,
    ...(compactBrandIngredients ? { brandIngredients: compactBrandIngredients } : {}),
    ...(compactTranslations ? { translations: compactTranslations } : {}),
    updatedAtIso: nowIso,
  };
}

export class ForbiddenStoreError extends Error {
  readonly status = 403;
}

export class D1Store {
  readonly db: DatabaseClient;
  private readonly mcpKeyEncSecret: string;

  constructor(db: DatabaseClient, mcpKeyEncSecret: string) {
    this.db = db;
    this.mcpKeyEncSecret = mcpKeyEncSecret;
  }

  async getUserById(idOrFirebaseUid: string): Promise<UserRecord | null> {
    const clean = String(idOrFirebaseUid || '').trim();
    if (!clean) return null;
    const row = await this.db.queryFirst<RawUserRow>(
      'SELECT * FROM users WHERE id = ?1 OR firebase_uid = ?1 LIMIT 1;',
      [clean]
    );
    return row ? mapUserRow(row) : null;
  }

  async getUserByEmail(email: string): Promise<UserRecord | null> {
    const norm = normalizeEmail(email);
    if (!norm) return null;
    const row = await this.db.queryFirst<RawUserRow>(
      'SELECT * FROM users WHERE email_normalized = ?1 LIMIT 1;',
      [norm]
    );
    return row ? mapUserRow(row) : null;
  }

  async getUserByGoogleSub(googleSub: string): Promise<UserRecord | null> {
    const clean = String(googleSub || '').trim();
    if (!clean) return null;
    const row = await this.db.queryFirst<RawUserRow>(
      'SELECT * FROM users WHERE google_sub = ?1 LIMIT 1;',
      [clean]
    );
    return row ? mapUserRow(row) : null;
  }

  private async createUserWithWelcomeCredits(input: {
    id: string;
    email: string;
    emailNormalized: string;
    displayName?: string;
    photoURL?: string;
    googleSub?: string | null;
    firebaseUid?: string | null;
    passwordHash?: string | null;
  }): Promise<UserRecord> {
    const now = new Date().toISOString();
    const displayName = (input.displayName || input.email.split('@')[0] || 'Maker').slice(0, 120);
    const photoURL = (input.photoURL || '').slice(0, 500);
    const txId = `tx_${crypto.randomUUID()}`;

    try {
      await this.db.batch([
        {
          sql: `INSERT INTO users (
            id, email, email_normalized, email_verified, display_name, photo_url,
            google_sub, firebase_uid, password_hash, default_developer_name, default_support_email,
            default_marketing_url, default_privacy_url,
            granted_cents, balance_cents, spent_cents, created_at, updated_at
          ) VALUES (?1, ?2, ?3, 1, ?4, ?5, ?6, ?7, ?8, ?9, ?10, '', '', ?11, ?11, 0, ?12, ?12);`,
          params: [
            input.id,
            input.email.slice(0, 254),
            input.emailNormalized.slice(0, 254),
            displayName,
            photoURL,
            input.googleSub ?? null,
            input.firebaseUid ?? null,
            input.passwordHash ?? null,
            displayName,
            input.email.slice(0, 254),
            WELCOME_CREDIT_CENTS,
            now,
          ],
        },
        {
          sql: `INSERT INTO credit_transactions (
            id, user_id, mcp_key_id, action, cost_cents, balance_after_cents, created_at
          ) VALUES (?1, ?2, NULL, 'welcome_bonus', ?3, ?4, ?5);`,
          params: [txId, input.id, -WELCOME_CREDIT_CENTS, WELCOME_CREDIT_CENTS, now],
        },
      ]);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (/unique constraint failed/i.test(msg)) {
        const existing =
          (await this.getUserByEmail(input.emailNormalized)) ||
          (input.googleSub ? await this.getUserByGoogleSub(input.googleSub) : null) ||
          (await this.getUserById(input.id));
        if (existing) return existing;
      }
      throw err;
    }

    const created = await this.getUserById(input.id);
    if (!created) {
      throw new Error('Failed to load newly created user.');
    }
    return created;
  }

  async ensureUserPlaceholder(
    ownerId: string,
    ownerEmail = '',
    ownerName = ''
  ): Promise<UserRecord> {
    const existing = await this.getUserById(ownerId);
    if (existing) return existing;

    const cleanEmail = ownerEmail.trim() || `${ownerId}@launchcraft.local`;
    const emailNorm = normalizeEmail(cleanEmail);
    const byEmail = await this.getUserByEmail(emailNorm);
    if (byEmail) return byEmail;

    return this.createUserWithWelcomeCredits({
      id: ownerId,
      email: cleanEmail,
      emailNormalized: emailNorm,
      displayName: ownerName.trim() || cleanEmail.split('@')[0] || 'LaunchCraft Maker',
    });
  }

  async upsertUserFromEmail(email: string, displayName?: string): Promise<UserRecord> {
    const cleanEmail = email.trim().slice(0, 254);
    const emailNorm = normalizeEmail(cleanEmail);
    const existing = await this.getUserByEmail(emailNorm);
    const now = new Date().toISOString();

    if (existing) {
      const nextDisplay = existing.displayName || (displayName || cleanEmail.split('@')[0] || 'Maker').slice(0, 120);
      await this.db.run(
        `UPDATE users SET email_verified = 1, display_name = ?1, updated_at = ?2 WHERE id = ?3;`,
        [nextDisplay, now, existing.id]
      );
      return (await this.getUserById(existing.id)) || existing;
    }

    return this.createUserWithWelcomeCredits({
      id: `usr_${crypto.randomUUID()}`,
      email: cleanEmail,
      emailNormalized: emailNorm,
      displayName: displayName?.trim() || cleanEmail.split('@')[0] || 'Maker',
    });
  }

  async createUserWithPassword(input: {
    email: string;
    passwordHash: string;
    displayName?: string;
  }): Promise<{ ok: true; user: UserRecord } | { ok: false; reason: 'already_registered' }> {
    const cleanEmail = input.email.trim().slice(0, 254);
    const emailNorm = normalizeEmail(cleanEmail);
    const existing = await this.getUserByEmail(emailNorm);
    if (existing) {
      return { ok: false, reason: 'already_registered' };
    }

    const created = await this.createUserWithWelcomeCredits({
      id: `usr_${crypto.randomUUID()}`,
      email: cleanEmail,
      emailNormalized: emailNorm,
      displayName: input.displayName?.trim() || cleanEmail.split('@')[0] || 'Maker',
      passwordHash: input.passwordHash,
    });
    return { ok: true, user: created };
  }

  async updateUserPassword(userId: string, passwordHash: string): Promise<UserRecord | null> {
    const cleanId = String(userId || '').trim();
    if (!cleanId) return null;
    const now = new Date().toISOString();
    const res = await this.db.run(
      `UPDATE users SET password_hash = ?1, updated_at = ?2 WHERE id = ?3;`,
      [passwordHash, now, cleanId]
    );
    if (Number(res.meta.changes || 0) === 0) {
      return null;
    }
    return this.getUserById(cleanId);
  }

  async resetPasswordByEmail(
    email: string,
    passwordHash: string
  ): Promise<{ ok: true; user: UserRecord } | { ok: false; reason: 'not_found' }> {
    const emailNorm = normalizeEmail(email);
    const existing = await this.getUserByEmail(emailNorm);
    if (!existing) {
      return { ok: false, reason: 'not_found' };
    }
    const updated = await this.updateUserPassword(existing.id, passwordHash);
    if (!updated) {
      return { ok: false, reason: 'not_found' };
    }
    return { ok: true, user: updated };
  }

  async upsertUserFromGoogle(input: {
    sub: string;
    email: string;
    displayName?: string;
    photoURL?: string;
  }): Promise<UserRecord> {
    const cleanEmail = input.email.trim().slice(0, 254);
    const emailNorm = normalizeEmail(cleanEmail);
    const now = new Date().toISOString();

    const bySub = await this.getUserByGoogleSub(input.sub);
    const byEmail = bySub ? null : await this.getUserByEmail(emailNorm);
    const existing = bySub || byEmail;

    if (existing) {
      const nextDisplay = existing.displayName || (input.displayName || cleanEmail.split('@')[0] || 'Maker').slice(0, 120);
      const nextPhoto = existing.photoURL || (input.photoURL || '').slice(0, 500);
      const nextSub = existing.googleSub || input.sub;
      await this.db.run(
        `UPDATE users
         SET google_sub = ?1, email_verified = 1, display_name = ?2, photo_url = ?3, updated_at = ?4
         WHERE id = ?5;`,
        [nextSub, nextDisplay, nextPhoto, now, existing.id]
      );
      return (await this.getUserById(existing.id)) || existing;
    }

    return this.createUserWithWelcomeCredits({
      id: `usr_${crypto.randomUUID()}`,
      email: cleanEmail,
      emailNormalized: emailNorm,
      displayName: input.displayName?.trim() || cleanEmail.split('@')[0] || 'Maker',
      photoURL: input.photoURL || '',
      googleSub: input.sub,
    });
  }

  // ---- Email OTP ----

  async checkOtpSendRateLimits(
    emailNormalized: string,
    requestIp: string,
    now = new Date()
  ): Promise<OtpRateLimitResult> {
    const nowMs = now.getTime();
    const oneMinAgo = new Date(nowMs - 60_000).toISOString();
    const oneDayAgo = new Date(nowMs - 24 * 3600_000).toISOString();
    const oneHourAgo = new Date(nowMs - 3600_000).toISOString();

    const recentEmail = await this.db.queryFirst<{ created_at: string }>(
      `SELECT created_at FROM email_otps
       WHERE email_normalized = ?1 AND created_at > ?2
       ORDER BY created_at DESC LIMIT 1;`,
      [emailNormalized, oneMinAgo]
    );
    if (recentEmail) {
      const lastMs = Date.parse(recentEmail.created_at);
      const retryAfterSeconds = Math.max(1, Math.ceil((lastMs + 60_000 - nowMs) / 1000));
      return {
        allowed: false,
        retryAfterSeconds,
        reason: `Please wait ${retryAfterSeconds}s before requesting another verification code.`,
      };
    }

    const dailyCountRow = await this.db.queryFirst<{ cnt: number }>(
      `SELECT COUNT(*) AS cnt FROM email_otps
       WHERE email_normalized = ?1 AND created_at > ?2;`,
      [emailNormalized, oneDayAgo]
    );
    if (Number(dailyCountRow?.cnt || 0) >= 10) {
      return {
        allowed: false,
        retryAfterSeconds: 3600,
        reason: 'Too many verification codes requested for this email today.',
      };
    }

    if (requestIp) {
      const ipCountRow = await this.db.queryFirst<{ cnt: number }>(
        `SELECT COUNT(*) AS cnt FROM email_otps
         WHERE request_ip = ?1 AND created_at > ?2;`,
        [requestIp, oneHourAgo]
      );
      if (Number(ipCountRow?.cnt || 0) >= 20) {
        return {
          allowed: false,
          retryAfterSeconds: 1800,
          reason: 'Too many verification requests from this network. Try again later.',
        };
      }
    }

    return { allowed: true };
  }

  async createEmailOtp(input: {
    emailNormalized: string;
    code: string;
    pepper: string;
    requestIp: string;
    ttlSeconds?: number;
    now?: Date;
  }): Promise<{ id: string; expiresAt: string }> {
    const nowDate = input.now ?? new Date();
    const nowIso = nowDate.toISOString();
    const expiresAt = new Date(nowDate.getTime() + (input.ttlSeconds ?? 600) * 1000).toISOString();
    const id = `otp_${crypto.randomUUID()}`;
    const codeHash = hashOtpCode(input.emailNormalized, input.code, input.pepper);

    await this.db.batch([
      {
        sql: `UPDATE email_otps SET used_at = ?1 WHERE email_normalized = ?2 AND used_at IS NULL;`,
        params: [nowIso, input.emailNormalized],
      },
      {
        sql: `INSERT INTO email_otps (
          id, email_normalized, code_hash, attempts, max_attempts, expires_at, used_at, request_ip, created_at
        ) VALUES (?1, ?2, ?3, 0, 5, ?4, NULL, ?5, ?6);`,
        params: [id, input.emailNormalized, codeHash, expiresAt, input.requestIp, nowIso],
      },
    ]);

    return { id, expiresAt };
  }

  async deleteEmailOtp(id: string): Promise<void> {
    await this.db.run('DELETE FROM email_otps WHERE id = ?1;', [id]);
  }

  async consumeEmailOtp(input: {
    emailNormalized: string;
    code: string;
    pepper: string;
    now?: Date;
  }): Promise<ConsumeOtpResult> {
    const nowIso = (input.now ?? new Date()).toISOString();
    const row = await this.db.queryFirst<EmailOtpRow>(
      `SELECT * FROM email_otps
       WHERE email_normalized = ?1 AND used_at IS NULL
       ORDER BY created_at DESC LIMIT 1;`,
      [input.emailNormalized]
    );
    if (!row) {
      return { ok: false, reason: 'not_found' };
    }
    if (row.expires_at <= nowIso) {
      return { ok: false, reason: 'expired' };
    }
    if (row.attempts >= row.max_attempts) {
      return { ok: false, reason: 'locked', attemptsRemaining: 0 };
    }

    const expectedHash = hashOtpCode(input.emailNormalized, input.code, input.pepper);
    const actualBuf = Buffer.from(row.code_hash, 'hex');
    const expectedBuf = Buffer.from(expectedHash, 'hex');
    const matched =
      actualBuf.length === expectedBuf.length && crypto.timingSafeEqual(actualBuf, expectedBuf);

    if (!matched) {
      const updated = await this.db.run<{ attempts: number; max_attempts: number }>(
        `UPDATE email_otps SET attempts = attempts + 1
         WHERE id = ?1 AND used_at IS NULL
         RETURNING attempts, max_attempts;`,
        [row.id]
      );
      const nextAttempts = Number(updated.results[0]?.attempts ?? row.attempts + 1);
      const maxAttempts = Number(updated.results[0]?.max_attempts ?? row.max_attempts);
      if (nextAttempts >= maxAttempts) {
        return { ok: false, reason: 'locked', attemptsRemaining: 0 };
      }
      return {
        ok: false,
        reason: 'invalid_code',
        attemptsRemaining: Math.max(0, maxAttempts - nextAttempts),
      };
    }

    const consumed = await this.db.run<{ id: string }>(
      `UPDATE email_otps
       SET used_at = ?1
       WHERE id = ?2 AND used_at IS NULL AND expires_at > ?3 AND attempts < max_attempts
       RETURNING id;`,
      [nowIso, row.id, nowIso]
    );
    if (consumed.results.length === 0) {
      return { ok: false, reason: 'already_used' };
    }
    return { ok: true };
  }

  // ---- MCP Keys & Credits ----

  async getRecentTransactions(userId: string, limit = 20): Promise<CreditTransaction[]> {
    const rows = await this.db.queryAll<RawCreditTxRow>(
      `SELECT * FROM credit_transactions
       WHERE user_id = ?1
       ORDER BY created_at DESC LIMIT ?2;`,
      [userId, limit]
    );
    return rows.map((r) => ({
      action: r.action,
      costCents: Number(r.cost_cents),
      balanceAfterCents: Number(r.balance_after_cents),
      timestampIso: r.created_at,
    }));
  }

  private hydrateBillingRecord(
    user: UserRecord,
    keyRow: {
      id: string;
      key_hash: string;
      key_prefix: string;
      key_encrypted: string;
      call_count: number;
      last_used_at: string | null;
      revoked: number;
      created_at: string;
    } | null,
    recentTransactions: CreditTransaction[]
  ): D1BillingRecord {
    const rawKey = keyRow ? decryptMcpKey(keyRow.key_encrypted, this.mcpKeyEncSecret) : '';
    return {
      mcpKeyId: keyRow?.id ?? null,
      userId: user.id,
      key: rawKey,
      keyHash: keyRow?.key_hash ?? '',
      keyPrefix: keyRow?.key_prefix ?? '',
      ownerId: user.id,
      ownerEmail: user.email,
      ownerName: user.displayName,
      createdAtIso: keyRow?.created_at ?? user.createdAt,
      lastUsedAtIso: keyRow?.last_used_at ?? undefined,
      callCount: Number(keyRow?.call_count ?? 0),
      grantedCents: user.grantedCents,
      balanceCents: user.balanceCents,
      spentCents: user.spentCents,
      recentTransactions,
      revoked: Boolean(keyRow?.revoked),
    };
  }

  async getActiveMcpKeyByOwner(ownerId: string): Promise<D1BillingRecord | null> {
    const user = await this.getUserById(ownerId);
    if (!user) return null;
    const keyRow = await this.db.queryFirst<{
      id: string;
      key_hash: string;
      key_prefix: string;
      key_encrypted: string;
      call_count: number;
      last_used_at: string | null;
      revoked: number;
      created_at: string;
    }>(
      `SELECT * FROM mcp_keys
       WHERE user_id = ?1 AND revoked = 0
       ORDER BY created_at DESC LIMIT 1;`,
      [user.id]
    );
    if (!keyRow) return null;
    const recentTransactions = await this.getRecentTransactions(user.id, 20);
    return this.hydrateBillingRecord(user, keyRow, recentTransactions);
  }

  async getUserBillingSnapshot(ownerId: string): Promise<{
    user: UserRecord;
    activeKey: D1BillingRecord | null;
    recentTransactions: CreditTransaction[];
  } | null> {
    const user = await this.getUserById(ownerId);
    if (!user) return null;
    const recentTransactions = await this.getRecentTransactions(user.id, 20);
    const keyRow = await this.db.queryFirst<{
      id: string;
      key_hash: string;
      key_prefix: string;
      key_encrypted: string;
      call_count: number;
      last_used_at: string | null;
      revoked: number;
      created_at: string;
    }>(
      `SELECT * FROM mcp_keys
       WHERE user_id = ?1 AND revoked = 0
       ORDER BY created_at DESC LIMIT 1;`,
      [user.id]
    );
    return {
      user,
      activeKey: keyRow ? this.hydrateBillingRecord(user, keyRow, recentTransactions) : null,
      recentTransactions,
    };
  }

  async getBillingRecordForAccount(
    ownerId: string,
    ownerEmail = '',
    ownerName = ''
  ): Promise<D1BillingRecord> {
    const user = await this.ensureUserPlaceholder(ownerId, ownerEmail, ownerName);
    const existingKey = await this.getActiveMcpKeyByOwner(user.id);
    if (existingKey) return existingKey;
    const recentTransactions = await this.getRecentTransactions(user.id, 20);
    return this.hydrateBillingRecord(user, null, recentTransactions);
  }

  async issueOrGetMcpKey(
    ownerId: string,
    ownerEmail = '',
    ownerName = ''
  ): Promise<D1BillingRecord> {
    const user = await this.ensureUserPlaceholder(ownerId, ownerEmail, ownerName);
    const existing = await this.getActiveMcpKeyByOwner(user.id);
    if (existing) return existing;
    return this.rotateMcpKey(user.id, ownerEmail || user.email, ownerName || user.displayName);
  }

  async rotateMcpKey(
    ownerId: string,
    ownerEmail = '',
    ownerName = ''
  ): Promise<D1BillingRecord> {
    const user = await this.ensureUserPlaceholder(ownerId, ownerEmail, ownerName);
    const rawKey = generateMcpKey();
    const keyHash = hashMcpKey(rawKey);
    const keyPrefix = rawKey.slice(0, 12);
    const keyEncrypted = encryptMcpKey(rawKey, this.mcpKeyEncSecret);
    const keyId = `key_${crypto.randomUUID()}`;
    const now = new Date().toISOString();

    await this.db.batch([
      {
        sql: `UPDATE mcp_keys SET revoked = 1 WHERE user_id = ?1 AND revoked = 0;`,
        params: [user.id],
      },
      {
        sql: `INSERT INTO mcp_keys (
          id, user_id, key_hash, key_prefix, key_encrypted, call_count, last_used_at, revoked, created_at
        ) VALUES (?1, ?2, ?3, ?4, ?5, 0, NULL, 0, ?6);`,
        params: [keyId, user.id, keyHash, keyPrefix, keyEncrypted, now],
      },
    ]);

    const recentTransactions = await this.getRecentTransactions(user.id, 20);
    return {
      mcpKeyId: keyId,
      userId: user.id,
      key: rawKey,
      keyHash,
      keyPrefix,
      ownerId: user.id,
      ownerEmail: user.email,
      ownerName: user.displayName,
      createdAtIso: now,
      callCount: 0,
      grantedCents: user.grantedCents,
      balanceCents: user.balanceCents,
      spentCents: user.spentCents,
      recentTransactions,
      revoked: false,
    };
  }

  async verifyAndTouchMcpKey(rawKey: string): Promise<D1BillingRecord | null> {
    const clean = String(rawKey || '').trim();
    if (!clean) return null;
    const keyHash = hashMcpKey(clean);
    const row = await this.db.queryFirst<RawMcpKeyJoinedRow>(
      `SELECT k.*, u.email, u.display_name, u.granted_cents, u.balance_cents, u.spent_cents
       FROM mcp_keys k
       JOIN users u ON u.id = k.user_id
       WHERE k.key_hash = ?1 AND k.revoked = 0
       LIMIT 1;`,
      [keyHash]
    );
    if (!row) return null;

    const now = new Date().toISOString();
    await this.db.run(
      `UPDATE mcp_keys SET call_count = call_count + 1, last_used_at = ?1 WHERE id = ?2;`,
      [now, row.id]
    );

    const recentTransactions = await this.getRecentTransactions(row.user_id, 20);
    return {
      mcpKeyId: row.id,
      userId: row.user_id,
      key: clean,
      keyHash: row.key_hash,
      keyPrefix: row.key_prefix,
      ownerId: row.user_id,
      ownerEmail: row.email,
      ownerName: row.display_name,
      createdAtIso: row.created_at,
      lastUsedAtIso: now,
      callCount: Number(row.call_count) + 1,
      grantedCents: Number(row.granted_cents),
      balanceCents: Number(row.balance_cents),
      spentCents: Number(row.spent_cents),
      recentTransactions,
      revoked: false,
    };
  }

  private creemWalletActive(): boolean {
    // Opt-in: only move the balance to Creem once the pack products carry "AI generation credits".
    // Until then purchases would not credit the wallet, so the local ledger keeps serving top-ups.
    return getActiveBillingProvider() === 'creem' && process.env.CREEM_CUSTOMER_CREDITS === '1';
  }

  /** Placeholder identities (no real email) cannot own a Creem customer; they stay on the local ledger. */
  private canUseCreemWallet(user: UserRecord): boolean {
    const email = String(user.email || '').trim();
    return Boolean(email) && !email.endsWith('@launchcraft.local');
  }

  /** Get-or-create the moderated `generation` wallet; the local balance is seeded once on creation. */
  private async resolveCreemWallet(user: UserRecord): Promise<{ customerId: string; accountId: string }> {
    const wallet = await ensureGenerationWallet({
      userId: user.id,
      email: user.email,
      name: user.displayName || undefined,
      seedBalanceCents: user.balanceCents,
      customerId: user.creemCustomerId,
      accountId: user.creemCreditAccountId,
    });
    if (wallet.customerId !== user.creemCustomerId || wallet.accountId !== user.creemCreditAccountId) {
      await this.db.run(
        `UPDATE users SET creem_customer_id = ?1, creem_credit_account_id = ?2, updated_at = ?3 WHERE id = ?4;`,
        [wallet.customerId, wallet.accountId, new Date().toISOString(), user.id]
      );
    }
    return wallet;
  }

  /** Make the local balance a mirror of Creem's authoritative balance and append a ledger row. */
  private async mirrorCreemWallet(input: {
    userId: string;
    balanceCents: number;
    spentDelta: number;
    grantedDelta?: number;
    mcpKeyId?: string | null;
    action: string;
    signedCents: number;
  }): Promise<{ balanceCents: number; spentCents: number; grantedCents: number }> {
    const now = new Date().toISOString();
    const results = await this.db.batch<{
      balance_cents: number;
      spent_cents: number;
      granted_cents: number;
    }>([
      {
        sql: `UPDATE users
              SET balance_cents = ?1,
                  spent_cents = CASE WHEN spent_cents + ?2 >= 0 THEN spent_cents + ?2 ELSE 0 END,
                  granted_cents = granted_cents + ?3,
                  updated_at = ?4
              WHERE id = ?5
              RETURNING balance_cents, spent_cents, granted_cents;`,
        params: [Math.max(0, input.balanceCents), input.spentDelta, Math.max(0, input.grantedDelta ?? 0), now, input.userId],
      },
      {
        sql: `INSERT INTO credit_transactions (
                id, user_id, mcp_key_id, action, cost_cents, balance_after_cents, created_at
              )
              SELECT ?1, id, ?2, ?3, ?4, balance_cents, ?5 FROM users WHERE id = ?6;`,
        params: [`tx_${crypto.randomUUID()}`, input.mcpKeyId ?? null, input.action, input.signedCents, now, input.userId],
      },
    ]);
    const row = results[0]?.results[0];
    return row
      ? {
          balanceCents: Number(row.balance_cents),
          spentCents: Number(row.spent_cents),
          grantedCents: Number(row.granted_cents),
        }
      : { balanceCents: input.balanceCents, spentCents: input.spentDelta, grantedCents: input.grantedDelta ?? 0 };
  }

  private async chargeViaCreemWallet(
    user: UserRecord,
    cost: number,
    action: string,
    mcpKeyId: string | null | undefined,
    moderationId: string | undefined
  ): Promise<ChargeCreditsResult> {
    const wallet = await this.resolveCreemWallet(user);
    // Creem refuses a debit on the `generation` wallet without a moderation result ID — that is the compliance gate.
    if (!moderationId) {
      throw new Error(`Creem generation wallet debit requires a moderationId (action: ${action}).`);
    }
    const debit = await debitGenerationWallet({
      accountId: wallet.accountId,
      amountCents: cost,
      reference: `lc:${action}`,
      idempotencyKey: `lc_${crypto.randomUUID()}`,
      moderationId,
    });
    if (!debit.ok) {
      if (debit.insufficientBalance) {
        return {
          ok: false,
          insufficientBalance: true,
          balanceCents: debit.balanceCents ?? user.balanceCents,
          spentCents: user.spentCents,
        };
      }
      throw new Error(
        `Creem generation wallet debit failed: ${debit.errorCode || 'unknown'} ${debit.errorMessage || ''}`.trim()
      );
    }
    // The user has paid: never throw past this point. Mirror Creem's balance, or local arithmetic if the read failed.
    const mirrored = await this.mirrorCreemWallet({
      userId: user.id,
      balanceCents: debit.balanceCents ?? Math.max(0, user.balanceCents - cost),
      spentDelta: cost,
      mcpKeyId,
      action,
      signedCents: cost,
    });
    return {
      ok: true,
      balanceCents: mirrored.balanceCents,
      spentCents: mirrored.spentCents,
      providerTxnId: debit.transactionId,
    };
  }

  async chargeCredits(input: {
    userId: string;
    mcpKeyId?: string | null;
    action: string;
    costCents: number;
    moderationId?: string;
  }): Promise<ChargeCreditsResult> {
    const cost = Math.max(0, Math.round(input.costCents));
    const user = await this.getUserById(input.userId);
    if (!user) {
      return { ok: false, userNotFound: true, balanceCents: 0, spentCents: 0 };
    }
    if (cost <= 0) {
      return { ok: true, balanceCents: user.balanceCents, spentCents: user.spentCents };
    }
    if (this.creemWalletActive() && this.canUseCreemWallet(user)) {
      return this.chargeViaCreemWallet(user, cost, input.action, input.mcpKeyId, input.moderationId);
    }

    const now = new Date().toISOString();
    const txId = `tx_${crypto.randomUUID()}`;

    try {
      const results = await this.db.batch<{ balance_cents: number; spent_cents: number }>([
        {
          sql: `UPDATE users
                SET balance_cents = balance_cents - ?1,
                    spent_cents = spent_cents + ?1,
                    updated_at = ?2
                WHERE id = ?3
                RETURNING balance_cents, spent_cents;`,
          params: [cost, now, user.id],
        },
        {
          sql: `INSERT INTO credit_transactions (
                  id, user_id, mcp_key_id, action, cost_cents, balance_after_cents, created_at
                )
                SELECT ?1, id, ?2, ?3, ?4, balance_cents, ?5
                FROM users
                WHERE id = ?6;`,
          params: [txId, input.mcpKeyId ?? null, input.action, cost, now, user.id],
        },
      ]);

      const first = results[0];
      if (!first || first.results.length === 0) {
        return { ok: false, userNotFound: true, balanceCents: 0, spentCents: 0 };
      }

      const row = first.results[0];
      return {
        ok: true,
        balanceCents: Number(row.balance_cents),
        spentCents: Number(row.spent_cents),
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (/check constraint failed/i.test(msg)) {
        const latest = await this.getUserById(user.id);
        return {
          ok: false,
          insufficientBalance: true,
          balanceCents: latest?.balanceCents ?? user.balanceCents,
          spentCents: latest?.spentCents ?? user.spentCents,
        };
      }
      throw err;
    }
  }

  async refundCredits(input: {
    userId: string;
    mcpKeyId?: string | null;
    action: string;
    refundCents: number;
    providerTxnId?: string;
  }): Promise<ChargeCreditsResult> {
    const refund = Math.max(0, Math.round(input.refundCents));
    const user = await this.getUserById(input.userId);
    if (!user) {
      return { ok: false, userNotFound: true, balanceCents: 0, spentCents: 0 };
    }
    if (refund <= 0) {
      return { ok: true, balanceCents: user.balanceCents, spentCents: user.spentCents };
    }
    if (input.providerTxnId && this.creemWalletActive() && this.canUseCreemWallet(user)) {
      const wallet = await this.resolveCreemWallet(user);
      const reversed = await reverseGenerationWallet({
        accountId: wallet.accountId,
        transactionId: input.providerTxnId,
      });
      if (!reversed.ok) {
        // Never mirror a refund Creem did not make; these ids allow a manual reversal.
        console.error(
          `[creem-credits] reverse failed: account=${wallet.accountId} txn=${input.providerTxnId} user=${user.id}`
        );
        return { ok: false, balanceCents: user.balanceCents, spentCents: user.spentCents };
      }
      const mirrored = await this.mirrorCreemWallet({
        userId: user.id,
        balanceCents: reversed.balanceCents ?? user.balanceCents + refund,
        spentDelta: -refund,
        mcpKeyId: input.mcpKeyId ?? null,
        action: `refund:${input.action}`,
        signedCents: -refund,
      });
      return { ok: true, balanceCents: mirrored.balanceCents, spentCents: mirrored.spentCents };
    }

    const now = new Date().toISOString();
    const txId = `tx_${crypto.randomUUID()}`;
    const results = await this.db.batch<{ balance_cents: number; spent_cents: number }>([
      {
        sql: `UPDATE users
              SET balance_cents = balance_cents + ?1,
                  spent_cents = CASE WHEN spent_cents >= ?1 THEN spent_cents - ?1 ELSE 0 END,
                  updated_at = ?2
              WHERE id = ?3
              RETURNING balance_cents, spent_cents;`,
        params: [refund, now, user.id],
      },
      {
        sql: `INSERT INTO credit_transactions (
                id, user_id, mcp_key_id, action, cost_cents, balance_after_cents, created_at
              )
              SELECT ?1, id, ?2, ?3, ?4, balance_cents, ?5
              FROM users
              WHERE id = ?6;`,
        params: [txId, input.mcpKeyId ?? null, `refund:${input.action}`, -refund, now, user.id],
      },
    ]);

    const first = results[0];
    if (!first || first.results.length === 0) {
      return { ok: false, userNotFound: true, balanceCents: 0, spentCents: 0 };
    }
    const row = first.results[0];
    return {
      ok: true,
      balanceCents: Number(row.balance_cents),
      spentCents: Number(row.spent_cents),
    };
  }

  /**
   * Creem credits the `generation` wallet itself on payment, so purchases are never applied locally.
   * This only re-syncs the local mirror with Creem's balance (checkout.completed / credits.granted webhooks).
   */
  async refreshCreemWalletMirror(
    user: UserRecord,
    meta: { idempotencyKey?: string; skuId?: string; action?: string } = {}
  ): Promise<TopUpCreditsResult> {
    const current = {
      ok: true as const,
      duplicate: false,
      userId: user.id,
      balanceCents: user.balanceCents,
      grantedCents: user.grantedCents,
    };
    if (!this.canUseCreemWallet(user)) return current;

    let duplicate = false;
    const key = meta.idempotencyKey?.trim();
    if (key) {
      try {
        await this.db.run(
          `INSERT INTO processed_topups (idempotency_key, user_id, provider, sku_id, add_cents, created_at)
           VALUES (?1, ?2, 'creem', ?3, 0, ?4);`,
          [key, user.id, meta.skuId || 'credits', new Date().toISOString()]
        );
      } catch {
        duplicate = true; // already processed; re-syncing below is still safe and self-heals
      }
    }

    const wallet = await this.resolveCreemWallet(user);
    const creemBalance = await getGenerationWalletBalance({ accountId: wallet.accountId });
    if (creemBalance === user.balanceCents) return { ...current, duplicate };
    const grantedDelta = Math.max(0, creemBalance - user.balanceCents);
    const mirrored = await this.mirrorCreemWallet({
      userId: user.id,
      balanceCents: creemBalance,
      spentDelta: 0,
      grantedDelta,
      action: meta.action || 'creem:credits.granted',
      signedCents: -grantedDelta,
    });
    return { ok: true, duplicate, userId: user.id, balanceCents: mirrored.balanceCents, grantedCents: mirrored.grantedCents };
  }

  /** Provision the Creem wallet before checkout so purchased credits land in this user's `generation` wallet. */
  async ensureCreemWalletForOwner(
    ownerId: string,
    ownerEmail?: string,
    ownerName?: string
  ): Promise<string | undefined> {
    if (!this.creemWalletActive()) return undefined;
    const user = await this.ensureUserPlaceholder(ownerId, ownerEmail, ownerName);
    if (!this.canUseCreemWallet(user)) return undefined;
    const wallet = await this.resolveCreemWallet(user);
    return wallet.customerId;
  }

  async topUpCredits(input: {
    ownerId: string;
    ownerEmail?: string;
    ownerName?: string;
    addCents: number;
    provider: string;
    skuId: string;
    reason?: string;
    idempotencyKey?: string;
  }): Promise<TopUpCreditsResult> {
    const addCents = Math.max(0, Math.round(input.addCents));
    const user = await this.ensureUserPlaceholder(
      input.ownerId,
      input.ownerEmail || '',
      input.ownerName || ''
    );

    if (input.provider === 'creem' && this.creemWalletActive()) {
      return this.refreshCreemWalletMirror(user, {
        idempotencyKey: input.idempotencyKey,
        skuId: input.skuId,
        action: input.reason || `creem:${input.skuId}`,
      });
    }

    if (addCents <= 0) {
      return {
        ok: true,
        duplicate: false,
        userId: user.id,
        balanceCents: user.balanceCents,
        grantedCents: user.grantedCents,
      };
    }

    const now = new Date().toISOString();
    const idempotencyKey =
      input.idempotencyKey?.trim() || `topup_${crypto.randomUUID()}`;
    const txId = `tx_${crypto.randomUUID()}`;
    const action = input.reason || `${input.provider}:${input.skuId}`;

    try {
      const results = await this.db.batch<{ balance_cents: number; granted_cents: number }>([
        {
          sql: `INSERT INTO processed_topups (
                  idempotency_key, user_id, provider, sku_id, add_cents, created_at
                ) VALUES (?1, ?2, ?3, ?4, ?5, ?6);`,
          params: [idempotencyKey, user.id, input.provider, input.skuId, addCents, now],
        },
        {
          sql: `UPDATE users
                SET granted_cents = granted_cents + ?1,
                    balance_cents = balance_cents + ?1,
                    updated_at = ?2
                WHERE id = ?3
                RETURNING balance_cents, granted_cents;`,
          params: [addCents, now, user.id],
        },
        {
          sql: `INSERT INTO credit_transactions (
                  id, user_id, mcp_key_id, action, cost_cents, balance_after_cents, created_at
                )
                SELECT ?1, id, NULL, ?2, ?3, balance_cents, ?4
                FROM users
                WHERE id = ?5;`,
          params: [txId, action, -addCents, now, user.id],
        },
      ]);

      const updated = results[1]?.results[0];
      return {
        ok: true,
        duplicate: false,
        userId: user.id,
        balanceCents: Number(updated?.balance_cents ?? user.balanceCents + addCents),
        grantedCents: Number(updated?.granted_cents ?? user.grantedCents + addCents),
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (/unique constraint failed/i.test(msg)) {
        const latest = (await this.getUserById(user.id)) || user;
        return {
          ok: true,
          duplicate: true,
          userId: latest.id,
          balanceCents: latest.balanceCents,
          grantedCents: latest.grantedCents,
        };
      }
      throw err;
    }
  }

  // ---- Projects & Templates & Published MCP ----

  async listProjectsByOwner(ownerId: string, limit = 50): Promise<ListingProject[]> {
    const rows = await this.db.queryAll<RawProjectRow>(
      `SELECT * FROM projects WHERE owner_id = ?1 ORDER BY updated_at DESC LIMIT ?2;`,
      [ownerId, Math.min(100, Math.max(1, limit))]
    );
    const projects: ListingProject[] = [];
    for (const row of rows) {
      try {
        const parsed = JSON.parse(row.data_json) as ListingProject;
        projects.push({
          ...parsed,
          id: row.id,
          ownerId: row.owner_id,
          name: row.name,
          slug: row.slug,
          productType: row.product_type,
          visualTrack: row.visual_track,
          repoUrl: row.repo_url,
          selectedTemplateId: row.selected_template_id,
          mcpPackageId: row.mcp_package_id,
          updatedAtIso: row.updated_at,
        });
      } catch {
        // Ignore malformed JSON rows
      }
    }
    return projects;
  }

  async upsertProject(
    project: ListingProject,
    ownerId: string,
    options?: { setPublishedMcp?: boolean }
  ): Promise<{ id: string; mcpPackageId: string; updatedAtIso: string }> {
    const nowIso = new Date().toISOString();
    const sanitized = sanitizeProjectForStorage(project, ownerId, nowIso);

    const existingById = await this.db.queryFirst<RawProjectRow>(
      `SELECT * FROM projects WHERE id = ?1 LIMIT 1;`,
      [sanitized.id]
    );
    if (existingById && existingById.owner_id !== ownerId) {
      throw new ForbiddenStoreError('This account cannot modify another user project.');
    }

    // Prevent mcp_package_id collision against a different project
    const existingByPkg = await this.db.queryFirst<{ id: string; owner_id: string }>(
      `SELECT id, owner_id FROM projects WHERE mcp_package_id = ?1 LIMIT 1;`,
      [sanitized.mcpPackageId]
    );
    if (existingByPkg && existingByPkg.id !== sanitized.id) {
      sanitized.mcpPackageId = `pkg-${crypto.randomUUID()}`;
    }

    const dataJson = JSON.stringify(sanitized);

    if (existingById) {
      const nextPublished = options?.setPublishedMcp
        ? 1
        : Number(existingById.is_published_mcp || 0);
      await this.db.run(
        `UPDATE projects
         SET name = ?1,
             slug = ?2,
             product_type = ?3,
             visual_track = ?4,
             repo_url = ?5,
             selected_template_id = ?6,
             mcp_package_id = ?7,
             data_json = ?8,
             is_published_mcp = ?9,
             updated_at = ?10
         WHERE id = ?11 AND owner_id = ?12;`,
        [
          sanitized.name,
          sanitized.slug,
          sanitized.productType,
          sanitized.visualTrack,
          sanitized.repoUrl,
          sanitized.selectedTemplateId,
          sanitized.mcpPackageId,
          dataJson,
          nextPublished,
          nowIso,
          sanitized.id,
          ownerId,
        ]
      );
    } else {
      await this.db.run(
        `INSERT INTO projects (
          id, owner_id, name, slug, product_type, visual_track, repo_url,
          selected_template_id, mcp_package_id, data_json, is_published_mcp, created_at, updated_at
        ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?12);`,
        [
          sanitized.id,
          ownerId,
          sanitized.name,
          sanitized.slug,
          sanitized.productType,
          sanitized.visualTrack,
          sanitized.repoUrl,
          sanitized.selectedTemplateId,
          sanitized.mcpPackageId,
          dataJson,
          options?.setPublishedMcp ? 1 : 0,
          nowIso,
        ]
      );
    }

    return {
      id: sanitized.id,
      mcpPackageId: sanitized.mcpPackageId,
      updatedAtIso: nowIso,
    };
  }

  async deleteProject(projectId: string, ownerId: string): Promise<boolean> {
    const docId = sanitizeId(projectId);
    const res = await this.db.run<{ id: string }>(
      `DELETE FROM projects WHERE id = ?1 AND owner_id = ?2 RETURNING id;`,
      [docId, ownerId]
    );
    return res.results.length > 0;
  }

  async publishMcpProject(
    project: ListingProject,
    ownerId: string
  ): Promise<{ packageId: string; project: ListingProject; publishedAt: string }> {
    const requestedPkg = project.mcpPackageId ? sanitizeId(project.mcpPackageId) : '';
    let packageId = `pkg-${crypto.randomUUID()}`;
    if (requestedPkg) {
      const existing = await this.db.queryFirst<{ id: string; owner_id: string }>(
        `SELECT id, owner_id FROM projects WHERE mcp_package_id = ?1 LIMIT 1;`,
        [requestedPkg]
      );
      if (!existing || existing.owner_id === ownerId) {
        packageId = requestedPkg;
      }
    }

    const candidate: ListingProject = {
      ...project,
      ownerId,
      mcpPackageId: packageId,
    };
    const saved = await this.upsertProject(candidate, ownerId, { setPublishedMcp: true });
    return {
      packageId: saved.mcpPackageId,
      project: {
        ...sanitizeProjectForStorage(candidate, ownerId, saved.updatedAtIso),
        id: saved.id,
        mcpPackageId: saved.mcpPackageId,
      },
      publishedAt: saved.updatedAtIso,
    };
  }

  async getPublishedMcpProject(packageId: string): Promise<ListingProject | null> {
    const clean = String(packageId || '').trim();
    if (!clean) return null;
    const row = await this.db.queryFirst<RawProjectRow>(
      `SELECT * FROM projects WHERE mcp_package_id = ?1 AND is_published_mcp = 1 LIMIT 1;`,
      [clean]
    );
    if (!row) return null;
    try {
      const parsed = JSON.parse(row.data_json) as ListingProject;
      return {
        ...parsed,
        id: row.id,
        ownerId: row.owner_id,
        mcpPackageId: row.mcp_package_id,
        updatedAtIso: row.updated_at,
      };
    } catch {
      return null;
    }
  }

  async listTemplatesByOwner(ownerId: string, limit = 50): Promise<StoreTemplate[]> {
    const rows = await this.db.queryAll<RawTemplateRow>(
      `SELECT * FROM templates WHERE owner_id = ?1 ORDER BY updated_at DESC LIMIT ?2;`,
      [ownerId, Math.min(100, Math.max(1, limit))]
    );
    return rows.map((r) => {
      let palette: string[] = ['#0B0F19', '#2563EB'];
      try {
        const parsed = JSON.parse(r.palette_json);
        if (Array.isArray(parsed) && parsed.length > 0) {
          palette = parsed.map(String);
        }
      } catch {
        // default palette
      }
      return {
        id: r.id,
        name: r.name,
        sourceAppName: r.source_app_name || '自定义吸图模板',
        category: '我的吸图模板',
        track: r.track,
        palette,
        typographyStyle: r.typography_style,
        layoutNotes: r.layout_notes,
        promptRecipe: r.prompt_recipe,
        previewUrl: r.preview_url || '',
        isCustom: true,
      };
    });
  }

  async upsertTemplate(template: StoreTemplate, ownerId: string): Promise<{ id: string }> {
    const docId = sanitizeId(template.id);
    const existing = await this.db.queryFirst<{ owner_id: string }>(
      `SELECT owner_id FROM templates WHERE id = ?1 LIMIT 1;`,
      [docId]
    );
    if (existing && existing.owner_id !== ownerId) {
      throw new ForbiddenStoreError('This account cannot modify another user template.');
    }

    const nowIso = new Date().toISOString();
    const name = String(template.name || '').trim().slice(0, 80) || 'Extracted Template';
    const sourceAppName = String(template.sourceAppName || '').slice(0, 80);
    const track = template.track === 'app_editorial' ? 'app_editorial' : 'game_popout';
    const palette = (
      Array.isArray(template.palette) && template.palette.length > 0
        ? template.palette
        : ['#0B0F19', '#2563EB']
    )
      .slice(0, 6)
      .map((c) => String(c).slice(0, 32));
    const typographyStyle = String(template.typographyStyle || '').slice(0, 200);
    const layoutNotes = String(template.layoutNotes || '').slice(0, 600);
    const promptRecipe = String(template.promptRecipe || '').slice(0, 1200);
    const previewUrl = compactUrl(template.previewUrl);

    if (existing) {
      await this.db.run(
        `UPDATE templates
         SET name = ?1,
             source_app_name = ?2,
             track = ?3,
             palette_json = ?4,
             typography_style = ?5,
             layout_notes = ?6,
             prompt_recipe = ?7,
             preview_url = ?8,
             updated_at = ?9
         WHERE id = ?10 AND owner_id = ?11;`,
        [
          name,
          sourceAppName,
          track,
          JSON.stringify(palette),
          typographyStyle,
          layoutNotes,
          promptRecipe,
          previewUrl,
          nowIso,
          docId,
          ownerId,
        ]
      );
    } else {
      await this.db.run(
        `INSERT INTO templates (
          id, owner_id, name, source_app_name, track, palette_json,
          typography_style, layout_notes, prompt_recipe, preview_url, created_at, updated_at
        ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?11);`,
        [
          docId,
          ownerId,
          name,
          sourceAppName,
          track,
          JSON.stringify(palette),
          typographyStyle,
          layoutNotes,
          promptRecipe,
          previewUrl,
          nowIso,
        ]
      );
    }

    return { id: docId };
  }

  async deleteTemplate(templateId: string, ownerId: string): Promise<boolean> {
    const docId = sanitizeId(templateId);
    const res = await this.db.run<{ id: string }>(
      `DELETE FROM templates WHERE id = ?1 AND owner_id = ?2 RETURNING id;`,
      [docId, ownerId]
    );
    return res.results.length > 0;
  }
}

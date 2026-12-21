import {
  COMPARE_DIAGNOSE_CREDITS,
  IMAGE_PRICES,
  LAYER_DECOMPOSE_PRICES,
  PROMO_1080P_CENTS,
  PROMO_720P_CENTS,
  TRANSLATE_BATCH_TIERS,
  WELCOME_CREDITS,
  getLayerDecomposeCostCredits,
  getPreviewVideoCostCredits,
  getTranslateBatchCostCredits,
} from './renderPrice';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

export {
  getLayerDecomposeCostCredits,
  getPreviewVideoCostCredits,
  getTranslateBatchCostCredits,
};

export const WELCOME_CREDIT_CENTS = WELCOME_CREDITS; // 75 free credits gifted to every new user (5 x 2K renders)

export const CREDIT_COSTS_CENTS = {
  compare_diagnose: COMPARE_DIAGNOSE_CREDITS, // 3 credits per Gemini multimodal comparison
  remake_visual: IMAGE_PRICES['2K'], // 15 credits default Nano Banana 3 image render / edit (2K)
  remake_visual_1k: IMAGE_PRICES['1K'], // 10 credits per 1K Nano Banana 3 render
  remake_visual_2k: IMAGE_PRICES['2K'], // 15 credits per 2K Nano Banana 3 render
  remake_visual_4k: IMAGE_PRICES['4K'], // 35 credits per 4K Nano Banana 3 render / upscale
  remake_visual_8k: IMAGE_PRICES['8K'], // 100 credits per 8K Nano Banana 3 render / upscale
  layer_decompose: LAYER_DECOMPOSE_PRICES.layers['1K'], // 45 credits default 1K 4-layer RGBA decomposition (scales by mode & size)
  layer_decompose_cutout: LAYER_DECOMPOSE_PRICES.cutout['1K'], // 15 credits default 1K single transparent cutout
  preview_video_720p: PROMO_720P_CENTS, // 120 credits default 6s 720p Omni 1.2 Flash clip (20 credits/sec)
  preview_video_1080p: PROMO_1080P_CENTS, // 180 credits default 6s 1080p Omni 1.2 Flash clip (30 credits/sec)
  translate_batch_30: TRANSLATE_BATCH_TIERS.upTo30, // 15 credits for 6..30 locale batch translation
  translate_batch_85: TRANSLATE_BATCH_TIERS.upTo85, // 40 credits for 31..85 locale batch translation
  free_tool: 0,
} as const;

export function getRemakeVisualCostCents(imageSize?: string): number {
  switch ((imageSize || '').trim().toUpperCase()) {
    case '1K':
      return CREDIT_COSTS_CENTS.remake_visual_1k;
    case '2K':
      return CREDIT_COSTS_CENTS.remake_visual_2k;
    case '4K':
      return CREDIT_COSTS_CENTS.remake_visual_4k;
    case '8K':
      return CREDIT_COSTS_CENTS.remake_visual_8k;
    default:
      return CREDIT_COSTS_CENTS.remake_visual;
  }
}

export interface CreditTransaction {
  action: string;
  costCents: number;
  balanceAfterCents: number;
  timestampIso: string;
}

export interface McpKeyRecord {
  key: string;
  keyHash: string;
  keyPrefix: string;
  ownerId: string;
  ownerEmail: string;
  ownerName: string;
  createdAtIso: string;
  lastUsedAtIso?: string;
  callCount: number;
  /** Welcome + top-up total granted credits in USD cents (default 100 = $1.00) */
  grantedCents: number;
  /** Remaining available credits in USD cents */
  balanceCents: number;
  /** Cumulative spent credits in USD cents */
  spentCents: number;
  recentTransactions: CreditTransaction[];
  processedTopUpIds?: string[];
  revoked?: boolean;
}

export function formatUsdFromCents(cents: number): string {
  return `$${(Math.max(0, cents) / 100).toFixed(2)}`;
}

export function formatCreditsFromCents(cents: number, locale: 'en' | 'zh' = 'en'): string {
  const n = Math.max(0, Math.round(cents)).toLocaleString('en-US');
  return locale === 'zh' ? `${n} 积分` : `${n} credits`;
}

export function hashMcpKey(rawKey: string): string {
  return crypto.createHash('sha256').update(rawKey.trim()).digest('hex');
}

export function generateMcpKey(): string {
  return `lc_live_${crypto.randomBytes(24).toString('hex')}`;
}

export function maskMcpKey(rawKey: string): string {
  const clean = rawKey.trim();
  if (clean.length <= 16) return `${clean.slice(0, 6)}••••`;
  return `${clean.slice(0, 12)}••••${clean.slice(-4)}`;
}

export function extractBearerOrHeaderKey(
  headers: {
    authorization?: string;
    'x-launchcraft-key'?: string;
    'x-api-key'?: string;
  },
  queryApiKey?: string
): string | null {
  const auth = String(headers.authorization || '').trim();
  if (/^Bearer\s+/i.test(auth)) {
    const token = auth.replace(/^Bearer\s+/i, '').trim();
    if (token) return token;
  }
  const xKey = String(headers['x-launchcraft-key'] || headers['x-api-key'] || '').trim();
  if (xKey) return xKey;
  const qKey = String(queryApiKey || '').trim();
  if (qKey) return qKey;
  return null;
}

function hydrateCreditFields(rec: Partial<McpKeyRecord>): McpKeyRecord {
  const grantedCents =
    typeof rec.grantedCents === 'number' ? rec.grantedCents : WELCOME_CREDIT_CENTS;
  const spentCents = typeof rec.spentCents === 'number' ? rec.spentCents : 0;
  const balanceCents =
    typeof rec.balanceCents === 'number'
      ? rec.balanceCents
      : Math.max(0, grantedCents - spentCents);
  return {
    key: rec.key || '',
    keyHash: rec.keyHash || '',
    keyPrefix: rec.keyPrefix || '',
    ownerId: rec.ownerId || '',
    ownerEmail: rec.ownerEmail || '',
    ownerName: rec.ownerName || '',
    createdAtIso: rec.createdAtIso || new Date().toISOString(),
    lastUsedAtIso: rec.lastUsedAtIso,
    callCount: typeof rec.callCount === 'number' ? rec.callCount : 0,
    grantedCents,
    balanceCents,
    spentCents,
    recentTransactions: Array.isArray(rec.recentTransactions) ? rec.recentTransactions : [],
    revoked: Boolean(rec.revoked),
  };
}

export class McpKeyStore {
  private readonly filePath: string;
  private records: McpKeyRecord[] = [];

  constructor(filePath: string) {
    this.filePath = path.resolve(filePath);
    this.load();
  }

  private load() {
    try {
      if (fs.existsSync(this.filePath)) {
        const parsed = JSON.parse(fs.readFileSync(this.filePath, 'utf-8')) as Partial<McpKeyRecord>[];
        if (Array.isArray(parsed)) {
          this.records = parsed.map(hydrateCreditFields);
        }
      }
    } catch {
      this.records = [];
    }
  }

  private persist() {
    try {
      fs.writeFileSync(this.filePath, JSON.stringify(this.records, null, 2), 'utf-8');
    } catch {
      // ignore disk write errors in read-only environments
    }
  }

  getActiveByOwner(ownerId: string): McpKeyRecord | null {
    return this.records.find((r) => r.ownerId === ownerId && !r.revoked) || null;
  }

  issueOrGet(ownerId: string, ownerEmail = '', ownerName = ''): McpKeyRecord {
    const existing = this.getActiveByOwner(ownerId);
    if (existing) return existing;
    return this.rotate(ownerId, ownerEmail, ownerName);
  }

  rotate(ownerId: string, ownerEmail = '', ownerName = ''): McpKeyRecord {
    // Carry over existing credit balance so rotating a key NEVER resets or duplicates the $1.00 welcome gift!
    let carryGranted = WELCOME_CREDIT_CENTS;
    let carryBalance = WELCOME_CREDIT_CENTS;
    let carrySpent = 0;
    let carryTx: CreditTransaction[] = [
      {
        action: 'welcome_bonus',
        costCents: -WELCOME_CREDIT_CENTS,
        balanceAfterCents: WELCOME_CREDIT_CENTS,
        timestampIso: new Date().toISOString(),
      },
    ];

    const previous = this.records
      .filter((r) => r.ownerId === ownerId)
      .slice(-1)[0];
    if (previous) {
      carryGranted = previous.grantedCents;
      carryBalance = previous.balanceCents;
      carrySpent = previous.spentCents;
      carryTx = previous.recentTransactions;
    }

    for (const r of this.records) {
      if (r.ownerId === ownerId && !r.revoked) {
        r.revoked = true;
      }
    }

    const rawKey = generateMcpKey();
    const next: McpKeyRecord = {
      key: rawKey,
      keyHash: hashMcpKey(rawKey),
      keyPrefix: rawKey.slice(0, 12),
      ownerId,
      ownerEmail,
      ownerName,
      createdAtIso: new Date().toISOString(),
      callCount: 0,
      grantedCents: carryGranted,
      balanceCents: carryBalance,
      spentCents: carrySpent,
      recentTransactions: carryTx,
      revoked: false,
    };
    this.records.push(next);
    this.persist();
    return next;
  }

  verifyAndTouch(rawKey: string): McpKeyRecord | null {
    const h = hashMcpKey(rawKey);
    const found = this.records.find((r) => r.keyHash === h && !r.revoked);
    if (!found) return null;
    found.callCount += 1;
    found.lastUsedAtIso = new Date().toISOString();
    this.persist();
    return found;
  }

  hasSufficientCredits(record: McpKeyRecord, costCents: number): boolean {
    if (costCents <= 0) return true;
    return record.balanceCents >= costCents;
  }

  chargeCredits(
    record: McpKeyRecord,
    action: string,
    costCents: number
  ): { ok: boolean; balanceCents: number; spentCents: number } {
    if (costCents <= 0) {
      return { ok: true, balanceCents: record.balanceCents, spentCents: record.spentCents };
    }
    if (record.balanceCents < costCents) {
      return { ok: false, balanceCents: record.balanceCents, spentCents: record.spentCents };
    }
    record.balanceCents -= costCents;
    record.spentCents += costCents;
    record.recentTransactions = [
      {
        action,
        costCents,
        balanceAfterCents: record.balanceCents,
        timestampIso: new Date().toISOString(),
      },
      ...record.recentTransactions,
    ].slice(0, 20);
    this.persist();
    return { ok: true, balanceCents: record.balanceCents, spentCents: record.spentCents };
  }

  /**
   * Idempotently credits an owner's active MCP key (e.g. from Creem / Lemon Squeezy webhook).
   * If the user does not have an active key yet, auto-issues one first so paid credits are never lost.
   */
  topUpCredits(input: {
    ownerId: string;
    ownerEmail?: string;
    ownerName?: string;
    addCents: number;
    reason: string;
    idempotencyKey?: string;
  }): {
    ok: boolean;
    duplicate?: boolean;
    record: McpKeyRecord;
    balanceCents: number;
    grantedCents: number;
  } {
    const addCents = Math.max(0, Math.round(input.addCents));
    const record = this.issueOrGet(
      input.ownerId,
      input.ownerEmail || `${input.ownerId}@launchcraft.local`,
      input.ownerName || 'LaunchCraft Maker'
    );
    const dedup = input.idempotencyKey?.trim();
    if (dedup) {
      const seen = record.processedTopUpIds || [];
      if (seen.includes(dedup)) {
        return {
          ok: true,
          duplicate: true,
          record,
          balanceCents: record.balanceCents,
          grantedCents: record.grantedCents,
        };
      }
      record.processedTopUpIds = [dedup, ...seen].slice(0, 100);
    }
    if (addCents > 0) {
      record.grantedCents += addCents;
      record.balanceCents += addCents;
      record.recentTransactions = [
        {
          action: input.reason || 'credit_topup',
          costCents: -addCents,
          balanceAfterCents: record.balanceCents,
          timestampIso: new Date().toISOString(),
        },
        ...record.recentTransactions,
      ].slice(0, 20);
      this.persist();
    }
    return {
      ok: true,
      duplicate: false,
      record,
      balanceCents: record.balanceCents,
      grantedCents: record.grantedCents,
    };
  }
}

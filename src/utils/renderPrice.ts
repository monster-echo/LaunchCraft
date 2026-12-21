// Shared pricing and credit helpers for client & server.
// Credits are decoupled from USD cents in UX so tiered credit packs stay intuitive.
export const USD_TO_CREDITS = 100;
export const WELCOME_CREDITS = 75; // 5 x 2K renders = 1 full store launch
export const COMPARE_DIAGNOSE_CREDITS = 3;
export const PROMO_2K_CENTS = 15;
export const VIDEO_PER_SEC_CREDITS = { '720p': 20, '1080p': 30 } as const;
export const PROMO_720P_CENTS = VIDEO_PER_SEC_CREDITS['720p'] * 6; // 120 credits (6s default)
export const PROMO_1080P_CENTS = VIDEO_PER_SEC_CREDITS['1080p'] * 6; // 180 credits (6s default)
export const IMAGE_PRICES = { '1K': 10, '2K': PROMO_2K_CENTS, '4K': 35, '8K': 100 } as const;

export const LAYER_DECOMPOSE_PRICES = {
  cutout: { '1K': 15, '2K': 22, '4K': 45 },
  layers: { '1K': 45, '2K': 65, '4K': 140 },
} as const;

export const TRANSLATE_BATCH_FREE_MAX_LOCALES = 5;
export const TRANSLATE_BATCH_TIERS = {
  upTo30: 15,
  upTo85: 40,
} as const;

export function getLayerDecomposeCostCredits(
  mode?: string,
  imageSize?: string
): number {
  const normalizedMode = mode === 'cutout' ? 'cutout' : 'layers';
  const size = (imageSize || '').trim().toUpperCase();
  const table = LAYER_DECOMPOSE_PRICES[normalizedMode];
  if (size === '4K') return table['4K'];
  if (size === '2K') return table['2K'];
  return table['1K'];
}

export function getPreviewVideoCostCredits(
  resolution?: string,
  durationSec?: number
): number {
  const res = resolution === '720p' ? '720p' : '1080p';
  const rawDuration = Number(durationSec);
  const clampedDuration = Math.min(
    10,
    Math.max(3, Math.round(Number.isFinite(rawDuration) && rawDuration > 0 ? rawDuration : 6))
  );
  return VIDEO_PER_SEC_CREDITS[res] * clampedDuration;
}

export function getTranslateBatchCostCredits(localeCount: number): number {
  const count = Math.max(0, Math.round(Number.isFinite(localeCount) ? localeCount : 0));
  if (count <= TRANSLATE_BATCH_FREE_MAX_LOCALES) return 0;
  if (count <= 30) return TRANSLATE_BATCH_TIERS.upTo30;
  return TRANSLATE_BATCH_TIERS.upTo85;
}

export function formatCredits(credits: number, zh = false): string {
  const value = Math.max(0, Math.round(Number.isFinite(credits) ? credits : 0));
  const formatted = value.toLocaleString('en-US');
  return zh ? `${formatted} 积分` : `${formatted} credits`;
}

export function parseCreditsFromValue(value?: string | number | null): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return Math.max(0, Math.round(value));
  }
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  const usdMatch = trimmed.match(/^\$([0-9]+(?:\.[0-9]+)?)$/);
  if (usdMatch) {
    return Math.max(0, Math.round(Number(usdMatch[1]) * USD_TO_CREDITS));
  }
  const intMatch = trimmed.replace(/,/g, '').match(/^([0-9]+)/);
  if (intMatch) {
    return Math.max(0, Math.round(Number(intMatch[1])));
  }
  return null;
}

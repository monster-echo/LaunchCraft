// Shared with the server's remake_visual_2k ledger entry.
// 1 USD = 100 credits (1 cent = 1 credit / 积分).
export const USD_TO_CREDITS = 100;
export const PROMO_2K_CENTS = 9;
export const PROMO_720P_CENTS = 55;
export const IMAGE_PRICES = { '1K': 6, '2K': PROMO_2K_CENTS, '4K': 18, '8K': 45 } as const;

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

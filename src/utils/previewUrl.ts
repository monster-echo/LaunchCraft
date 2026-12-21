const WIDTH_BUCKETS = [120, 240, 360, 540, 720, 960, 1280] as const;

export function quantizePreviewWidth(width: number): number {
  if (!Number.isFinite(width) || width <= 0) return 0;
  for (const bucket of WIDTH_BUCKETS) {
    if (width <= bucket) return bucket;
  }
  return WIDTH_BUCKETS[WIDTH_BUCKETS.length - 1];
}

/**
 * Rewrite `/generated/<image>` URLs to an on-the-fly WebP thumbnail/preview variant
 * (`?w=<bucket>&fm=webp`) for fast UI rendering while leaving the canonical full-res
 * URL untouched in project state and ZIP export.
 */
export function toPreviewImageUrl(rawUrl: string, targetWidth: number): string {
  if (!rawUrl || targetWidth <= 0) return rawUrl;
  const trimmed = rawUrl.trim();
  if (!trimmed.startsWith('/generated/')) return rawUrl;
  if (trimmed.includes('?')) return rawUrl;
  if (!/^\/generated\/[a-zA-Z0-9_-]+\.(png|jpe?g|webp)$/i.test(trimmed)) {
    return rawUrl;
  }
  const bucket = quantizePreviewWidth(targetWidth);
  if (!bucket) return rawUrl;
  return `${trimmed}?w=${bucket}&fm=webp`;
}

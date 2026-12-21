import { useEffect, useState } from 'react';
import { Image as ImageIcon } from 'lucide-react';
import { toPreviewImageUrl } from '../utils/previewUrl';

interface SafeImageProps {
  src: string;
  alt: string;
  className?: string;
  fallbackLabel?: string;
  fallback?: React.ReactNode;
  /** Target thumbnail width for cached App Store / Play CDN proxy or /generated/* WebP preview (0 = original full-res) */
  cacheWidth?: number;
}

function toCachedStoreProxyUrl(rawUrl: string, cacheWidth: number): string {
  // Local sample thumbnails are display-only. Keep original URLs in the project and PNG renderer.
  if (cacheWidth && cacheWidth <= 600 && /^\/demo\/screwout\/(icon|feature_graphic|slot_0[1-5]|slot_01_remake)\.(png|jpg)$/.test(rawUrl)) {
    return rawUrl.replace('/screwout/', '/screwout/thumb/').replace(/\.(png|jpg)$/, '.webp');
  }
  // Serve fast quantized WebP thumbnails/previews for /generated/* assets while keeping original URLs in export
  if (rawUrl && rawUrl.startsWith('/generated/') && cacheWidth > 0) {
    return toPreviewImageUrl(rawUrl, cacheWidth);
  }
  if (!rawUrl || !/^https:\/\//i.test(rawUrl)) return rawUrl;
  try {
    const host = new URL(rawUrl).hostname.toLowerCase();
    const isTrustedStoreCdn =
      host.endsWith('.mzstatic.com') ||
      host === 'mzstatic.com' ||
      host === 'play-lh.googleusercontent.com';
    if (!isTrustedStoreCdn) return rawUrl;
    const widthParam = cacheWidth >= 64 ? `&w=${Math.round(cacheWidth)}` : '';
    return `/api/media/cache?url=${encodeURIComponent(rawUrl)}${widthParam}`;
  } catch {
    return rawUrl;
  }
}

export function SafeImage({
  src,
  alt,
  className = '',
  fallbackLabel,fallback,
  cacheWidth = 540,
}: SafeImageProps) {
  const proxied = toCachedStoreProxyUrl(src, cacheWidth);
  const [activeSrc, setActiveSrc] = useState(proxied);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setActiveSrc(toCachedStoreProxyUrl(src, cacheWidth));
    setFailed(false);
  }, [src, cacheWidth]);

  if ((!src||failed) && fallback) return <>{fallback}</>;
  if (!src && className.includes('w-full') && className.includes('h-full')) {
    return <span role="img" aria-label={alt} className="flex w-full h-full items-center justify-center text-[var(--lc-studio-muted)]"><ImageIcon size={21}/></span>;
  }
  if (!src || failed) {
    return (
      <div
        role="img"
        aria-label={alt}
        className={`flex flex-col items-center justify-center bg-[var(--lc-studio-surface-2)] border border-[var(--lc-studio-border)] text-[var(--lc-studio-muted)] p-4 text-center ${className}`}
      >
        <ImageIcon
          className="w-6 h-6 text-[var(--lc-studio-muted)] opacity-70 mb-1.5"
          aria-hidden="true"
        />
        <span className="text-xs font-medium text-[var(--lc-studio-muted)] line-clamp-2">
          {fallbackLabel || alt}
        </span>
      </div>
    );
  }

  return (
    <img
      src={activeSrc}
      alt={alt}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => {
        // Fallback once to direct CDN URL if proxy fails
        if (activeSrc !== src) {
          setActiveSrc(src);
        } else {
          setFailed(true);
        }
      }}
      className={className}
    />
  );
}

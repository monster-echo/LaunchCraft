import { useEffect, useState } from 'react';
import { Image as ImageIcon } from 'lucide-react';

interface SafeImageProps {
  src: string;
  alt: string;
  className?: string;
  fallbackLabel?: string;
}

export function SafeImage({
  src,
  alt,
  className = '',
  fallbackLabel,
}: SafeImageProps) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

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
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}

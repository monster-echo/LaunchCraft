export function getDefaultCanvasFill(): string {
  if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    const token = getComputedStyle(document.documentElement).getPropertyValue('--lc-dark-bg').trim();
    if (token) return token;
  }
  return '#0E0E10';
}

export async function renderOpaquePngBlob(
  imageUrl: string,
  targetW: number,
  targetH: number,
  bgFill?: string
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('Canvas unavailable'));
        return;
      }
      ctx.fillStyle = bgFill || getDefaultCanvasFill();
      ctx.fillRect(0, 0, targetW, targetH);

      const scale = Math.max(targetW / img.width, targetH / img.height);
      const drawW = img.width * scale;
      const drawH = img.height * scale;
      ctx.drawImage(img, (targetW - drawW) / 2, (targetH - drawH) / 2, drawW, drawH);

      canvas.toBlob((blob) => {
        if (!blob) {
          reject(new Error('Export failed'));
          return;
        }
        resolve(blob);
      }, 'image/png');
    };
    img.onerror = () => reject(new Error('Image load failed'));
    img.src = imageUrl;
  });
}


// Server-only. Keep the exported canvas as the coordinate system, including its center crop.
import sharp from 'sharp';
import type { NormalizedRegionBox } from '../types/storeListing';
import { pixelBox } from './regionSelection';

const options = { limitInputPixels: 24_000_000 };
export async function prepareMaskedEdit(source: Buffer, box: NormalizedRegionBox) {
  const original = await sharp(source, options)
    .autoOrient()
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const { width, height } = original.info;
  const short = Math.min(width, height),
    long = Math.max(width, height);
  if (long / short > 4) throw new Error('Unsupported canvas ratio');
  const scale = Math.min(2048 / long, Math.max(1, 512 / short));
  const w = Math.round(width * scale),
    h = Math.round(height * scale);
  const raw = { width, height, channels: 4 as const };
  const base = await sharp(original.data, { raw }).resize(w, h, { fit: 'fill' }).png().toBuffer();
  const rect = pixelBox(box, w, h);
  const pixels = Buffer.alloc(w * h);
  for (let y = rect.top; y < rect.top + rect.height; y++) {
    const start = y * w + rect.left;
    pixels.fill(255, start, start + rect.width);
  }
  const mask = await sharp(pixels, { raw: { width: w, height: h, channels: 1 } })
    .png()
    .toBuffer();
  return {
    base,
    mask,
    async finish(output: Buffer) {
      // Never let model changes or resizing artifacts leak past the user's selection.
      const patch = pixelBox(box, width, height);
      const image = sharp(output, options);
      const meta = await image.metadata();
      if (!meta.width || !meta.height || Math.abs(meta.width / meta.height / (w / h) - 1) > 0.02)
        throw new Error('Edited image does not match the original aspect ratio.');
      const edited = await image.resize(width, height, { fit: 'fill' }).ensureAlpha().raw().toBuffer();
      const merged = Buffer.from(original.data);
      for (let y = patch.top; y < patch.top + patch.height; y++) {
        const start = (y * width + patch.left) * 4;
        edited.copy(merged, start, start, start + patch.width * 4);
      }
      return sharp(merged, { raw }).png().toBuffer();
    },
  };
}

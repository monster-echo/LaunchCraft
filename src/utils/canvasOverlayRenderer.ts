import { frameStyles, frameStyleKeys } from './frameStyles';
import type {
  DerivedSizePreset,
  DeviceBezelKind,
  NormalizedRegionBox,
  OverlayFontFamily,
  PlatformId,
  ScreenshotSlot,
  SlotOverlayConfig,
  VisualTrack,
} from '../types/storeListing';
import { computeDerivedLayoutMetrics } from './multiSizeDerivation';

export interface PixelRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface OverlayBezelGeometry {
  kind: DeviceBezelKind;
  outerRect: PixelRect;
  screenRect: PixelRect;
  outerRadius: number;
  screenRadius: number;
  bezelThickness: number;
  dynamicIslandRect: (PixelRect & { r: number }) | null;
  cameraDot: { cx: number; cy: number; r: number } | null;
}

export interface OverlayGeometry {
  canvasWidth: number;
  canvasHeight: number;
  headlinePx: number;
  sublinePx: number;
  lineHeightHeadline: number;
  lineHeightSubline: number;
  textAlign: 'left' | 'center' | 'right';
  paddingX: number;
  textBlockRect: PixelRect;
  scrimRect: PixelRect & { direction: 'to_bottom' | 'to_top' | 'band' };
  bezel: OverlayBezelGeometry;
}

export interface RenderCompositeSlotOptions {
  imageUrl: string;
  width: number;
  height: number;
  headline?: string;
  subline?: string;
  overlay?: SlotOverlayConfig;
  dir?: 'ltr' | 'rtl';
  bgFill?: string;
  fontScaleMultiplier?: number;
}

export interface RenderDerivedSizeOptions {
  imageUrl: string;
  targetPreset: DerivedSizePreset;
  headline?: string;
  subline?: string;
  overlay?: SlotOverlayConfig;
  dir?: 'ltr' | 'rtl';
  bgFill?: string;
}

export function getDefaultSlotOverlay(
  platform: PlatformId,
  _visualTrack?: VisualTrack
): SlotOverlayConfig {
  // Google Play and HarmonyOS must NEVER default to an iPhone Dynamic Island bezel.
  // Keeping enabled=false & deviceBezel='none' preserves clean raw/remade exports until
  // the creator explicitly enables deterministic typography or device framing.
  const deviceBezel: DeviceBezelKind = platform === 'apple' ? 'none' : 'none';
  return {
    enabled: false,
    position: 'top',
    fontFamily: 'display',
    fontWeight: 800,
    headlineSizeScale: 1,
    textAlign: 'center',
    textColor: '#FFFFFF',
    scrimOpacity: 0.65,
    deviceBezel,
  };
}

export function resolveOverlayForSlot(
  slot: Pick<ScreenshotSlot, 'overlay'> | undefined | null,
  platform: PlatformId,
  visualTrack?: VisualTrack
): SlotOverlayConfig {
  const defaults = getDefaultSlotOverlay(platform, visualTrack);
  const raw = slot?.overlay;
  if (!raw) return defaults;

  const scale =
    typeof raw.headlineSizeScale === 'number' && Number.isFinite(raw.headlineSizeScale)
      ? Math.min(1.5, Math.max(0.75, raw.headlineSizeScale))
      : defaults.headlineSizeScale;
  const scrim =
    typeof raw.scrimOpacity === 'number' && Number.isFinite(raw.scrimOpacity)
      ? Math.min(0.95, Math.max(0, raw.scrimOpacity))
      : defaults.scrimOpacity;

  return {
    enabled: typeof raw.enabled === 'boolean' ? raw.enabled : defaults.enabled,
    position: raw.position || defaults.position,
    fontFamily: raw.fontFamily || defaults.fontFamily,
    fontWeight: raw.fontWeight || defaults.fontWeight,
    headlineSizeScale: scale,
    textAlign: raw.textAlign || defaults.textAlign,
    textColor: raw.textColor || defaults.textColor,
    scrimOpacity: scrim,
    deviceBezel: raw.deviceBezel || defaults.deviceBezel,
    ...(raw.frameStyle && frameStyleKeys.includes(raw.frameStyle) ? { frameStyle: raw.frameStyle } : {}),
  };
}

function safePositiveDim(value: number): number {
  return Number.isFinite(value) && value > 0 ? Math.max(1, Math.round(value)) : 1;
}

export function computeOverlayGeometry(
  width: number,
  height: number,
  overlay: SlotOverlayConfig,
  dir: 'ltr' | 'rtl' = 'ltr',
  fontScaleMultiplier = 1,
  sourceAspect?: number,
  reservedHeight?: number
): OverlayGeometry {
  const canvasWidth = safePositiveDim(width);
  const canvasHeight = safePositiveDim(height);
  const rawScale =
    typeof overlay.headlineSizeScale === 'number' && Number.isFinite(overlay.headlineSizeScale)
      ? overlay.headlineSizeScale
      : 1;
  const rawMult =
    typeof fontScaleMultiplier === 'number' &&
    Number.isFinite(fontScaleMultiplier) &&
    fontScaleMultiplier > 0
      ? fontScaleMultiplier
      : 1;
  const scale = Math.min(1.5, Math.max(0.75, rawScale)) * Math.max(0.5, rawMult);

  const baseHeadlinePx = Math.round(Math.min(canvasWidth * 0.068, canvasHeight * 0.042) * scale);
  const headlinePx = Math.max(18, baseHeadlinePx);
  const sublinePx = Math.max(13, Math.round(headlinePx * 0.56));
  const lineHeightHeadline = Math.round(headlinePx * 1.18);
  const lineHeightSubline = Math.round(sublinePx * 1.32);

  const paddingX = Math.min(Math.floor(canvasWidth / 4), Math.round(canvasWidth * 0.075));
  const textWidth = Math.max(1, canvasWidth - paddingX * 2);
  const rawBlockHeight = Math.max(1, Math.round(lineHeightHeadline * 2.3 + lineHeightSubline * 2.2));
  const blockHeight = Math.min(canvasHeight, rawBlockHeight);

  let textY = Math.min(canvasHeight - 1, Math.round(canvasHeight * 0.055));
  const defaultScrimH = Math.min(canvasHeight, Math.max(1, Math.round(canvasHeight * 0.34)));
  let scrimRect: OverlayGeometry['scrimRect'] = {
    x: 0,
    y: 0,
    w: canvasWidth,
    h: defaultScrimH,
    direction: 'to_bottom',
  };

  if (overlay.position === 'bottom') {
    const bottomMargin = Math.round(canvasHeight * 0.055);
    textY = Math.max(0, Math.min(canvasHeight - 1, canvasHeight - blockHeight - bottomMargin));
    const scrimH = Math.min(canvasHeight, Math.max(1, Math.round(canvasHeight * 0.36)));
    scrimRect = {
      x: 0,
      y: Math.max(0, canvasHeight - scrimH),
      w: canvasWidth,
      h: scrimH,
      direction: 'to_top',
    };
  } else if (overlay.position === 'center') {
    textY = Math.max(0, Math.round((canvasHeight - blockHeight) / 2));
    const scrimH = Math.min(canvasHeight, Math.max(1, Math.round(blockHeight + canvasHeight * 0.14)));
    scrimRect = {
      x: 0,
      y: Math.max(0, Math.round((canvasHeight - scrimH) / 2)),
      w: canvasWidth,
      h: scrimH,
      direction: 'band',
    };
  }

  const clampedBlockHeight = Math.max(1, Math.min(canvasHeight - textY, blockHeight));

  const textAlign: 'left' | 'center' | 'right' =
    overlay.textAlign === 'center' ? 'center' : dir === 'rtl' ? 'right' : 'left';

  // Device bezel geometry
  let bezel: OverlayBezelGeometry = {
    kind: 'none',
    outerRect: { x: 0, y: 0, w: canvasWidth, h: canvasHeight },
    screenRect: { x: 0, y: 0, w: canvasWidth, h: canvasHeight },
    outerRadius: 0,
    screenRadius: 0,
    bezelThickness: 0,
    dynamicIslandRect: null,
    cameraDot: null,
  };

  if (overlay.deviceBezel !== 'none') {
    const marginX = Math.min(
      Math.floor(canvasWidth / 4),
      overlay.deviceBezel === 'ipad_13' ? Math.round(canvasWidth * 0.06) : Math.round(canvasWidth * 0.08)
    );
    const topReserve = Math.min(
      Math.floor(canvasHeight * 0.45),
      overlay.enabled && overlay.position === 'top'
        ? (reservedHeight ?? Math.round(canvasHeight * 0.19))
        : Math.round(canvasHeight * 0.06)
    );
    const bottomReserve = Math.min(
      Math.floor(canvasHeight * 0.45),
      overlay.enabled && overlay.position === 'bottom'
        ? (reservedHeight ?? Math.round(canvasHeight * 0.19))
        : Math.round(canvasHeight * 0.06)
    );

    const maxW = Math.max(1, canvasWidth - marginX * 2);
    const maxH = Math.max(1, canvasHeight - topReserve - bottomReserve);
    // Fit the device to the source, avoiding cropped status bars or side strips.
    const aspect =
      sourceAspect && Number.isFinite(sourceAspect) && sourceAspect > 0 ? sourceAspect : null;
    let outerW = aspect ? Math.max(1, Math.min(maxW, Math.round(maxH * aspect))) : maxW;
    let outerH = maxH;

    const maxThickness = Math.floor(
      Math.min(outerW, aspect ? Math.min(maxH, outerW / aspect) : maxH) / 3
    );
    const rawThickness =
      overlay.deviceBezel === 'ipad_13'
        ? Math.max(outerW >= 60 ? 8 : 0, Math.round(outerW * 0.034))
        : overlay.deviceBezel === 'android_modern'
          ? Math.max(outerW >= 60 ? 5 : 0, Math.round(outerW * 0.022))
          : Math.max(outerW >= 60 ? 6 : 0, Math.round(outerW * 0.028));
    const bezelThickness = Math.max(0, Math.min(maxThickness, rawThickness));

    if (aspect) {
      const trim = 2 * bezelThickness;
      outerW = Math.min(maxW, Math.max(1, Math.round((maxH - trim) * aspect)) + trim);
      outerH = Math.min(maxH, Math.max(1, Math.round((outerW - trim) / aspect)) + trim);
    }
    const outerRect: PixelRect = {
      x: marginX + Math.round((maxW - outerW) / 2),
      y: topReserve + Math.round((maxH - outerH) / 2),
      w: outerW,
      h: outerH,
    };
    const outerRadius =
      overlay.deviceBezel === 'ipad_13'
        ? Math.round(outerW * 0.055)
        : overlay.deviceBezel === 'android_modern'
          ? Math.round(outerW * 0.08)
          : Math.round(outerW * 0.115);

    const screenRect: PixelRect = {
      x: outerRect.x + bezelThickness,
      y: outerRect.y + bezelThickness,
      w: Math.max(1, outerRect.w - bezelThickness * 2),
      h: Math.max(1, outerRect.h - bezelThickness * 2),
    };
    const screenRadius = Math.max(0, outerRadius - bezelThickness);

    const dynamicIslandRect =
      overlay.deviceBezel === 'iphone_16_pro'
        ? (() => {
            const diW = Math.min(screenRect.w, Math.max(1, Math.round(screenRect.w * 0.28)));
            const diH = Math.min(
              screenRect.h,
              Math.max(1, Math.round(Math.max(screenRect.h >= 60 ? 10 : 1, screenRect.h * 0.022)))
            );
            const diX = Math.max(screenRect.x, Math.round(screenRect.x + screenRect.w / 2 - diW / 2));
            const diY = Math.min(
              screenRect.y + screenRect.h - diH,
              Math.round(screenRect.y + Math.max(screenRect.h >= 60 ? 8 : 0, bezelThickness * 0.75))
            );
            return {
              x: diX,
              y: diY,
              w: diW,
              h: diH,
              r: Math.max(0, Math.round(diH / 2)),
            };
          })()
        : null;

    const cameraDot =
      overlay.deviceBezel === 'android_modern'
        ? {
            cx: Math.round(screenRect.x + screenRect.w / 2),
            cy: Math.min(
              screenRect.y + screenRect.h - 1,
              Math.round(screenRect.y + Math.max(screenRect.h >= 60 ? 10 : 0, screenRect.h * 0.022))
            ),
            r: Math.max(1, Math.round(Math.max(screenRect.w >= 60 ? 4 : 1, screenRect.w * 0.016))),
          }
        : null;

    bezel = {
      kind: overlay.deviceBezel,
      outerRect,
      screenRect,
      outerRadius,
      screenRadius,
      bezelThickness,
      dynamicIslandRect,
      cameraDot,
    };
  }

  return {
    canvasWidth,
    canvasHeight,
    headlinePx,
    sublinePx,
    lineHeightHeadline,
    lineHeightSubline,
    textAlign,
    paddingX,
    textBlockRect: {
      x: paddingX,
      y: textY,
      w: textWidth,
      h: clampedBlockHeight,
    },
    scrimRect,
    bezel,
  };
}

function safeFinitePercent(val: unknown): number {
  const num = typeof val === 'number' ? val : Number(val);
  return Number.isFinite(num) ? num : 0;
}

function clampBox(box: NormalizedRegionBox): NormalizedRegionBox {
  const x = Math.min(100, Math.max(0, safeFinitePercent(box.x)));
  const y = Math.min(100, Math.max(0, safeFinitePercent(box.y)));
  const w = Math.min(100 - x, Math.max(0, safeFinitePercent(box.w)));
  const h = Math.min(100 - y, Math.max(0, safeFinitePercent(box.h)));
  return { x, y, w, h };
}

export function computeMaskRectPixels(
  width: number,
  height: number,
  box: NormalizedRegionBox
): PixelRect {
  const safeW = safePositiveDim(width);
  const safeH = safePositiveDim(height);
  const c = clampBox(box);
  if (c.w <= 0 || c.h <= 0) {
    return { x: 0, y: 0, w: 0, h: 0 };
  }
  const x = Math.min(safeW - 1, Math.max(0, Math.round((c.x / 100) * safeW)));
  const y = Math.min(safeH - 1, Math.max(0, Math.round((c.y / 100) * safeH)));
  const w = Math.min(safeW - x, Math.max(1, Math.round((c.w / 100) * safeW)));
  const h = Math.min(safeH - y, Math.max(1, Math.round((c.h / 100) * safeH)));
  return { x, y, w, h };
}

function boxesOverlap(a: NormalizedRegionBox, b: NormalizedRegionBox): boolean {
  return a.x <= b.x + b.w && a.x + a.w >= b.x && a.y <= b.y + b.h && a.y + a.h >= b.y;
}

/**
 * Normalizes and merges overlapping normalized mask boxes while keeping
 * disjoint regions (such as distant fromBox + toBox moves) distinct so
 * pixels between them stay preserved (#000000).
 */
export function mergeMaskBoxes(boxes: NormalizedRegionBox[]): NormalizedRegionBox[] {
  const normalized = boxes.map(clampBox).filter((b) => b.w > 0 && b.h > 0);
  const merged: NormalizedRegionBox[] = [];

  for (const box of normalized) {
    let current = { ...box };
    let changed = true;
    while (changed) {
      changed = false;
      for (let i = 0; i < merged.length; i++) {
        const existing = merged[i];
        if (boxesOverlap(current, existing)) {
          const minX = Math.min(current.x, existing.x);
          const minY = Math.min(current.y, existing.y);
          const maxX = Math.max(current.x + current.w, existing.x + existing.w);
          const maxY = Math.max(current.y + current.h, existing.y + existing.h);
          current = {
            x: minX,
            y: minY,
            w: maxX - minX,
            h: maxY - minY,
          };
          merged.splice(i, 1);
          changed = true;
          break;
        }
      }
    }
    merged.push(current);
  }

  return merged;
}

export function computeBoundingMaskBox(boxes: NormalizedRegionBox[]): NormalizedRegionBox | null {
  const valid = boxes.map(clampBox).filter((b) => b.w > 0 && b.h > 0);
  if (valid.length === 0) return null;
  const minX = Math.min(...valid.map((b) => b.x));
  const minY = Math.min(...valid.map((b) => b.y));
  const maxX = Math.max(...valid.map((b) => b.x + b.w));
  const maxY = Math.max(...valid.map((b) => b.y + b.h));
  return {
    x: minX,
    y: minY,
    w: maxX - minX,
    h: maxY - minY,
  };
}

/**
 * Pure Node-testable RGBA pixel buffer generator for hard-mask verification.
 * Pixels inside any box are #FFFFFF (255,255,255,255); outside are #000000 (0,0,0,255).
 */
export function renderMaskRgbaBuffer(
  width: number,
  height: number,
  boxes: NormalizedRegionBox[]
): Uint8ClampedArray {
  const safeW = safePositiveDim(width);
  const safeH = safePositiveDim(height);
  const buf = new Uint8ClampedArray(safeW * safeH * 4);
  for (let i = 0; i < safeW * safeH; i++) {
    buf[i * 4 + 3] = 255;
  }

  const rects = mergeMaskBoxes(boxes).map((box) => computeMaskRectPixels(safeW, safeH, box));
  for (const rect of rects) {
    if (rect.w <= 0 || rect.h <= 0) continue;
    for (let py = rect.y; py < rect.y + rect.h; py++) {
      for (let px = rect.x; px < rect.x + rect.w; px++) {
        const idx = (py * safeW + px) * 4;
        buf[idx] = 255;
        buf[idx + 1] = 255;
        buf[idx + 2] = 255;
        buf[idx + 3] = 255;
      }
    }
  }
  return buf;
}

/**
 * Probes an image's natural (W, H) without setting crossOrigin='anonymous',
 * avoiding CORS failures on remote store CDN URLs since no pixels are read.
 */
export function probeImageNaturalDimensions(
  imageUrl: string,
  fallbackWidth = 1080,
  fallbackHeight = 1920
): Promise<{ width: number; height: number }> {
  if (!imageUrl || typeof Image === 'undefined') {
    return Promise.resolve({ width: fallbackWidth, height: fallbackHeight });
  }
  return new Promise((resolve) => {
    const img = new Image();
    let settled = false;
    const finish = (w: number, h: number) => {
      if (settled) return;
      settled = true;
      resolve({
        width: w > 0 ? w : fallbackWidth,
        height: h > 0 ? h : fallbackHeight,
      });
    };
    img.onload = () => finish(img.naturalWidth, img.naturalHeight);
    img.onerror = () => finish(fallbackWidth, fallbackHeight);
    img.src = imageUrl;
  });
}

export async function buildLosslessPngMaskDataUrl(params: {
  imageUrl?: string;
  boxes: NormalizedRegionBox[];
  fallbackWidth?: number;
  fallbackHeight?: number;
}): Promise<{ maskDataUrl: string; width: number; height: number }> {
  const { width, height } = await probeImageNaturalDimensions(
    params.imageUrl || '',
    params.fallbackWidth || 1080,
    params.fallbackHeight || 1920
  );
  if (typeof document === 'undefined') {
    throw new Error('Canvas unavailable outside browser environment');
  }
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D context unavailable');
  }

  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, width, height);

  ctx.fillStyle = '#FFFFFF';
  const merged = mergeMaskBoxes(params.boxes);
  for (const box of merged) {
    const rect = computeMaskRectPixels(width, height, box);
    if (rect.w > 0 && rect.h > 0) {
      ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
    }
  }

  return {
    maskDataUrl: canvas.toDataURL('image/png'),
    width,
    height,
  };
}

function resolveFontStack(family: OverlayFontFamily): string {
  if (family === 'serif_accent') {
    return "'Georgia', 'Noto Serif SC', 'Noto Serif JP', serif";
  }
  if (family === 'mono') {
    return "'JetBrains Mono', 'SF Mono', ui-monospace, monospace";
  }
  return "'Inter', 'SF Pro Display', 'Noto Sans SC', 'Noto Sans JP', 'Noto Sans KR', system-ui, sans-serif";
}

function traceRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const cleaned = text.trim();
  if (!cleaned) return [];

  const lines: string[] = [];
  const paragraphs = cleaned.split(/\r?\n/);

  for (const para of paragraphs) {
    const words = para.split(/\s+/).filter(Boolean);
    let currentLine = '';

    for (const word of words) {
      const candidate = currentLine ? `${currentLine} ${word}` : word;
      if (ctx.measureText(candidate).width <= maxWidth) {
        currentLine = candidate;
      } else if (ctx.measureText(word).width > maxWidth) {
        // Long CJK / continuous token: wrap character-by-character
        if (currentLine) {
          lines.push(currentLine);
          currentLine = '';
        }
        for (const ch of Array.from(word)) {
          const nextCharLine = currentLine + ch;
          if (ctx.measureText(nextCharLine).width <= maxWidth || !currentLine) {
            currentLine = nextCharLine;
          } else {
            lines.push(currentLine);
            currentLine = ch;
          }
        }
      } else {
        if (currentLine) lines.push(currentLine);
        currentLine = word;
      }
    }
    if (currentLine) lines.push(currentLine);
  }

  if (lines.length <= maxLines) return lines;
  const sliced = lines.slice(0, maxLines);
  const last = sliced[maxLines - 1];
  sliced[maxLines - 1] = last.length > 1 ? `${last.slice(0, -1)}…` : `${last}…`;
  return sliced;
}

function loadCanvasImage(imageUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Image load failed'));
    img.src = imageUrl;
  });
}

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  rect: PixelRect,
  pillarboxIfWide = false
) {
  const imgW = img.naturalWidth || img.width || rect.w;
  const imgH = img.naturalHeight || img.height || rect.h;
  const srcRatio = imgW / Math.max(1, imgH);
  const dstRatio = rect.w / Math.max(1, rect.h);

  if (pillarboxIfWide && dstRatio / Math.max(0.01, srcRatio) > 1.2) {
    const scale = rect.h / Math.max(1, imgH);
    const drawW = imgW * scale;
    const drawH = rect.h;
    ctx.drawImage(img, rect.x + (rect.w - drawW) / 2, rect.y, drawW, drawH);
    return;
  }

  const scale = Math.max(rect.w / Math.max(1, imgW), rect.h / Math.max(1, imgH));
  const drawW = imgW * scale;
  const drawH = imgH * scale;
  ctx.drawImage(img, rect.x + (rect.w - drawW) / 2, rect.y + (rect.h - drawH) / 2, drawW, drawH);
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '').trim();
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  const num = Number.parseInt(full, 16);
  if (!Number.isFinite(num) || full.length !== 6) {
    return `rgba(14, 14, 16, ${alpha})`;
  }
  const r = (num >> 16) & 255;
  const g = (num >> 8) & 255;
  const b = num & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function isLightHex(hex: string): boolean {
  const clean = hex.replace('#', '').trim();
  if (clean.length !== 6) return false;
  const r = Number.parseInt(clean.slice(0, 2), 16);
  const g = Number.parseInt(clean.slice(2, 4), 16);
  const b = Number.parseInt(clean.slice(4, 6), 16);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.65;
}

// Draw at export coordinates even for small previews, so wrapping and rounding match the PNG.
export function drawCompositeSlot(
  surface: HTMLCanvasElement,
  img: HTMLImageElement,
  options: RenderCompositeSlotOptions,
  maxPreviewWidth = Infinity
): void {
  const {
    width,
    height,
    headline = '',
    subline = '',
    overlay = getDefaultSlotOverlay('apple'),
    dir = 'ltr',
    bgFill = '#0E0E10',
    fontScaleMultiplier = 1,
  } = options;

  const canvas = { width: safePositiveDim(width), height: safePositiveDim(height) };
  const scale = Math.min(1, maxPreviewWidth / canvas.width);
  surface.width = Math.round(canvas.width * scale);
  surface.height = Math.round(canvas.height * scale);
  const ctx = surface.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');
  ctx.scale(surface.width / canvas.width, surface.height / canvas.height);

  // Always start with an opaque 24-bit background fill (zero alpha output)
  if (overlay.deviceBezel !== 'none' && overlay.frameStyle) {
    const colors = frameStyles[overlay.frameStyle];
    const fill = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
    fill.addColorStop(0, colors.from);
    fill.addColorStop(1, colors.to);
    ctx.fillStyle = fill;
  } else {
    ctx.fillStyle = bgFill;
  }
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const trimmedHeadline = headline.trim();
  const trimmedSubline = subline.trim();
  const fontStack = resolveFontStack(overlay.fontFamily);
  const layout = computeOverlayGeometry(canvas.width, canvas.height, overlay, dir, fontScaleMultiplier);
  ctx.font = `${overlay.fontWeight} ${layout.headlinePx}px ${fontStack}`;
  const headlineLines = wrapTextLines(ctx, trimmedHeadline, layout.textBlockRect.w, 2);
  ctx.font = `500 ${layout.sublinePx}px ${fontStack}`;
  const subLines = wrapTextLines(ctx, trimmedSubline, layout.textBlockRect.w, 2);
  const textHeight =
    headlineLines.length * layout.lineHeightHeadline +
    subLines.length * layout.lineHeightSubline +
    (subLines.length ? Math.round(layout.sublinePx * 0.35) : 0);
  const reserve = textHeight
    ? Math.round(canvas.height * 0.1) + textHeight
    : Math.round(canvas.height * 0.06);
  const geom =
    overlay.deviceBezel === 'none'
      ? layout
      : computeOverlayGeometry(
          canvas.width,
          canvas.height,
          overlay,
          dir,
          fontScaleMultiplier,
          img.naturalWidth / img.naturalHeight,
          reserve
        );

  if (overlay.deviceBezel !== 'none') {
    const { outerRect, screenRect, outerRadius, screenRadius } = geom.bezel;

    // Outer hardware bezel frame
    ctx.save();
    traceRoundedRect(ctx, outerRect.x, outerRect.y, outerRect.w, outerRect.h, outerRadius);
    ctx.fillStyle = '#18181B';
    ctx.fill();
    ctx.lineWidth = Math.max(2, Math.round(geom.bezel.bezelThickness * 0.16));
    ctx.strokeStyle = '#343438';
    ctx.stroke();
    ctx.restore();

    // Screen clip + screenshot image
    ctx.save();
    traceRoundedRect(ctx, screenRect.x, screenRect.y, screenRect.w, screenRect.h, screenRadius);
    ctx.clip();
    drawCoverImage(ctx, img, screenRect, true);

    if (geom.bezel.dynamicIslandRect) {
      const di = geom.bezel.dynamicIslandRect;
      traceRoundedRect(ctx, di.x, di.y, di.w, di.h, di.r);
      ctx.fillStyle = '#09090B';
      ctx.fill();
    } else if (geom.bezel.cameraDot) {
      const dot = geom.bezel.cameraDot;
      ctx.beginPath();
      ctx.arc(dot.cx, dot.cy, dot.r, 0, Math.PI * 2);
      ctx.fillStyle = '#09090B';
      ctx.fill();
    }
    ctx.restore();
  } else {
    drawCoverImage(ctx, img, { x: 0, y: 0, w: canvas.width, h: canvas.height }, true);
  }

  if (overlay.enabled && (trimmedHeadline || trimmedSubline)) {
    const scrimBaseHex = isLightHex(overlay.textColor) ? '#0E0E10' : '#FFFFFF';
    const scrimAlpha = Math.min(0.95, Math.max(0, overlay.scrimOpacity));

    if (scrimAlpha > 0) {
      const sr = geom.scrimRect;
      if (sr.direction === 'to_bottom') {
        const grad = ctx.createLinearGradient(0, sr.y, 0, sr.y + sr.h);
        grad.addColorStop(0, hexToRgba(scrimBaseHex, scrimAlpha));
        grad.addColorStop(0.65, hexToRgba(scrimBaseHex, scrimAlpha * 0.48));
        grad.addColorStop(1, hexToRgba(scrimBaseHex, 0));
        ctx.fillStyle = grad;
        ctx.fillRect(sr.x, sr.y, sr.w, sr.h);
      } else if (sr.direction === 'to_top') {
        const grad = ctx.createLinearGradient(0, sr.y, 0, sr.y + sr.h);
        grad.addColorStop(0, hexToRgba(scrimBaseHex, 0));
        grad.addColorStop(0.35, hexToRgba(scrimBaseHex, scrimAlpha * 0.48));
        grad.addColorStop(1, hexToRgba(scrimBaseHex, scrimAlpha));
        ctx.fillStyle = grad;
        ctx.fillRect(sr.x, sr.y, sr.w, sr.h);
      } else {
        const grad = ctx.createLinearGradient(0, sr.y, 0, sr.y + sr.h);
        grad.addColorStop(0, hexToRgba(scrimBaseHex, 0));
        grad.addColorStop(0.5, hexToRgba(scrimBaseHex, scrimAlpha * 0.85));
        grad.addColorStop(1, hexToRgba(scrimBaseHex, 0));
        ctx.fillStyle = grad;
        ctx.fillRect(sr.x, sr.y, sr.w, sr.h);
      }
    }

    ctx.save();
    if ('direction' in ctx) {
      (ctx as CanvasRenderingContext2D & { direction: string }).direction = dir;
    }
    ctx.textAlign = geom.textAlign;
    ctx.textBaseline = 'top';
    ctx.fillStyle = overlay.textColor || '#FFFFFF';

    const anchorX =
      geom.textAlign === 'center'
        ? canvas.width / 2
        : geom.textAlign === 'right'
          ? geom.textBlockRect.x + geom.textBlockRect.w
          : geom.textBlockRect.x;

    let cursorY =
      overlay.position === 'bottom'
        ? Math.max(0, canvas.height - Math.round(canvas.height * 0.055) - textHeight)
        : overlay.position === 'center'
          ? Math.max(0, Math.round((canvas.height - textHeight) / 2))
          : geom.textBlockRect.y;

    if (trimmedHeadline) {
      ctx.font = `${overlay.fontWeight} ${geom.headlinePx}px ${fontStack}`;
      for (const line of headlineLines) {
        ctx.fillText(line, anchorX, cursorY, geom.textBlockRect.w);
        cursorY += geom.lineHeightHeadline;
      }
    }

    if (trimmedSubline) {
      cursorY += Math.round(geom.sublinePx * 0.35);
      ctx.font = `500 ${geom.sublinePx}px ${fontStack}`;
      ctx.globalAlpha = 0.88;

      for (const line of subLines) {
        ctx.fillText(line, anchorX, cursorY, geom.textBlockRect.w);
        cursorY += geom.lineHeightSubline;
      }
    }
    ctx.restore();
  }
}

export async function renderCompositeSlotPngBlob(options: RenderCompositeSlotOptions): Promise<Blob> {
  if (typeof document === 'undefined') throw new Error('Canvas unavailable outside browser environment');
  const img = await loadCanvasImage(options.imageUrl);
  const canvas = document.createElement('canvas');
  drawCompositeSlot(canvas, img, options);
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error('Export failed'));
        return;
      }
      resolve(blob);
    }, 'image/png');
  });
}

export async function renderDerivedSizePngBlob(options: RenderDerivedSizeOptions): Promise<Blob> {
  const {
    imageUrl,
    targetPreset,
    headline = '',
    subline = '',
    overlay = getDefaultSlotOverlay(targetPreset.platformHint),
    dir = 'ltr',
    bgFill = '#0E0E10',
  } = options;

  const { width: srcW, height: srcH } = await probeImageNaturalDimensions(
    imageUrl,
    targetPreset.width,
    targetPreset.height
  );
  const metrics = computeDerivedLayoutMetrics(srcW, srcH, targetPreset, overlay);

  const adaptedOverlay: SlotOverlayConfig = {
    ...overlay,
    deviceBezel: metrics.effectiveBezel,
  };

  return renderCompositeSlotPngBlob({
    imageUrl,
    width: metrics.targetWidth,
    height: metrics.targetHeight,
    headline,
    subline,
    overlay: adaptedOverlay,
    dir,
    bgFill,
    fontScaleMultiplier: metrics.fontScale,
  });
}

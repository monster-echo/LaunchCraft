import type {
  DerivedSizeId,
  DerivedSizePreset,
  DeviceBezelKind,
  SlotOverlayConfig,
} from '../types/storeListing';

export const DERIVED_SIZE_PRESETS: DerivedSizePreset[] = [
  {
    id: 'iphone_6_9',
    label: 'iPhone 6.9" (1320×2868)',
    width: 1320,
    height: 2868,
    aspectRatio: '9:16',
    platformHint: 'apple',
    defaultBezel: 'iphone_16_pro',
  },
  {
    id: 'iphone_6_5',
    label: 'iPhone 6.5" (1284×2778)',
    width: 1284,
    height: 2778,
    aspectRatio: '9:16',
    platformHint: 'apple',
    defaultBezel: 'iphone_16_pro',
  },
  {
    id: 'ipad_13',
    label: 'iPad 13" (2064×2752)',
    width: 2064,
    height: 2752,
    aspectRatio: '3:4',
    platformHint: 'apple',
    defaultBezel: 'ipad_13',
  },
  {
    id: 'android_phone',
    label: 'Android Phone (1080×1920)',
    width: 1080,
    height: 1920,
    aspectRatio: '9:16',
    platformHint: 'google_play',
    defaultBezel: 'android_modern',
  },
];

export interface DerivedLayoutMetrics {
  targetWidth: number;
  targetHeight: number;
  aspectMode: 'cover' | 'pillarbox_stage';
  drawX: number;
  drawY: number;
  drawW: number;
  drawH: number;
  fontScale: number;
  safeMarginX: number;
  safeMarginY: number;
  effectiveBezel: DeviceBezelKind;
}

export function getDerivedSizePreset(sizeId: DerivedSizeId): DerivedSizePreset {
  return (
    DERIVED_SIZE_PRESETS.find((preset) => preset.id === sizeId) ||
    DERIVED_SIZE_PRESETS[0]
  );
}

export function buildDerivedSizeSlotPath(
  sizeId: DerivedSizeId,
  slotIndex: number
): string {
  const safeSlot = Math.max(1, Math.min(99, Math.floor(slotIndex || 1)));
  return `sizes/${sizeId}/slot_${String(safeSlot).padStart(2, '0')}.png`;
}

export function resolveDerivedBezelKind(
  targetPreset: DerivedSizePreset,
  overlay?: SlotOverlayConfig
): DeviceBezelKind {
  if (!overlay || overlay.deviceBezel === 'none') {
    return 'none';
  }
  if (targetPreset.id === 'ipad_13') return 'ipad_13';
  if (targetPreset.id === 'android_phone') return 'android_modern';
  return overlay.deviceBezel === 'android_modern'
    ? 'iphone_16_pro'
    : overlay.deviceBezel;
}

export function computeDerivedLayoutMetrics(
  sourceW: number,
  sourceH: number,
  targetPreset: DerivedSizePreset,
  overlay?: SlotOverlayConfig
): DerivedLayoutMetrics {
  const safeSourceW = Math.max(1, sourceW || targetPreset.width);
  const safeSourceH = Math.max(1, sourceH || targetPreset.height);
  const targetWidth = targetPreset.width;
  const targetHeight = targetPreset.height;

  const sourceRatio = safeSourceW / safeSourceH;
  const targetRatio = targetWidth / targetHeight;

  let aspectMode: 'cover' | 'pillarbox_stage' = 'cover';
  let drawW = targetWidth;
  let drawH = targetHeight;
  let drawX = 0;
  let drawY = 0;

  if (targetRatio / sourceRatio > 1.2) {
    // e.g. 9:16 portrait screenshot -> 3:4 iPad stage: preserve full height & center stage
    // without clipping central gameplay UI; widen stage horizontally with brand backdrop.
    aspectMode = 'pillarbox_stage';
    const scale = targetHeight / safeSourceH;
    drawW = Math.round(safeSourceW * scale);
    drawH = targetHeight;
    drawX = Math.round((targetWidth - drawW) / 2);
    drawY = 0;
  } else {
    const scale = Math.max(targetWidth / safeSourceW, targetHeight / safeSourceH);
    drawW = Math.round(safeSourceW * scale);
    drawH = Math.round(safeSourceH * scale);
    drawX = Math.round((targetWidth - drawW) / 2);
    drawY = Math.round((targetHeight - drawH) / 2);
  }

  const fontScale =
    targetPreset.id === 'ipad_13'
      ? Number(Math.min(1.5, targetWidth / 1200).toFixed(3))
      : Number((targetWidth / 1080).toFixed(3));

  return {
    targetWidth,
    targetHeight,
    aspectMode,
    drawX,
    drawY,
    drawW,
    drawH,
    fontScale,
    safeMarginX: Math.round(targetWidth * 0.06),
    safeMarginY: Math.round(targetHeight * 0.045),
    effectiveBezel: resolveDerivedBezelKind(targetPreset, overlay),
  };
}

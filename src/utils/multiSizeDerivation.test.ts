import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DERIVED_SIZE_PRESETS,
  buildDerivedSizeSlotPath,
  computeDerivedLayoutMetrics,
  getDerivedSizePreset,
  resolveDerivedBezelKind,
} from './multiSizeDerivation';
import type { DerivedSizeId, SlotOverlayConfig } from '../types/storeListing';

test('DERIVED_SIZE_PRESETS and getDerivedSizePreset expose exact store-compliant dimensions', () => {
  const expected: Array<[DerivedSizeId, number, number, '9:16' | '3:4']> = [
    ['iphone_6_9', 1320, 2868, '9:16'],
    ['iphone_6_5', 1284, 2778, '9:16'],
    ['ipad_13', 2064, 2752, '3:4'],
    ['android_phone', 1080, 1920, '9:16'],
  ];

  assert.equal(DERIVED_SIZE_PRESETS.length, expected.length);
  for (const [id, width, height, aspectRatio] of expected) {
    const preset = getDerivedSizePreset(id);
    assert.equal(preset.id, id);
    assert.equal(preset.width, width);
    assert.equal(preset.height, height);
    assert.equal(preset.aspectRatio, aspectRatio);
  }
});

test('computeDerivedLayoutMetrics prevents clipping on 9:16 -> 3:4 iPad expansion and scales 9:16 targets', () => {
  const baseOverlay: SlotOverlayConfig = {
    enabled: true,
    position: 'top',
    fontFamily: 'display',
    fontWeight: 800,
    headlineSizeScale: 1,
    textAlign: 'center',
    textColor: '#FFFFFF',
    scrimOpacity: 0.65,
    deviceBezel: 'iphone_16_pro',
  };

  // 9:16 portrait screenshot -> 3:4 iPad 13" stage (pillarbox_stage avoids vertical/UI crop)
  const ipadPreset = getDerivedSizePreset('ipad_13');
  const ipadMetrics = computeDerivedLayoutMetrics(1080, 1920, ipadPreset, baseOverlay);
  assert.equal(ipadMetrics.targetWidth, 2064);
  assert.equal(ipadMetrics.targetHeight, 2752);
  assert.equal(ipadMetrics.aspectMode, 'pillarbox_stage');
  assert.equal(ipadMetrics.drawH, 2752);
  assert.equal(ipadMetrics.drawY, 0);
  assert.ok(ipadMetrics.drawW < 2064 && ipadMetrics.drawW > 0);
  assert.ok(ipadMetrics.drawX > 0);
  assert.equal(ipadMetrics.effectiveBezel, 'ipad_13');
  assert.ok(ipadMetrics.fontScale > 1 && ipadMetrics.fontScale <= 1.5);
  assert.ok(ipadMetrics.safeMarginX > 0 && ipadMetrics.safeMarginY > 0);

  // 9:16 portrait screenshot -> iPhone 6.9" (cover mode)
  const iphone69Preset = getDerivedSizePreset('iphone_6_9');
  const iphoneMetrics = computeDerivedLayoutMetrics(1080, 1920, iphone69Preset, baseOverlay);
  assert.equal(iphoneMetrics.targetWidth, 1320);
  assert.equal(iphoneMetrics.targetHeight, 2868);
  assert.equal(iphoneMetrics.aspectMode, 'cover');
  assert.ok(iphoneMetrics.drawW >= 1320);
  assert.ok(iphoneMetrics.drawH >= 2868);
  assert.equal(iphoneMetrics.effectiveBezel, 'iphone_16_pro');
  assert.equal(iphoneMetrics.fontScale, Number((1320 / 1080).toFixed(3)));

  // Android preset adapts iPhone bezel to android_modern, and keeps 'none' as 'none'
  const androidPreset = getDerivedSizePreset('android_phone');
  assert.equal(resolveDerivedBezelKind(androidPreset, baseOverlay), 'android_modern');
  assert.equal(resolveDerivedBezelKind(androidPreset, { ...baseOverlay, deviceBezel: 'none' }), 'none');
  assert.equal(
    resolveDerivedBezelKind(iphone69Preset, { ...baseOverlay, deviceBezel: 'android_modern' }),
    'iphone_16_pro'
  );
});

test('buildDerivedSizeSlotPath builds deterministic sizes/{sizeId}/slot_XX.png paths', () => {
  assert.equal(buildDerivedSizeSlotPath('iphone_6_9', 1), 'sizes/iphone_6_9/slot_01.png');
  assert.equal(buildDerivedSizeSlotPath('iphone_6_5', 2), 'sizes/iphone_6_5/slot_02.png');
  assert.equal(buildDerivedSizeSlotPath('ipad_13', 3), 'sizes/ipad_13/slot_03.png');
  assert.equal(buildDerivedSizeSlotPath('android_phone', 5), 'sizes/android_phone/slot_05.png');
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeBoundingMaskBox,
  computeMaskRectPixels,
  computeOverlayGeometry,
  getDefaultSlotOverlay,
  mergeMaskBoxes,
  renderMaskRgbaBuffer,
  resolveOverlayForSlot,
} from './canvasOverlayRenderer';
import type { PlatformId, SlotOverlayConfig } from '../types/storeListing';

test('getDefaultSlotOverlay and resolveOverlayForSlot keep Play/Harmony free of iPhone Dynamic Island and clamp bounds', () => {
  const platforms: PlatformId[] = ['apple', 'google_play', 'harmonyos'];
  for (const platform of platforms) {
    const def = getDefaultSlotOverlay(platform, 'app_editorial');
    assert.equal(def.enabled, false);
    assert.equal(def.deviceBezel, 'none');
    assert.notEqual(def.deviceBezel, 'iphone_16_pro');
  }

  // Google Play / HarmonyOS with undefined slot.overlay resolves to 'none' (no iPhone bezel)
  const playResolved = resolveOverlayForSlot(undefined, 'google_play', 'game_popout');
  assert.equal(playResolved.deviceBezel, 'none');
  const harmonyResolved = resolveOverlayForSlot({}, 'harmonyos', 'app_editorial');
  assert.equal(harmonyResolved.deviceBezel, 'none');

  // Clamping headlineSizeScale [0.75..1.5] and scrimOpacity [0..0.95]
  const clamped = resolveOverlayForSlot(
    {
      overlay: {
        enabled: true,
        position: 'bottom',
        fontFamily: 'serif_accent',
        fontWeight: 700,
        headlineSizeScale: 9.9,
        textAlign: 'left',
        textColor: '#141413',
        scrimOpacity: 2.5,
        deviceBezel: 'android_modern',
      },
    },
    'google_play'
  );
  assert.equal(clamped.enabled, true);
  assert.equal(clamped.position, 'bottom');
  assert.equal(clamped.headlineSizeScale, 1.5);
  assert.equal(clamped.scrimOpacity, 0.95);
  assert.equal(clamped.deviceBezel, 'android_modern');

  const minClamped = resolveOverlayForSlot(
    {
      overlay: {
        ...clamped,
        headlineSizeScale: 0.1,
        scrimOpacity: -0.5,
      },
    },
    'apple'
  );
  assert.equal(minClamped.headlineSizeScale, 0.75);
  assert.equal(minClamped.scrimOpacity, 0);
});

test('computeOverlayGeometry handles top/bottom/center positions and RTL text alignment', () => {
  const baseOverlay: SlotOverlayConfig = {
    enabled: true,
    position: 'top',
    fontFamily: 'display',
    fontWeight: 800,
    headlineSizeScale: 1,
    textAlign: 'left',
    textColor: '#FFFFFF',
    scrimOpacity: 0.65,
    deviceBezel: 'none',
  };

  const topGeom = computeOverlayGeometry(1080, 1920, baseOverlay, 'ltr');
  const centerGeom = computeOverlayGeometry(1080, 1920, { ...baseOverlay, position: 'center' }, 'ltr');
  const bottomGeom = computeOverlayGeometry(1080, 1920, { ...baseOverlay, position: 'bottom' }, 'ltr');

  assert.equal(topGeom.scrimRect.direction, 'to_bottom');
  assert.equal(centerGeom.scrimRect.direction, 'band');
  assert.equal(bottomGeom.scrimRect.direction, 'to_top');

  assert.ok(topGeom.textBlockRect.y < centerGeom.textBlockRect.y);
  assert.ok(centerGeom.textBlockRect.y < bottomGeom.textBlockRect.y);
  assert.equal(topGeom.textAlign, 'left');

  // RTL converts non-centered left alignment to 'right', while keeping 'center' centered
  const rtlLeft = computeOverlayGeometry(1080, 1920, baseOverlay, 'rtl');
  assert.equal(rtlLeft.textAlign, 'right');

  const rtlCenter = computeOverlayGeometry(1080, 1920, { ...baseOverlay, textAlign: 'center' }, 'rtl');
  assert.equal(rtlCenter.textAlign, 'center');
});

test('computeOverlayGeometry computes deterministic bezel insets for iphone_16_pro, ipad_13, android_modern, and none', () => {
  const mkOverlay = (
    deviceBezel: SlotOverlayConfig['deviceBezel'],
    enabled = true
  ): SlotOverlayConfig => ({
    enabled,
    position: 'top',
    fontFamily: 'display',
    fontWeight: 800,
    headlineSizeScale: 1,
    textAlign: 'center',
    textColor: '#FFFFFF',
    scrimOpacity: 0.65,
    deviceBezel,
  });

  const noneGeom = computeOverlayGeometry(1080, 1920, mkOverlay('none'));
  assert.equal(noneGeom.bezel.kind, 'none');
  assert.equal(noneGeom.bezel.bezelThickness, 0);
  assert.deepEqual(noneGeom.bezel.screenRect, { x: 0, y: 0, w: 1080, h: 1920 });
  assert.equal(noneGeom.bezel.dynamicIslandRect, null);
  assert.equal(noneGeom.bezel.cameraDot, null);

  const iphoneGeom = computeOverlayGeometry(1080, 1920, mkOverlay('iphone_16_pro', true));
  assert.equal(iphoneGeom.bezel.kind, 'iphone_16_pro');
  assert.ok(iphoneGeom.bezel.bezelThickness > 0);
  assert.ok(iphoneGeom.bezel.screenRect.x > iphoneGeom.bezel.outerRect.x);
  assert.ok(iphoneGeom.bezel.screenRect.w < iphoneGeom.bezel.outerRect.w);
  assert.ok(iphoneGeom.bezel.dynamicIslandRect !== null);
  assert.equal(iphoneGeom.bezel.cameraDot, null);
  // Top text overlay reserves extra top space above bezel
  const iphoneNoOverlayGeom = computeOverlayGeometry(1080, 1920, mkOverlay('iphone_16_pro', false));
  assert.ok(iphoneGeom.bezel.outerRect.y > iphoneNoOverlayGeom.bezel.outerRect.y);

  const ipadGeom = computeOverlayGeometry(2064, 2752, mkOverlay('ipad_13'));
  assert.equal(ipadGeom.bezel.kind, 'ipad_13');
  assert.ok(ipadGeom.bezel.bezelThickness >= 8);
  assert.ok(ipadGeom.bezel.screenRect.w < ipadGeom.bezel.outerRect.w);
  assert.equal(ipadGeom.bezel.dynamicIslandRect, null);
  assert.equal(ipadGeom.bezel.cameraDot, null);

  const androidGeom = computeOverlayGeometry(1080, 1920, mkOverlay('android_modern'));
  assert.equal(androidGeom.bezel.kind, 'android_modern');
  assert.ok(androidGeom.bezel.bezelThickness > 0);
  assert.equal(androidGeom.bezel.dynamicIslandRect, null);
  assert.ok(androidGeom.bezel.cameraDot !== null);
});

test('computeMaskRectPixels and renderMaskRgbaBuffer mark fromBox/toBox > 127 white and outside 0 black', () => {
  const fromBox = { x: 10, y: 10, w: 20, h: 20 }; // on 100x100 -> [10..30, 10..30)
  const toBox = { x: 60, y: 60, w: 20, h: 20 }; // on 100x100 -> [60..80, 60..80)

  const fromRect = computeMaskRectPixels(100, 100, fromBox);
  assert.deepEqual(fromRect, { x: 10, y: 10, w: 20, h: 20 });

  const zeroRect = computeMaskRectPixels(100, 100, { x: 10, y: 10, w: 0, h: 20 });
  assert.deepEqual(zeroRect, { x: 0, y: 0, w: 0, h: 0 });

  const rgba = renderMaskRgbaBuffer(100, 100, [fromBox, toBox]);
  assert.equal(rgba.length, 100 * 100 * 4);

  const pixelAt = (px: number, py: number) => {
    const idx = (py * 100 + px) * 4;
    return [rgba[idx], rgba[idx + 1], rgba[idx + 2], rgba[idx + 3]];
  };

  // Inside fromBox -> white (> 127)
  assert.deepEqual(pixelAt(15, 15), [255, 255, 255, 255]);
  // Inside toBox -> white (> 127)
  assert.deepEqual(pixelAt(70, 70), [255, 255, 255, 255]);
  // Outside & untouched gap between fromBox and toBox -> black (0)
  assert.deepEqual(pixelAt(5, 5), [0, 0, 0, 255]);
  assert.deepEqual(pixelAt(45, 45), [0, 0, 0, 255]);
  assert.deepEqual(pixelAt(90, 90), [0, 0, 0, 255]);
});

test('mergeMaskBoxes preserves disjoint regions while merging overlaps and computeBoundingMaskBox spans all', () => {
  const disjoint = mergeMaskBoxes([
    { x: 5, y: 5, w: 15, h: 15 },
    { x: 70, y: 70, w: 20, h: 20 },
  ]);
  assert.equal(disjoint.length, 2);

  const overlapping = mergeMaskBoxes([
    { x: 10, y: 10, w: 20, h: 20 },
    { x: 25, y: 15, w: 20, h: 25 },
  ]);
  assert.deepEqual(overlapping, [{ x: 10, y: 10, w: 35, h: 30 }]);

  const bbox = computeBoundingMaskBox([
    { x: 10, y: 10, w: 20, h: 20 },
    { x: 60, y: 50, w: 30, h: 25 },
  ]);
  assert.deepEqual(bbox, { x: 10, y: 10, w: 80, h: 65 });
  assert.equal(computeBoundingMaskBox([]), null);
});

test('regression: computeOverlayGeometry, computeMaskRectPixels, and renderMaskRgbaBuffer handle NaN/zero/non-finite dimensions safely', () => {
  const overlay: SlotOverlayConfig = {
    enabled: true,
    position: 'bottom',
    fontFamily: 'display',
    fontWeight: 800,
    headlineSizeScale: 1,
    textAlign: 'center',
    textColor: '#FFFFFF',
    scrimOpacity: 0.65,
    deviceBezel: 'iphone_16_pro',
  };

  for (const [w, h] of [
    [NaN, NaN],
    [0, 0],
    [-50, Infinity],
  ] as Array<[number, number]>) {
    const geom = computeOverlayGeometry(w, h, overlay);
    assert.ok(Number.isFinite(geom.canvasWidth) && geom.canvasWidth >= 1);
    assert.ok(Number.isFinite(geom.canvasHeight) && geom.canvasHeight >= 1);

    for (const rect of [
      geom.textBlockRect,
      geom.scrimRect,
      geom.bezel.outerRect,
      geom.bezel.screenRect,
    ]) {
      assert.ok(Number.isFinite(rect.x) && rect.x >= 0 && rect.x <= geom.canvasWidth);
      assert.ok(Number.isFinite(rect.y) && rect.y >= 0 && rect.y <= geom.canvasHeight);
      assert.ok(Number.isFinite(rect.w) && rect.w >= 0 && rect.x + rect.w <= geom.canvasWidth);
      assert.ok(Number.isFinite(rect.h) && rect.h >= 0 && rect.y + rect.h <= geom.canvasHeight);
    }
  }

  const box = { x: 10, y: 10, w: 50, h: 50 };
  const maskRect = computeMaskRectPixels(NaN, NaN, box);
  assert.ok(Number.isFinite(maskRect.x) && maskRect.x >= 0);
  assert.ok(Number.isFinite(maskRect.y) && maskRect.y >= 0);
  assert.ok(Number.isFinite(maskRect.w) && maskRect.w >= 0);
  assert.ok(Number.isFinite(maskRect.h) && maskRect.h >= 0);

  const maskBuf = renderMaskRgbaBuffer(NaN, NaN, [box]);
  assert.ok(maskBuf.length >= 4);
  assert.equal(maskBuf.length % 4, 0);
});

test('portrait device retains the screenshot aspect and reserves the measured headline height', () => {
  const aspect = 1206 / 2622;
  for (const position of ['top', 'bottom'] as const) {
    const config: SlotOverlayConfig = {
      ...getDefaultSlotOverlay('google_play'),
      enabled: true,
      position,
      deviceBezel: 'android_modern',
    };
    const { bezel } = computeOverlayGeometry(1080, 1920, config, 'ltr', 1, aspect, 496);
    const { screenRect, outerRect } = bezel;
    assert.ok(Math.abs(screenRect.w - screenRect.h * aspect) <= 1);
    assert.ok(Math.abs(outerRect.x * 2 + outerRect.w - 1080) <= 1);
    if (position === 'top') assert.ok(outerRect.y >= 496);
    else assert.ok(outerRect.y + outerRect.h <= 1920 - 496);
  }
});

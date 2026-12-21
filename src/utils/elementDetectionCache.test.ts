import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { ElementDetectionCache } from './elementDetectionCache';
import type { DetectedVisualElement } from '../types/storeListing';

test('ElementDetectionCache persists detections on disk and deduplicates concurrent calls', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lc-detect-cache-'));
  try {
    const sample: DetectedVisualElement[] = [
      {
        id: 'el_0',
        label: '绿色螺丝',
        layerKind: 'gameplay',
        box: { x: 10, y: 80, w: 8, h: 6 },
        confidence: 0.94,
      },
    ];
    const cache1 = new ElementDetectionCache(tmpDir, 10, 20);
    const key = ElementDetectionCache.buildKey(Buffer.from('fake-image-bytes'), 'zh', 'gemini-helium');

    let calls = 0;
    const compute = async () => {
      calls += 1;
      await new Promise((r) => setTimeout(r, 15));
      return sample;
    };

    const [a, b] = await Promise.all([
      cache1.getOrCompute(key, compute),
      cache1.getOrCompute(key, compute),
    ]);
    assert.equal(calls, 1);
    assert.equal(a.cached, false);
    assert.equal(b.cached, true);
    assert.deepEqual(a.elements, sample);
    assert.deepEqual(b.elements, sample);

    // Cold-start new instance hits disk cache without calling compute
    const cache2 = new ElementDetectionCache(tmpDir, 10, 20);
    const c = await cache2.getOrCompute(key, compute);
    assert.equal(calls, 1);
    assert.equal(c.cached, true);
    assert.deepEqual(c.elements, sample);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

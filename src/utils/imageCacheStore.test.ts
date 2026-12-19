import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { StoreImageCache, buildResizedStoreImageUrl } from './imageCacheStore';

test('buildResizedStoreImageUrl rewrites Apple and Google Play CDN URLs cleanly', () => {
  const appleIn = 'https://is1-ssl.mzstatic.com/image/thumb/PurpleSource211/v4/aa/bb/cc/392x696bb.png';
  assert.equal(
    buildResizedStoreImageUrl(appleIn, 460),
    'https://is1-ssl.mzstatic.com/image/thumb/PurpleSource211/v4/aa/bb/cc/460x0w.webp'
  );

  const playIn = 'https://play-lh.googleusercontent.com/abc123XYZ=w526-h296-rw';
  assert.equal(
    buildResizedStoreImageUrl(playIn, 480),
    'https://play-lh.googleusercontent.com/abc123XYZ=w480-rw'
  );
});

test('StoreImageCache rejects untrusted hosts and caches trusted images on disk (MISS -> HIT)', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lc-imgcache-'));
  try {
    const cache = new StoreImageCache(tmpDir, 1024 * 1024);

    await assert.rejects(
      () => cache.getOrFetch('https://evil.example.com/ssrf.png', 460),
      /Untrusted image host/
    );

    let fetchCount = 0;
    const mockFetch = (async () => {
      fetchCount += 1;
      return new Response(new Uint8Array([0x52, 0x49, 0x46, 0x46, 0x01, 0x02]), {
        status: 200,
        headers: { 'content-type': 'image/webp' },
      });
    }) as unknown as typeof fetch;

    const url = 'https://is1-ssl.mzstatic.com/image/thumb/Purple211/v4/11/22/33/392x696bb.jpg';
    const first = await cache.getOrFetch(url, 460, mockFetch);
    assert.equal(first.cacheStatus, 'MISS');
    assert.equal(first.contentType, 'image/webp');
    assert.equal(fetchCount, 1);

    const second = await cache.getOrFetch(url, 460, mockFetch);
    assert.equal(second.cacheStatus, 'HIT');
    assert.equal(second.buffer.length, 6);
    assert.equal(fetchCount, 1); // Zero upstream network call on cache hit
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { S3Client } from '@aws-sdk/client-s3';
import { createR2Storage } from '../server/r2Storage';
import { StoreImageCache } from './imageCacheStore';
import { ElementDetectionCache } from './elementDetectionCache';

test('R2Storage disk fallback supports putGenerated, getGenerated, Range 206/416, and If-None-Match 304', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lc-r2-disk-'));
  try {
    const r2 = createR2Storage({ mode: 'disk', localRootDir: tmpDir });
    assert.equal(r2.isRemote, false);

    const payload = Buffer.from('0123456789abcdef', 'utf-8');
    await r2.putGenerated('omni_preview_1_abcd.mp4', payload, 'video/mp4');

    const full = await r2.getGenerated('omni_preview_1_abcd.mp4');
    assert.ok(full);
    assert.equal(full.status, 200);
    assert.equal(full.contentType, 'video/mp4');
    assert.deepEqual(full.buffer, payload);

    const range = await r2.getGenerated('omni_preview_1_abcd.mp4', { range: 'bytes=4-7' });
    assert.ok(range);
    assert.equal(range.status, 206);
    assert.equal(range.contentRange, 'bytes 4-7/16');
    assert.equal(range.buffer?.toString('utf-8'), '4567');

    const badRange = await r2.getGenerated('omni_preview_1_abcd.mp4', { range: 'bytes=100-200' });
    assert.equal(badRange?.status, 416);

    const notModified = await r2.getGenerated('omni_preview_1_abcd.mp4', { ifNoneMatch: full.etag });
    assert.equal(notModified?.status, 304);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('R2Storage Worker RPC mode handles PUT, HEAD, GET, Range 206, and If-None-Match 304', async () => {
  const objects = new Map<string, { body: Buffer; contentType: string; etag: string }>();

  const mockFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    const auth = (init?.headers as Record<string, string> | undefined)?.Authorization;
    if (auth !== 'Bearer worker-secret') {
      return new Response('Unauthorized', { status: 401 });
    }
    const key = decodeURIComponent(url.pathname.slice('/r2/'.length));
    const method = (init?.method || 'GET').toUpperCase();

    if (method === 'PUT') {
      const buf = Buffer.from(init?.body as Uint8Array);
      const etag = `"etag-${buf.length}"`;
      objects.set(key, {
        body: buf,
        contentType: (init?.headers as Record<string, string>)?.['Content-Type'] || 'application/octet-stream',
        etag,
      });
      return new Response(JSON.stringify({ ok: true, key, etag }), { status: 200 });
    }

    const obj = objects.get(key);
    if (!obj) return new Response('Not found', { status: 404 });

    if (method === 'HEAD') {
      return new Response(null, {
        status: 200,
        headers: {
          'content-type': obj.contentType,
          etag: obj.etag,
          'content-length': String(obj.body.length),
        },
      });
    }

    const headers = (init?.headers as Record<string, string>) || {};
    if (headers['If-None-Match'] === obj.etag) {
      return new Response(null, { status: 304, headers: { etag: obj.etag } });
    }
    if (headers.Range === 'bytes=0-3') {
      return new Response(new Uint8Array(obj.body.subarray(0, 4)), {
        status: 206,
        headers: {
          'content-type': obj.contentType,
          etag: obj.etag,
          'content-range': `bytes 0-3/${obj.body.length}`,
          'content-length': '4',
        },
      });
    }
    return new Response(new Uint8Array(obj.body), {
      status: 200,
      headers: {
        'content-type': obj.contentType,
        etag: obj.etag,
        'content-length': String(obj.body.length),
      },
    });
  }) as unknown as typeof fetch;

  const r2 = createR2Storage({
    mode: 'worker',
    proxyUrl: 'https://d1-proxy.example.workers.dev',
    proxySecret: 'worker-secret',
    fetcher: mockFetch,
  });
  assert.equal(r2.isRemote, true);

  await r2.putGenerated('nb3_test_1.png', Buffer.from('PNGDATA123'), 'image/png');
  const head = await r2.headObject('generated/nb3_test_1.png');
  assert.equal(head.exists, true);
  assert.equal(head.contentLength, 10);

  const partial = await r2.getGenerated('nb3_test_1.png', { range: 'bytes=0-3' });
  assert.equal(partial?.status, 206);
  assert.equal(partial?.buffer?.toString('utf-8'), 'PNGD');
  assert.equal(partial?.contentRange, 'bytes 0-3/10');

  const notMod = await r2.getGenerated('nb3_test_1.png', { ifNoneMatch: head.etag });
  assert.equal(notMod?.status, 304);
});

test('R2Storage S3 mode and StoreImageCache/ElementDetectionCache objectStorage adapters work without disk writes', async () => {
  const s3Map = new Map<string, { body: Buffer; contentType: string; etag: string }>();
  const mockS3 = {
    async send(cmd: { constructor: { name: string }; input: Record<string, unknown> }) {
      const name = cmd.constructor.name;
      const key = String(cmd.input.Key);
      if (name === 'PutObjectCommand') {
        const body = Buffer.from(cmd.input.Body as Uint8Array);
        const etag = `"s3-${body.length}"`;
        s3Map.set(key, {
          body,
          contentType: String(cmd.input.ContentType || 'application/octet-stream'),
          etag,
        });
        return { ETag: etag };
      }
      if (name === 'HeadObjectCommand') {
        const found = s3Map.get(key);
        if (!found) {
          const err = new Error('NotFound') as Error & { name: string };
          err.name = 'NotFound';
          throw err;
        }
        return { ContentType: found.contentType, ETag: found.etag, ContentLength: found.body.length };
      }
      if (name === 'GetObjectCommand') {
        const found = s3Map.get(key);
        if (!found) {
          const err = new Error('NoSuchKey') as Error & { name: string };
          err.name = 'NoSuchKey';
          throw err;
        }
        if (cmd.input.IfNoneMatch === found.etag) {
          const err = new Error('NotModified') as Error & { $metadata?: { httpStatusCode: number } };
          err.$metadata = { httpStatusCode: 304 };
          throw err;
        }
        return {
          Body: { transformToByteArray: async () => new Uint8Array(found.body) },
          ContentType: found.contentType,
          ETag: found.etag,
          ContentLength: found.body.length,
          $metadata: { httpStatusCode: 200 },
        };
      }
      throw new Error(`Unexpected command ${name}`);
    },
  } as unknown as S3Client;

  const r2 = createR2Storage({ mode: 's3', bucket: 'loopcraft', s3Client: mockS3 });
  const unusedDiskDir = path.join(os.tmpdir(), `lc-unused-${Date.now()}`);

  const imgCache = new StoreImageCache(unusedDiskDir, 1024 * 1024, {
    objectStorage: r2.scoped('image_cache'),
  });
  let fetches = 0;
  const imgUrl = 'https://is1-ssl.mzstatic.com/image/thumb/Purple211/v4/aa/bb/cc/392x696bb.png';
  const res1 = await imgCache.getOrFetch(imgUrl, 460, (async () => {
    fetches += 1;
    return new Response(new Uint8Array([1, 2, 3, 4]), {
      status: 200,
      headers: { 'content-type': 'image/webp' },
    });
  }) as unknown as typeof fetch);
  assert.equal(res1.cacheStatus, 'MISS');
  assert.equal(fetches, 1);
  assert.equal(fs.existsSync(unusedDiskDir), false); // Zero disk writes!

  // Fresh instance with empty memory cache hits R2 S3 adapter
  const imgCache2 = new StoreImageCache(unusedDiskDir, 1024 * 1024, {
    objectStorage: r2.scoped('image_cache'),
  });
  const res2 = await imgCache2.getOrFetch(imgUrl, 460);
  assert.equal(res2.cacheStatus, 'HIT');
  assert.deepEqual(res2.buffer, Buffer.from([1, 2, 3, 4]));

  // ElementDetectionCache via R2 adapter
  const detCache1 = new ElementDetectionCache(unusedDiskDir, 10, 10, {
    objectStorage: r2.scoped('element_detection_cache'),
  });
  const detKey = ElementDetectionCache.buildKey(Buffer.from('img'), 'en', 'gemini-helium');
  const d1 = await detCache1.getOrCompute(detKey, async () => [
    { id: 'el1', label: 'Hero', layerKind: 'gameplay', box: { x: 10, y: 10, w: 50, h: 50 } },
  ]);
  assert.equal(d1.cached, false);

  const detCache2 = new ElementDetectionCache(unusedDiskDir, 10, 10, {
    objectStorage: r2.scoped('element_detection_cache'),
  });
  const d2 = await detCache2.getOrCompute(detKey, async () => []);
  assert.equal(d2.cached, true);
  assert.equal(d2.elements.length, 1);
  assert.equal(d2.elements[0].label, 'Hero');
});

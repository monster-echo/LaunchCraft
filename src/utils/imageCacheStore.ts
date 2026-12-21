import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { isTrustedStoreImageUrl } from './storeListingParser';
import type { ObjectStorageAdapter } from '../server/r2Storage';

export interface CachedImageMeta {
  contentType: string;
  sourceUrl: string;
  fetchedUrl: string;
  bytes: number;
  cachedAtIso: string;
}

export interface CachedImageResult {
  buffer: Buffer;
  contentType: string;
  etag: string;
  cacheStatus: 'HIT' | 'MISS';
}

export interface StoreImageCacheOptions {
  objectStorage?: ObjectStorageAdapter;
  memoryMaxEntries?: number;
}

const DEFAULT_MAX_BYTES = 500 * 1024 * 1024; // 500 MB cap
const MAX_SINGLE_IMAGE_BYTES = 12 * 1024 * 1024; // 12 MB safety ceiling

/**
 * Optionally rewrites trusted Apple / Google Play CDN URLs to a compact WebP width
 * so marquee & gallery cards load in ~35-60KB instead of 2-3MB PNGs.
 */
export function buildResizedStoreImageUrl(rawUrl: string, targetWidth?: number): string {
  const w = Number(targetWidth || 0);
  if (!Number.isFinite(w) || w < 64 || w > 2400) return rawUrl;
  const clamped = Math.round(w);

  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.toLowerCase();
    if (host.endsWith('.mzstatic.com') || host === 'mzstatic.com') {
      // Match Apple trailing dimension pattern like /392x696bb.png or /1290x2796bb.jpg
      const replaced = parsed.pathname.replace(
        /\/\d+x\d+[a-z0-9-]*\.(png|jpe?g|webp)$/i,
        `/${clamped}x0w.webp`
      );
      if (replaced !== parsed.pathname) {
        parsed.pathname = replaced;
        return parsed.toString();
      }
    }
    if (host === 'play-lh.googleusercontent.com') {
      const base = rawUrl.replace(/=[^/]+$/, '');
      return `${base}=w${clamped}-rw`;
    }
  } catch {
    return rawUrl;
  }
  return rawUrl;
}

function extFromContentType(contentType: string): string {
  const ct = contentType.toLowerCase();
  if (ct.includes('webp')) return 'webp';
  if (ct.includes('png')) return 'png';
  if (ct.includes('avif')) return 'avif';
  return 'jpg';
}

export class StoreImageCache {
  private readonly dir: string;
  private readonly maxBytes: number;
  private readonly objectStorage?: ObjectStorageAdapter;
  private readonly memoryMaxEntries: number;
  private readonly memory = new Map<string, { buffer: Buffer; contentType: string; etag: string }>();
  private readonly inFlight = new Map<string, Promise<CachedImageResult>>();

  constructor(dir: string, maxBytes = DEFAULT_MAX_BYTES, options: StoreImageCacheOptions = {}) {
    this.dir = dir;
    this.maxBytes = maxBytes;
    this.objectStorage = options.objectStorage;
    this.memoryMaxEntries = options.memoryMaxEntries ?? 64;
    if (!this.objectStorage) {
      fs.mkdirSync(this.dir, { recursive: true });
    }
  }

  private getKey(rawUrl: string, width?: number): string {
    const normWidth = Number(width || 0) >= 64 ? Math.round(Number(width)) : 0;
    return crypto.createHash('sha256').update(`${rawUrl}|w=${normWidth}`).digest('hex');
  }

  private remember(key: string, entry: { buffer: Buffer; contentType: string; etag: string }): void {
    if (this.memoryMaxEntries <= 0) return;
    if (this.memory.has(key)) this.memory.delete(key);
    this.memory.set(key, entry);
    while (this.memory.size > this.memoryMaxEntries) {
      const oldest = this.memory.keys().next().value;
      if (oldest === undefined) break;
      this.memory.delete(oldest);
    }
  }

  private readFromDisk(key: string): CachedImageResult | null {
    const metaPath = path.join(this.dir, `${key}.json`);
    if (!fs.existsSync(metaPath)) return null;
    try {
      const meta = JSON.parse(fs.readFileSync(metaPath, 'utf-8')) as CachedImageMeta;
      const ext = extFromContentType(meta.contentType);
      const binPath = path.join(this.dir, `${key}.${ext}`);
      if (!fs.existsSync(binPath)) return null;
      const buffer = fs.readFileSync(binPath);
      // Touch mtime for LRU ordering
      const now = new Date();
      fs.utimesSync(metaPath, now, now);
      return {
        buffer,
        contentType: meta.contentType,
        etag: `"${key.slice(0, 16)}"`,
        cacheStatus: 'HIT',
      };
    } catch {
      return null;
    }
  }

  private writeToDisk(key: string, meta: CachedImageMeta, buffer: Buffer): void {
    try {
      fs.mkdirSync(this.dir, { recursive: true });
      const ext = extFromContentType(meta.contentType);
      fs.writeFileSync(path.join(this.dir, `${key}.${ext}`), buffer);
      fs.writeFileSync(path.join(this.dir, `${key}.json`), JSON.stringify(meta), 'utf-8');
      this.evictIfNeeded();
    } catch {
      // Non-fatal if disk is temporarily read-only
    }
  }

  private async readFromObjectStorage(key: string): Promise<CachedImageResult | null> {
    if (!this.objectStorage) return null;
    try {
      const metaObj = await this.objectStorage.getBuffer(`${key}.json`);
      if (!metaObj) return null;
      const meta = JSON.parse(metaObj.buffer.toString('utf-8')) as CachedImageMeta;
      const ext = extFromContentType(meta.contentType);
      const binObj = await this.objectStorage.getBuffer(`${key}.${ext}`);
      if (!binObj) return null;
      const etag = `"${key.slice(0, 16)}"`;
      this.remember(key, { buffer: binObj.buffer, contentType: meta.contentType, etag });
      return {
        buffer: binObj.buffer,
        contentType: meta.contentType,
        etag,
        cacheStatus: 'HIT',
      };
    } catch {
      return null;
    }
  }

  private async writeToObjectStorage(
    key: string,
    meta: CachedImageMeta,
    buffer: Buffer
  ): Promise<void> {
    if (!this.objectStorage) return;
    const ext = extFromContentType(meta.contentType);
    await Promise.all([
      this.objectStorage.putBuffer(`${key}.${ext}`, buffer, {
        contentType: meta.contentType,
        cacheControl: 'public, max-age=2592000, immutable',
      }),
      this.objectStorage.putBuffer(`${key}.json`, Buffer.from(JSON.stringify(meta), 'utf-8'), {
        contentType: 'application/json; charset=utf-8',
      }),
    ]);
  }

  private evictIfNeeded(): void {
    try {
      const entries = fs
        .readdirSync(this.dir)
        .filter((f) => f.endsWith('.json'))
        .map((metaFile) => {
          const metaPath = path.join(this.dir, metaFile);
          const stat = fs.statSync(metaPath);
          const meta = JSON.parse(fs.readFileSync(metaPath, 'utf-8')) as CachedImageMeta;
          return {
            key: metaFile.slice(0, -5),
            metaPath,
            ext: extFromContentType(meta.contentType),
            bytes: meta.bytes || 0,
            mtimeMs: stat.mtimeMs,
          };
        });

      let totalBytes = entries.reduce((sum, e) => sum + e.bytes, 0);
      if (totalBytes <= this.maxBytes) return;

      entries.sort((a, b) => a.mtimeMs - b.mtimeMs);
      for (const item of entries) {
        if (totalBytes <= this.maxBytes * 0.85) break;
        const binPath = path.join(this.dir, `${item.key}.${item.ext}`);
        if (fs.existsSync(binPath)) fs.unlinkSync(binPath);
        if (fs.existsSync(item.metaPath)) fs.unlinkSync(item.metaPath);
        totalBytes -= item.bytes;
      }
    } catch {
      // Ignore cleanup race conditions
    }
  }

  async getOrFetch(
    rawUrl: string,
    width?: number,
    fetcher: typeof fetch = fetch
  ): Promise<CachedImageResult> {
    if (!isTrustedStoreImageUrl(rawUrl)) {
      throw new Error('Untrusted image host. Only Apple App Store and Google Play CDNs are allowed.');
    }

    const key = this.getKey(rawUrl, width);

    if (this.objectStorage) {
      const mem = this.memory.get(key);
      if (mem) {
        this.remember(key, mem);
        return { ...mem, cacheStatus: 'HIT' };
      }
      const r2Hit = await this.readFromObjectStorage(key);
      if (r2Hit) return r2Hit;
    } else {
      const hit = this.readFromDisk(key);
      if (hit) return hit;
    }

    const pending = this.inFlight.get(key);
    if (pending) return pending;

    const job = (async (): Promise<CachedImageResult> => {
      const resizedUrl = buildResizedStoreImageUrl(rawUrl, width);
      const candidates = resizedUrl !== rawUrl ? [resizedUrl, rawUrl] : [rawUrl];

      let lastErr = 'Failed to fetch image';
      for (const candidate of candidates) {
        try {
          const resp = await fetcher(candidate, {
            headers: {
              Accept: 'image/webp,image/png,image/jpeg,image/*;q=0.8',
              'User-Agent': 'LaunchCraft-Studio-ImageCache/1.0',
            },
          });
          if (!resp.ok) {
            lastErr = `Upstream HTTP ${resp.status}`;
            continue;
          }
          const contentType = resp.headers.get('content-type') || 'image/jpeg';
          if (!contentType.toLowerCase().startsWith('image/')) {
            lastErr = `Unexpected content-type: ${contentType}`;
            continue;
          }
          const buffer = Buffer.from(await resp.arrayBuffer());
          if (buffer.length === 0 || buffer.length > MAX_SINGLE_IMAGE_BYTES) {
            lastErr = `Image size out of bounds (${buffer.length} bytes)`;
            continue;
          }
          const meta: CachedImageMeta = {
            contentType,
            sourceUrl: rawUrl,
            fetchedUrl: candidate,
            bytes: buffer.length,
            cachedAtIso: new Date().toISOString(),
          };
          const etag = `"${key.slice(0, 16)}"`;
          if (this.objectStorage) {
            this.remember(key, { buffer, contentType, etag });
            await this.writeToObjectStorage(key, meta, buffer).catch(() => {});
          } else {
            this.writeToDisk(key, meta, buffer);
          }
          return {
            buffer,
            contentType,
            etag,
            cacheStatus: 'MISS',
          };
        } catch (err) {
          lastErr = err instanceof Error ? err.message : 'Network error';
        }
      }
      throw new Error(lastErr);
    })();

    this.inFlight.set(key, job);
    try {
      return await job;
    } finally {
      this.inFlight.delete(key);
    }
  }
}

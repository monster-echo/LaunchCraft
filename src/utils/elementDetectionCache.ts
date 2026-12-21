import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { DetectedVisualElement } from '../types/storeListing';
import type { ObjectStorageAdapter } from '../server/r2Storage';

interface CachedDetectionRecord {
  version: number;
  createdAt: number;
  elements: DetectedVisualElement[];
}

export interface ElementDetectionCacheOptions {
  objectStorage?: ObjectStorageAdapter;
}

const CACHE_VERSION = 1;

export class ElementDetectionCache {
  private readonly dir: string;
  private readonly maxMemoryEntries: number;
  private readonly maxDiskFiles: number;
  private readonly objectStorage?: ObjectStorageAdapter;
  private readonly memory = new Map<string, DetectedVisualElement[]>();
  private readonly inFlight = new Map<string, Promise<DetectedVisualElement[]>>();

  constructor(
    dir: string,
    maxMemoryEntries = 500,
    maxDiskFiles = 2000,
    options: ElementDetectionCacheOptions = {}
  ) {
    this.dir = dir;
    this.maxMemoryEntries = maxMemoryEntries;
    this.maxDiskFiles = maxDiskFiles;
    this.objectStorage = options.objectStorage;
    if (!this.objectStorage) {
      fs.mkdirSync(this.dir, { recursive: true });
    }
  }

  static buildKey(imageBuffer: Buffer, locale: string, model: string): string {
    return crypto
      .createHash('sha256')
      .update(`v${CACHE_VERSION}|${locale}|${model}|`)
      .update(imageBuffer)
      .digest('hex');
  }

  private filePath(key: string): string {
    return path.join(this.dir, `${key}.json`);
  }

  private remember(key: string, elements: DetectedVisualElement[]): void {
    if (this.memory.has(key)) this.memory.delete(key);
    this.memory.set(key, elements);
    while (this.memory.size > this.maxMemoryEntries) {
      const oldest = this.memory.keys().next().value;
      if (oldest === undefined) break;
      this.memory.delete(oldest);
    }
  }

  get(key: string): DetectedVisualElement[] | null {
    const mem = this.memory.get(key);
    if (mem) {
      this.remember(key, mem);
      return mem;
    }
    if (this.objectStorage) return null;
    const fp = this.filePath(key);
    if (!fs.existsSync(fp)) return null;
    try {
      const parsed = JSON.parse(fs.readFileSync(fp, 'utf8')) as CachedDetectionRecord;
      if (parsed?.version !== CACHE_VERSION || !Array.isArray(parsed.elements)) return null;
      this.remember(key, parsed.elements);
      return parsed.elements;
    } catch {
      return null;
    }
  }

  set(key: string, elements: DetectedVisualElement[]): void {
    this.remember(key, elements);
    if (this.objectStorage) return;
    const fp = this.filePath(key);
    const tmp = `${fp}.${process.pid}.${Date.now()}.tmp`;
    const record: CachedDetectionRecord = {
      version: CACHE_VERSION,
      createdAt: Date.now(),
      elements,
    };
    try {
      fs.writeFileSync(tmp, JSON.stringify(record), 'utf8');
      fs.renameSync(tmp, fp);
      this.pruneDiskIfNeeded();
    } catch {
      try {
        if (fs.existsSync(tmp)) fs.unlinkSync(tmp);
      } catch {
        /* ignore cleanup error */
      }
    }
  }

  async getOrCompute(
    key: string,
    compute: () => Promise<DetectedVisualElement[]>
  ): Promise<{ elements: DetectedVisualElement[]; cached: boolean }> {
    const hit = this.get(key);
    if (hit) return { elements: hit, cached: true };

    if (this.objectStorage) {
      try {
        const obj = await this.objectStorage.getBuffer(`${key}.json`);
        if (obj) {
          const parsed = JSON.parse(obj.buffer.toString('utf8')) as CachedDetectionRecord;
          if (parsed?.version === CACHE_VERSION && Array.isArray(parsed.elements)) {
            this.remember(key, parsed.elements);
            return { elements: parsed.elements, cached: true };
          }
        }
      } catch {
        /* ignore object storage miss */
      }
    }

    const pending = this.inFlight.get(key);
    if (pending) {
      const elements = await pending;
      return { elements, cached: true };
    }

    const promise = (async () => {
      try {
        const elements = await compute();
        if (elements.length > 0) {
          this.set(key, elements);
          if (this.objectStorage) {
            const record: CachedDetectionRecord = {
              version: CACHE_VERSION,
              createdAt: Date.now(),
              elements,
            };
            await this.objectStorage
              .putBuffer(`${key}.json`, Buffer.from(JSON.stringify(record), 'utf8'), {
                contentType: 'application/json; charset=utf-8',
              })
              .catch(() => {});
          }
        }
        return elements;
      } finally {
        this.inFlight.delete(key);
      }
    })();

    this.inFlight.set(key, promise);
    const elements = await promise;
    return { elements, cached: false };
  }

  private pruneDiskIfNeeded(): void {
    try {
      const files = fs
        .readdirSync(this.dir)
        .filter((f) => f.endsWith('.json'))
        .map((name) => {
          const full = path.join(this.dir, name);
          return { full, mtimeMs: fs.statSync(full).mtimeMs };
        });
      if (files.length <= this.maxDiskFiles) return;
      files.sort((a, b) => a.mtimeMs - b.mtimeMs);
      const removeCount = files.length - this.maxDiskFiles;
      for (let i = 0; i < removeCount; i++) {
        try {
          fs.unlinkSync(files[i].full);
        } catch {
          /* ignore */
        }
      }
    } catch {
      /* ignore */
    }
  }
}

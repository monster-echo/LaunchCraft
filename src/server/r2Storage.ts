import {
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
  type S3ClientConfig,
} from '@aws-sdk/client-s3';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

export interface ObjectStorageAdapter {
  getBuffer(key: string): Promise<{ buffer: Buffer; contentType?: string; etag?: string } | null>;
  putBuffer(
    key: string,
    buffer: Buffer,
    options?: { contentType?: string; cacheControl?: string }
  ): Promise<void>;
}

export interface R2GetObjectOptions {
  range?: string;
  ifNoneMatch?: string;
}

export interface R2GetObjectResult {
  status: 200 | 206 | 304 | 416;
  buffer?: Buffer;
  contentType: string;
  etag?: string;
  cacheControl?: string;
  contentLength?: number;
  contentRange?: string;
}

export interface R2HeadObjectResult {
  exists: boolean;
  contentType?: string;
  etag?: string;
  cacheControl?: string;
  contentLength?: number;
}

export type R2StorageMode = 's3' | 'worker' | 'disk';

export interface R2StorageConfig {
  mode?: R2StorageMode;
  accountId?: string;
  endpoint?: string;
  accessKeyId?: string;
  secretAccessKey?: string;
  bucket?: string;
  proxyUrl?: string;
  proxySecret?: string;
  useWorkerProxy?: boolean;
  publicUrl?: string;
  localRootDir?: string;
  generatedDir?: string;
  s3Client?: S3Client;
  fetcher?: typeof fetch;
}

function sanitizeObjectKey(key: string): string {
  if (!key || key.includes('\0') || key.includes('\\')) {
    throw new Error(`Invalid object storage key — Path traversal rejected: ${key}`);
  }
  const clean = key.replace(/^\/+/, '');
  const segments = clean.split('/');
  if (!clean || segments.some((seg) => seg === '' || seg === '.' || seg === '..')) {
    throw new Error(`Invalid object storage key — Path traversal rejected: ${key}`);
  }
  return clean;
}

function validateGeneratedFilename(filename: string): string {
  if (
    !filename ||
    filename === '.' ||
    filename === '..' ||
    filename.includes('/') ||
    filename.includes('\\') ||
    filename.includes('..') ||
    filename.includes('\0') ||
    !/^[a-zA-Z0-9._-]+$/.test(filename)
  ) {
    throw new Error(`Invalid generated filename: ${filename}`);
  }
  return filename;
}

async function streamBodyToBuffer(body: unknown): Promise<Buffer> {
  if (!body) return Buffer.alloc(0);
  if (Buffer.isBuffer(body)) return body;
  if (body instanceof Uint8Array) return Buffer.from(body);
  if (typeof (body as { transformToByteArray?: () => Promise<Uint8Array> }).transformToByteArray === 'function') {
    const arr = await (body as { transformToByteArray: () => Promise<Uint8Array> }).transformToByteArray();
    return Buffer.from(arr);
  }
  const chunks: Buffer[] = [];
  for await (const chunk of body as AsyncIterable<Uint8Array | string>) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : Buffer.from(chunk));
  }
  return Buffer.concat(chunks);
}

function parseByteRange(
  rangeHeader: string,
  totalSize: number
): { start: number; end: number } | 'unsatisfiable' | null {
  const m = /^bytes=(\d*)-(\d*)$/i.exec(rangeHeader.trim());
  if (!m) return null;
  const [, rawStart, rawEnd] = m;
  if (rawStart === '' && rawEnd === '') return null;
  if (totalSize <= 0) return 'unsatisfiable';
  if (rawStart === '') {
    const suffix = Number(rawEnd);
    if (!Number.isFinite(suffix) || suffix <= 0) return 'unsatisfiable';
    return { start: Math.max(0, totalSize - suffix), end: totalSize - 1 };
  }
  const start = Number(rawStart);
  if (!Number.isFinite(start) || start < 0 || start >= totalSize) return 'unsatisfiable';
  const end = rawEnd === '' ? totalSize - 1 : Math.min(totalSize - 1, Number(rawEnd));
  if (!Number.isFinite(end) || end < start) return 'unsatisfiable';
  return { start, end };
}

function inferContentTypeFromKey(key: string): string {
  const ext = path.extname(key).toLowerCase();
  if (ext === '.png') return 'image/png';
  if (ext === '.jpg' || ext === '.jpeg') return 'image/jpeg';
  if (ext === '.webp') return 'image/webp';
  if (ext === '.mp4') return 'video/mp4';
  if (ext === '.json') return 'application/json; charset=utf-8';
  return 'application/octet-stream';
}

export class R2Storage implements ObjectStorageAdapter {
  readonly mode: R2StorageMode;
  readonly bucket: string;
  readonly publicUrl: string;
  private readonly s3Client: S3Client | null = null;
  private readonly proxyUrl: string = '';
  private readonly proxySecret: string = '';
  private readonly fetcher: typeof fetch;
  private readonly localRootDir: string;
  private readonly generatedDir: string;

  constructor(config: R2StorageConfig = {}) {
    const env = process.env;
    this.bucket = (config.bucket ?? env.R2_BUCKET ?? 'loopcraft').trim() || 'loopcraft';
    this.publicUrl = (config.publicUrl ?? env.R2_PUBLIC_URL ?? '').trim().replace(/\/+$/, '');
    this.fetcher = config.fetcher ?? fetch;
    const defaultDataDir = env.DATA_DIR ? path.resolve(env.DATA_DIR) : path.resolve(process.cwd(), 'data');
    this.localRootDir = path.resolve(config.localRootDir ?? defaultDataDir);
    this.generatedDir = path.resolve(config.generatedDir ?? path.join(this.localRootDir, 'generated_assets'));

    const accessKeyId = (config.accessKeyId ?? env.R2_ACCESS_KEY_ID ?? '').trim();
    const secretAccessKey = (config.secretAccessKey ?? env.R2_SECRET_ACCESS_KEY ?? '').trim();
    const accountId = (config.accountId ?? env.R2_ACCOUNT_ID ?? '').trim();
    const endpoint = (
      config.endpoint ??
      env.R2_ENDPOINT ??
      (accountId ? `https://${accountId}.r2.cloudflarestorage.com` : '')
    ).trim();
    const proxyUrl = (config.proxyUrl ?? env.D1_PROXY_URL ?? '').trim().replace(/\/+$/, '');
    const proxySecret = (config.proxySecret ?? env.D1_PROXY_SECRET ?? '').trim();
    const useWorkerProxy = config.useWorkerProxy ?? env.R2_USE_WORKER_PROXY === '1';

    let mode = config.mode;
    if (!mode) {
      if (useWorkerProxy && proxyUrl && proxySecret) {
        mode = 'worker';
      } else if (config.s3Client || (accessKeyId && secretAccessKey && endpoint)) {
        mode = 's3';
      } else if (proxyUrl && proxySecret) {
        mode = 'worker';
      } else {
        mode = 'disk';
      }
    }
    this.mode = mode;

    if (this.mode === 's3') {
      if (config.s3Client) {
        this.s3Client = config.s3Client;
      } else {
        if (!accessKeyId || !secretAccessKey || !endpoint) {
          throw new Error('R2 S3 mode requires R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, and R2_ACCOUNT_ID/R2_ENDPOINT.');
        }
        const s3Config: S3ClientConfig = {
          region: 'auto',
          endpoint,
          forcePathStyle: true,
          credentials: {
            accessKeyId,
            secretAccessKey,
          },
        };
        this.s3Client = new S3Client(s3Config);
      }
    } else if (this.mode === 'worker') {
      if (!proxyUrl || !proxySecret) {
        throw new Error('R2 Worker proxy mode requires D1_PROXY_URL and D1_PROXY_SECRET.');
      }
      this.proxyUrl = proxyUrl;
      this.proxySecret = proxySecret;
    } else {
      fs.mkdirSync(this.generatedDir, { recursive: true });
    }
  }

  get isRemote(): boolean {
    return this.mode === 's3' || this.mode === 'worker';
  }

  private resolveLocalPath(cleanKey: string): string {
    const baseDir = cleanKey.startsWith('generated/') ? this.generatedDir : this.localRootDir;
    const rel = cleanKey.startsWith('generated/') ? cleanKey.slice('generated/'.length) : cleanKey;
    const target = path.resolve(baseDir, rel);
    if (!target.startsWith(baseDir + path.sep)) {
      throw new Error(`Path traversal rejected for key: ${cleanKey}`);
    }
    return target;
  }

  private encodeKeyPath(cleanKey: string): string {
    return cleanKey
      .split('/')
      .map((seg) => encodeURIComponent(seg))
      .join('/');
  }

  async putObject(
    key: string,
    body: Buffer,
    options?: { contentType?: string; cacheControl?: string }
  ): Promise<{ etag?: string }> {
    const cleanKey = sanitizeObjectKey(key);
    const contentType = options?.contentType || inferContentTypeFromKey(cleanKey);
    const cacheControl = options?.cacheControl;

    if (this.mode === 's3' && this.s3Client) {
      const resp = await this.s3Client.send(
        new PutObjectCommand({
          Bucket: this.bucket,
          Key: cleanKey,
          Body: body,
          ContentType: contentType,
          ...(cacheControl ? { CacheControl: cacheControl } : {}),
        })
      );
      return { etag: resp.ETag };
    }

    if (this.mode === 'worker') {
      const headers: Record<string, string> = {
        Authorization: `Bearer ${this.proxySecret}`,
        'Content-Type': contentType,
      };
      if (cacheControl) headers['Cache-Control'] = cacheControl;
      const resp = await this.fetcher(`${this.proxyUrl}/r2/${this.encodeKeyPath(cleanKey)}`, {
        method: 'PUT',
        headers,
        body: new Uint8Array(body),
      });
      if (!resp.ok) {
        const text = await resp.text().catch(() => '');
        throw new Error(`Worker R2 PUT failed (${resp.status}): ${text}`);
      }
      const json = (await resp.json().catch(() => ({}))) as { etag?: string };
      return { etag: json.etag };
    }

    const filePath = this.resolveLocalPath(cleanKey);
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, body);
    const etag = `"${crypto.createHash('md5').update(body).digest('hex')}"`;
    return { etag };
  }

  async headObject(key: string): Promise<R2HeadObjectResult> {
    const cleanKey = sanitizeObjectKey(key);

    if (this.mode === 's3' && this.s3Client) {
      try {
        const resp = await this.s3Client.send(
          new HeadObjectCommand({ Bucket: this.bucket, Key: cleanKey })
        );
        return {
          exists: true,
          contentType: resp.ContentType || inferContentTypeFromKey(cleanKey),
          etag: resp.ETag,
          cacheControl: resp.CacheControl,
          contentLength: typeof resp.ContentLength === 'number' ? resp.ContentLength : undefined,
        };
      } catch (err) {
        const status = (err as { $metadata?: { httpStatusCode?: number }; name?: string })?.$metadata?.httpStatusCode;
        const name = (err as { name?: string })?.name;
        if (status === 404 || name === 'NotFound' || name === 'NoSuchKey') {
          return { exists: false };
        }
        throw err;
      }
    }

    if (this.mode === 'worker') {
      const resp = await this.fetcher(`${this.proxyUrl}/r2/${this.encodeKeyPath(cleanKey)}`, {
        method: 'HEAD',
        headers: { Authorization: `Bearer ${this.proxySecret}` },
      });
      if (resp.status === 404) return { exists: false };
      if (!resp.ok) throw new Error(`Worker R2 HEAD failed (${resp.status})`);
      const rawContentLength = resp.headers.get('content-length');
      const parsedLen =
        rawContentLength !== null && rawContentLength.trim() !== ''
          ? Number(rawContentLength)
          : NaN;
      return {
        exists: true,
        contentType: resp.headers.get('content-type') || inferContentTypeFromKey(cleanKey),
        etag: resp.headers.get('etag') || undefined,
        cacheControl: resp.headers.get('cache-control') || undefined,
        contentLength: Number.isFinite(parsedLen) ? parsedLen : undefined,
      };
    }

    const filePath = this.resolveLocalPath(cleanKey);
    if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
      return { exists: false };
    }
    const stat = fs.statSync(filePath);
    return {
      exists: true,
      contentType: inferContentTypeFromKey(cleanKey),
      contentLength: stat.size,
      etag: `"${stat.size.toString(16)}-${Math.round(stat.mtimeMs).toString(16)}"`,
    };
  }

  async getObject(key: string, options: R2GetObjectOptions = {}): Promise<R2GetObjectResult | null> {
    const cleanKey = sanitizeObjectKey(key);

    if (this.mode === 's3' && this.s3Client) {
      try {
        const resp = await this.s3Client.send(
          new GetObjectCommand({
            Bucket: this.bucket,
            Key: cleanKey,
            ...(options.range ? { Range: options.range } : {}),
            ...(options.ifNoneMatch ? { IfNoneMatch: options.ifNoneMatch } : {}),
          })
        );
        const buffer = await streamBodyToBuffer(resp.Body);
        const isPartial = Boolean(resp.ContentRange) || resp.$metadata?.httpStatusCode === 206;
        return {
          status: isPartial ? 206 : 200,
          buffer,
          contentType: resp.ContentType || inferContentTypeFromKey(cleanKey),
          etag: resp.ETag,
          cacheControl: resp.CacheControl,
          contentLength: typeof resp.ContentLength === 'number' ? resp.ContentLength : buffer.length,
          contentRange: resp.ContentRange,
        };
      } catch (err) {
        const status = (err as { $metadata?: { httpStatusCode?: number }; name?: string })?.$metadata?.httpStatusCode;
        const name = (err as { name?: string })?.name;
        if (status === 304) {
          return { status: 304, contentType: inferContentTypeFromKey(cleanKey), etag: options.ifNoneMatch };
        }
        if (status === 416) {
          return { status: 416, contentType: inferContentTypeFromKey(cleanKey) };
        }
        if (status === 404 || name === 'NotFound' || name === 'NoSuchKey') {
          return null;
        }
        throw err;
      }
    }

    if (this.mode === 'worker') {
      const headers: Record<string, string> = {
        Authorization: `Bearer ${this.proxySecret}`,
      };
      if (options.range) headers.Range = options.range;
      if (options.ifNoneMatch) headers['If-None-Match'] = options.ifNoneMatch;
      const resp = await this.fetcher(`${this.proxyUrl}/r2/${this.encodeKeyPath(cleanKey)}`, {
        method: 'GET',
        headers,
      });
      if (resp.status === 404) return null;
      if (resp.status === 304) {
        return {
          status: 304,
          contentType: resp.headers.get('content-type') || inferContentTypeFromKey(cleanKey),
          etag: resp.headers.get('etag') || options.ifNoneMatch,
        };
      }
      if (resp.status === 416) {
        return {
          status: 416,
          contentType: inferContentTypeFromKey(cleanKey),
          contentRange: resp.headers.get('content-range') || undefined,
        };
      }
      if (!resp.ok) {
        throw new Error(`Worker R2 GET failed (${resp.status})`);
      }
      const buffer = Buffer.from(await resp.arrayBuffer());
      const rawContentLength = resp.headers.get('content-length');
      const parsedLen =
        rawContentLength !== null && rawContentLength.trim() !== ''
          ? Number(rawContentLength)
          : NaN;
      return {
        status: resp.status === 206 ? 206 : 200,
        buffer,
        contentType: resp.headers.get('content-type') || inferContentTypeFromKey(cleanKey),
        etag: resp.headers.get('etag') || undefined,
        cacheControl: resp.headers.get('cache-control') || undefined,
        contentLength: Number.isFinite(parsedLen) ? parsedLen : buffer.length,
        contentRange: resp.headers.get('content-range') || undefined,
      };
    }

    const filePath = this.resolveLocalPath(cleanKey);
    if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
      return null;
    }
    const raw = fs.readFileSync(filePath);
    const etag = `"${crypto.createHash('md5').update(raw).digest('hex')}"`;
    if (options.ifNoneMatch && options.ifNoneMatch.split(',').some((t) => t.trim() === etag || t.trim() === '*')) {
      return { status: 304, contentType: inferContentTypeFromKey(cleanKey), etag };
    }
    if (options.range) {
      const parsed = parseByteRange(options.range, raw.length);
      if (parsed === 'unsatisfiable') {
        return {
          status: 416,
          contentType: inferContentTypeFromKey(cleanKey),
          contentRange: `bytes */${raw.length}`,
        };
      }
      if (parsed) {
        const slice = raw.subarray(parsed.start, parsed.end + 1);
        return {
          status: 206,
          buffer: slice,
          contentType: inferContentTypeFromKey(cleanKey),
          etag,
          contentLength: slice.length,
          contentRange: `bytes ${parsed.start}-${parsed.end}/${raw.length}`,
        };
      }
    }
    return {
      status: 200,
      buffer: raw,
      contentType: inferContentTypeFromKey(cleanKey),
      etag,
      contentLength: raw.length,
    };
  }

  async putGenerated(filename: string, buffer: Buffer, contentType?: string): Promise<void> {
    const cleanName = validateGeneratedFilename(filename);
    await this.putObject(`generated/${cleanName}`, buffer, {
      contentType: contentType || inferContentTypeFromKey(cleanName),
      cacheControl: 'public, max-age=31536000, immutable',
    });
  }

  async getGenerated(filename: string, options?: R2GetObjectOptions): Promise<R2GetObjectResult | null> {
    const cleanName = validateGeneratedFilename(filename);
    return this.getObject(`generated/${cleanName}`, options);
  }

  async getBuffer(key: string): Promise<{ buffer: Buffer; contentType?: string; etag?: string } | null> {
    const res = await this.getObject(key);
    if (!res || res.status !== 200 || !res.buffer) return null;
    return {
      buffer: res.buffer,
      contentType: res.contentType,
      etag: res.etag,
    };
  }

  async putBuffer(
    key: string,
    buffer: Buffer,
    options?: { contentType?: string; cacheControl?: string }
  ): Promise<void> {
    await this.putObject(key, buffer, options);
  }

  scoped(prefix: string): ObjectStorageAdapter {
    const cleanPrefix = prefix.replace(/^\/+|\/+$/g, '');
    return {
      getBuffer: (key: string) => this.getBuffer(`${cleanPrefix}/${key.replace(/^\/+/, '')}`),
      putBuffer: (key: string, buffer: Buffer, options?: { contentType?: string; cacheControl?: string }) =>
        this.putBuffer(`${cleanPrefix}/${key.replace(/^\/+/, '')}`, buffer, options),
    };
  }
}

export function createR2Storage(config: R2StorageConfig = {}): R2Storage {
  return new R2Storage(config);
}

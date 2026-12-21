interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  first<T = Record<string, unknown>>(colName?: string): Promise<T | null>;
  run<T = Record<string, unknown>>(): Promise<D1Result<T>>;
  all<T = Record<string, unknown>>(): Promise<D1Result<T>>;
}

interface D1Result<T = Record<string, unknown>> {
  results: T[];
  success: boolean;
  meta: {
    changes?: number;
    last_row_id?: number;
    duration?: number;
    rows_read?: number;
    rows_written?: number;
  };
}

interface D1Database {
  prepare(query: string): D1PreparedStatement;
  batch<T = Record<string, unknown>>(statements: D1PreparedStatement[]): Promise<D1Result<T>[]>;
}

interface R2HttpMetadata {
  contentType?: string;
  cacheControl?: string;
}

interface R2Object {
  key: string;
  size: number;
  etag: string;
  httpEtag: string;
  httpMetadata?: R2HttpMetadata;
  writeHttpMetadata(headers: Headers): void;
}

interface R2ObjectBody extends R2Object {
  body: ReadableStream;
}

interface R2Bucket {
  head(key: string): Promise<R2Object | null>;
  get(
    key: string,
    options?: { range?: { offset: number; length?: number } | { suffix: number } }
  ): Promise<R2ObjectBody | null>;
  put(
    key: string,
    value: ReadableStream | ArrayBuffer | string | null,
    options?: { httpMetadata?: R2HttpMetadata }
  ): Promise<R2Object>;
  delete(keys: string | string[]): Promise<void>;
}

export interface Env {
  DB: D1Database;
  BUCKET: R2Bucket;
  D1_PROXY_SECRET: string;
}

interface RpcStatement {
  sql: string;
  params?: unknown[];
}

interface RpcPayload {
  action: 'first' | 'all' | 'run' | 'batch';
  sql?: string;
  params?: unknown[];
  statements?: RpcStatement[];
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
}

async function constantTimeBearerEqual(authHeader: string | null, secret: string): Promise<boolean> {
  if (!authHeader || !secret) return false;
  const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
  if (!match) return false;
  const provided = match[1].trim();
  const enc = new TextEncoder();
  const [hashA, hashB] = await Promise.all([
    crypto.subtle.digest('SHA-256', enc.encode(provided)),
    crypto.subtle.digest('SHA-256', enc.encode(secret)),
  ]);
  const a = new Uint8Array(hashA);
  const b = new Uint8Array(hashB);
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

function parseRangeHeader(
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
    const start = Math.max(0, totalSize - suffix);
    return { start, end: totalSize - 1 };
  }

  const start = Number(rawStart);
  if (!Number.isFinite(start) || start < 0 || start >= totalSize) {
    return 'unsatisfiable';
  }
  const end = rawEnd === '' ? totalSize - 1 : Math.min(totalSize - 1, Number(rawEnd));
  if (!Number.isFinite(end) || end < start) {
    return 'unsatisfiable';
  }
  return { start, end };
}

function normalizeR2Key(rawPathname: string): string | null {
  const stripped = rawPathname.slice('/r2/'.length);
  if (!stripped) return null;
  let decoded: string;
  try {
    decoded = decodeURIComponent(stripped);
  } catch {
    return null;
  }
  const clean = decoded.replace(/^\/+/, '');
  if (!clean || clean.includes('..') || clean.includes('\0')) return null;
  return clean;
}

function etagMatches(ifNoneMatch: string | null, httpEtag: string, rawEtag: string): boolean {
  if (!ifNoneMatch) return false;
  const candidates = ifNoneMatch.split(',').map((s) => s.trim());
  return candidates.some((c) => c === '*' || c === httpEtag || c === rawEtag || c === `"${rawEtag}"`);
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (request.method === 'GET' && url.pathname === '/health') {
      return jsonResponse({ ok: true, service: 'launchcraft-d1-proxy' });
    }

    const authorized = await constantTimeBearerEqual(request.headers.get('authorization'), env.D1_PROXY_SECRET || '');
    if (!authorized) {
      return jsonResponse({ ok: false, error: 'Unauthorized' }, 401);
    }

    if (url.pathname === '/rpc' && request.method === 'POST') {
      let body: RpcPayload;
      try {
        body = (await request.json()) as RpcPayload;
      } catch {
        return jsonResponse({ ok: false, error: 'Invalid JSON payload' }, 400);
      }

      try {
        if (body.action === 'batch') {
          const stmts = Array.isArray(body.statements) ? body.statements : [];
          if (stmts.length === 0) {
            return jsonResponse({ ok: true, results: [] });
          }
          const prepared = stmts.map((s) =>
            env.DB.prepare(s.sql).bind(...(Array.isArray(s.params) ? s.params : []))
          );
          const results = await env.DB.batch(prepared);
          return jsonResponse({ ok: true, results });
        }

        if (!body.sql) {
          return jsonResponse({ ok: false, error: 'Missing sql' }, 400);
        }

        const stmt = env.DB.prepare(body.sql).bind(...(Array.isArray(body.params) ? body.params : []));
        if (body.action === 'first') {
          const row = await stmt.first();
          return jsonResponse({ ok: true, row: row ?? null });
        }
        if (body.action === 'all') {
          const res = await stmt.all();
          return jsonResponse({ ok: true, results: res.results || [], meta: res.meta || {} });
        }
        if (body.action === 'run') {
          const res = await stmt.run();
          return jsonResponse({ ok: true, results: res.results || [], meta: res.meta || {} });
        }
        return jsonResponse({ ok: false, error: `Unsupported action: ${String(body.action)}` }, 400);
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        const isConstraint =
          /constraint failed|sqlite_constraint|unique|check/i.test(message);
        return jsonResponse(
          { ok: false, error: message },
          isConstraint ? 409 : 400
        );
      }
    }

    if (url.pathname.startsWith('/r2/')) {
      const key = normalizeR2Key(url.pathname);
      if (!key) {
        return jsonResponse({ ok: false, error: 'Invalid object key' }, 400);
      }

      if (request.method === 'HEAD') {
        const obj = await env.BUCKET.head(key);
        if (!obj) return new Response(null, { status: 404 });
        const headers = new Headers();
        obj.writeHttpMetadata(headers);
        if (!headers.has('Content-Type')) headers.set('Content-Type', 'application/octet-stream');
        headers.set('ETag', obj.httpEtag || `"${obj.etag}"`);
        headers.set('Content-Length', String(obj.size));
        headers.set('Accept-Ranges', 'bytes');
        return new Response(null, { status: 200, headers });
      }

      if (request.method === 'GET') {
        const rangeHeader = request.headers.get('range');
        if (rangeHeader) {
          const headObj = await env.BUCKET.head(key);
          if (!headObj) return jsonResponse({ ok: false, error: 'Not found' }, 404);
          if (etagMatches(request.headers.get('if-none-match'), headObj.httpEtag, headObj.etag)) {
            const headers = new Headers();
            headers.set('ETag', headObj.httpEtag || `"${headObj.etag}"`);
            return new Response(null, { status: 304, headers });
          }
          const parsed = parseRangeHeader(rangeHeader, headObj.size);
          if (parsed === 'unsatisfiable') {
            return new Response(null, {
              status: 416,
              headers: { 'Content-Range': `bytes */${headObj.size}` },
            });
          }
          if (parsed) {
            const length = parsed.end - parsed.start + 1;
            const obj = await env.BUCKET.get(key, {
              range: { offset: parsed.start, length },
            });
            if (!obj) return jsonResponse({ ok: false, error: 'Not found' }, 404);
            const headers = new Headers();
            obj.writeHttpMetadata(headers);
            if (!headers.has('Content-Type')) headers.set('Content-Type', 'application/octet-stream');
            headers.set('ETag', obj.httpEtag || `"${obj.etag}"`);
            headers.set('Accept-Ranges', 'bytes');
            headers.set('Content-Range', `bytes ${parsed.start}-${parsed.end}/${headObj.size}`);
            headers.set('Content-Length', String(length));
            return new Response(obj.body, { status: 206, headers });
          }
        }

        const obj = await env.BUCKET.get(key);
        if (!obj) return jsonResponse({ ok: false, error: 'Not found' }, 404);
        if (etagMatches(request.headers.get('if-none-match'), obj.httpEtag, obj.etag)) {
          const headers = new Headers();
          headers.set('ETag', obj.httpEtag || `"${obj.etag}"`);
          return new Response(null, { status: 304, headers });
        }
        const headers = new Headers();
        obj.writeHttpMetadata(headers);
        if (!headers.has('Content-Type')) headers.set('Content-Type', 'application/octet-stream');
        headers.set('ETag', obj.httpEtag || `"${obj.etag}"`);
        headers.set('Content-Length', String(obj.size));
        headers.set('Accept-Ranges', 'bytes');
        return new Response(obj.body, { status: 200, headers });
      }

      if (request.method === 'PUT') {
        const contentType = request.headers.get('content-type') || 'application/octet-stream';
        const cacheControl = request.headers.get('cache-control') || undefined;
        const obj = await env.BUCKET.put(key, request.body, {
          httpMetadata: {
            contentType,
            ...(cacheControl ? { cacheControl } : {}),
          },
        });
        return jsonResponse({
          ok: true,
          key,
          size: obj.size,
          etag: obj.httpEtag || `"${obj.etag}"`,
        });
      }

      if (request.method === 'DELETE') {
        await env.BUCKET.delete(key);
        return jsonResponse({ ok: true, key });
      }
    }

    return jsonResponse({ ok: false, error: 'Not found' }, 404);
  },
};

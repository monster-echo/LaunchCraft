import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { LocalSqliteD1Client, WorkerD1Client } from '../server/db';
import { D1Store } from '../server/d1Store';
import { R2Storage } from '../server/r2Storage';
import { signSessionJwt } from '../server/auth';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..', '..');

const TEST_WORKER_SECRET = 'challenger_worker_secret_0123456789abcdef';
const TEST_JWT_SECRET = 'challenger_jwt_secret_0123456789abcdef0123456789abcdef';
const TEST_OTP_PEPPER = 'challenger_otp_pepper_0123456789abcdef0123456789abcdef';
const TEST_ENC_SECRET = 'challenger_enc_secret_0123456789abcdef0123456789abcdef';

async function startMockWorkerHttpServer() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec('PRAGMA foreign_keys = ON;');
  const migrationsDir = path.join(REPO_ROOT, 'migrations');
  for (const file of fs.readdirSync(migrationsDir).filter((f) => f.endsWith('.sql')).sort()) {
    sqlite.exec(fs.readFileSync(path.join(migrationsDir, file), 'utf-8'));
  }
  sqlite.exec('PRAGMA foreign_keys = ON;');

  const r2Objects = new Map<
    string,
    { body: Buffer; contentType: string; cacheControl?: string; etag: string }
  >();
  let omitContentLength = false;
  let forceRpc502 = false;

  const srv = http.createServer(async (req, res) => {
    const url = new URL(req.url || '/', 'http://127.0.0.1');
    if (req.method === 'GET' && url.pathname === '/health') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true }));
      return;
    }

    if (req.headers.authorization !== `Bearer ${TEST_WORKER_SECRET}`) {
      res.writeHead(401, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: false, error: 'Unauthorized' }));
      return;
    }

    if (url.pathname === '/rpc' && req.method === 'POST') {
      if (forceRpc502) {
        res.writeHead(502, { 'Content-Type': 'text/html' });
        res.end('<html>Bad Gateway</html>');
        return;
      }
      const chunks: Buffer[] = [];
      for await (const c of req) chunks.push(Buffer.from(c));
      const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      // Intentional async delay to force interleaving across concurrent callers
      await new Promise((r) => setTimeout(r, 12));

      try {
        if (body.action === 'batch') {
          sqlite.exec('BEGIN IMMEDIATE');
          try {
            const results = [];
            for (const s of body.statements || []) {
              const stmt = sqlite.prepare(s.sql);
              const params = s.params || [];
              if (/\bRETURNING\b/i.test(s.sql) || /^\s*(SELECT|PRAGMA)\b/i.test(s.sql)) {
                const rows = stmt.all(...params).map((r) => ({ ...r }));
                results.push({ results: rows, success: true, meta: { changes: rows.length } });
              } else {
                const info = stmt.run(...params);
                results.push({
                  results: [],
                  success: true,
                  meta: { changes: Number(info.changes ?? 0) },
                });
              }
            }
            sqlite.exec('COMMIT');
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ ok: true, results }));
          } catch (e) {
            try {
              sqlite.exec('ROLLBACK');
            } catch {
              // ignore
            }
            throw e;
          }
          return;
        }

        const stmt = sqlite.prepare(body.sql);
        const params = body.params || [];
        if (body.action === 'first') {
          const row = stmt.get(...params);
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ ok: true, row: row ? { ...row } : null }));
          return;
        }
        if (body.action === 'all') {
          const rows = stmt.all(...params).map((r) => ({ ...r }));
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ ok: true, results: rows, meta: {} }));
          return;
        }
        if (body.action === 'run') {
          if (/\bRETURNING\b/i.test(body.sql)) {
            const rows = stmt.all(...params).map((r) => ({ ...r }));
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ ok: true, results: rows, meta: { changes: rows.length } }));
          } else {
            const info = stmt.run(...params);
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(
              JSON.stringify({
                ok: true,
                results: [],
                meta: { changes: Number(info.changes ?? 0) },
              })
            );
          }
          return;
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        const isConstraint = /constraint failed|sqlite_constraint|unique|check/i.test(msg);
        res.writeHead(isConstraint ? 409 : 400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false, error: `D1_ERROR: ${msg}` }));
        return;
      }
    }

    if (url.pathname.startsWith('/r2/')) {
      const key = decodeURIComponent(url.pathname.slice('/r2/'.length));
      if (req.method === 'PUT') {
        const chunks: Buffer[] = [];
        for await (const c of req) chunks.push(Buffer.from(c));
        const buf = Buffer.concat(chunks);
        const etag = `"r2-${buf.length}"`;
        r2Objects.set(key, {
          body: buf,
          contentType: String(req.headers['content-type'] || 'application/octet-stream'),
          cacheControl: req.headers['cache-control'] ? String(req.headers['cache-control']) : undefined,
          etag,
        });
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: true, key, etag }));
        return;
      }
      const obj = r2Objects.get(key);
      if (!obj) {
        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false, error: 'Not found' }));
        return;
      }
      if (req.method === 'HEAD') {
        res.writeHead(200, {
          'Content-Type': obj.contentType,
          ETag: obj.etag,
          ...(omitContentLength ? {} : { 'Content-Length': String(obj.body.length) }),
        });
        res.end();
        return;
      }
      if (req.method === 'GET') {
        if (req.headers['if-none-match'] === obj.etag) {
          res.writeHead(304, { ETag: obj.etag });
          res.end();
          return;
        }
        const range = req.headers.range;
        if (range) {
          const m = /^bytes=(\d*)-(\d*)$/.exec(String(range));
          if (m) {
            const start = m[1] ? Number(m[1]) : Math.max(0, obj.body.length - Number(m[2]));
            const end =
              m[1] && m[2] ? Math.min(obj.body.length - 1, Number(m[2])) : obj.body.length - 1;
            if (start >= obj.body.length || end < start) {
              res.writeHead(416, { 'Content-Range': `bytes */${obj.body.length}` });
              res.end();
              return;
            }
            const slice = obj.body.subarray(start, end + 1);
            res.writeHead(206, {
              'Content-Type': obj.contentType,
              ETag: obj.etag,
              'Content-Range': `bytes ${start}-${end}/${obj.body.length}`,
              'Content-Length': String(slice.length),
            });
            res.end(slice);
            return;
          }
        }
        if (omitContentLength) {
          res.writeHead(200, { 'Content-Type': obj.contentType, ETag: obj.etag });
          res.write(obj.body);
          res.end();
          return;
        }
        res.writeHead(200, {
          'Content-Type': obj.contentType,
          ETag: obj.etag,
          'Content-Length': String(obj.body.length),
        });
        res.end(obj.body);
        return;
      }
    }

    res.writeHead(404);
    res.end();
  });

  srv.listen(0, '127.0.0.1');
  await once(srv, 'listening');
  const addr = srv.address() as { port: number };
  return {
    baseUrl: `http://127.0.0.1:${addr.port}`,
    setOmitContentLength: (v: boolean) => {
      omitContentLength = v;
    },
    setForceRpc502: (v: boolean) => {
      forceRpc502 = v;
    },
    close: async () => {
      sqlite.close();
      await new Promise<void>((r) => srv.close(() => r()));
    },
  };
}

async function allocateFreePort(): Promise<number> {
  const srv = net.createServer();
  srv.listen(0, '127.0.0.1');
  await once(srv, 'listening');
  const addr = srv.address() as { port: number };
  await new Promise<void>((r) => srv.close(() => r()));
  return addr.port;
}

async function waitForServerReady(baseUrl: string, child: ChildProcess, logs: string[]): Promise<void> {
  const deadline = Date.now() + 15_000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      throw new Error(`server.ts exited early (${child.exitCode}):\n${logs.join('')}`);
    }
    try {
      const resp = await fetch(`${baseUrl}/api/health`);
      if (resp.ok) return;
    } catch {
      // poll
    }
    await new Promise((r) => setTimeout(r, 80));
  }
  throw new Error(`Timed out waiting for server at ${baseUrl}:\n${logs.join('')}`);
}

test('Concurrency probes: boundary chargeCredits, idempotent topUpCredits, and consumeEmailOtp race safety (SQLite + async Worker HTTP)', async (t) => {
  const worker = await startMockWorkerHttpServer();
  const localDb = new LocalSqliteD1Client(':memory:');
  t.after(async () => {
    localDb.close();
    await worker.close();
  });

  for (const [label, db] of [
    ['sqlite', localDb],
    ['worker-http', new WorkerD1Client(worker.baseUrl, TEST_WORKER_SECRET)],
  ] as const) {
    const store = new D1Store(db, TEST_ENC_SECRET);

    // 1. Exact boundary chargeCredits: balance=10, 5 concurrent charges of 6 -> strictly 1 succeeds, 4 fail
    const user = await store.upsertUserFromEmail(`boundary_${label}@example.com`, 'Boundary');
    const drain = await store.chargeCredits({ userId: user.id, action: 'drain', costCents: 65 });
    assert.equal(drain.ok, true);
    assert.equal(drain.balanceCents, 10);

    const chargeResults = await Promise.all(
      Array.from({ length: 5 }, (_, i) =>
        store.chargeCredits({ userId: user.id, action: `race_charge_${i}`, costCents: 6 })
      )
    );
    assert.equal(chargeResults.filter((r) => r.ok).length, 1, `${label}: strictly 1 charge succeeds`);
    assert.equal(
      chargeResults.filter((r) => !r.ok && r.insufficientBalance).length,
      4,
      `${label}: 4 fail insufficientBalance`
    );

    const afterCharge = await store.getUserById(user.id);
    assert.equal(afterCharge?.balanceCents, 4);
    assert.equal(afterCharge?.spentCents, 71);
    const txs = await store.getRecentTransactions(user.id, 50);
    assert.equal(txs.filter((tx) => tx.action.startsWith('race_charge_')).length, 1);

    // 2. Parallel topUpCredits with identical idempotencyKey -> strictly 1 non-duplicate
    const topupResults = await Promise.all(
      Array.from({ length: 5 }, () =>
        store.topUpCredits({
          ownerId: user.id,
          addCents: 500,
          provider: 'creem',
          skuId: 'pack_5',
          idempotencyKey: `idem_race_${label}`,
        })
      )
    );
    assert.equal(topupResults.filter((r) => r.ok && !r.duplicate).length, 1);
    assert.equal(topupResults.filter((r) => r.ok && r.duplicate).length, 4);
    const afterTopup = await store.getUserById(user.id);
    assert.equal(afterTopup?.balanceCents, 504);
    assert.equal(afterTopup?.grantedCents, 575);

    // 3. Parallel consumeEmailOtp with identical valid OTP -> strictly 1 succeeds
    const otpEmail = `otp_race_${label}@example.com`;
    await store.createEmailOtp({
      emailNormalized: otpEmail,
      code: '246810',
      pepper: TEST_OTP_PEPPER,
      requestIp: '203.0.113.10',
    });
    const otpResults = await Promise.all(
      Array.from({ length: 5 }, () =>
        store.consumeEmailOtp({
          emailNormalized: otpEmail,
          code: '246810',
          pepper: TEST_OTP_PEPPER,
        })
      )
    );
    assert.equal(otpResults.filter((r) => r.ok).length, 1);
    assert.equal(otpResults.filter((r) => !r.ok && r.reason === 'already_used').length, 4);
  }
});

test('Worker RPC transport: auth, HTTP error propagation, Range 206/416, 304, and chunked Content-Length fallback', async (t) => {
  const worker = await startMockWorkerHttpServer();
  t.after(async () => {
    await worker.close();
  });

  // Auth failure propagation
  const badDb = new WorkerD1Client(worker.baseUrl, 'wrong-secret');
  await assert.rejects(() => badDb.queryFirst('SELECT 1;'), /Unauthorized/);

  // Non-JSON 502 error propagation
  const goodDb = new WorkerD1Client(worker.baseUrl, TEST_WORKER_SECRET);
  worker.setForceRpc502(true);
  await assert.rejects(() => goodDb.queryFirst('SELECT 1;'), /HTTP 502/);
  worker.setForceRpc502(false);

  // R2 Worker RPC transport
  const r2 = new R2Storage({
    mode: 'worker',
    proxyUrl: worker.baseUrl,
    proxySecret: TEST_WORKER_SECRET,
  });
  const payload = Buffer.from('0123456789ABCDEF', 'utf-8');
  await r2.putGenerated('nb3_transport_probe.png', payload, 'image/png');

  const head = await r2.headObject('generated/nb3_transport_probe.png');
  assert.equal(head.exists, true);
  assert.equal(head.contentLength, 16);

  const partial = await r2.getGenerated('nb3_transport_probe.png', { range: 'bytes=4-7' });
  assert.equal(partial?.status, 206);
  assert.equal(partial?.buffer?.toString('utf-8'), '4567');
  assert.equal(partial?.contentRange, 'bytes 4-7/16');

  const oob = await r2.getGenerated('nb3_transport_probe.png', { range: 'bytes=99-120' });
  assert.equal(oob?.status, 416);

  const notMod = await r2.getGenerated('nb3_transport_probe.png', { ifNoneMatch: head.etag });
  assert.equal(notMod?.status, 304);

  // Regression: when Worker HTTP response uses chunked encoding (omits Content-Length),
  // R2Storage must NOT report contentLength: 0 from Number(null) === 0!
  worker.setOmitContentLength(true);
  const chunkedGet = await r2.getGenerated('nb3_transport_probe.png');
  assert.equal(chunkedGet?.status, 200);
  assert.equal(chunkedGet?.buffer?.length, 16);
  assert.equal(
    chunkedGet?.contentLength,
    16,
    'getObject must fall back to buffer.length when Content-Length header is absent'
  );

  const chunkedHead = await r2.headObject('generated/nb3_transport_probe.png');
  assert.equal(chunkedHead.exists, true);
  assert.equal(
    chunkedHead.contentLength,
    undefined,
    'headObject must report undefined (not 0) when Content-Length header is absent'
  );
});

test('Auth disambiguation on /api/ai/* and path traversal hardening on /generated/:filename', async (t) => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lc-challenger-srv-'));
  const genDir = path.join(tmpDir, 'generated_assets');
  fs.mkdirSync(genDir, { recursive: true });
  fs.writeFileSync(path.join(genDir, 'valid_probe.png'), Buffer.from('PNG_PROBE_OK'));

  const port = await allocateFreePort();
  const baseUrl = `http://127.0.0.1:${port}`;
  const logs: string[] = [];

  // Paid /api/ai/* routes screen the prompt first and fail closed in production without a reachable
  // moderation API, so give the server a local "allow" mock to reach the billing (402) path under test.
  const moderation = http.createServer((_req, res) => {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ id: 'mod_test_allow', object: 'moderation_result', decision: 'allow' }));
  });
  moderation.listen(0, '127.0.0.1');
  await once(moderation, 'listening');
  const moderationPort = (moderation.address() as net.AddressInfo).port;

  const detached = process.platform !== 'win32';
  const child = spawn('npx', ['tsx', 'server.ts'], {
    cwd: REPO_ROOT,
    detached,
    env: {
      ...process.env,
      NODE_ENV: 'production',
      PORT: String(port),
      DATA_DIR: tmpDir,
      CREEM_API_KEY: 'creem_test_local_mock',
      CREEM_API_BASE_URL: `http://127.0.0.1:${moderationPort}`,
      CREEM_WEBHOOK_SECRET: '',
      CREEM_CUSTOMER_CREDITS: '',
      AUTH_JWT_SECRET: TEST_JWT_SECRET,
      OTP_PEPPER: TEST_OTP_PEPPER,
      MCP_KEY_ENC_SECRET: TEST_ENC_SECRET,
      D1_PROXY_URL: '',
      D1_PROXY_SECRET: '',
      R2_ACCESS_KEY_ID: '',
      R2_SECRET_ACCESS_KEY: '',
      R2_ACCOUNT_ID: '',
      R2_ENDPOINT: '',
      R2_USE_WORKER_PROXY: '',
      GEMINI_API_KEY: '',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  child.stdout?.on('data', (d) => logs.push(d.toString()));
  child.stderr?.on('data', (d) => logs.push(d.toString()));

  const killServer = (signal: NodeJS.Signals) => {
    if (child.pid === undefined) return;
    try {
      if (detached) process.kill(-child.pid, signal);
      else child.kill(signal);
    } catch {
      child.kill(signal);
    }
  };

  t.after(async () => {
    killServer('SIGTERM');
    await Promise.race([once(child, 'exit'), new Promise((r) => setTimeout(r, 3000))]);
    if (child.exitCode === null) killServer('SIGKILL');
    await new Promise<void>((resolve) => moderation.close(() => resolve()));
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  await waitForServerReady(baseUrl, child, logs);

  const sqlite = new DatabaseSync(path.join(tmpDir, 'launchcraft.sqlite'));
  const now = new Date().toISOString();
  sqlite
    .prepare(
      `INSERT INTO users (id, email, email_normalized, email_verified, display_name, granted_cents, balance_cents, spent_cents, created_at, updated_at)
       VALUES (?, ?, ?, 1, ?, 100, 0, 100, ?, ?)`
    )
    .run('usr_alice', 'alice@example.com', 'alice@example.com', 'Alice', now, now);
  sqlite
    .prepare(
      `INSERT INTO users (id, email, email_normalized, email_verified, display_name, granted_cents, balance_cents, spent_cents, created_at, updated_at)
       VALUES (?, ?, ?, 1, ?, 100, 100, 0, ?, ?)`
    )
    .run('usr_bob', 'bob@example.com', 'bob@example.com', 'Bob', now, now);
  sqlite.close();

  const aliceJwt = await signSessionJwt(
    { uid: 'usr_alice', email: 'alice@example.com', displayName: 'Alice', authProvider: 'email' },
    TEST_JWT_SECRET
  );
  const bobJwt = await signSessionJwt(
    { uid: 'usr_bob', email: 'bob@example.com', displayName: 'Bob', authProvider: 'email' },
    TEST_JWT_SECRET
  );

  const keyResp = await fetch(`${baseUrl}/api/mcp/keys/issue`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${bobJwt}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ ownerId: 'usr_bob' }),
  });
  assert.equal(keyResp.status, 200);
  const { key: bobMcpKey } = (await keyResp.json()) as { key: string };

  // MCP key cannot access account-only routes
  const mcpOnKeysMe = await fetch(`${baseUrl}/api/mcp/keys/me`, {
    headers: { Authorization: `Bearer ${bobMcpKey}` },
  });
  assert.equal(mcpOnKeysMe.status, 401);

  // Alice JWT (0 credits) hits 402 (did not collide with MCP key or Bob)
  const aliceAi = await fetch(`${baseUrl}/api/ai/compare-diagnose`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${aliceJwt}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ userImageUrl: 'data:image/png;base64,iVBORw0KGgo=' }),
  });
  assert.equal(aliceAi.status, 402);

  // Alice JWT cannot spoof Bob's ownerId
  const aliceSpoof = await fetch(`${baseUrl}/api/ai/compare-diagnose`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${aliceJwt}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ ownerId: 'usr_bob', userImageUrl: 'data:image/png;base64,iVBORw0KGgo=' }),
  });
  assert.equal(aliceSpoof.status, 403);

  // Invalid lc_live_ key with valid Bob session cookie MUST fail 401 (never silently fall back to cookie)
  const invalidKeyWithCookie = await fetch(`${baseUrl}/api/ai/compare-diagnose`, {
    method: 'POST',
    headers: {
      Authorization: 'Bearer lc_live_000000000000000000000000000000000000000000000000',
      Cookie: `lc_session=${bobJwt}`,
      Origin: baseUrl,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ userImageUrl: 'data:image/png;base64,iVBORw0KGgo=' }),
  });
  assert.equal(invalidKeyWithCookie.status, 401);

  // Bob cookie without Origin fails CSRF 403; with Origin passes auth+CSRF (500 only due to missing GEMINI_API_KEY)
  const cookieNoOrigin = await fetch(`${baseUrl}/api/ai/compare-diagnose`, {
    method: 'POST',
    headers: { Cookie: `lc_session=${bobJwt}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ userImageUrl: 'data:image/png;base64,iVBORw0KGgo=' }),
  });
  assert.equal(cookieNoOrigin.status, 403);

  const cookieWithOrigin = await fetch(`${baseUrl}/api/ai/compare-diagnose`, {
    method: 'POST',
    headers: { Cookie: `lc_session=${bobJwt}`, Origin: baseUrl, 'Content-Type': 'application/json' },
    body: JSON.stringify({ userImageUrl: 'data:image/png;base64,iVBORw0KGgo=' }),
  });
  assert.equal(cookieWithOrigin.status, 500);

  // Path traversal & invalid filename probes on /generated/:filename
  const p1 = await fetch(`${baseUrl}/generated/%2e%2e%2fpackage.json`);
  assert.equal(p1.status, 400);
  const p2 = await fetch(`${baseUrl}/generated/valid_probe%00.png`);
  assert.equal(p2.status, 400);

  // Regression: encoded traversal prefix before a valid filename must be rejected (400), not stripped by basename()!
  const p3 = await fetch(`${baseUrl}/generated/..%2Fvalid_probe.png`);
  assert.equal(p3.status, 400, 'Encoded ../ prefix in /generated/:filename should be rejected with 400');

  // R2Storage key sanitization
  const r2Disk = new R2Storage({ mode: 'disk', localRootDir: path.join(tmpDir, 'r2disk') });
  await assert.rejects(() => r2Disk.putObject('../escape.png', Buffer.from('x')), /Invalid object storage key/);
  await assert.rejects(() => r2Disk.putObject('a\0b.png', Buffer.from('x')), /Invalid object storage key/);
  await assert.rejects(() => r2Disk.putObject('generated/.', Buffer.from('x')), /Path traversal rejected/);

  const r2Worker = new R2Storage({
    mode: 'worker',
    proxyUrl: 'http://127.0.0.1:1',
    proxySecret: 'sec',
    fetcher: (async () => new Response(JSON.stringify({ ok: true }), { status: 200 })) as unknown as typeof fetch,
  });
  await assert.rejects(
    () => r2Worker.putObject('generated/.', Buffer.from('x')),
    /Invalid object storage key/
  );
  await assert.rejects(
    () => r2Worker.putGenerated('../escape.png', Buffer.from('x')),
    /Invalid/
  );
});

test('Migration script handles malformed inputs cleanly and remains idempotent across re-runs (including colliding mcpPackageId)', async (t) => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lc-challenger-mig-'));
  const migDataDir = path.join(tmpDir, 'data');
  fs.mkdirSync(migDataDir, { recursive: true });
  t.after(() => fs.rmSync(tmpDir, { recursive: true, force: true }));

  const env = {
    ...process.env,
    DATA_DIR: migDataDir,
    D1_PROXY_URL: '',
    D1_PROXY_SECRET: '',
    R2_ACCESS_KEY_ID: '',
    R2_SECRET_ACCESS_KEY: '',
    R2_ACCOUNT_ID: '',
    R2_ENDPOINT: '',
    R2_USE_WORKER_PROXY: '',
    MCP_KEY_ENC_SECRET: TEST_ENC_SECRET,
  };

  // Missing and malformed JSON fail cleanly with non-zero status
  const missingRes = spawnSync(
    'npx',
    ['tsx', 'scripts/migrate-to-d1-r2.ts', '--firestore-json', path.join(tmpDir, 'missing.json'), '--skip-r2'],
    { cwd: REPO_ROOT, env, encoding: 'utf8' }
  );
  assert.notEqual(missingRes.status, 0);

  const malformedJson = path.join(tmpDir, 'bad.json');
  fs.writeFileSync(malformedJson, '{broken');
  const badRes = spawnSync(
    'npx',
    ['tsx', 'scripts/migrate-to-d1-r2.ts', '--firestore-json', malformedJson, '--skip-r2'],
    { cwd: REPO_ROOT, env, encoding: 'utf8' }
  );
  assert.notEqual(badRes.status, 0);

  // Partial / duplicate / colliding mcpPackageId fixture with explicit timestamps
  const firestorePath = path.join(tmpDir, 'firestore.json');
  const fixedIso = '2026-12-01T00:00:00.000Z';
  fs.writeFileSync(
    firestorePath,
    JSON.stringify({
      users: [
        { uid: '', email: 'empty@example.com' },
        { uid: 'u1', email: 'one@example.com', displayName: 'One', createdAt: fixedIso, updatedAt: fixedIso },
        { uid: 'u2', email: 'two@example.com', displayName: 'Two', createdAt: fixedIso, updatedAt: fixedIso },
      ],
      projects: [
        { id: '', ownerId: 'u1', name: 'Bad' },
        { id: 'p_orphan_skip', ownerId: '', name: 'No Owner' },
        {
          id: 'proj_1',
          ownerId: 'u1',
          name: 'Proj 1',
          slug: 'proj-1',
          mcpPackageId: 'pkg-shared',
          productType: 'game',
          visualTrack: 'game_popout',
          createdAt: fixedIso,
          updatedAtIso: fixedIso,
          apple: { title: 'P1', subtitle: '', keywords: '', description: '', promotionalText: '', iconUrl: '', screenshots: [] },
          googlePlay: { title: 'P1', shortDescription: '', fullDescription: '', iconUrl: '', featureGraphicUrl: '', screenshots: [] },
          harmonyOs: { title: 'P1', briefIntro: '', description: '', iconUrl: '', screenshots: [] },
        },
        {
          id: 'proj_2',
          ownerId: 'u2',
          name: 'Proj 2',
          slug: 'proj-2',
          mcpPackageId: 'pkg-shared',
          productType: 'app',
          visualTrack: 'app_editorial',
          createdAt: fixedIso,
          updatedAtIso: fixedIso,
          apple: { title: 'P2', subtitle: '', keywords: '', description: '', promotionalText: '', iconUrl: '', screenshots: [] },
          googlePlay: { title: 'P2', shortDescription: '', fullDescription: '', iconUrl: '', featureGraphicUrl: '', screenshots: [] },
          harmonyOs: { title: 'P2', briefIntro: '', description: '', iconUrl: '', screenshots: [] },
        },
      ],
      templates: [],
    })
  );

  const run1 = spawnSync(
    'npx',
    ['tsx', 'scripts/migrate-to-d1-r2.ts', '--firestore-json', firestorePath, '--skip-r2'],
    { cwd: REPO_ROOT, env, encoding: 'utf8' }
  );
  assert.equal(run1.status, 0, run1.stderr);

  const dbCheck1 = new DatabaseSync(path.join(migDataDir, 'launchcraft.sqlite'));
  const proj2Run1 = dbCheck1
    .prepare('SELECT mcp_package_id FROM projects WHERE id = ?')
    .get('proj_2') as { mcp_package_id: string };
  dbCheck1.close();
  assert.ok(proj2Run1.mcp_package_id && proj2Run1.mcp_package_id !== 'pkg-shared');

  // Re-run with identical inputs: MUST be idempotent (projectsUpdated === 0, proj_2 mcp_package_id unchanged!)
  const run2 = spawnSync(
    'npx',
    ['tsx', 'scripts/migrate-to-d1-r2.ts', '--firestore-json', firestorePath, '--skip-r2'],
    { cwd: REPO_ROOT, env, encoding: 'utf8' }
  );
  assert.equal(run2.status, 0, run2.stderr);

  const summaryIdx = run2.stdout.indexOf('[migrate] Summary:');
  assert.ok(summaryIdx !== -1, 'Expected migration summary');
  const summary2 = JSON.parse(run2.stdout.slice(summaryIdx + '[migrate] Summary:'.length).trim()) as {
    projectsInserted: number;
    projectsUpdated: number;
    projectsSkipped: number;
  };

  const dbCheck2 = new DatabaseSync(path.join(migDataDir, 'launchcraft.sqlite'));
  const proj2Run2 = dbCheck2
    .prepare('SELECT mcp_package_id FROM projects WHERE id = ?')
    .get('proj_2') as { mcp_package_id: string };
  dbCheck2.close();

  assert.equal(
    proj2Run2.mcp_package_id,
    proj2Run1.mcp_package_id,
    'Re-running migration must preserve resolved mcp_package_id for colliding projects'
  );
  assert.equal(summary2.projectsUpdated, 0);
  assert.equal(summary2.projectsSkipped, 2);
});

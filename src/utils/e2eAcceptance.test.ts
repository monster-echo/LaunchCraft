import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { createDemoScrewOutProject } from '../data/presets';
import type { ListingProject, StoreTemplate } from '../types/storeListing';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..', '..');

const TEST_JWT_SECRET = 'e2e_jwt_secret_0123456789abcdef0123456789abcdef';
const TEST_OTP_PEPPER = 'e2e_otp_pepper_0123456789abcdef0123456789abcdef';
const TEST_ENC_SECRET = 'e2e_enc_secret_0123456789abcdef0123456789abcdef';

interface CapturedEmail {
  mailFrom: string;
  rcptTo: string[];
  raw: string;
  decodedText: string;
  otpCode: string;
}

function decodeMimeWords(input: string): string {
  return input.replace(/=\?([^?]+)\?([BQ])\?([^?]*)\?=/gi, (_m, _charset, enc, payload) => {
    try {
      if (String(enc).toUpperCase() === 'B') {
        return Buffer.from(payload, 'base64').toString('utf8');
      }
      const qp = String(payload)
        .replace(/_/g, ' ')
        .replace(/=([0-9A-Fa-f]{2})/g, (_h, hex) => String.fromCharCode(parseInt(hex, 16)));
      return Buffer.from(qp, 'latin1').toString('utf8');
    } catch {
      return payload;
    }
  });
}

function decodeQuotedPrintable(input: string): string {
  const unfolded = input.replace(/=\r?\n/g, '');
  const bytes: number[] = [];
  for (let i = 0; i < unfolded.length; i++) {
    if (unfolded[i] === '=' && /^[0-9A-Fa-f]{2}$/.test(unfolded.slice(i + 1, i + 3))) {
      bytes.push(parseInt(unfolded.slice(i + 1, i + 3), 16));
      i += 2;
    } else {
      bytes.push(unfolded.charCodeAt(i));
    }
  }
  return Buffer.from(bytes).toString('utf8');
}

function extractOtpFromRawEmail(raw: string): { decodedText: string; otpCode: string } {
  const decodedHeader = decodeMimeWords(raw);
  const headerCodeMatch = /Your sign-in code:\s*(\d{6})/i.exec(decodedHeader);

  let decodedBody = decodedHeader;
  const qpMatch = /Content-Transfer-Encoding:\s*quoted-printable\s*\r?\n\r?\n([\s\S]*?)(?:\r?\n--|$)/i.exec(raw);
  if (qpMatch) {
    decodedBody += '\n' + decodeQuotedPrintable(qpMatch[1]);
  }
  const b64Match = /Content-Transfer-Encoding:\s*base64\s*\r?\n\r?\n([\s\S]*?)(?:\r?\n--|$)/i.exec(raw);
  if (b64Match) {
    try {
      decodedBody += '\n' + Buffer.from(b64Match[1].replace(/\s+/g, ''), 'base64').toString('utf8');
    } catch {
      // ignore invalid base64
    }
  }

  const bodyCodeMatch =
    /Verification Code[^0-9]*(\d{6})/i.exec(decodedBody) ||
    headerCodeMatch ||
    /\b(\d{6})\b/.exec(decodedBody);

  return {
    decodedText: decodedBody,
    otpCode: bodyCodeMatch?.[1] || '',
  };
}

async function startMockSmtpServer(): Promise<{
  port: number;
  emails: CapturedEmail[];
  close: () => Promise<void>;
}> {
  const emails: CapturedEmail[] = [];
  const sockets = new Set<net.Socket>();

  const server = net.createServer((socket) => {
    sockets.add(socket);
    socket.on('close', () => sockets.delete(socket));

    let buffer = '';
    let inData = false;
    let authStage: 'none' | 'login_user' | 'login_pass' = 'none';
    let currentMailFrom = '';
    let currentRcptTo: string[] = [];
    let dataLines: string[] = [];

    socket.write('220 localhost ESMTP MockSMTP\r\n');

    socket.on('data', (chunk) => {
      buffer += chunk.toString('utf8');
      while (true) {
        const nlIdx = buffer.indexOf('\n');
        if (nlIdx === -1) break;
        const line = buffer.slice(0, nlIdx).replace(/\r$/, '');
        buffer = buffer.slice(nlIdx + 1);

        if (inData) {
          if (line === '.') {
            inData = false;
            const raw = dataLines.join('\r\n');
            const { decodedText, otpCode } = extractOtpFromRawEmail(raw);
            emails.push({
              mailFrom: currentMailFrom,
              rcptTo: [...currentRcptTo],
              raw,
              decodedText,
              otpCode,
            });
            dataLines = [];
            socket.write('250 2.0.0 OK queued\r\n');
          } else {
            dataLines.push(line.startsWith('..') ? line.slice(1) : line);
          }
          continue;
        }

        if (authStage === 'login_user') {
          authStage = 'login_pass';
          socket.write('334 UGFzc3dvcmQ6\r\n');
          continue;
        }
        if (authStage === 'login_pass') {
          authStage = 'none';
          socket.write('235 2.7.0 Authentication successful\r\n');
          continue;
        }

        const upper = line.toUpperCase();
        if (upper.startsWith('EHLO ') || upper === 'EHLO') {
          socket.write('250-localhost\r\n250 AUTH PLAIN LOGIN\r\n');
        } else if (upper.startsWith('HELO ') || upper === 'HELO') {
          socket.write('250 localhost\r\n');
        } else if (upper.startsWith('AUTH PLAIN')) {
          socket.write('235 2.7.0 Authentication successful\r\n');
        } else if (upper.startsWith('AUTH LOGIN')) {
          authStage = 'login_user';
          socket.write('334 VXNlcm5hbWU6\r\n');
        } else if (upper.startsWith('MAIL FROM:')) {
          currentMailFrom = line.slice('MAIL FROM:'.length).trim();
          currentRcptTo = [];
          socket.write('250 2.1.0 OK\r\n');
        } else if (upper.startsWith('RCPT TO:')) {
          currentRcptTo.push(line.slice('RCPT TO:'.length).trim());
          socket.write('250 2.1.5 OK\r\n');
        } else if (upper === 'DATA') {
          inData = true;
          dataLines = [];
          socket.write('354 End data with <CR><LF>.<CR><LF>\r\n');
        } else if (upper === 'RSET') {
          currentMailFrom = '';
          currentRcptTo = [];
          socket.write('250 2.0.0 OK\r\n');
        } else if (upper === 'NOOP') {
          socket.write('250 2.0.0 OK\r\n');
        } else if (upper === 'QUIT') {
          socket.write('221 2.0.0 Bye\r\n');
          socket.end();
        } else {
          socket.write('500 5.5.1 Unrecognized command\r\n');
        }
      }
    });
  });

  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const addr = server.address();
  assert.ok(addr && typeof addr !== 'string');

  return {
    port: addr.port,
    emails,
    close: async () => {
      for (const s of sockets) s.destroy();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}

async function allocateFreePort(): Promise<number> {
  const srv = net.createServer();
  srv.listen(0, '127.0.0.1');
  await once(srv, 'listening');
  const addr = srv.address();
  assert.ok(addr && typeof addr !== 'string');
  const port = addr.port;
  await new Promise<void>((resolve) => srv.close(() => resolve()));
  return port;
}

async function waitForServerReady(baseUrl: string, child: ChildProcess, logs: string[]): Promise<void> {
  const deadline = Date.now() + 15_000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      throw new Error(`server.ts exited early with code ${child.exitCode}:\n${logs.join('')}`);
    }
    try {
      const resp = await fetch(`${baseUrl}/api/health`);
      if (resp.ok) return;
    } catch {
      // keep polling until listening
    }
    await new Promise((r) => setTimeout(r, 80));
  }
  throw new Error(`Timed out waiting for server.ts at ${baseUrl}:\n${logs.join('')}`);
}

function extractSessionCookie(setCookieHeader: string | null): string {
  assert.ok(setCookieHeader, 'Expected Set-Cookie header');
  const match = /(lc_session=[^;]+)/.exec(setCookieHeader);
  assert.ok(match, `Expected lc_session cookie in Set-Cookie: ${setCookieHeader}`);
  return match[1];
}

function walkFiles(dir: string, acc: string[] = []): string[] {
  if (!fs.existsSync(dir)) return acc;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkFiles(full, acc);
    } else {
      acc.push(full);
    }
  }
  return acc;
}

test('LaunchCraft black-box E2E acceptance suite (Auth OTP, D1 workspace, MCP, CSRF, Media Range, CN frontend)', async (t) => {
  const tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lc-e2e-'));
  const smtp = await startMockSmtpServer();
  const port = await allocateFreePort();
  const baseUrl = `http://127.0.0.1:${port}`;
  const tsxBin = path.resolve(
    REPO_ROOT,
    'node_modules',
    '.bin',
    process.platform === 'win32' ? 'tsx.cmd' : 'tsx'
  );

  const serverLogs: string[] = [];
  // Run the server in its own process group so teardown can take out tsx's esbuild grandchildren too.
  const detached = process.platform !== 'win32';
  const child = spawn(tsxBin, ['server.ts'], {
    cwd: REPO_ROOT,
    stdio: ['ignore', 'pipe', 'pipe'],
    detached,
    env: {
      ...process.env,
      NODE_ENV: 'production',
      PORT: String(port),
      DATA_DIR: tmpDataDir,
      AUTH_JWT_SECRET: TEST_JWT_SECRET,
      OTP_PEPPER: TEST_OTP_PEPPER,
      MCP_KEY_ENC_SECRET: TEST_ENC_SECRET,
      SMTP_HOST: '127.0.0.1',
      SMTP_PORT: String(smtp.port),
      SMTP_SECURE: '0',
      SMTP_USER: 'test',
      SMTP_PASS: 'test',
      MAIL_FROM: 'LaunchCraft <noreply@launch.loopcrafts.app>',
      // Ensure local SQLite + disk R2 + zero external calls regardless of host .env
      D1_PROXY_URL: '',
      D1_PROXY_SECRET: '',
      R2_ACCESS_KEY_ID: '',
      R2_SECRET_ACCESS_KEY: '',
      R2_ACCOUNT_ID: '',
      R2_ENDPOINT: '',
      R2_USE_WORKER_PROXY: '',
      RESEND_API_KEY: '',
      DEV_OTP_LOG: '0',
      GOOGLE_CLIENT_ID: '',
      GEMINI_API_KEY: '',
      CREEM_API_KEY: '',
      CREEM_WEBHOOK_SECRET: '',
      DODO_PAYMENTS_API_KEY: '',
      DODO_PAYMENTS_WEBHOOK_SECRET: '',
      LEMONSQUEEZY_API_KEY: '',
      LEMONSQUEEZY_WEBHOOK_SECRET: '',
    },
  });

  child.stdout?.on('data', (d) => serverLogs.push(d.toString('utf8')));
  child.stderr?.on('data', (d) => serverLogs.push(d.toString('utf8')));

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
    if (child.exitCode === null) {
      killServer('SIGTERM');
      await Promise.race([
        once(child, 'exit'),
        new Promise((r) => setTimeout(r, 2000)).then(() => {
          if (child.exitCode === null) killServer('SIGKILL');
        }),
      ]);
    }
    await smtp.close();
    fs.rmSync(tmpDataDir, { recursive: true, force: true });
  });

  await waitForServerReady(baseUrl, child, serverLogs);

  await t.test('Public legal pages without a configured payment provider', async () => {
    for (const page of ['terms', 'privacy', 'refund']) {
      const response = await fetch(`${baseUrl}/${page}`);
      assert.equal(response.status, 200);
      const html = await response.text();
      assert.doesNotMatch(html, /paddle|creem|dodo payments|lemon squeezy/i);
      if (page === 'terms') assert.match(html, /checkout is currently unavailable/);
      if (page === 'refund') {
        assert.match(html, /14 calendar days/);
        assert.match(html, /order ID and account email/);
      }
    }
  });

  // Sanity check: server booted in local SQLite + local disk R2 fallback + SMTP mode
  {
    const healthResp = await fetch(`${baseUrl}/api/health`);
    assert.equal(healthResp.status, 200);
    const health = (await healthResp.json()) as {
      ok: boolean;
      dbMode: string;
      r2Mode: string;
      mailProvider: string;
    };
    assert.equal(health.ok, true);
    assert.equal(health.dbMode, 'sqlite');
    assert.equal(health.r2Mode, 'disk');
    assert.equal(health.mailProvider, 'smtp');
  }

  // =========================================================================
  // 1. Auth & Email OTP Flow (zero Google dependency)
  // =========================================================================
  let aliceCookie = '';
  let aliceUid = '';

  await t.test('1. Auth & Email OTP Flow', async () => {
    // GET /api/auth/config
    const cfgResp = await fetch(`${baseUrl}/api/auth/config`);
    assert.equal(cfgResp.status, 200);
    const cfg = (await cfgResp.json()) as { emailOtpEnabled: boolean; mailConfigured: boolean };
    assert.equal(cfg.emailOtpEnabled, true);
    assert.equal(cfg.mailConfigured, true);

    // GET /api/auth/me unauthenticated
    const unauthMeResp = await fetch(`${baseUrl}/api/auth/me`);
    assert.equal(unauthMeResp.status, 200);
    assert.equal(unauthMeResp.headers.get('cache-control'), 'private, no-store');
    assert.deepEqual(await unauthMeResp.json(), { authenticated: false, user: null });

    // Send OTP to lockout test email
    const lockEmail = 'lockout@example.com';
    const sendLockResp = await fetch(`${baseUrl}/api/auth/email/send-otp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: lockEmail }),
    });
    assert.equal(sendLockResp.status, 200);
    assert.equal(smtp.emails.length, 1);
    const lockCode = smtp.emails[0].otpCode;
    assert.match(lockCode, /^\d{6}$/);

    // Immediate repeat returns 429 with retryAfterSeconds
    const repeatResp = await fetch(`${baseUrl}/api/auth/email/send-otp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: lockEmail }),
    });
    assert.equal(repeatResp.status, 429);
    const repeatJson = (await repeatResp.json()) as { retryAfterSeconds: number };
    assert.ok(repeatJson.retryAfterSeconds > 0);

    // 4 wrong attempts -> 400; 5th wrong attempt -> 429 lockout; subsequent valid code -> 429
    const wrongCode = lockCode === '000000' ? '999999' : '000000';
    for (let i = 0; i < 4; i++) {
      const badResp = await fetch(`${baseUrl}/api/auth/email/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: lockEmail, code: wrongCode }),
      });
      assert.equal(badResp.status, 400);
    }
    const fifthResp = await fetch(`${baseUrl}/api/auth/email/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: lockEmail, code: wrongCode }),
    });
    assert.equal(fifthResp.status, 429);

    const validAfterLockResp = await fetch(`${baseUrl}/api/auth/email/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: lockEmail, code: lockCode }),
    });
    assert.equal(validAfterLockResp.status, 429);

    // Alice signs in with valid OTP
    const aliceEmail = 'Alice.Maker@example.com';
    const sendAliceResp = await fetch(`${baseUrl}/api/auth/email/send-otp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: aliceEmail }),
    });
    assert.equal(sendAliceResp.status, 200);
    const aliceEmailMsg = smtp.emails[smtp.emails.length - 1];
    assert.match(aliceEmailMsg.otpCode, /^\d{6}$/);

    const verifyAliceResp = await fetch(`${baseUrl}/api/auth/email/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: aliceEmail, code: aliceEmailMsg.otpCode }),
    });
    assert.equal(verifyAliceResp.status, 200);
    const setCookie = verifyAliceResp.headers.get('set-cookie');
    assert.ok(setCookie);
    assert.match(setCookie, /HttpOnly/i);
    assert.match(setCookie, /SameSite=Lax/i);
    assert.doesNotMatch(setCookie, /;\s*Secure/i);
    aliceCookie = extractSessionCookie(setCookie);

    const verifyAliceJson = (await verifyAliceResp.json()) as {
      ok: boolean;
      user: { uid: string; email: string; balanceCents: number };
    };
    assert.equal(verifyAliceJson.ok, true);
    assert.equal(verifyAliceJson.user.balanceCents, 75);
    aliceUid = verifyAliceJson.user.uid;

    // GET /api/auth/me with cookie returns authenticated user & 100 credits
    const meResp = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Cookie: aliceCookie },
    });
    assert.equal(meResp.status, 200);
    assert.equal(meResp.headers.get('cache-control'), 'private, no-store');
    const meJson = (await meResp.json()) as {
      authenticated: boolean;
      user: { uid: string; balanceCents: number };
    };
    assert.equal(meJson.authenticated, true);
    assert.equal(meJson.user.uid, aliceUid);
    assert.equal(meJson.user.balanceCents, 75);

    // Logout clears lc_session
    const logoutResp = await fetch(`${baseUrl}/api/auth/logout`, {
      method: 'POST',
      headers: { Cookie: aliceCookie, Origin: baseUrl },
    });
    assert.equal(logoutResp.status, 200);
    const logoutCookie = logoutResp.headers.get('set-cookie') || '';
    assert.match(logoutCookie, /lc_session=;/);
    assert.match(logoutCookie, /Max-Age=0/);

    // Advance past 60s cooldown in SQLite so same email can request & verify a second OTP
    const sqlite = new DatabaseSync(path.join(tmpDataDir, 'launchcraft.sqlite'), { timeout: 5000 });
    try {
      const pastIso = new Date(Date.now() - 120_000).toISOString();
      sqlite
        .prepare('UPDATE email_otps SET created_at = ? WHERE email_normalized = ?')
        .run(pastIso, aliceEmail.toLowerCase());
    } finally {
      sqlite.close();
    }

    const sendAgainResp = await fetch(`${baseUrl}/api/auth/email/send-otp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: aliceEmail.toLowerCase() }),
    });
    assert.equal(sendAgainResp.status, 200);
    const secondOtp = smtp.emails[smtp.emails.length - 1].otpCode;
    const verifyAgainResp = await fetch(`${baseUrl}/api/auth/email/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: aliceEmail.toLowerCase(), code: secondOtp }),
    });
    assert.equal(verifyAgainResp.status, 200);
    aliceCookie = extractSessionCookie(verifyAgainResp.headers.get('set-cookie'));
    const verifyAgainJson = (await verifyAgainResp.json()) as {
      user: { uid: string; balanceCents: number };
    };
    assert.equal(verifyAgainJson.user.uid, aliceUid);
    assert.equal(verifyAgainJson.user.balanceCents, 75);
  });

  // Helper to sign in a second user (Bob) via Email OTP
  async function signInUserViaOtp(email: string): Promise<{ cookie: string; uid: string }> {
    const sendResp = await fetch(`${baseUrl}/api/auth/email/send-otp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email }),
    });
    assert.equal(sendResp.status, 200);
    const code = smtp.emails[smtp.emails.length - 1].otpCode;
    const verifyResp = await fetch(`${baseUrl}/api/auth/email/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, code }),
    });
    assert.equal(verifyResp.status, 200);
    const json = (await verifyResp.json()) as { user: { uid: string } };
    return {
      cookie: extractSessionCookie(verifyResp.headers.get('set-cookie')),
      uid: json.user.uid,
    };
  }

  // =========================================================================
  // 2. D1 Cloud Workspace, Templates & MCP Keys
  // =========================================================================
  await t.test('2. D1 Cloud Workspace, Templates & MCP Keys', async () => {
    // Unauthenticated GET /api/projects returns 401
    const unauthProj = await fetch(`${baseUrl}/api/projects`);
    assert.equal(unauthProj.status, 401);

    const bob = await signInUserViaOtp('bob@example.com');

    // Alice saves a project
    const projectId = 'proj-e2e-acceptance-1';
    const pkgId = 'pkg-e2e-acceptance-1';
    const demoProject: ListingProject = {
      ...createDemoScrewOutProject(aliceUid),
      id: projectId,
      name: 'E2E Acceptance App',
      slug: 'e2e-acceptance-app',
      mcpPackageId: pkgId,
    };
    demoProject.apple.iconUrl = 'data:image/png;base64,AAAA';

    const putProjResp = await fetch(`${baseUrl}/api/projects/${projectId}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Cookie: aliceCookie,
        Origin: baseUrl,
      },
      body: JSON.stringify({ project: demoProject }),
    });
    assert.equal(putProjResp.status, 200);
    const putProjJson = (await putProjResp.json()) as { ok: boolean; id: string; mcpPackageId: string };
    assert.equal(putProjJson.ok, true);
    assert.equal(putProjJson.id, projectId);

    // Alice lists projects -> sees her project (and data: URL stripped)
    const listAliceResp = await fetch(`${baseUrl}/api/projects`, {
      headers: { Cookie: aliceCookie },
    });
    assert.equal(listAliceResp.status, 200);
    const listAliceJson = (await listAliceResp.json()) as { projects: ListingProject[] };
    assert.equal(listAliceJson.projects.length, 1);
    assert.equal(listAliceJson.projects[0].id, projectId);
    assert.equal(listAliceJson.projects[0].apple.iconUrl, '');

    // Owner isolation: Bob cannot read, overwrite, or delete Alice's project
    const listBobResp = await fetch(`${baseUrl}/api/projects`, {
      headers: { Cookie: bob.cookie },
    });
    assert.equal(listBobResp.status, 200);
    assert.deepEqual(await listBobResp.json(), { projects: [] });

    const bobOverwriteResp = await fetch(`${baseUrl}/api/projects/${projectId}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Cookie: bob.cookie,
        Origin: baseUrl,
      },
      body: JSON.stringify({ project: { ...demoProject, name: 'Hijacked' } }),
    });
    assert.equal(bobOverwriteResp.status, 403);

    const bobDeleteResp = await fetch(`${baseUrl}/api/projects/${projectId}`, {
      method: 'DELETE',
      headers: { Cookie: bob.cookie, Origin: baseUrl },
    });
    assert.equal(bobDeleteResp.status, 200);
    const bobDeleteJson = (await bobDeleteResp.json()) as { ok: boolean; deleted: boolean };
    assert.equal(bobDeleteJson.deleted, false);

    // Alice's project is still present
    const stillThereResp = await fetch(`${baseUrl}/api/projects`, {
      headers: { Cookie: aliceCookie },
    });
    const stillThereJson = (await stillThereResp.json()) as { projects: ListingProject[] };
    assert.equal(stillThereJson.projects.length, 1);

    // Alice deletes her project
    const delProjResp = await fetch(`${baseUrl}/api/projects/${projectId}`, {
      method: 'DELETE',
      headers: { Cookie: aliceCookie, Origin: baseUrl },
    });
    assert.equal(delProjResp.status, 200);
    assert.equal(((await delProjResp.json()) as { deleted: boolean }).deleted, true);

    const afterDelProjResp = await fetch(`${baseUrl}/api/projects`, {
      headers: { Cookie: aliceCookie },
    });
    assert.deepEqual(await afterDelProjResp.json(), { projects: [] });

    // Templates round-trip & owner isolation
    const templateId = 'tpl-e2e-acceptance-1';
    const customTemplate: StoreTemplate = {
      id: templateId,
      name: 'E2E Editorial Template',
      sourceAppName: 'Acceptance Reference',
      category: 'Custom',
      track: 'app_editorial',
      palette: ['#111111', '#2563EB'],
      typographyStyle: 'Editorial Serif',
      layoutNotes: 'Clean hero margin',
      promptRecipe: 'Studio daylight backdrop',
      previewUrl: '/generated/ref_1.png',
      isCustom: true,
    };

    const putTplResp = await fetch(`${baseUrl}/api/templates/${templateId}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Cookie: aliceCookie,
        Origin: baseUrl,
      },
      body: JSON.stringify({ template: customTemplate }),
    });
    assert.equal(putTplResp.status, 200);

    const getTplResp = await fetch(`${baseUrl}/api/templates`, {
      headers: { Cookie: aliceCookie },
    });
    assert.equal(getTplResp.status, 200);
    const getTplJson = (await getTplResp.json()) as { templates: StoreTemplate[] };
    assert.equal(getTplJson.templates.length, 1);
    assert.equal(getTplJson.templates[0].name, 'E2E Editorial Template');

    const bobTplOverwrite = await fetch(`${baseUrl}/api/templates/${templateId}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Cookie: bob.cookie,
        Origin: baseUrl,
      },
      body: JSON.stringify({ template: customTemplate }),
    });
    assert.equal(bobTplOverwrite.status, 403);

    const delTplResp = await fetch(`${baseUrl}/api/templates/${templateId}`, {
      method: 'DELETE',
      headers: { Cookie: aliceCookie, Origin: baseUrl },
    });
    assert.equal(delTplResp.status, 200);
    assert.equal(((await delTplResp.json()) as { deleted: boolean }).deleted, true);

    const afterDelTplResp = await fetch(`${baseUrl}/api/templates`, {
      headers: { Cookie: aliceCookie },
    });
    assert.deepEqual(await afterDelTplResp.json(), { templates: [] });

    // MCP Keys: GET /api/mcp/keys/me (cookie auth, no ?ownerId=), issue, rotate
    const keysMeBefore = await fetch(`${baseUrl}/api/mcp/keys/me`, {
      headers: { Cookie: aliceCookie },
    });
    assert.equal(keysMeBefore.status, 200);
    const keysMeBeforeJson = (await keysMeBefore.json()) as {
      hasKey: boolean;
      credits: { balanceCents: number };
    };
    assert.equal(keysMeBeforeJson.hasKey, false);
    assert.equal(keysMeBeforeJson.credits.balanceCents, 75);

    const issueResp = await fetch(`${baseUrl}/api/mcp/keys/issue`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: aliceCookie,
        Origin: baseUrl,
      },
      body: JSON.stringify({}),
    });
    assert.equal(issueResp.status, 200);
    const issueJson = (await issueResp.json()) as {
      hasKey: boolean;
      key: string;
      credits: { balanceCents: number };
    };
    assert.equal(issueJson.hasKey, true);
    assert.match(issueJson.key, /^lc_live_[a-f0-9]{48}$/);
    assert.equal(issueJson.credits.balanceCents, 75);
    const firstKey = issueJson.key;

    const keysMeAfterIssue = await fetch(`${baseUrl}/api/mcp/keys/me`, {
      headers: { Cookie: aliceCookie },
    });
    assert.equal(keysMeAfterIssue.status, 200);
    const keysMeAfterJson = (await keysMeAfterIssue.json()) as {
      hasKey: boolean;
      maskedKey: string;
      credits: { balanceCents: number };
    };
    assert.equal(keysMeAfterJson.hasKey, true);
    assert.ok(keysMeAfterJson.maskedKey.startsWith('lc_live_'));
    assert.equal(keysMeAfterJson.credits.balanceCents, 75);

    const rotateResp = await fetch(`${baseUrl}/api/mcp/keys/rotate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: aliceCookie,
        Origin: baseUrl,
      },
      body: JSON.stringify({}),
    });
    assert.equal(rotateResp.status, 200);
    const rotateJson = (await rotateResp.json()) as {
      key: string;
      credits: { balanceCents: number };
    };
    assert.match(rotateJson.key, /^lc_live_[a-f0-9]{48}$/);
    assert.notEqual(rotateJson.key, firstKey);
    assert.equal(rotateJson.credits.balanceCents, 75);
    const activeKey = rotateJson.key;

    // Revoked key is rejected on POST /api/mcp
    const revokedMcpResp = await fetch(`${baseUrl}/api/mcp`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${firstKey}`,
      },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
    });
    assert.equal(revokedMcpResp.status, 401);

    // Publish MCP package -> persisted to D1 -> GET /api/mcp/:packageId & POST /api/mcp tools/call resolve it
    const pubProj: ListingProject = {
      ...createDemoScrewOutProject(aliceUid),
      id: 'proj-e2e-published',
      name: 'Published E2E Game',
      slug: 'published-e2e-game',
      mcpPackageId: 'pkg-e2e-published',
    };
    const publishResp = await fetch(`${baseUrl}/api/mcp/publish`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: aliceCookie,
        Origin: baseUrl,
      },
      body: JSON.stringify({ project: pubProj }),
    });
    assert.equal(publishResp.status, 200);
    const publishJson = (await publishResp.json()) as { packageId: string; relativeEndpoint: string };
    assert.equal(publishJson.packageId, 'pkg-e2e-published');
    assert.equal(publishJson.relativeEndpoint, '/api/mcp/pkg-e2e-published');

    // Bob's key cannot access Alice's private published MCP package
    const bobKeyResp = await fetch(`${baseUrl}/api/mcp/keys/issue`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: bob.cookie, Origin: baseUrl },
      body: JSON.stringify({}),
    });
    const bobKey = ((await bobKeyResp.json()) as { key: string }).key;

    const bobGetPkgResp = await fetch(`${baseUrl}/api/mcp/pkg-e2e-published`, {
      headers: { Authorization: `Bearer ${bobKey}` },
    });
    assert.equal(bobGetPkgResp.status, 403);

    // Alice's active key resolves GET /api/mcp/:packageId and POST /api/mcp tools/call
    const getPkgResp = await fetch(`${baseUrl}/api/mcp/pkg-e2e-published`, {
      headers: { Authorization: `Bearer ${activeKey}` },
    });
    assert.equal(getPkgResp.status, 200);
    const getPkgJson = (await getPkgResp.json()) as { packageId: string; projectName: string };
    assert.equal(getPkgJson.packageId, 'pkg-e2e-published');
    assert.equal(getPkgJson.projectName, 'Published E2E Game');

    const callPkgResp = await fetch(`${baseUrl}/api/mcp`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${activeKey}`,
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 42,
        method: 'tools/call',
        params: {
          name: 'get_listing_package',
          arguments: { packageId: 'pkg-e2e-published' },
        },
      }),
    });
    assert.equal(callPkgResp.status, 200);
    const callPkgJson = (await callPkgResp.json()) as {
      result: {
        structuredContent: {
          project_slug?: string;
          platforms?: { apple_app_store?: { metadata?: { title?: string } } };
        };
      };
    };
    const structured = callPkgJson.result.structuredContent;
    assert.equal(structured.project_slug, 'published-e2e-game');
    assert.equal(structured.platforms?.apple_app_store?.metadata?.title, pubProj.apple.title);
  });

  // =========================================================================
  // 3. CSRF & Dual-Origin Routing
  // =========================================================================
  await t.test('3. CSRF & Dual-Origin Routing', async () => {
    const evilPost = await fetch(`${baseUrl}/api/mcp/keys/issue`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: aliceCookie,
        Origin: 'https://evil.example',
      },
      body: JSON.stringify({}),
    });
    assert.equal(evilPost.status, 403);

    const evilPut = await fetch(`${baseUrl}/api/projects/proj-csrf-check`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Cookie: aliceCookie,
        Origin: 'https://evil.example',
      },
      body: JSON.stringify({ project: createDemoScrewOutProject(aliceUid) }),
    });
    assert.equal(evilPut.status, 403);

    const evilDelete = await fetch(`${baseUrl}/api/projects/proj-csrf-check`, {
      method: 'DELETE',
      headers: {
        Cookie: aliceCookie,
        Origin: 'https://evil.example',
      },
    });
    assert.equal(evilDelete.status, 403);

    // CN domain (launch.zhongbei.tech) allowed and reflected in trusted origin
    const cnResp = await fetch(`${baseUrl}/api/mcp/keys/issue`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: aliceCookie,
        'X-Forwarded-Host': 'launch.zhongbei.tech',
        'X-Forwarded-Proto': 'https',
        Origin: 'https://launch.zhongbei.tech',
      },
      body: JSON.stringify({}),
    });
    assert.equal(cnResp.status, 200);
    const cnJson = (await cnResp.json()) as { mcpEndpoint: string };
    assert.equal(cnJson.mcpEndpoint, 'https://launch.zhongbei.tech/api/mcp');

    // Global domain (launch.loopcrafts.app) allowed and reflected in trusted origin
    const globalResp = await fetch(`${baseUrl}/api/mcp/keys/issue`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: aliceCookie,
        'X-Forwarded-Host': 'launch.loopcrafts.app',
        'X-Forwarded-Proto': 'https',
        Origin: 'https://launch.loopcrafts.app',
      },
      body: JSON.stringify({}),
    });
    assert.equal(globalResp.status, 200);
    const globalJson = (await globalResp.json()) as { mcpEndpoint: string };
    assert.equal(globalJson.mcpEndpoint, 'https://launch.loopcrafts.app/api/mcp');
  });

  // =========================================================================
  // 4. Media Caching & Range (/generated/:filename)
  // =========================================================================
  await t.test('4. Media Caching & Range', async () => {
    const generatedDir = path.join(tmpDataDir, 'generated_assets');
    fs.mkdirSync(generatedDir, { recursive: true });

    const pngName = 'e2e_test_asset_1.png';
    const pngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x01, 0x02, 0x03]);
    fs.writeFileSync(path.join(generatedDir, pngName), pngBytes);

    const mp4Name = 'omni_preview_1700000000000_abcdef01.mp4';
    const mp4Bytes = Buffer.from('0123456789abcdefMP4DATA', 'utf8');
    fs.writeFileSync(path.join(generatedDir, mp4Name), mp4Bytes);

    for (const sample of [
      { name: pngName, bytes: pngBytes, expectedType: /^image\/png/ },
      { name: mp4Name, bytes: mp4Bytes, expectedType: /^video\/mp4/ },
    ]) {
      const fullResp = await fetch(`${baseUrl}/generated/${sample.name}`);
      assert.equal(fullResp.status, 200);
      assert.match(fullResp.headers.get('content-type') || '', sample.expectedType);
      assert.equal(fullResp.headers.get('cache-control'), 'public, max-age=31536000, immutable');
      const etag = fullResp.headers.get('etag');
      assert.ok(etag, `Expected ETag header for ${sample.name}`);
      const fullBuf = Buffer.from(await fullResp.arrayBuffer());
      assert.deepEqual(fullBuf, sample.bytes);

      const notModStatus = await new Promise<number>((resolve, reject) => {
        const req = http.get(
          {
            host: '127.0.0.1',
            port,
            path: `/generated/${sample.name}`,
            headers: { 'If-None-Match': etag },
          },
          (res) => {
            res.resume();
            resolve(res.statusCode || 0);
          }
        );
        req.on('error', reject);
      });
      assert.equal(notModStatus, 304);

      const rangeResp = await fetch(`${baseUrl}/generated/${sample.name}`, {
        headers: { Range: 'bytes=0-3' },
      });
      assert.equal(rangeResp.status, 206);
      assert.equal(rangeResp.headers.get('content-range'), `bytes 0-3/${sample.bytes.length}`);
      const rangeBuf = Buffer.from(await rangeResp.arrayBuffer());
      assert.deepEqual(rangeBuf, sample.bytes.subarray(0, 4));
    }
  });

  // =========================================================================
  // 5. Frontend Build & China-Accessibility Check
  // =========================================================================
  await t.test('5. Frontend Build & China-Accessibility Check', () => {
    const rootIndexHtml = fs.readFileSync(path.join(REPO_ROOT, 'index.html'), 'utf8');
    assert.doesNotMatch(
      rootIndexHtml,
      /<script[^>]+accounts\.google\.com\/gsi\/client/i,
      'index.html must not eagerly load Google GSI script'
    );
    assert.doesNotMatch(rootIndexHtml, /firebase|firestore/i);

    const frontendFiles = [
      path.join(REPO_ROOT, 'src', 'App.tsx'),
      path.join(REPO_ROOT, 'src', 'main.tsx'),
      ...walkFiles(path.join(REPO_ROOT, 'src', 'lib')),
      ...walkFiles(path.join(REPO_ROOT, 'src', 'components')),
    ].filter((f) => fs.existsSync(f) && /\.(ts|tsx|js|jsx|html)$/.test(f));

    for (const file of frontendFiles) {
      const text = fs.readFileSync(file, 'utf8');
      assert.doesNotMatch(
        text,
        /\bfrom\s+['"]firebase|firebaseapp\.com|firestore\.googleapis\.com|identitytoolkit\.googleapis\.com/i,
        `Frontend source ${path.relative(REPO_ROOT, file)} must not reference Firebase/Firestore`
      );
      assert.doesNotMatch(
        text,
        /<script[^>]+accounts\.google\.com\/gsi\/client/i,
        `Frontend source ${path.relative(REPO_ROOT, file)} must not contain eager GSI script tag`
      );
    }

    const distDir = path.join(REPO_ROOT, 'dist');
    if (fs.existsSync(distDir)) {
      const distIndexPath = path.join(distDir, 'index.html');
      if (fs.existsSync(distIndexPath)) {
        const distHtml = fs.readFileSync(distIndexPath, 'utf8');
        assert.doesNotMatch(distHtml, /<script[^>]+accounts\.google\.com\/gsi\/client/i);
        assert.doesNotMatch(distHtml, /firebase|firestore/i);
      }

      const distJsFiles = walkFiles(path.join(distDir, 'assets')).filter((f) => f.endsWith('.js'));
      assert.ok(distJsFiles.length > 0, 'Expected built JS assets in dist/assets');
      for (const jsFile of distJsFiles) {
        const js = fs.readFileSync(jsFile, 'utf8');
        assert.doesNotMatch(
          js,
          /firebaseapp\.com|firestore\.googleapis\.com|identitytoolkit\.googleapis\.com|firebase\/firestore|firebase\/auth/i,
          `Built asset ${path.basename(jsFile)} must not contain Firebase/Firestore SDK or endpoints`
        );
      }
    }
  });

  // =========================================================================
  // 6. Regression: CN-proxy IP resolution & rate-limit isolation
  // =========================================================================
  await t.test('6. Regression: CN-proxy X-Forwarded-For IP resolution ignores spoofed CF-Connecting-IP without cf-ray', async () => {
    // 1. CN user 1 behind tengxun1 (115.159.71.107) -> gcp-jp (34.146.7.36) with spoofed CF-Connecting-IP (no cf-ray)
    const cnUser1First = await fetch(`${baseUrl}/api/auth/email/send-otp`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Forwarded-For': '203.0.113.10, 115.159.71.107, 34.146.7.36',
        'CF-Connecting-IP': '198.51.100.99',
      },
      body: JSON.stringify({ email: 'cn-user-1@example.com' }),
    });
    assert.equal(cnUser1First.status, 200);

    // Verify stored request_ip resolved to 203.0.113.10 (NOT spoofed 198.51.100.99 or proxy IPs)
    const sqlite = new DatabaseSync(path.join(tmpDataDir, 'launchcraft.sqlite'), { timeout: 5000 });
    try {
      const row = sqlite
        .prepare('SELECT request_ip FROM email_otps WHERE email_normalized = ? ORDER BY created_at DESC LIMIT 1')
        .get('cn-user-1@example.com') as { request_ip?: string } | undefined;
      assert.equal(row?.request_ip, '203.0.113.10');
    } finally {
      sqlite.close();
    }

    // 2. Same CN IP (203.0.113.10) rotates CF-Connecting-IP across 19 more sends -> reaches 20/hr IP cap, 21st returns 429
    for (let i = 2; i <= 20; i++) {
      const resp = await fetch(`${baseUrl}/api/auth/email/send-otp`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Forwarded-For': '203.0.113.10, 115.159.71.107, 34.146.7.36',
          'CF-Connecting-IP': `198.51.100.${100 + i}`,
        },
        body: JSON.stringify({ email: `cn-batch-${i}@example.com` }),
      });
      assert.equal(resp.status, 200, `Expected 200 on request #${i} from 203.0.113.10`);
    }

    const cnBlocked = await fetch(`${baseUrl}/api/auth/email/send-otp`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Forwarded-For': '203.0.113.10, 115.159.71.107, 34.146.7.36',
        'CF-Connecting-IP': '198.51.100.250',
      },
      body: JSON.stringify({ email: 'cn-batch-21@example.com' }),
    });
    assert.equal(cnBlocked.status, 429);

    // 3. A second CN user (203.0.113.22) behind the exact same CN relay proxies is NOT collapsed into 203.0.113.10's bucket
    const cnUser2Resp = await fetch(`${baseUrl}/api/auth/email/send-otp`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Forwarded-For': '203.0.113.22, 115.159.71.107, 34.146.7.36',
        'CF-Connecting-IP': '198.51.100.250',
      },
      body: JSON.stringify({ email: 'cn-user-2@example.com' }),
    });
    assert.equal(cnUser2Resp.status, 200);

    const sqlite2 = new DatabaseSync(path.join(tmpDataDir, 'launchcraft.sqlite'), { timeout: 5000 });
    try {
      const row2 = sqlite2
        .prepare('SELECT request_ip FROM email_otps WHERE email_normalized = ? ORDER BY created_at DESC LIMIT 1')
        .get('cn-user-2@example.com') as { request_ip?: string } | undefined;
      assert.equal(row2?.request_ip, '203.0.113.22');
    } finally {
      sqlite2.close();
    }
  });
});

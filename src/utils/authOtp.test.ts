import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import express from 'express';
import { LocalSqliteD1Client } from '../server/db';
import { D1Store, hashPassword, verifyPassword } from '../server/d1Store';
import { MailService, type MailMessage } from '../server/mailService';
import {
  createAuthRouter,
  createCsrfCookieGuard,
  getClientIp,
  getTrustedRequestOrigin,
  resolveAuthSecrets,
  verifySessionJwt,
} from '../server/auth';
import { requireAccount } from './accountAuth';
import { getIcpFilingForHost, shouldAutoPromptGoogleOneTap } from '../lib/apiClient';

const TEST_SECRETS = {
  authJwtSecret: 'jwt_secret_0123456789abcdef0123456789abcdef',
  otpPepper: 'otp_pepper_0123456789abcdef0123456789abcdef',
  mcpKeyEncSecret: 'enc_secret_0123456789abcdef0123456789abcdef',
};

function extractCodeFromMessage(msg: MailMessage): string {
  const match = /\b(\d{6})\b/.exec(msg.text);
  if (!match) throw new Error('No 6-digit OTP found in email text');
  return match[1];
}

test('resolveAuthSecrets fails closed in production when secrets are missing or short', () => {
  assert.throws(
    () =>
      resolveAuthSecrets({
        NODE_ENV: 'production',
        AUTH_JWT_SECRET: 'short',
        OTP_PEPPER: 'short',
        MCP_KEY_ENC_SECRET: 'short',
      }),
    /Missing or weak production secret/
  );

  const validProd = resolveAuthSecrets({
    NODE_ENV: 'production',
    AUTH_JWT_SECRET: TEST_SECRETS.authJwtSecret,
    OTP_PEPPER: TEST_SECRETS.otpPepper,
    MCP_KEY_ENC_SECRET: TEST_SECRETS.mcpKeyEncSecret,
  });
  assert.equal(validProd.authJwtSecret, TEST_SECRETS.authJwtSecret);
});

test('getClientIp and getTrustedRequestOrigin enforce trusted host allowlist', () => {
  const req = {
    ip: '10.0.0.2',
    secure: false,
    get(name: string) {
      const map: Record<string, string> = {
        'cf-ray': '8f1234567890abcd-NRT',
        'cf-connecting-ip': '203.0.113.9',
        'x-forwarded-host': 'launch.zhongbei.tech',
        'x-forwarded-proto': 'https',
        host: 'launchcraft-studio:3000',
      };
      return map[name.toLowerCase()];
    },
  } as unknown as express.Request;

  assert.equal(getClientIp(req), '203.0.113.9');
  assert.equal(getTrustedRequestOrigin(req), 'https://launch.zhongbei.tech');

  // Spoofed cf-connecting-ip without cf-ray must fall back to req.ip (CN proxy safety)
  const spoofedCfReq = {
    ip: '198.51.100.42',
    secure: false,
    get(name: string) {
      const map: Record<string, string> = {
        'cf-connecting-ip': '203.0.113.9',
        host: 'launch.zhongbei.tech',
      };
      return map[name.toLowerCase()];
    },
  } as unknown as express.Request;
  assert.equal(getClientIp(spoofedCfReq), '198.51.100.42');

  const poisonedReq = {
    ip: '10.0.0.2',
    secure: false,
    get(name: string) {
      const map: Record<string, string> = {
        'x-forwarded-host': 'evil.attacker.com',
        host: 'evil.attacker.com',
      };
      return map[name.toLowerCase()];
    },
  } as unknown as express.Request;
  assert.equal(
    getTrustedRequestOrigin(poisonedReq, { APP_URL: 'https://launch.loopcrafts.app' }),
    'https://launch.loopcrafts.app'
  );
});

test('Email OTP flow: send, cooldown 429, 5-attempt lockout, verify, cookie/me, CSRF guard, Google linking, logout', async (t) => {
  const db = new LocalSqliteD1Client(':memory:');
  const store = new D1Store(db, TEST_SECRETS.mcpKeyEncSecret);
  const sentMessages: MailMessage[] = [];
  const mailService = new MailService({
    transport: {
      async send(msg) {
        sentMessages.push(msg);
      },
    },
  });

  const app = express();
  app.use(express.json());
  app.use(createCsrfCookieGuard());
  app.use(
    '/api/auth',
    createAuthRouter({
      store,
      mailService,
      secrets: TEST_SECRETS,
      googleClientId: 'test-google-client-id',
      googleTokenVerifier: async (cred) => {
        if (cred !== 'valid-google-cred') throw new Error('Invalid token');
        return {
          sub: 'google-sub-1',
          email: 'user@example.com',
          name: 'Google User',
          email_verified: true,
        };
      },
    })
  );

  const account = requireAccount((tok) => verifySessionJwt(tok, TEST_SECRETS.authJwtSecret));
  app.post('/api/protected-mutation', account, (_req, res) => {
    res.json({ ok: true, uid: res.locals.account.uid });
  });

  const server = app.listen(0, '127.0.0.1');
  t.after(() => {
    server.close();
    db.close();
  });
  await once(server, 'listening');
  const addr = server.address();
  assert.ok(addr && typeof addr !== 'string');
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  // 1. Config check
  const cfgResp = await fetch(`${baseUrl}/api/auth/config`);
  const cfg = (await cfgResp.json()) as { emailOtpEnabled: boolean; googleEnabled: boolean };
  assert.equal(cfg.emailOtpEnabled, true);
  assert.equal(cfg.googleEnabled, true);

  // 2. Send OTP
  const sendResp = await fetch(`${baseUrl}/api/auth/email/send-otp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'User@Example.com' }),
  });
  assert.equal(sendResp.status, 200);
  assert.equal(sentMessages.length, 1);
  const code1 = extractCodeFromMessage(sentMessages[0]);

  // 3. Immediate resend hits 60s cooldown -> 429
  const cooldownResp = await fetch(`${baseUrl}/api/auth/email/send-otp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'user@example.com' }),
  });
  assert.equal(cooldownResp.status, 429);
  const cooldownJson = (await cooldownResp.json()) as { retryAfterSeconds: number };
  assert.ok(cooldownJson.retryAfterSeconds > 0);

  // 4. Verify wrong code 4 times -> 400, 5th time -> 429 locked
  const wrongCode = code1 === '000000' ? '111111' : '000000';
  for (let i = 0; i < 4; i++) {
    const r = await fetch(`${baseUrl}/api/auth/email/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'user@example.com', code: wrongCode }),
    });
    assert.equal(r.status, 400);
  }
  const lockResp = await fetch(`${baseUrl}/api/auth/email/verify`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'user@example.com', code: wrongCode }),
  });
  assert.equal(lockResp.status, 429);

  // Even the right code is now rejected because the OTP is locked
  const afterLockResp = await fetch(`${baseUrl}/api/auth/email/verify`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'user@example.com', code: code1 }),
  });
  assert.equal(afterLockResp.status, 429);

  // 5. Issue a fresh OTP directly for a second email and verify successfully
  await fetch(`${baseUrl}/api/auth/email/send-otp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'fresh@example.com' }),
  });
  const codeFresh = extractCodeFromMessage(sentMessages[1]);
  const verifyResp = await fetch(`${baseUrl}/api/auth/email/verify`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'fresh@example.com', code: codeFresh }),
  });
  assert.equal(verifyResp.status, 200);
  const setCookie = verifyResp.headers.get('set-cookie') || '';
  assert.match(setCookie, /lc_session=[^;]+/);
  assert.match(setCookie, /HttpOnly/i);
  assert.match(setCookie, /SameSite=Lax/i);
  assert.doesNotMatch(setCookie, /;\s*Secure/i); // HTTP local request must not set Secure

  const cookiePair = setCookie.split(';')[0];
  const verifyJson = (await verifyResp.json()) as { user: { uid: string; balanceCents: number }; token: string };
  assert.equal(verifyJson.user.balanceCents, 100);

  // 6. Replay same OTP -> 400
  const replayResp = await fetch(`${baseUrl}/api/auth/email/verify`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'fresh@example.com', code: codeFresh }),
  });
  assert.equal(replayResp.status, 400);

  // 7. /api/auth/me works with cookie
  const meResp = await fetch(`${baseUrl}/api/auth/me`, {
    headers: { Cookie: cookiePair },
  });
  assert.equal(meResp.status, 200);
  const meJson = (await meResp.json()) as { authenticated: boolean; user: { uid: string } };
  assert.equal(meJson.authenticated, true);
  assert.equal(meJson.user.uid, verifyJson.user.uid);

  // 8. Cookie CSRF guard rejects missing Origin and untrusted Origin, allows matching Origin
  const noOrigin = await fetch(`${baseUrl}/api/protected-mutation`, {
    method: 'POST',
    headers: { Cookie: cookiePair, 'Content-Type': 'application/json' },
    body: '{}',
  });
  assert.equal(noOrigin.status, 403);

  const badOrigin = await fetch(`${baseUrl}/api/protected-mutation`, {
    method: 'POST',
    headers: { Cookie: cookiePair, Origin: 'https://evil.com', 'Content-Type': 'application/json' },
    body: '{}',
  });
  assert.equal(badOrigin.status, 403);

  const goodOrigin = await fetch(`${baseUrl}/api/protected-mutation`, {
    method: 'POST',
    headers: { Cookie: cookiePair, Origin: baseUrl, 'Content-Type': 'application/json' },
    body: '{}',
  });
  assert.equal(goodOrigin.status, 200);

  // 9. Google sign-in links to existing email account without duplicating credits
  const userOtpAccount = await store.upsertUserFromEmail('user@example.com');
  await store.chargeCredits({ userId: userOtpAccount.id, action: 'test', costCents: 15 });
  const googleResp = await fetch(`${baseUrl}/api/auth/google`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ credential: 'valid-google-cred' }),
  });
  assert.equal(googleResp.status, 200);
  const googleJson = (await googleResp.json()) as { user: { uid: string; balanceCents: number } };
  assert.equal(googleJson.user.uid, userOtpAccount.id);
  assert.equal(googleJson.user.balanceCents, 85);

  // 10. Logout clears cookie
  const logoutResp = await fetch(`${baseUrl}/api/auth/logout`, {
    method: 'POST',
    headers: { Cookie: cookiePair, Origin: baseUrl },
  });
  assert.equal(logoutResp.status, 200);
  assert.match(logoutResp.headers.get('set-cookie') || '', /Max-Age=0/);
});

test('Password hashing uses unique scrypt salts and timing-safe verification', async () => {
  const h1 = await hashPassword('SuperSecret123!');
  const h2 = await hashPassword('SuperSecret123!');
  assert.notEqual(h1, h2);
  assert.match(h1, /^scrypt\$16384\$8\$1\$[0-9a-f]{32}\$[0-9a-f]{128}$/);
  assert.equal(await verifyPassword('SuperSecret123!', h1), true);
  assert.equal(await verifyPassword('WrongPassword!', h1), false);
  assert.equal(await verifyPassword('SuperSecret123!', null), false);
  assert.equal(await verifyPassword('SuperSecret123!', 'invalid-hash'), false);
});

test('Password auth flow: register with OTP, duplicate 409, login, reset, rate limit, and credit preservation', async (t) => {
  const db = new LocalSqliteD1Client(':memory:');
  const store = new D1Store(db, TEST_SECRETS.mcpKeyEncSecret);
  const sentMessages: MailMessage[] = [];
  const mailService = new MailService({
    transport: {
      async send(msg) {
        sentMessages.push(msg);
      },
    },
  });

  const app = express();
  app.use(express.json());
  app.use(createCsrfCookieGuard());
  app.use(
    '/api/auth',
    createAuthRouter({
      store,
      mailService,
      secrets: TEST_SECRETS,
    })
  );

  const server = app.listen(0, '127.0.0.1');
  t.after(() => {
    server.close();
    db.close();
  });
  await once(server, 'listening');
  const addr = server.address();
  assert.ok(addr && typeof addr !== 'string');
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  // Helper to issue an OTP directly in DB so tests don't trip 60s send cooldown
  const issueOtp = async (email: string, code: string) => {
    await store.createEmailOtp({
      emailNormalized: email.toLowerCase(),
      code,
      pepper: TEST_SECRETS.otpPepper,
      requestIp: '127.0.0.1',
    });
  };

  // 1. Config advertises passwordEnabled
  const cfg = (await (await fetch(`${baseUrl}/api/auth/config`)).json()) as {
    passwordEnabled: boolean;
  };
  assert.equal(cfg.passwordEnabled, true);

  // 2. Weak password rejected before consuming OTP
  await issueOtp('maker@example.com', '123456');
  const weakResp = await fetch(`${baseUrl}/api/auth/password/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: 'maker@example.com',
      code: '123456',
      password: 'short',
    }),
  });
  assert.equal(weakResp.status, 400);

  // 3. Valid registration succeeds with OTP + password + displayName
  const regResp = await fetch(`${baseUrl}/api/auth/password/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: 'Maker@Example.com',
      code: '123456',
      password: 'MyPassword123',
      displayName: 'Echo Studio',
    }),
  });
  assert.equal(regResp.status, 200);
  const regJson = (await regResp.json()) as {
    ok: boolean;
    user: { uid: string; displayName: string; balanceCents: number; hasPassword: boolean; passwordHash?: string };
    token: string;
  };
  assert.equal(regJson.ok, true);
  assert.equal(regJson.user.displayName, 'Echo Studio');
  assert.equal(regJson.user.balanceCents, 100);
  assert.equal(regJson.user.hasPassword, true);
  assert.equal('passwordHash' in regJson.user, false);

  // 4. Duplicate registration returns 409 Conflict
  await issueOtp('maker@example.com', '654321');
  const dupResp = await fetch(`${baseUrl}/api/auth/password/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: 'maker@example.com',
      code: '654321',
      password: 'AnotherPassword123',
    }),
  });
  assert.equal(dupResp.status, 409);

  // 5. Wrong password login returns 401, nonexistent email returns 401
  const badLogin = await fetch(`${baseUrl}/api/auth/password/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'maker@example.com', password: 'WrongPassword123' }),
  });
  assert.equal(badLogin.status, 401);

  const missingLogin = await fetch(`${baseUrl}/api/auth/password/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'nobody@example.com', password: 'MyPassword123' }),
  });
  assert.equal(missingLogin.status, 401);

  // 6. Correct password login succeeds and sets session cookie
  const okLogin = await fetch(`${baseUrl}/api/auth/password/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'maker@example.com', password: 'MyPassword123' }),
  });
  assert.equal(okLogin.status, 200);
  const loginCookie = (okLogin.headers.get('set-cookie') || '').split(';')[0];
  assert.match(loginCookie, /^lc_session=/);
  const meJson = (await (
    await fetch(`${baseUrl}/api/auth/me`, { headers: { Cookie: loginCookie } })
  ).json()) as { authenticated: boolean; user: { uid: string; hasPassword: boolean } };
  assert.equal(meJson.authenticated, true);
  assert.equal(meJson.user.uid, regJson.user.uid);
  assert.equal(meJson.user.hasPassword, true);

  // 7. Reset password strictly rejects unknown email with 404 (no implicit registration)
  await issueOtp('unknown_reset@example.com', '111222');
  const unknownResetResp = await fetch(`${baseUrl}/api/auth/password/reset`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: 'unknown_reset@example.com',
      code: '111222',
      password: 'NewPassword456',
    }),
  });
  assert.equal(unknownResetResp.status, 404);

  // 8. Reset password with OTP for existing account invalidates old password and enables new password
  await issueOtp('maker@example.com', '777888');
  const resetResp = await fetch(`${baseUrl}/api/auth/password/reset`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: 'maker@example.com',
      code: '777888',
      password: 'NewPassword456',
    }),
  });
  assert.equal(resetResp.status, 200);

  const oldPwResp = await fetch(`${baseUrl}/api/auth/password/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'maker@example.com', password: 'MyPassword123' }),
  });
  assert.equal(oldPwResp.status, 401);

  const newPwResp = await fetch(`${baseUrl}/api/auth/password/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'maker@example.com', password: 'NewPassword456' }),
  });
  assert.equal(newPwResp.status, 200);
  const makerCookie = (newPwResp.headers.get('set-cookie') || '').split(';')[0];

  // 9. Authenticated change password (unauthenticated 401, wrong current 401, same 400, CSRF 403, valid 200)
  const unauthChange = await fetch(`${baseUrl}/api/auth/password/change`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ currentPassword: 'NewPassword456', newPassword: 'ChangedPass789' }),
  });
  assert.equal(unauthChange.status, 401);

  const csrfChange = await fetch(`${baseUrl}/api/auth/password/change`, {
    method: 'POST',
    headers: { Cookie: makerCookie, 'Content-Type': 'application/json' },
    body: JSON.stringify({ currentPassword: 'NewPassword456', newPassword: 'ChangedPass789' }),
  });
  assert.equal(csrfChange.status, 403);

  const wrongCurChange = await fetch(`${baseUrl}/api/auth/password/change`, {
    method: 'POST',
    headers: { Cookie: makerCookie, Origin: baseUrl, 'Content-Type': 'application/json' },
    body: JSON.stringify({ currentPassword: 'WrongPassword1', newPassword: 'ChangedPass789' }),
  });
  assert.equal(wrongCurChange.status, 401);

  const samePwChange = await fetch(`${baseUrl}/api/auth/password/change`, {
    method: 'POST',
    headers: { Cookie: makerCookie, Origin: baseUrl, 'Content-Type': 'application/json' },
    body: JSON.stringify({ currentPassword: 'NewPassword456', newPassword: 'NewPassword456' }),
  });
  assert.equal(samePwChange.status, 400);

  const okChange = await fetch(`${baseUrl}/api/auth/password/change`, {
    method: 'POST',
    headers: { Cookie: makerCookie, Origin: baseUrl, 'Content-Type': 'application/json' },
    body: JSON.stringify({ currentPassword: 'NewPassword456', newPassword: 'ChangedPass789' }),
  });
  assert.equal(okChange.status, 200);

  const loginChanged = await fetch(`${baseUrl}/api/auth/password/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'maker@example.com', password: 'ChangedPass789' }),
  });
  assert.equal(loginChanged.status, 200);

  // 10. Existing OTP-only user: /password/register strictly rejects duplicate email (409),
  //     and authenticated /password/change sets initial password while preserving uid & credits
  const existingOtpUser = await store.upsertUserFromEmail('legacy@example.com', 'Legacy Maker');
  await store.chargeCredits({ userId: existingOtpUser.id, action: 'test', costCents: 20 });
  await issueOtp('legacy@example.com', '246810');
  const dupRegisterLegacy = await fetch(`${baseUrl}/api/auth/password/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: 'legacy@example.com',
      code: '246810',
      password: 'LegacyPassword99',
    }),
  });
  assert.equal(dupRegisterLegacy.status, 409);

  await issueOtp('legacy@example.com', '357911');
  const legacyLogin = await fetch(`${baseUrl}/api/auth/email/verify`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'legacy@example.com', code: '357911' }),
  });
  assert.equal(legacyLogin.status, 200);
  const legacyCookie = (legacyLogin.headers.get('set-cookie') || '').split(';')[0];

  const setInitialPw = await fetch(`${baseUrl}/api/auth/password/change`, {
    method: 'POST',
    headers: { Cookie: legacyCookie, Origin: baseUrl, 'Content-Type': 'application/json' },
    body: JSON.stringify({ newPassword: 'LegacyPassword99' }),
  });
  assert.equal(setInitialPw.status, 200);
  const setInitialJson = (await setInitialPw.json()) as {
    user: { uid: string; balanceCents: number; hasPassword: boolean };
  };
  assert.equal(setInitialJson.user.uid, existingOtpUser.id);
  assert.equal(setInitialJson.user.balanceCents, 80);
  assert.equal(setInitialJson.user.hasPassword, true);

  const legacyPwLogin = await fetch(`${baseUrl}/api/auth/password/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'legacy@example.com', password: 'LegacyPassword99' }),
  });
  assert.equal(legacyPwLogin.status, 200);

  // 11. Per-email password login rate limit triggers 429 on 11th attempt
  for (let i = 0; i < 10; i++) {
    const r = await fetch(`${baseUrl}/api/auth/password/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'ratelimit@example.com', password: 'WrongPassword123' }),
    });
    assert.equal(r.status, 401);
  }
  const rateLimited = await fetch(`${baseUrl}/api/auth/password/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'ratelimit@example.com', password: 'WrongPassword123' }),
  });
  assert.equal(rateLimited.status, 429);
});

test('shouldAutoPromptGoogleOneTap enables global domains and disables CN domains', () => {
  assert.equal(shouldAutoPromptGoogleOneTap('launch.loopcrafts.app'), true);
  assert.equal(shouldAutoPromptGoogleOneTap('localhost'), true);
  assert.equal(shouldAutoPromptGoogleOneTap('launch.zhongbei.tech'), false);
  assert.equal(shouldAutoPromptGoogleOneTap('zhongbei.tech'), false);
  assert.equal(shouldAutoPromptGoogleOneTap('app.example.cn'), false);
  assert.equal(shouldAutoPromptGoogleOneTap(''), false);
});

test('getIcpFilingForHost shows ICP filing only on zhongbei.tech hosts', () => {
  assert.deepEqual(getIcpFilingForHost('launch.zhongbei.tech'), {
    number: '苏ICP备2025189736号-1',
    url: 'https://beian.miit.gov.cn/',
  });
  assert.equal(getIcpFilingForHost('launch.loopcrafts.app'), null);
  assert.equal(getIcpFilingForHost('localhost'), null);
});

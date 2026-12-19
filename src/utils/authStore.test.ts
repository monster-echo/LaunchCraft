import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  AuthStore,
  deriveUserIdFromEmail,
  isDisposableEmail,
  normalizeEmailForIdentity,
  signSessionToken,
  verifySessionToken,
} from './authStore';

test('normalizeEmailForIdentity prevents +alias and Gmail dot credit farming', () => {
  assert.equal(normalizeEmailForIdentity('Echo.Dev+test1@Gmail.com'), 'echodev@gmail.com');
  assert.equal(
    deriveUserIdFromEmail('echo.dev+a@gmail.com'),
    deriveUserIdFromEmail('echodev@googlemail.com')
  );
  assert.equal(normalizeEmailForIdentity('rwecho+promo@live.com'), 'rwecho@live.com');
  assert.equal(isDisposableEmail('spam@mailinator.com'), true);
  assert.equal(isDisposableEmail('rwecho@live.com'), false);
});

test('AuthStore OTP create, cooldown, verify, and HMAC session roundtrip', () => {
  const tmpFile = path.join(os.tmpdir(), `lc-auth-test-${Date.now()}.json`);
  try {
    const store = new AuthStore(tmpFile);
    const t0 = 1_700_000_000_000;

    const created = store.createOtp('maker@example.com', t0);
    assert.equal(created.ok, true);
    if (!created.ok) return;
    assert.match(created.code, /^\d{6}$/);

    // Resend within cooldown is rate-limited
    const tooFast = store.createOtp('maker@example.com', t0 + 5_000);
    assert.equal(tooFast.ok, false);
    if (!tooFast.ok) assert.equal(tooFast.status, 429);

    // Wrong code fails
    const bad = store.verifyOtp('maker@example.com', '000000', t0 + 10_000);
    assert.equal(bad.ok, false);

    // Correct code signs in
    const verified = store.verifyOtp('maker@example.com', created.code, t0 + 15_000);
    assert.equal(verified.ok, true);
    if (!verified.ok) return;
    assert.equal(verified.user.email, 'maker@example.com');
    assert.equal(verified.user.provider, 'email');

    // HMAC session token roundtrip
    const secret = 'test-session-secret-123';
    const token = signSessionToken(verified.user, secret);
    const decoded = verifySessionToken(token, secret);
    assert.ok(decoded);
    assert.equal(decoded?.uid, verified.user.uid);
    assert.equal(decoded?.email, 'maker@example.com');

    // Tampered token fails
    assert.equal(verifySessionToken(`${token}x`, secret), null);
  } finally {
    if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
  }
});

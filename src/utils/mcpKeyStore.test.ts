import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import {
  CREDIT_COSTS_CENTS,
  McpKeyStore,
  WELCOME_CREDIT_CENTS,
  extractBearerOrHeaderKey,
  formatUsdFromCents,
  maskMcpKey,
} from './mcpKeyStore';

test('McpKeyStore grants $1.00 welcome credit, charges per call, blocks overspend, and carries over balance on rotate', () => {
  const tmpFile = path.join(os.tmpdir(), `lc-keys-test-${Date.now()}.json`);
  try {
    const store = new McpKeyStore(tmpFile);
    const issued = store.issueOrGet('uid_user_1', 'dev@example.com', 'Echo');
    assert.ok(issued.key.startsWith('lc_live_'));
    assert.equal(issued.callCount, 0);
    assert.equal(issued.grantedCents, WELCOME_CREDIT_CENTS);
    assert.equal(issued.balanceCents, 100);
    assert.equal(formatUsdFromCents(issued.balanceCents), '$1.00');

    // Calling issueOrGet again returns the same active key
    const same = store.issueOrGet('uid_user_1', 'dev@example.com', 'Echo');
    assert.equal(same.key, issued.key);

    // Verification increments callCount & charging deducts accurately
    const verified = store.verifyAndTouch(issued.key)!;
    assert.ok(verified);
    assert.equal(verified.callCount, 1);

    const charged = store.chargeCredits(verified, 'remake_store_visual', CREDIT_COSTS_CENTS.remake_visual);
    assert.equal(charged.ok, true);
    assert.equal(charged.balanceCents, 92);
    assert.equal(formatUsdFromCents(charged.balanceCents), '$0.92');

    // Rotating revokes old key AND preserves remaining $0.92 (prevents farming $1.00)
    const rotated = store.rotate('uid_user_1', 'dev@example.com', 'Echo');
    assert.notEqual(rotated.key, issued.key);
    assert.equal(rotated.balanceCents, 92);
    assert.equal(rotated.spentCents, 8);
    assert.equal(store.verifyAndTouch(issued.key), null);
    assert.ok(store.verifyAndTouch(rotated.key));

    // Rejects charge exceeding remaining balance
    const over = store.chargeCredits(rotated, 'huge_op', 500);
    assert.equal(over.ok, false);
    assert.equal(rotated.balanceCents, 92);
  } finally {
    if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
  }
});

test('extractBearerOrHeaderKey parses Bearer, X-LaunchCraft-Key, and masks cleanly', () => {
  assert.equal(
    extractBearerOrHeaderKey({ authorization: 'Bearer lc_live_1234567890abcdef' }),
    'lc_live_1234567890abcdef'
  );
  assert.equal(
    extractBearerOrHeaderKey({ 'x-launchcraft-key': 'lc_live_abc' }),
    'lc_live_abc'
  );
  assert.equal(extractBearerOrHeaderKey({}, 'lc_live_query'), 'lc_live_query');
  assert.equal(extractBearerOrHeaderKey({}), null);
  assert.equal(maskMcpKey('lc_live_1234567890abcdef1234'), 'lc_live_1234••••1234');
});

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
  getRemakeVisualCostCents,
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

test('getRemakeVisualCostCents and CREDIT_COSTS_CENTS return exact Phase 2 tiered pricing', () => {
  assert.equal(CREDIT_COSTS_CENTS.compare_diagnose, 2);
  assert.equal(CREDIT_COSTS_CENTS.remake_visual, 8);
  assert.equal(CREDIT_COSTS_CENTS.remake_visual_1k, 6);
  assert.equal(CREDIT_COSTS_CENTS.remake_visual_2k, 9);
  assert.equal(CREDIT_COSTS_CENTS.remake_visual_4k, 18);
  assert.equal(CREDIT_COSTS_CENTS.remake_visual_8k, 45);
  assert.equal(CREDIT_COSTS_CENTS.layer_decompose, 12);
  assert.equal(CREDIT_COSTS_CENTS.free_tool, 0);

  const cases: Array<[string | undefined, number]> = [
    ['1K', 6],
    ['2K', 9],
    ['4K', 18],
    ['8K', 45],
    [undefined, 8],
    ['', 8],
    ['2k', 9],
    ['unknown', 8],
  ];

  for (const [tier, expectedCents] of cases) {
    assert.equal(
      getRemakeVisualCostCents(tier),
      expectedCents,
      `Expected ${String(tier)} -> ${expectedCents} cents`
    );
  }
});

test('McpKeyStore enforces tiered 4K/8K and layer_decompose credit deductions accurately', () => {
  const tmpFile = path.join(os.tmpdir(), `lc-keys-tiered-${Date.now()}.json`);
  try {
    const store = new McpKeyStore(tmpFile);
    const rec = store.issueOrGet('uid_tiered_1', 'tier@example.com', 'Tier');
    assert.equal(rec.balanceCents, 100);

    // 8K render ($0.45) + 4K render ($0.18) + layer_decompose ($0.12) + 2K ($0.09) + 1K ($0.06) = 90 cents
    assert.equal(store.chargeCredits(rec, 'remake_8k', getRemakeVisualCostCents('8K')).balanceCents, 55);
    assert.equal(store.chargeCredits(rec, 'remake_4k', getRemakeVisualCostCents('4K')).balanceCents, 37);
    assert.equal(store.chargeCredits(rec, 'decompose', CREDIT_COSTS_CENTS.layer_decompose).balanceCents, 25);
    assert.equal(store.chargeCredits(rec, 'remake_2k', getRemakeVisualCostCents('2K')).balanceCents, 16);
    assert.equal(store.chargeCredits(rec, 'remake_1k', getRemakeVisualCostCents('1K')).balanceCents, 10);

    // Remaining 10 cents is insufficient for layer_decompose (12 cents) or 4K (18 cents)
    assert.equal(store.hasSufficientCredits(rec, CREDIT_COSTS_CENTS.layer_decompose), false);
    assert.equal(store.chargeCredits(rec, 'decompose_fail', CREDIT_COSTS_CENTS.layer_decompose).ok, false);
    assert.equal(rec.balanceCents, 10);

    // Free tools never deduct credits
    assert.equal(store.hasSufficientCredits(rec, CREDIT_COSTS_CENTS.free_tool), true);
    assert.equal(store.chargeCredits(rec, 'translate_batch', CREDIT_COSTS_CENTS.free_tool).balanceCents, 10);
  } finally {
    if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
  }
});

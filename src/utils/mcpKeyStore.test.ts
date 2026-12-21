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
  getLayerDecomposeCostCredits,
  getPreviewVideoCostCredits,
  getRemakeVisualCostCents,
  getTranslateBatchCostCredits,
  maskMcpKey,
} from './mcpKeyStore';

test('McpKeyStore grants welcome credits, charges per call, blocks overspend, and carries over balance on rotate', () => {
  const tmpFile = path.join(os.tmpdir(), `lc-keys-test-${Date.now()}.json`);
  try {
    const store = new McpKeyStore(tmpFile);
    const issued = store.issueOrGet('uid_user_1', 'dev@example.com', 'Echo');
    assert.ok(issued.key.startsWith('lc_live_'));
    assert.equal(issued.callCount, 0);
    assert.equal(issued.grantedCents, WELCOME_CREDIT_CENTS);
    assert.equal(issued.balanceCents, 75);
    assert.equal(formatUsdFromCents(issued.balanceCents), '$0.75');

    // Calling issueOrGet again returns the same active key
    const same = store.issueOrGet('uid_user_1', 'dev@example.com', 'Echo');
    assert.equal(same.key, issued.key);

    // Verification increments callCount & charging deducts accurately
    const verified = store.verifyAndTouch(issued.key)!;
    assert.ok(verified);
    assert.equal(verified.callCount, 1);

    const charged = store.chargeCredits(verified, 'remake_store_visual', CREDIT_COSTS_CENTS.remake_visual);
    assert.equal(charged.ok, true);
    assert.equal(charged.balanceCents, 60);

    // Rotating revokes old key AND preserves remaining 60 credits (prevents farming welcome bonus)
    const rotated = store.rotate('uid_user_1', 'dev@example.com', 'Echo');
    assert.notEqual(rotated.key, issued.key);
    assert.equal(rotated.balanceCents, 60);
    assert.equal(rotated.spentCents, 15);
    assert.equal(store.verifyAndTouch(issued.key), null);
    assert.ok(store.verifyAndTouch(rotated.key));

    // Rejects charge exceeding remaining balance
    const over = store.chargeCredits(rotated, 'huge_op', 500);
    assert.equal(over.ok, false);
    assert.equal(rotated.balanceCents, 60);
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

test('dynamic pricing helpers return exact tiered image, layer, video, and translation costs', () => {
  assert.equal(CREDIT_COSTS_CENTS.compare_diagnose, 3);
  assert.equal(CREDIT_COSTS_CENTS.remake_visual, 15);
  assert.equal(CREDIT_COSTS_CENTS.remake_visual_1k, 10);
  assert.equal(CREDIT_COSTS_CENTS.remake_visual_2k, 15);
  assert.equal(CREDIT_COSTS_CENTS.remake_visual_4k, 35);
  assert.equal(CREDIT_COSTS_CENTS.remake_visual_8k, 100);
  assert.equal(CREDIT_COSTS_CENTS.layer_decompose, 45);
  assert.equal(CREDIT_COSTS_CENTS.preview_video_720p, 120);
  assert.equal(CREDIT_COSTS_CENTS.preview_video_1080p, 180);
  assert.equal(CREDIT_COSTS_CENTS.free_tool, 0);

  const imageCases: Array<[string | undefined, number]> = [
    ['1K', 10],
    ['2K', 15],
    ['4K', 35],
    ['8K', 100],
    [undefined, 15],
    ['', 15],
    ['2k', 15],
    ['unknown', 15],
  ];
  for (const [tier, expected] of imageCases) {
    assert.equal(getRemakeVisualCostCents(tier), expected);
  }

  // Layer decomposition scales by mode and resolution
  assert.equal(getLayerDecomposeCostCredits('cutout', '1K'), 15);
  assert.equal(getLayerDecomposeCostCredits('cutout', '2K'), 22);
  assert.equal(getLayerDecomposeCostCredits('cutout', '4K'), 45);
  assert.equal(getLayerDecomposeCostCredits('layers', '1K'), 45);
  assert.equal(getLayerDecomposeCostCredits('layers', '2K'), 65);
  assert.equal(getLayerDecomposeCostCredits('layers', '4K'), 140);

  // Preview video scales per second (clamped 3..10s)
  assert.equal(getPreviewVideoCostCredits('720p', 6), 120);
  assert.equal(getPreviewVideoCostCredits('720p', 10), 200);
  assert.equal(getPreviewVideoCostCredits('720p', 15), 200); // clamped at 10s
  assert.equal(getPreviewVideoCostCredits('720p', 1), 60); // clamped at 3s
  assert.equal(getPreviewVideoCostCredits('1080p', 6), 180);
  assert.equal(getPreviewVideoCostCredits('1080p', 10), 300);

  // Batch translation tiers
  assert.equal(getTranslateBatchCostCredits(1), 0);
  assert.equal(getTranslateBatchCostCredits(5), 0);
  assert.equal(getTranslateBatchCostCredits(6), 15);
  assert.equal(getTranslateBatchCostCredits(30), 15);
  assert.equal(getTranslateBatchCostCredits(31), 40);
  assert.equal(getTranslateBatchCostCredits(85), 40);
});

test('McpKeyStore enforces tiered credit deductions accurately', () => {
  const tmpFile = path.join(os.tmpdir(), `lc-keys-tiered-${Date.now()}.json`);
  try {
    const store = new McpKeyStore(tmpFile);
    const rec = store.issueOrGet('uid_tiered_1', 'tier@example.com', 'Tier');
    assert.equal(rec.balanceCents, 75);

    // 4K (35) + 2K (15) + 1K (10) + compare (3) = 63 credits -> remaining 12
    assert.equal(store.chargeCredits(rec, 'remake_4k', getRemakeVisualCostCents('4K')).balanceCents, 40);
    assert.equal(store.chargeCredits(rec, 'remake_2k', getRemakeVisualCostCents('2K')).balanceCents, 25);
    assert.equal(store.chargeCredits(rec, 'remake_1k', getRemakeVisualCostCents('1K')).balanceCents, 15);
    assert.equal(store.chargeCredits(rec, 'compare', CREDIT_COSTS_CENTS.compare_diagnose).balanceCents, 12);

    // Remaining 12 credits is insufficient for 2K (15) or layers (45)
    assert.equal(store.hasSufficientCredits(rec, getRemakeVisualCostCents('2K')), false);
    assert.equal(store.chargeCredits(rec, 'decompose_fail', CREDIT_COSTS_CENTS.layer_decompose).ok, false);
    assert.equal(rec.balanceCents, 12);

    // Free tools never deduct credits
    assert.equal(store.hasSufficientCredits(rec, CREDIT_COSTS_CENTS.free_tool), true);
    assert.equal(store.chargeCredits(rec, 'translate_small', CREDIT_COSTS_CENTS.free_tool).balanceCents, 12);
  } finally {
    if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
  }
});

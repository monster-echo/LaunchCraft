import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  BILLING_SKUS,
  parseCreemWebhook,
  parseLemonSqueezyWebhook,
  verifyHmacHexSignature,
} from './billingProvider';
import { McpKeyStore } from './mcpKeyStore';

test('verifyHmacHexSignature validates Creem & Lemon Squeezy signatures accurately', () => {
  const secret = 'whsec_test_secret_123';
  const body = JSON.stringify({ eventType: 'checkout.completed', id: 'evt_1' });
  const sig = crypto.createHmac('sha256', secret).update(body).digest('hex');

  assert.equal(verifyHmacHexSignature(body, sig, secret), true);
  assert.equal(verifyHmacHexSignature(body, `sha256=${sig}`, secret), true);
  assert.equal(verifyHmacHexSignature(body, 'deadbeef', secret), false);
});

test('parseCreemWebhook and parseLemonSqueezyWebhook extract ownerId and credit grant', () => {
  const creem = parseCreemWebhook({
    id: 'evt_creem_99',
    eventType: 'checkout.completed',
    object: {
      id: 'chk_123',
      customer: { email: 'indie@app.dev' },
      metadata: { ownerId: 'uid_abc', skuId: 'pack_10' },
    },
  });
  assert.ok(creem);
  assert.equal(creem?.paid, true);
  assert.equal(creem?.ownerId, 'uid_abc');
  assert.equal(creem?.creditGrantCents, BILLING_SKUS.pack_10.creditGrantCents);

  const ls = parseLemonSqueezyWebhook({
    meta: {
      event_name: 'order_created',
      custom_data: { ownerId: 'uid_xyz', skuId: 'pack_30' },
    },
    data: {
      id: 'ord_777',
      attributes: { user_email: 'maker@studio.io' },
    },
  });
  assert.ok(ls);
  assert.equal(ls?.paid, true);
  assert.equal(ls?.ownerId, 'uid_xyz');
  assert.equal(ls?.creditGrantCents, BILLING_SKUS.pack_30.creditGrantCents);
});

test('McpKeyStore.topUpCredits credits balance idempotently without double-counting', () => {
  const tmpFile = path.join(os.tmpdir(), `lc-topup-test-${Date.now()}.json`);
  try {
    const store = new McpKeyStore(tmpFile);
    const first = store.topUpCredits({
      ownerId: 'uid_buyer',
      ownerEmail: 'buyer@indie.dev',
      addCents: 1000,
      reason: 'creem:pack_10',
      idempotencyKey: 'evt_creem_99',
    });
    assert.equal(first.ok, true);
    assert.equal(first.duplicate, false);
    assert.equal(first.balanceCents, 1100); // $1.00 welcome + $10.00 pack

    // Replay same webhook event id -> zero duplicate credit
    const replay = store.topUpCredits({
      ownerId: 'uid_buyer',
      ownerEmail: 'buyer@indie.dev',
      addCents: 1000,
      reason: 'creem:pack_10',
      idempotencyKey: 'evt_creem_99',
    });
    assert.equal(replay.duplicate, true);
    assert.equal(replay.balanceCents, 1100);
  } finally {
    if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
  }
});

import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  BILLING_SKUS,
  checkoutAvailable,
  getActiveBillingProvider,
  parseCreemWebhook,
  parseDodoWebhook,
  parseLemonSqueezyWebhook,
  verifyHmacHexSignature,
  verifyStandardWebhookSignature,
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

test('verifyStandardWebhookSignature and parseDodoWebhook handle Dodo Payments events', () => {
  const keyBytes = Buffer.from('dodo-secret-key-bytes-123456', 'utf-8');
  const secret = `whsec_${keyBytes.toString('base64')}`;
  const webhookId = 'msg_dodo_001';
  const webhookTimestamp = '1766150400';
  const payload = {
    type: 'payment.succeeded',
    timestamp: '2026-12-19T14:55:00Z',
    data: {
      payment_id: 'pay_12345',
      customer: { email: 'founder@launchcraft.dev' },
      metadata: { ownerId: 'uid_dodo_1', skuId: 'pack_100' },
    },
  };
  const body = JSON.stringify(payload);
  const sig = crypto
    .createHmac('sha256', keyBytes)
    .update(`${webhookId}.${webhookTimestamp}.${body}`)
    .digest('base64');

  assert.equal(
    verifyStandardWebhookSignature({
      rawBody: body,
      webhookId,
      webhookTimestamp,
      webhookSignature: `v1,${sig}`,
      secret,
    }),
    true
  );
  assert.equal(
    verifyStandardWebhookSignature({
      rawBody: body,
      webhookId,
      webhookTimestamp,
      webhookSignature: 'v1,invalidSignature==',
      secret,
    }),
    false
  );

  const parsed = parseDodoWebhook(payload, webhookId);
  assert.ok(parsed);
  assert.equal(parsed?.provider, 'dodo');
  assert.equal(parsed?.paid, true);
  assert.equal(parsed?.eventId, webhookId);
  assert.equal(parsed?.ownerId, 'uid_dodo_1');
  assert.equal(parsed?.ownerEmail, 'founder@launchcraft.dev');
  assert.equal(parsed?.creditGrantCents, BILLING_SKUS.pack_100.creditGrantCents);

  assert.equal(
    getActiveBillingProvider({ BILLING_PROVIDER: 'dodo', DODO_PAYMENTS_API_KEY: 'dodo_test_key' }),
    'dodo'
  );
});

test('McpKeyStore.topUpCredits credits balance idempotently without double-counting', () => {
  const tmpFile = path.join(os.tmpdir(), `lc-topup-test-${Date.now()}.json`);
  try {
    const store = new McpKeyStore(tmpFile);
    const first = store.topUpCredits({
      ownerId: 'uid_buyer',
      ownerEmail: 'buyer@indie.dev',
      addCents: BILLING_SKUS.pack_10.creditGrantCents,
      reason: 'creem:pack_10',
      idempotencyKey: 'evt_creem_99',
    });
    assert.equal(first.ok, true);
    assert.equal(first.duplicate, false);
    assert.equal(first.balanceCents, 675); // 75 welcome + 600 Indie Pack

    // Replay same webhook event id -> zero duplicate credit
    const replay = store.topUpCredits({
      ownerId: 'uid_buyer',
      ownerEmail: 'buyer@indie.dev',
      addCents: BILLING_SKUS.pack_10.creditGrantCents,
      reason: 'creem:pack_10',
      idempotencyKey: 'evt_creem_99',
    });
    assert.equal(replay.duplicate, true);
    assert.equal(replay.balanceCents, 675);
  } finally {
    if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
  }
});

test('checkout needs both a webhook secret and an exact product mapping', () => {
  const env = { CREEM_API_KEY: 'test', CREEM_PRODUCT_PACK_10: 'indie' };
  assert.equal(checkoutAvailable('pack_10', env), false);
  const ready = { ...env, CREEM_WEBHOOK_SECRET: 'test' };
  assert.equal(checkoutAvailable('pack_10', ready), true);
  assert.equal(checkoutAvailable('pack_30', ready), false);
});

test('BILLING_SKUS maintains strictly monotonic unit price with zero subscription inversion', () => {
  const unitPrice = (id: keyof typeof BILLING_SKUS) =>
    BILLING_SKUS[id].priceUsd / BILLING_SKUS[id].creditGrantCents;

  assert.ok(unitPrice('pack_10') > unitPrice('pack_30'));
  assert.ok(unitPrice('pack_30') > unitPrice('pack_100'));
  assert.ok(unitPrice('pack_100') > unitPrice('pro_monthly'));
  assert.ok(unitPrice('pro_monthly') > unitPrice('publisher_monthly'));
  assert.ok(unitPrice('publisher_monthly') > unitPrice('pro_annual'));
  assert.ok(unitPrice('pro_annual') > unitPrice('publisher_annual'));
});

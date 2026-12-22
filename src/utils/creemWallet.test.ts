import test from 'node:test';
import assert from 'node:assert/strict';
import { LocalSqliteD1Client } from '../server/db';
import { D1Store } from '../server/d1Store';

const TEST_ENC_SECRET = '0123456789abcdef0123456789abcdef0123456789abcdef';

/**
 * In-memory stand-in for the Creem Customer Credits API: one customer, one `generation` wallet,
 * enough of debit / reverse / balance to exercise the d1Store mirror.
 */
function fakeCreem(initialBalance: number) {
  const state = {
    balance: initialBalance,
    calls: [] as string[],
    lastDebitBody: null as Record<string, unknown> | null,
    debits: new Map<string, number>(),
    nextTxn: 1,
  };
  const json = (status: number, body: unknown) => ({ ok: status < 300, status, json: async () => body }) as Response;
  const fetchStub = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input instanceof Request ? input.url : input));
    const method = init?.method || 'GET';
    const body = typeof init?.body === 'string' ? (JSON.parse(init.body) as Record<string, unknown>) : {};
    const path = url.pathname;
    state.calls.push(`${method} ${path}`);
    if (method === 'POST' && path === '/v1/customers') return json(200, { id: 'cust_1' });
    if (method === 'GET' && path === '/v1/customer-credits/accounts') return json(200, { data: [] });
    if (method === 'POST' && path === '/v1/customer-credits/accounts') {
      state.balance = Number(body.initial_balance || 0);
      return json(201, { id: 'cca_1' });
    }
    if (path.endsWith('/balance')) return json(200, { balance: String(state.balance) });
    if (path.endsWith('/debit')) {
      const amount = Number(body.amount);
      state.lastDebitBody = body;
      if (amount > state.balance) return json(400, { error: { code: 'insufficient_balance', message: 'low' } });
      state.balance -= amount;
      const id = `cct_${state.nextTxn++}`;
      state.debits.set(id, amount);
      return json(200, { id });
    }
    if (path.endsWith('/reverse')) {
      const amount = state.debits.get(String(body.transaction_id)) ?? 0;
      state.balance += amount;
      return json(200, { id: `cct_${state.nextTxn++}` });
    }
    throw new Error(`unexpected fake creem call ${method} ${path}`);
  }) as typeof fetch;
  return { state, fetchStub };
}

function setup(t: { after: (fn: () => void) => void }, initialCreemBalance = 75) {
  const saved = { ...process.env };
  process.env.CREEM_API_KEY = 'creem_test_key';
  process.env.BILLING_PROVIDER = 'creem';
  process.env.CREEM_CUSTOMER_CREDITS = '1';
  const creem = fakeCreem(initialCreemBalance);
  const originalFetch = globalThis.fetch;
  globalThis.fetch = creem.fetchStub;
  const db = new LocalSqliteD1Client(':memory:');
  const store = new D1Store(db, TEST_ENC_SECRET);
  t.after(() => {
    globalThis.fetch = originalFetch;
    process.env = saved;
    db.close();
  });
  return { store, creem: creem.state };
}

test('creem wallet: stays on the local ledger until CREEM_CUSTOMER_CREDITS is enabled', async (t) => {
  const { store, creem } = setup(t);
  delete process.env.CREEM_CUSTOMER_CREDITS;
  const user = await store.upsertUserFromEmail('maker@example.com', 'Maker');
  const charged = await store.chargeCredits({ userId: user.id, action: 'reframe', costCents: 30 });
  assert.equal(charged.ok, true);
  assert.equal(charged.balanceCents, 45);
  assert.equal(charged.providerTxnId, undefined);
  assert.equal(creem.calls.length, 0);
});

test('creem wallet: every debit requires a moderation id and mirrors Creem as the source of truth', async (t) => {
  const { store, creem } = setup(t);
  const user = await store.upsertUserFromEmail('maker@example.com', 'Maker');
  assert.equal(user.balanceCents, 75);

  // Compliance gate: no moderation result, no spend — and nothing moves.
  await assert.rejects(
    store.chargeCredits({ userId: user.id, action: 'reframe', costCents: 30 }),
    /requires a moderationId/
  );
  assert.equal(creem.calls.includes('POST /v1/customer-credits/accounts/cca_1/debit'), false);
  assert.equal((await store.getUserById(user.id))?.balanceCents, 75);

  // First real charge provisions the wallet (seeded with the local balance) and debits with the moderation id.
  const charged = await store.chargeCredits({
    userId: user.id,
    action: 'reframe',
    costCents: 30,
    moderationId: 'mod_allow_1',
  });
  assert.equal(charged.ok, true);
  assert.equal(charged.providerTxnId, 'cct_1');
  assert.equal(charged.balanceCents, 45);
  assert.equal(creem.lastDebitBody?.moderation_id, 'mod_allow_1');
  assert.equal(creem.lastDebitBody?.amount, '30');

  const after = (await store.getUserById(user.id))!;
  assert.equal(after.balanceCents, 45);
  assert.equal(after.spentCents, 30);
  assert.equal(after.creemCustomerId, 'cust_1');
  assert.equal(after.creemCreditAccountId, 'cca_1');
  const txs = await store.getRecentTransactions(user.id);
  assert.equal(txs[0].action, 'reframe');
  assert.equal(txs[0].balanceAfterCents, 45);

  // Wallet ids are stored: the next charge makes exactly one debit and one balance read.
  const before = creem.calls.length;
  const second = await store.chargeCredits({ userId: user.id, action: 'reframe', costCents: 5, moderationId: 'mod_allow_2' });
  assert.equal(second.ok, true);
  assert.equal(second.balanceCents, 40);
  assert.deepEqual(creem.calls.slice(before), [
    'POST /v1/customer-credits/accounts/cca_1/debit',
    'GET /v1/customer-credits/accounts/cca_1/balance',
  ]);

  // A failed generation reverses the exact Creem debit; the mirror follows.
  const refunded = await store.refundCredits({
    userId: user.id,
    action: 'reframe',
    refundCents: 5,
    providerTxnId: second.providerTxnId,
  });
  assert.equal(refunded.ok, true);
  assert.equal(refunded.balanceCents, 45);
  assert.equal((await store.getUserById(user.id))?.spentCents, 30);
});

test('creem wallet: insufficient Creem balance surfaces as a 402-shaped result without a local change', async (t) => {
  const { store, creem } = setup(t);
  const user = await store.upsertUserFromEmail('maker@example.com', 'Maker');
  await store.ensureCreemWalletForOwner(user.id, user.email);
  // Creem is the source of truth: a pending webhook sync left the local mirror (75) ahead of Creem (10).
  creem.balance = 10;
  const charged = await store.chargeCredits({ userId: user.id, action: 'remake_visual', costCents: 50, moderationId: 'mod_1' });
  assert.equal(charged.ok, false);
  assert.equal(charged.insufficientBalance, true);
  // The 402 reports Creem's real balance; the local mirror only moves on a real mutation.
  assert.equal(charged.balanceCents, 10);
  assert.equal((await store.getUserById(user.id))?.balanceCents, 75);
  assert.equal(creem.calls.some((c) => c.endsWith('/reverse')), false);
});

test('creem wallet: purchases are never applied locally — webhooks only re-sync the mirror', async (t) => {
  const { store, creem } = setup(t);
  const user = await store.upsertUserFromEmail('maker@example.com', 'Maker');
  await store.ensureCreemWalletForOwner(user.id, user.email);
  assert.deepEqual(creem.calls, ['POST /v1/customers', 'GET /v1/customer-credits/accounts', 'POST /v1/customer-credits/accounts']);

  // Creem credits the wallet on payment (pack of 600); checkout.completed only syncs the local mirror.
  creem.balance = 675;
  const synced = await store.topUpCredits({
    ownerId: user.id,
    ownerEmail: user.email,
    addCents: 600,
    provider: 'creem',
    skuId: 'pack_10',
    idempotencyKey: 'evt_1',
  });
  assert.equal(synced.ok, true);
  assert.equal(synced.duplicate, false);
  assert.equal(synced.balanceCents, 675);
  const after = (await store.getUserById(user.id))!;
  assert.equal(after.balanceCents, 675);
  assert.equal(after.grantedCents, 675);
  assert.equal(creem.calls.some((c) => c.endsWith('/credit')), false);

  // Webhook retry: reported as a duplicate, balance unchanged.
  const retry = await store.topUpCredits({
    ownerId: user.id,
    ownerEmail: user.email,
    addCents: 600,
    provider: 'creem',
    skuId: 'pack_10',
    idempotencyKey: 'evt_1',
  });
  assert.equal(retry.duplicate, true);
  assert.equal(retry.balanceCents, 675);
  assert.equal((await store.getUserById(user.id))?.balanceCents, 675);
});

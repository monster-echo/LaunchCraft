import test from 'node:test';
import assert from 'node:assert/strict';
import {
  debitGenerationWallet,
  ensureGenerationWallet,
  reverseGenerationWallet,
} from './creemCredits';

const env = { CREEM_API_KEY: 'creem_test_key', CREEM_TEST_MODE: '1' } as NodeJS.ProcessEnv;

type Call = { method: string; path: string; body: Record<string, unknown> };

// Routes are consumed in order, one per matching request, so a sequence (empty list → 409 → hit) can be expressed.
async function withFakeCreem(responses: Array<{ match: RegExp; status?: number; body: unknown }>, fn: (calls: Call[]) => Promise<void>) {
  const original = globalThis.fetch;
  const calls: Call[] = [];
  const used = new Set<number>();
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input instanceof Request ? input.url : input));
    const body = typeof init?.body === 'string' ? (JSON.parse(init.body) as Record<string, unknown>) : {};
    calls.push({ method: init?.method || 'GET', path: url.pathname + url.search, body });
    const index = responses.findIndex((r, i) => !used.has(i) && r.match.test(url.pathname + url.search));
    if (index < 0) throw new Error(`unexpected fetch ${init?.method} ${url.pathname}${url.search}`);
    used.add(index);
    const route = responses[index];
    const status = route.status ?? 200;
    return { ok: status < 300, status, json: async () => route.body } as Response;
  }) as typeof fetch;
  try {
    await fn(calls);
  } finally {
    globalThis.fetch = original;
  }
}

test('creemCredits: stored customer and account ids resolve with zero network calls', async () => {
  await withFakeCreem([], async (calls) => {
    const wallet = await ensureGenerationWallet({
      userId: 'usr_1',
      email: 'maker@example.com',
      customerId: 'cust_1',
      accountId: 'cca_1',
      env,
    });
    assert.deepEqual(wallet, { customerId: 'cust_1', accountId: 'cca_1' });
    assert.equal(calls.length, 0);
  });
});

test('creemCredits: creates customer by email with external_id, then the seeded generation wallet', async () => {
  await withFakeCreem(
    [
      { match: /^\/v1\/customers$/, body: { id: 'cust_9' } },
      { match: /^\/v1\/customer-credits\/accounts\?customer_id=/, body: { data: [] } },
      { match: /^\/v1\/customer-credits\/accounts$/, body: { id: 'cca_9' } },
    ],
    async (calls) => {
      const wallet = await ensureGenerationWallet({
        userId: 'usr_1',
        email: 'maker@example.com',
        name: 'Maker',
        seedBalanceCents: 75,
        env,
      });
      assert.deepEqual(wallet, { customerId: 'cust_9', accountId: 'cca_9' });
      assert.equal(calls[0].method, 'POST');
      assert.deepEqual(calls[0].body, { email: 'maker@example.com', name: 'Maker', external_id: 'usr_1' });
      assert.equal(calls[1].method, 'GET');
      assert.equal(calls[2].method, 'POST');
      assert.deepEqual(calls[2].body, {
        customer_id: 'cust_9',
        name: 'generation',
        unit_label: 'credits',
        initial_balance: '75',
      });
    }
  );
});

test('creemCredits: a 409 on wallet creation falls back to listing the existing generation account', async () => {
  await withFakeCreem(
    [
      { match: /^\/v1\/customer-credits\/accounts\?customer_id=/, body: { data: [] } },
      { match: /^\/v1\/customer-credits\/accounts$/, status: 409, body: { error: { code: 'account_exists', message: 'exists' } } },
      { match: /^\/v1\/customer-credits\/accounts\?customer_id=/, body: { data: [{ id: 'cca_old', name: 'Generation' }] } },
    ],
    async (calls) => {
      const wallet = await ensureGenerationWallet({ userId: 'usr_1', email: 'maker@example.com', customerId: 'cust_1', env });
      assert.deepEqual(wallet, { customerId: 'cust_1', accountId: 'cca_old' });
      assert.deepEqual(
        calls.map((c) => `${c.method} ${c.path}`),
        [
          'GET /v1/customer-credits/accounts?customer_id=cust_1',
          'POST /v1/customer-credits/accounts',
          'GET /v1/customer-credits/accounts?customer_id=cust_1',
        ]
      );
    }
  );
});

test('creemCredits: debit maps Creem errors without throwing; a non-insufficient failure carries the code', async () => {
  await withFakeCreem(
    [{ match: /\/debit$/, status: 400, body: { error: { code: 'moderation_invalid', message: 'bad id' } } }],
    async (calls) => {
      const result = await debitGenerationWallet({
        accountId: 'cca_1',
        amountCents: 5,
        reference: 'lc:test',
        idempotencyKey: 'k1',
        moderationId: 'mod_x',
        env,
      });
      assert.equal(result.ok, false);
      assert.equal(result.insufficientBalance, false);
      assert.equal(result.errorCode, 'moderation_invalid');
      assert.equal(calls[0].body.moderation_id, 'mod_x');
      assert.equal(calls[0].body.idempotency_key, 'k1');
    }
  );
});

test('creemCredits: reverse reports failure instead of throwing', async () => {
  await withFakeCreem([{ match: /\/reverse$/, status: 404, body: { error: { code: 'not_found', message: 'nope' } } }], async () => {
    const result = await reverseGenerationWallet({ accountId: 'cca_1', transactionId: 'cct_missing', env });
    assert.deepEqual(result, { ok: false });
  });
});

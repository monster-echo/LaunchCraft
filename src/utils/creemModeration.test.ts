import test from 'node:test';
import assert from 'node:assert/strict';
import { screenPromptWithCreemModeration } from './billingProvider';

async function withStubbedFetch<T>(stub: typeof fetch, fn: () => Promise<T>): Promise<T> {
  const original = globalThis.fetch;
  globalThis.fetch = stub;
  try {
    return await fn();
  } finally {
    globalThis.fetch = original;
  }
}

const jsonResponse = (status: number, body: unknown) =>
  ({ ok: status >= 200 && status < 300, status, json: async () => body }) as Response;

const env = { CREEM_API_KEY: 'creem_test_key', CREEM_TEST_MODE: '1' } as NodeJS.ProcessEnv;

test('moderation: allow passes through with the moderation id', async () => {
  const result = await withStubbedFetch(
    async () => jsonResponse(200, { id: 'mod_1', decision: 'allow' }),
    () => screenPromptWithCreemModeration({ prompt: 'a watercolor fox', externalId: 'user_1:gen_1', env })
  );
  assert.deepEqual(result, { allowed: true, moderationId: 'mod_1', decision: 'allow', reason: undefined });
});

test('moderation: flag and deny are both blocked', async () => {
  for (const decision of ['flag', 'deny']) {
    const result = await withStubbedFetch(
      async () => jsonResponse(200, { id: 'mod_2', decision }),
      () => screenPromptWithCreemModeration({ prompt: 'x', env })
    );
    assert.equal(result.allowed, false, decision);
    assert.equal(result.decision, decision);
  }
});

test('moderation: fails closed on HTTP 5xx and network errors', async () => {
  const httpErr = await withStubbedFetch(
    async () => jsonResponse(503, { message: 'down' }),
    () => screenPromptWithCreemModeration({ prompt: 'x', env })
  );
  assert.equal(httpErr.allowed, false);
  assert.equal(httpErr.decision, 'error');

  const netErr = await withStubbedFetch(
    async () => {
      throw new Error('ECONNRESET');
    },
    () => screenPromptWithCreemModeration({ prompt: 'x', env })
  );
  assert.equal(netErr.allowed, false);
  assert.equal(netErr.decision, 'error');
});

test('moderation: unconfigured key skips only outside production', async () => {
  const dev = await screenPromptWithCreemModeration({ prompt: 'x', env: {} as NodeJS.ProcessEnv });
  assert.deepEqual(dev, { allowed: true, decision: 'skipped_unconfigured' });

  const prod = await screenPromptWithCreemModeration({
    prompt: 'x',
    env: { NODE_ENV: 'production' } as NodeJS.ProcessEnv,
  });
  assert.equal(prod.allowed, false);
  assert.equal(prod.decision, 'error');
});

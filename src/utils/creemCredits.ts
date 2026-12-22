/**
 * Creem Customer Credits — the moderated `generation` wallet required for Gen AI products.
 * Creem holds the authoritative balance; d1Store keeps a local mirror so balance reads stay unchanged.
 * Docs: https://docs.creem.io/features/customer-credits/introduction
 */

const GENERATION_WALLET = 'generation';

export interface CreemCreditsEnv {
  CREEM_API_KEY?: string;
  CREEM_TEST_MODE?: string;
  CREEM_API_BASE_URL?: string;
}

interface CreemResponse<T> {
  ok: boolean;
  status: number;
  json: T;
  errorCode?: string;
  errorMessage?: string;
}

function baseUrl(env: CreemCreditsEnv): string {
  const override = String(env.CREEM_API_BASE_URL || '').trim();
  if (override) return override.replace(/\/+$/, '');
  return env.CREEM_TEST_MODE === '1' ? 'https://test-api.creem.io' : 'https://api.creem.io';
}

export function creemCreditsConfigured(env: CreemCreditsEnv = process.env): boolean {
  return Boolean(String(env.CREEM_API_KEY || '').trim());
}

async function creemFetch<T>(
  env: CreemCreditsEnv,
  path: string,
  init: { method?: string; body?: unknown } = {}
): Promise<CreemResponse<T>> {
  const resp = await fetch(`${baseUrl(env)}${path}`, {
    method: init.method || 'GET',
    headers: { 'x-api-key': String(env.CREEM_API_KEY || '').trim(), 'Content-Type': 'application/json' },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
    signal: AbortSignal.timeout(10_000),
  });
  const json = (await resp.json().catch(() => ({}))) as T & { error?: { code?: string; message?: string } };
  return {
    ok: resp.ok,
    status: resp.status,
    json,
    errorCode: json?.error?.code,
    errorMessage: json?.error?.message,
  };
}

export interface CreemWalletRef {
  customerId: string;
  accountId: string;
}

async function findGenerationAccount(env: CreemCreditsEnv, customerId: string): Promise<string | null> {
  const list = await creemFetch<{ data?: Array<{ id: string; name: string }> }>(
    env,
    `/v1/customer-credits/accounts?customer_id=${encodeURIComponent(customerId)}`
  );
  if (!list.ok) {
    throw new Error(`Creem wallet list failed (${list.status}): ${list.errorMessage || 'unknown'}`);
  }
  const hit = (list.json.data || []).find(
    (account) => String(account.name || '').trim().toLowerCase() === GENERATION_WALLET
  );
  return hit?.id || null;
}

/**
 * Get or create the customer (external_id = our userId) and their moderated `generation` wallet.
 * `seedBalanceCents` applies only when the wallet is created here, so the local balance migrates once.
 */
export async function ensureGenerationWallet(input: {
  userId: string;
  email: string;
  name?: string;
  seedBalanceCents?: number;
  customerId?: string | null;
  accountId?: string | null;
  env?: CreemCreditsEnv;
}): Promise<CreemWalletRef> {
  const env = input.env || process.env;
  let customerId = String(input.customerId || '').trim();
  if (!customerId) {
    // Posting an email that already exists returns that customer and rebinds external_id — safe to retry.
    const customer = await creemFetch<{ id?: string }>(env, '/v1/customers', {
      method: 'POST',
      body: { email: input.email, name: input.name || undefined, external_id: input.userId },
    });
    if (!customer.ok || !customer.json.id) {
      throw new Error(`Creem customer lookup failed (${customer.status}): ${customer.errorMessage || 'no id'}`);
    }
    customerId = customer.json.id;
  }

  const storedAccountId = String(input.accountId || '').trim();
  if (storedAccountId) return { customerId, accountId: storedAccountId };

  const existing = await findGenerationAccount(env, customerId);
  if (existing) return { customerId, accountId: existing };

  const seed = Math.max(0, Math.round(input.seedBalanceCents || 0));
  const created = await creemFetch<{ id?: string }>(env, '/v1/customer-credits/accounts', {
    method: 'POST',
    body: {
      customer_id: customerId,
      name: GENERATION_WALLET,
      unit_label: 'credits',
      ...(seed > 0 ? { initial_balance: String(seed) } : {}),
    },
  });
  if (created.ok && created.json.id) return { customerId, accountId: created.json.id };
  if (created.status === 409) {
    const raced = await findGenerationAccount(env, customerId);
    if (raced) return { customerId, accountId: raced };
  }
  throw new Error(
    `Creem generation wallet creation failed (${created.status}): ${created.errorMessage || 'unknown'}`
  );
}

export async function getGenerationWalletBalance(input: {
  accountId: string;
  env?: CreemCreditsEnv;
}): Promise<number> {
  const env = input.env || process.env;
  const res = await creemFetch<{ balance?: string }>(
    env,
    `/v1/customer-credits/accounts/${encodeURIComponent(input.accountId)}/balance`
  );
  if (!res.ok) {
    throw new Error(`Creem wallet balance failed (${res.status}): ${res.errorMessage || 'unknown'}`);
  }
  const value = Number(res.json.balance);
  if (!Number.isFinite(value)) {
    throw new Error(`Creem wallet balance returned non-numeric: ${String(res.json.balance)}`);
  }
  return Math.round(value);
}

export interface CreemDebitResult {
  ok: boolean;
  transactionId?: string;
  balanceCents?: number;
  insufficientBalance?: boolean;
  errorCode?: string;
  errorMessage?: string;
}

/**
 * Spend from the `generation` wallet. Creem refuses the debit without a valid moderation result ID.
 * A debit is never retried with a new key: the idempotency key is the caller's guard against double spends.
 */
export async function debitGenerationWallet(input: {
  accountId: string;
  amountCents: number;
  reference: string;
  idempotencyKey: string;
  moderationId: string;
  env?: CreemCreditsEnv;
}): Promise<CreemDebitResult> {
  const env = input.env || process.env;
  const res = await creemFetch<{ id?: string }>(
    env,
    `/v1/customer-credits/accounts/${encodeURIComponent(input.accountId)}/debit`,
    {
      method: 'POST',
      body: {
        amount: String(Math.max(0, Math.round(input.amountCents))),
        reference: input.reference,
        idempotency_key: input.idempotencyKey,
        moderation_id: input.moderationId,
      },
    }
  );
  if (!res.ok) {
    let balanceCents: number | undefined;
    if (res.errorCode === 'insufficient_balance') {
      balanceCents = await getGenerationWalletBalance({ accountId: input.accountId, env }).catch(
        () => undefined
      );
    }
    return {
      ok: false,
      insufficientBalance: res.errorCode === 'insufficient_balance',
      balanceCents,
      errorCode: res.errorCode || `http_${res.status}`,
      errorMessage: res.errorMessage,
    };
  }
  const balanceCents = await getGenerationWalletBalance({ accountId: input.accountId, env }).catch(
    () => undefined
  );
  return { ok: true, transactionId: res.json.id, balanceCents };
}

/** Reverse a previous debit (failed generation). Reversals are idempotent on Creem's side. */
export async function reverseGenerationWallet(input: {
  accountId: string;
  transactionId: string;
  env?: CreemCreditsEnv;
}): Promise<{ ok: boolean; balanceCents?: number }> {
  const env = input.env || process.env;
  const res = await creemFetch<{ id?: string }>(
    env,
    `/v1/customer-credits/accounts/${encodeURIComponent(input.accountId)}/reverse`,
    { method: 'POST', body: { transaction_id: input.transactionId } }
  );
  if (!res.ok) return { ok: false };
  const balanceCents = await getGenerationWalletBalance({ accountId: input.accountId, env }).catch(
    () => undefined
  );
  return { ok: true, balanceCents };
}

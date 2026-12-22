import crypto from 'crypto';

export type BillingProviderId = 'creem' | 'dodo' | 'lemonsqueezy';

export type BillingSkuId =
  | 'pack_10'
  | 'pack_30'
  | 'pack_100'
  | 'pro_monthly'
  | 'pro_annual'
  | 'publisher_monthly'
  | 'publisher_annual';

export interface BillingSku {
  id: BillingSkuId;
  kind: 'credit_pack' | 'subscription';
  name: string;
  priceUsd: number;
  creditGrantCents: number;
  neverExpires: boolean;
  badge?: string;
  description: string;
}

export const BILLING_SKUS: Record<BillingSkuId, BillingSku> = {
  pack_10: {
    id: 'pack_10',
    kind: 'credit_pack',
    name: 'Indie Pack',
    priceUsd: 9,
    creditGrantCents: 600, // 600 non-expiring credits ($0.0150/credit)
    neverExpires: true,
    description: '600 non-expiring credits (~40 2K store renders — covers a full multi-store launch + revisions).',
  },
  pack_30: {
    id: 'pack_30',
    kind: 'credit_pack',
    name: 'Launch Pack',
    priceUsd: 29,
    creditGrantCents: 2300, // 2,300 non-expiring credits ($0.0126/credit, save 16%)
    neverExpires: true,
    badge: 'Most Popular',
    description: '2,300 non-expiring credits (~153 2K renders, or 100 renders + 6 App Preview videos). Save 16%.',
  },
  pack_100: {
    id: 'pack_100',
    kind: 'credit_pack',
    name: 'Studio Pack',
    priceUsd: 79,
    creditGrantCents: 7000, // 7,000 non-expiring credits ($0.0113/credit, save 25%)
    neverExpires: true,
    badge: 'Best Value',
    description: '7,000 non-expiring credits (~466 2K renders) for multi-app studios & MCP automation. Save 25%.',
  },
  pro_monthly: {
    id: 'pro_monthly',
    kind: 'subscription',
    name: 'Pro Studio (Monthly)',
    priceUsd: 19,
    creditGrantCents: 1800, // 1,800 monthly credits ($0.0106/credit)
    neverExpires: false,
    description: 'Pro Studio + 1,800 AI & MCP credits/mo (~120 2K renders).',
  },
  pro_annual: {
    id: 'pro_annual',
    kind: 'subscription',
    name: 'Pro Studio (Annual)',
    priceUsd: 180,
    creditGrantCents: 21600, // 21,600/yr credits (1,800/mo, $0.0083/credit)
    neverExpires: false,
    description: 'Pro Studio ($15/mo billed annually) + 1,800 AI & MCP credits/mo.',
  },
  publisher_monthly: {
    id: 'publisher_monthly',
    kind: 'subscription',
    name: 'Publisher (Monthly)',
    priceUsd: 49,
    creditGrantCents: 5000, // 5,000 monthly credits ($0.0098/credit)
    neverExpires: false,
    description: 'Publisher Studio + 5,000 AI & MCP credits/mo (~333 2K renders).',
  },
  publisher_annual: {
    id: 'publisher_annual',
    kind: 'subscription',
    name: 'Publisher (Annual)',
    priceUsd: 468,
    creditGrantCents: 60000, // 60,000/yr credits (5,000/mo, $0.0078/credit)
    neverExpires: false,
    description: 'Publisher Studio ($39/mo billed annually) + 5,000 AI & MCP credits/mo.',
  },
};

export function getActiveBillingProvider(env: NodeJS.ProcessEnv = process.env): BillingProviderId | null {
  const preferred = String(env.BILLING_PROVIDER || '').trim().toLowerCase();
  if (preferred === 'creem' && env.CREEM_API_KEY) return 'creem';
  if ((preferred === 'dodo' || preferred === 'dodopayments') && env.DODO_PAYMENTS_API_KEY) return 'dodo';
  if (preferred === 'lemonsqueezy' && env.LEMONSQUEEZY_API_KEY) return 'lemonsqueezy';
  if (env.CREEM_API_KEY) return 'creem';
  if (env.DODO_PAYMENTS_API_KEY) return 'dodo';
  if (env.LEMONSQUEEZY_API_KEY) return 'lemonsqueezy';
  return null;
}

/** Creem API root. CREEM_API_BASE_URL overrides it (tests point it at a local mock). */
export function creemApiBaseUrl(env: NodeJS.ProcessEnv = process.env): string {
  const override = String(env.CREEM_API_BASE_URL || '').trim();
  if (override) return override.replace(/\/+$/, '');
  return env.CREEM_TEST_MODE === '1' ? 'https://test-api.creem.io' : 'https://api.creem.io';
}

export function checkoutAvailable(sku: BillingSkuId, env: NodeJS.ProcessEnv = process.env) {
  const provider = getActiveBillingProvider(env);
  const key = sku.toUpperCase();
  if (provider === 'creem') return Boolean(env.CREEM_WEBHOOK_SECRET?.trim() && env['CREEM_PRODUCT_' + key]?.trim());
  if (provider === 'dodo') return Boolean(env.DODO_PAYMENTS_WEBHOOK_SECRET?.trim() && env['DODO_PRODUCT_' + key]?.trim());
  return provider === 'lemonsqueezy' && Boolean(env.LEMONSQUEEZY_WEBHOOK_SECRET?.trim() &&
    env.LEMONSQUEEZY_STORE_ID?.trim() && env['LEMONSQUEEZY_VARIANT_' + key]?.trim());
}

export function verifyHmacHexSignature(
  rawBody: string | Buffer,
  signatureHeader: string | undefined,
  secret: string
): boolean {
  if (!signatureHeader || !secret) return false;
  const cleanSig = signatureHeader.trim().replace(/^sha256=/i, '');
  const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
  const a = Buffer.from(cleanSig, 'utf-8');
  const b = Buffer.from(expected, 'utf-8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export interface ParsedBillingWebhook {
  provider: BillingProviderId;
  eventId: string;
  eventType: string;
  paid: boolean;
  ownerId: string;
  ownerEmail?: string;
  skuId: BillingSkuId;
  creditGrantCents: number;
}

export function parseCreemWebhook(payload: Record<string, unknown>): ParsedBillingWebhook | null {
  const eventType = String(payload.eventType || payload.type || '');
  const eventId = String(payload.id || payload.eventId || '');
  const obj = (payload.object || payload.data || {}) as Record<string, unknown>;
  const metadata = (obj.metadata || payload.metadata || {}) as Record<string, unknown>;
  const customer = (obj.customer || {}) as Record<string, unknown>;

  const paid =
    eventType === 'checkout.completed' ||
    eventType === 'subscription.paid' ||
    eventType === 'order.paid';

  const ownerId = String(metadata.ownerId || metadata.uid || '').trim();
  const skuRaw = String(metadata.skuId || 'pack_10').trim() as BillingSkuId;
  const sku = BILLING_SKUS[skuRaw] || BILLING_SKUS.pack_10;
  if (!ownerId) return null;

  return {
    provider: 'creem',
    eventId: eventId || `creem_${String(obj.id || Date.now())}`,
    eventType,
    paid,
    ownerId,
    ownerEmail: String(customer.email || metadata.ownerEmail || '').trim() || undefined,
    skuId: sku.id,
    creditGrantCents: sku.creditGrantCents,
  };
}

export function verifyStandardWebhookSignature(input: {
  rawBody: string | Buffer;
  webhookId: string | undefined;
  webhookTimestamp: string | undefined;
  webhookSignature: string | undefined;
  secret: string;
}): boolean {
  const { rawBody, webhookId, webhookTimestamp, webhookSignature, secret } = input;
  if (!webhookId || !webhookTimestamp || !webhookSignature || !secret) return false;

  const trimmedSecret = secret.trim();
  const keyBytes = trimmedSecret.startsWith('whsec_')
    ? Buffer.from(trimmedSecret.slice('whsec_'.length), 'base64')
    : Buffer.from(trimmedSecret, 'utf-8');
  if (keyBytes.length === 0) return false;

  const bodyText = Buffer.isBuffer(rawBody) ? rawBody.toString('utf-8') : rawBody;
  const signedContent = `${webhookId.trim()}.${webhookTimestamp.trim()}.${bodyText}`;
  const expected = crypto.createHmac('sha256', keyBytes).update(signedContent).digest('base64');
  const expectedBuf = Buffer.from(expected, 'utf-8');

  const candidates = webhookSignature.trim().split(/\s+/);
  for (const token of candidates) {
    const [version, sig] = token.split(',');
    if (version !== 'v1' || !sig) continue;
    const actualBuf = Buffer.from(sig.trim(), 'utf-8');
    if (actualBuf.length === expectedBuf.length && crypto.timingSafeEqual(actualBuf, expectedBuf)) {
      return true;
    }
  }
  return false;
}

export function parseDodoWebhook(
  payload: Record<string, unknown>,
  webhookId?: string
): ParsedBillingWebhook | null {
  const eventType = String(payload.type || payload.eventType || '');
  const data = (payload.data || {}) as Record<string, unknown>;
  const metadata = (data.metadata || payload.metadata || {}) as Record<string, unknown>;
  const customer = (data.customer || {}) as Record<string, unknown>;

  const paid =
    eventType === 'payment.succeeded' ||
    eventType === 'subscription.active' ||
    eventType === 'subscription.renewed';

  const ownerId = String(metadata.ownerId || metadata.owner_id || metadata.uid || '').trim();
  const skuRaw = String(metadata.skuId || metadata.sku_id || 'pack_10').trim() as BillingSkuId;
  const sku = BILLING_SKUS[skuRaw] || BILLING_SKUS.pack_10;
  if (!ownerId) return null;

  const fallbackId = String(data.payment_id || data.subscription_id || payload.timestamp || Date.now());
  return {
    provider: 'dodo',
    eventId: (webhookId && webhookId.trim()) || `dodo_${fallbackId}_${eventType}`,
    eventType,
    paid,
    ownerId,
    ownerEmail: String(customer.email || metadata.ownerEmail || '').trim() || undefined,
    skuId: sku.id,
    creditGrantCents: sku.creditGrantCents,
  };
}

export function parseLemonSqueezyWebhook(payload: Record<string, unknown>): ParsedBillingWebhook | null {
  const meta = (payload.meta || {}) as Record<string, unknown>;
  const custom = (meta.custom_data || {}) as Record<string, unknown>;
  const data = (payload.data || {}) as Record<string, unknown>;
  const attrs = (data.attributes || {}) as Record<string, unknown>;

  const eventType = String(meta.event_name || '');
  const paid =
    eventType === 'order_created' ||
    eventType === 'subscription_payment_success' ||
    eventType === 'subscription_created';

  const ownerId = String(custom.ownerId || custom.owner_id || custom.uid || '').trim();
  const skuRaw = String(custom.skuId || custom.sku_id || 'pack_10').trim() as BillingSkuId;
  const sku = BILLING_SKUS[skuRaw] || BILLING_SKUS.pack_10;
  if (!ownerId) return null;

  return {
    provider: 'lemonsqueezy',
    eventId: `ls_${String(data.id || Date.now())}_${eventType}`,
    eventType,
    paid,
    ownerId,
    ownerEmail: String(attrs.user_email || custom.ownerEmail || '').trim() || undefined,
    skuId: sku.id,
    creditGrantCents: sku.creditGrantCents,
  };
}

export async function createHostedCheckout(input: {
  skuId: BillingSkuId;
  ownerId: string;
  ownerEmail?: string;
  successUrl: string;
  providerCustomerId?: string;
  env?: NodeJS.ProcessEnv;
}): Promise<
  | { ok: true; provider: BillingProviderId; checkoutUrl: string; sku: BillingSku }
  | { ok: false; configured: false; message: string; sku: BillingSku }
> {
  const env = input.env || process.env;
  const sku = BILLING_SKUS[input.skuId];
  if (!sku) {
    return {
      ok: false,
      configured: false,
      message: `Unknown billing SKU: ${input.skuId}`,
      sku: BILLING_SKUS.pack_10,
    };
  }

  const provider = getActiveBillingProvider(env);
  if (!provider) {
    return {
      ok: false,
      configured: false,
      sku,
      message:
        'Set CREEM_API_KEY or DODO_PAYMENTS_API_KEY (both support China mainland indie devs — no US company needed) in .env to enable live checkout.',
    };
  }

  if (provider === 'creem') {
    const productEnvKey = `CREEM_PRODUCT_${sku.id.toUpperCase()}`;
    const productId = env[productEnvKey] || env.CREEM_DEFAULT_PRODUCT_ID;
    if (!productId) {
      return {
        ok: false,
        configured: false,
        sku,
        message: `Set ${productEnvKey} (or CREEM_DEFAULT_PRODUCT_ID) in .env to link this SKU to your Creem product.`,
      };
    }
    const baseUrl = creemApiBaseUrl(env);
    const resp = await fetch(`${baseUrl}/v1/checkouts`, {
      method: 'POST',
      headers: {
        'x-api-key': env.CREEM_API_KEY!,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        product_id: productId,
        success_url: input.successUrl,
        customer: input.providerCustomerId
          ? { id: input.providerCustomerId }
          : input.ownerEmail
            ? { email: input.ownerEmail }
            : undefined,
        metadata: {
          ownerId: input.ownerId,
          ownerEmail: input.ownerEmail || '',
          skuId: sku.id,
        },
      }),
    });
    const json = (await resp.json().catch(() => ({}))) as { checkout_url?: string; message?: string };
    if (!resp.ok || !json.checkout_url) {
      throw new Error(json.message || `Creem checkout failed (${resp.status})`);
    }
    return { ok: true, provider: 'creem', checkoutUrl: json.checkout_url, sku };
  }

  if (provider === 'dodo') {
    const productEnvKey = `DODO_PRODUCT_${sku.id.toUpperCase()}`;
    const productId = env[productEnvKey] || env.DODO_DEFAULT_PRODUCT_ID;
    if (!productId) {
      return {
        ok: false,
        configured: false,
        sku,
        message: `Set ${productEnvKey} (or DODO_DEFAULT_PRODUCT_ID) in .env to link this SKU to your Dodo Payments product.`,
      };
    }
    const baseUrl =
      env.DODO_PAYMENTS_TEST_MODE === '1'
        ? 'https://test.dodopayments.com'
        : 'https://live.dodopayments.com';
    const resp = await fetch(`${baseUrl}/checkouts`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.DODO_PAYMENTS_API_KEY!}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        product_cart: [{ product_id: productId, quantity: 1 }],
        return_url: input.successUrl,
        customer: input.ownerEmail ? { email: input.ownerEmail } : undefined,
        metadata: {
          ownerId: input.ownerId,
          ownerEmail: input.ownerEmail || '',
          skuId: sku.id,
        },
      }),
    });
    const json = (await resp.json().catch(() => ({}))) as { checkout_url?: string; message?: string };
    if (!resp.ok || !json.checkout_url) {
      throw new Error(json.message || `Dodo Payments checkout failed (${resp.status})`);
    }
    return { ok: true, provider: 'dodo', checkoutUrl: json.checkout_url, sku };
  }

  // Lemon Squeezy hosted checkout
  const storeId = env.LEMONSQUEEZY_STORE_ID;
  const variantEnvKey = `LEMONSQUEEZY_VARIANT_${sku.id.toUpperCase()}`;
  const variantId = env[variantEnvKey] || env.LEMONSQUEEZY_DEFAULT_VARIANT_ID;
  if (!storeId || !variantId) {
    return {
      ok: false,
      configured: false,
      sku,
      message: `Set LEMONSQUEEZY_STORE_ID and ${variantEnvKey} in .env to enable Lemon Squeezy checkout.`,
    };
  }
  const resp = await fetch('https://api.lemonsqueezy.com/v1/checkouts', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.LEMONSQUEEZY_API_KEY!}`,
      Accept: 'application/vnd.api+json',
      'Content-Type': 'application/vnd.api+json',
    },
    body: JSON.stringify({
      data: {
        type: 'checkouts',
        attributes: {
          product_options: { redirect_url: input.successUrl },
          checkout_data: {
            email: input.ownerEmail || undefined,
            custom: {
              ownerId: input.ownerId,
              ownerEmail: input.ownerEmail || '',
              skuId: sku.id,
            },
          },
        },
        relationships: {
          store: { data: { type: 'stores', id: String(storeId) } },
          variant: { data: { type: 'variants', id: String(variantId) } },
        },
      },
    }),
  });
  const json = (await resp.json().catch(() => ({}))) as {
    data?: { attributes?: { url?: string } };
    errors?: Array<{ detail?: string }>;
  };
  const url = json.data?.attributes?.url;
  if (!resp.ok || !url) {
    throw new Error(json.errors?.[0]?.detail || `Lemon Squeezy checkout failed (${resp.status})`);
  }
  return { ok: true, provider: 'lemonsqueezy', checkoutUrl: url, sku };
}

export interface CreemModerationResult {
  allowed: boolean;
  moderationId?: string;
  decision?: string;
  reason?: string;
}

/**
 * Mandatory Creem Content Moderation API check (fail-closed) before any AI image or video generation.
 * Screens both text-prompt and image-to-image / upload-driven generation requests via POST /v1/moderation/prompt.
 */
export async function screenPromptWithCreemModeration(input: {
  prompt: string;
  externalId?: string;
  env?: NodeJS.ProcessEnv;
}): Promise<CreemModerationResult> {
  const env = input.env || process.env;
  const apiKey = String(env.CREEM_API_KEY || '').trim();
  if (!apiKey) {
    // Local dev may skip; production must fail closed (Creem requires moderation on every generation).
    if (env.NODE_ENV !== 'production') {
      return { allowed: true, decision: 'skipped_unconfigured' };
    }
    return { allowed: false, decision: 'error', reason: 'Creem Content Moderation is not configured.' };
  }

  const baseUrl = creemApiBaseUrl(env);
  const promptText = String(input.prompt || '').trim() || 'App store screenshot visual generation';
  const externalId = String(input.externalId || `lc_${Date.now()}`).trim();

  try {
    const resp = await fetch(`${baseUrl}/v1/moderation/prompt`, {
      method: 'POST',
      headers: {
        'x-api-key': apiKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        prompt: promptText.slice(0, 4000),
        external_id: externalId,
      }),
      signal: AbortSignal.timeout(5000),
    });
    const json = (await resp.json().catch(() => ({}))) as {
      id?: string;
      decision?: string;
      message?: string;
    };
    if (!resp.ok) {
      return {
        allowed: false,
        decision: 'error',
        reason: json.message || `Creem Moderation API error (${resp.status})`,
      };
    }
    const allowed = json.decision === 'allow';
    return {
      allowed,
      moderationId: json.id,
      decision: json.decision || 'block',
      reason: allowed ? undefined : 'Generation request blocked by Creem Content Moderation policy.',
    };
  } catch (err) {
    return {
      allowed: false,
      decision: 'error',
      reason: err instanceof Error ? `Moderation check failed: ${err.message}` : 'Moderation check failed.',
    };
  }
}

import crypto from 'crypto';

export type BillingProviderId = 'creem' | 'lemonsqueezy';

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
    name: 'Indie Credit Pack',
    priceUsd: 9,
    creditGrantCents: 1000, // $10.00 credit
    neverExpires: true,
    badge: 'Most Popular',
    description: '$10.00 non-expiring AI & MCP credits (~125 Banana 3 renders).',
  },
  pack_30: {
    id: 'pack_30',
    kind: 'credit_pack',
    name: 'Launch Pack',
    priceUsd: 25,
    creditGrantCents: 3000, // $30.00 credit
    neverExpires: true,
    badge: 'Save 17%',
    description: '$30.00 non-expiring AI & MCP credits (~375 renders + App Preview videos).',
  },
  pack_100: {
    id: 'pack_100',
    kind: 'credit_pack',
    name: 'Studio Pack',
    priceUsd: 79,
    creditGrantCents: 10000, // $100.00 credit
    neverExpires: true,
    badge: 'Best Value',
    description: '$100.00 non-expiring AI & MCP credits for multi-app studios.',
  },
  pro_monthly: {
    id: 'pro_monthly',
    kind: 'subscription',
    name: 'Pro Studio (Monthly)',
    priceUsd: 19,
    creditGrantCents: 1500, // $15 monthly included credits
    neverExpires: false,
    description: 'Pro Studio + $15.00/mo AI & MCP credits.',
  },
  pro_annual: {
    id: 'pro_annual',
    kind: 'subscription',
    name: 'Pro Studio (Annual)',
    priceUsd: 180,
    creditGrantCents: 18000, // $180/yr credits
    neverExpires: false,
    description: 'Pro Studio ($15/mo billed annually) + $15/mo AI & MCP credits.',
  },
  publisher_monthly: {
    id: 'publisher_monthly',
    kind: 'subscription',
    name: 'Publisher (Monthly)',
    priceUsd: 49,
    creditGrantCents: 4500,
    neverExpires: false,
    description: 'Publisher Studio + $45.00/mo AI & MCP credits.',
  },
  publisher_annual: {
    id: 'publisher_annual',
    kind: 'subscription',
    name: 'Publisher (Annual)',
    priceUsd: 468,
    creditGrantCents: 54000,
    neverExpires: false,
    description: 'Publisher Studio ($39/mo billed annually) + $45/mo AI & MCP credits.',
  },
};

export function getActiveBillingProvider(env: NodeJS.ProcessEnv = process.env): BillingProviderId | null {
  const preferred = String(env.BILLING_PROVIDER || '').trim().toLowerCase();
  if (preferred === 'creem' && env.CREEM_API_KEY) return 'creem';
  if (preferred === 'lemonsqueezy' && env.LEMONSQUEEZY_API_KEY) return 'lemonsqueezy';
  if (env.CREEM_API_KEY) return 'creem';
  if (env.LEMONSQUEEZY_API_KEY) return 'lemonsqueezy';
  return null;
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
        'Set CREEM_API_KEY (recommended for indie devs — no US company needed) or LEMONSQUEEZY_API_KEY in .env to enable live checkout.',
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
    const baseUrl = env.CREEM_TEST_MODE === '1' ? 'https://test-api.creem.io' : 'https://api.creem.io';
    const resp = await fetch(`${baseUrl}/v1/checkouts`, {
      method: 'POST',
      headers: {
        'x-api-key': env.CREEM_API_KEY!,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        product_id: productId,
        success_url: input.successUrl,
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
      throw new Error(json.message || `Creem checkout failed (${resp.status})`);
    }
    return { ok: true, provider: 'creem', checkoutUrl: json.checkout_url, sku };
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

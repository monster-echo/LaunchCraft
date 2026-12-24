import { getActiveBillingProvider, type BillingProviderId } from './billingProvider';

const merchants = {
  creem: {
    name: 'Creem',
    terms: 'https://www.creem.io/buyer-terms',
    privacy: 'https://www.creem.io/privacy',
  },
  dodo: {
    name: 'Dodo Payments',
    terms: 'https://dodopayments.com/legal/buyer-terms',
    privacy: 'https://dodopayments.com/legal/privacy-policy',
  },
  lemonsqueezy: {
    name: 'Lemon Squeezy',
    terms: 'https://www.lemonsqueezy.com/buyer-terms',
    privacy: 'https://www.lemonsqueezy.com/privacy',
  },
} satisfies Record<BillingProviderId, { name: string; terms: string; privacy: string }>;

// Use the same selection as hosted checkout. A past order always belongs to its original merchant.
export function billingPolicy(env: NodeJS.ProcessEnv = process.env) {
  const provider = getActiveBillingProvider(env);
  if (!provider) {
    return {
      terms: 'Online checkout is currently unavailable.',
      privacy: 'We keep order IDs, product details and credit balances for past purchases to provide support and handle refunds.',
      refund: 'For past orders, the merchant of record listed on your receipt processes approved refunds.',
    };
  }

  const { name, terms, privacy } = merchants[provider];
  const buyerTerms = `<a href="${terms}">${name} Buyer Terms</a>`;
  return {
    terms: `<strong>${name}</strong> is the merchant of record for new purchases and processes your payment. The ${buyerTerms} apply to purchases made through ${name}. LaunchCraft provides the service and customer support.`,
    privacy: `At checkout, we share your account ID, email address and selected product with <strong>${name}</strong>, our merchant of record. We use order IDs, payment status and product details to update your credit balance and handle refunds. See the <a href="${privacy}">${name} Privacy Policy</a> for details about how ${name} handles your data.`,
    refund: `<strong>${name}</strong> processes payments and approved refunds for new purchases under the ${buyerTerms}. For earlier purchases, the merchant of record shown on your receipt handles the refund.`,
  };
}

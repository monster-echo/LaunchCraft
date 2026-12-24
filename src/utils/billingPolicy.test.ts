import assert from 'node:assert/strict';
import test from 'node:test';
import { billingPolicy } from './billingPolicy';

const keys = {
  CREEM_API_KEY: 'test',
  DODO_PAYMENTS_API_KEY: 'test',
  LEMONSQUEEZY_API_KEY: 'test',
};

for (const [provider, name, domain] of [
  ['creem', 'Creem', 'www.creem.io'],
  ['dodo', 'Dodo Payments', 'dodopayments.com'],
  ['lemonsqueezy', 'Lemon Squeezy', 'www.lemonsqueezy.com'],
]) {
  test(`all billing disclosures follow ${provider} checkout when multiple keys exist`, () => {
    const policy = billingPolicy({ ...keys, BILLING_PROVIDER: provider });
    for (const [page, html] of Object.entries(policy)) {
      assert.ok(html.includes(`<strong>${name}</strong>`));
      const link = new URL(html.match(/href="([^"]+)"/)![1]);
      assert.equal(link.origin, `https://${domain}`);
      assert.match(link.pathname, page === 'privacy' ? /privacy/ : /buyer-terms/);
    }
    assert.match(policy.refund, /receipt/);
  });
}

test('policy follows checkout fallback and does not name a merchant without keys', () => {
  assert.deepEqual(billingPolicy({ BILLING_PROVIDER: 'dodo', CREEM_API_KEY: 'test' }), billingPolicy(keys));
  const policy = billingPolicy({});
  assert.match(policy.terms, /unavailable/);
  assert.match(policy.refund, /receipt/);
  assert.doesNotMatch(Object.values(policy).join(' '), /href=|creem|dodo|lemon squeezy/i);
});

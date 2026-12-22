// Runs INSIDE the launchcraft-studio container (node 22): check or configure "AI generation credits" on the
// Creem products referenced by CREEM_PRODUCT_PACK_10/30/100. Reads CREEM_API_KEY / CREEM_TEST_MODE from env.
//   node live-products.mjs check                 → print each product's credit feature (read-only)
//   node live-products.mjs configure [dry]       → PATCH missing/mismatched features to the code's credit amounts
// Amounts mirror BILLING_SKUS.creditGrantCents in src/utils/billingProvider.ts.
const AMOUNTS = { '10': '600', '30': '2300', '100': '7000' };
const [mode, dry] = process.argv.slice(2);
const base = process.env.CREEM_API_BASE_URL || (process.env.CREEM_TEST_MODE === '1' ? 'https://test-api.creem.io' : 'https://api.creem.io');
const H = { 'x-api-key': process.env.CREEM_API_KEY, 'Content-Type': 'application/json' };
const call = async (path, init = {}) => {
  const r = await fetch(base + path, { ...init, headers: H, signal: AbortSignal.timeout(15000) });
  return { status: r.status, json: await r.json().catch(() => ({})) };
};

(async () => {
  console.log(`mode=${mode} env=${base.includes('test-api') ? 'TEST' : 'LIVE'} key=${String(process.env.CREEM_API_KEY || '').slice(0, 11)}…`);
  let bad = 0;
  for (const [suffix, amount] of Object.entries(AMOUNTS)) {
    const id = process.env[`CREEM_PRODUCT_PACK_${suffix}`];
    if (!id) { console.log(`pack_${suffix}: CREEM_PRODUCT_PACK_${suffix} not set`); bad++; continue; }
    const { status, json: p } = await call(`/v1/products?product_id=${encodeURIComponent(id)}`);
    if (status !== 200) { console.log(`pack_${suffix} ${id}: GET failed http=${status} ${JSON.stringify(p).slice(0, 120)}`); bad++; continue; }
    const cc = (p.features || []).find((f) => f.type === 'customerCredits');
    const ok = cc && cc.customer_credits?.amount === amount && cc.customer_credits?.requires_moderation === true;
    const label = `pack_${suffix} ${id} "${p.name}" $${p.price / 100} [${p.mode}]`;
    if (ok) { console.log(`✅ ${label} credits=${amount} moderation=true`); continue; }
    console.log(`${cc ? '⚠' : '❌'} ${label} credits=${cc ? `${cc.customer_credits?.amount} moderation=${cc.customer_credits?.requires_moderation}` : 'none'} (want ${amount} moderation=true)`);
    if (mode !== 'configure') { bad++; continue; }
    const body = { features: [{ ...(cc?.id ? { id: cc.id } : {}), type: 'customerCredits', description: `${amount} non-expiring AI generation credits`, customer_credits: { amount, unit_label: 'credits', requires_moderation: true } }] };
    const res = await call(`/v1/products/${encodeURIComponent(id)}${dry === 'dry' ? '?dry_run=true' : ''}`, { method: 'PATCH', body: JSON.stringify(body) });
    const wr = res.json.write_result || {};
    if (res.status >= 400) { console.log(`   PATCH failed http=${res.status} ${JSON.stringify(res.json).slice(0, 160)}`); bad++; continue; }
    const after = (res.json.features || []).find((f) => f.type === 'customerCredits')?.customer_credits;
    console.log(`   ${dry === 'dry' ? 'dry-run' : 'applied'}: result=${wr.result} → credits=${after?.amount} moderation=${after?.requires_moderation}`);
    if (after?.amount !== amount || after?.requires_moderation !== true) bad++;
  }
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error('ERROR', e.message); process.exit(1); });

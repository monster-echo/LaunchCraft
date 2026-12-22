// usage: creemq.mjs <extid|balance|ledger|credit> <email> [amount]   (reads CREEM_API_KEY / CREEM_TEST_MODE from env)
(async () => {
const [cmd, email, arg] = process.argv.slice(2);
const base = process.env.CREEM_TEST_MODE === '1' ? 'https://test-api.creem.io' : 'https://api.creem.io';
const H = { 'x-api-key': process.env.CREEM_API_KEY, 'Content-Type': 'application/json' };
const call = async (path, init = {}) => { const r = await fetch(base + path, { ...init, headers: H }); return r.json(); };
const cust = await call(`/v1/customers?email=${encodeURIComponent(email)}`);
if (cmd === 'extid') { console.log(cust.external_id || ''); process.exit(0); }
const accts = await call(`/v1/customer-credits/accounts?customer_id=${cust.id}`);
const acc = (accts.data || []).find((a) => a.name === 'generation');
if (!acc) { console.log(''); process.exit(0); }
if (cmd === 'balance') { const b = await call(`/v1/customer-credits/accounts/${acc.id}/balance`); console.log(b.balance ?? ''); }
else if (cmd === 'ledger') { const e = await call(`/v1/customer-credits/accounts/${acc.id}/entries?limit=20`); console.log((e.data || []).map((x) => `${x.side} ${x.amount}`).join(' → ')); }
else if (cmd === 'credit') { const r = await call(`/v1/customer-credits/accounts/${acc.id}/credit`, { method: 'POST', body: JSON.stringify({ amount: arg || '600', reference: 'deploy-verify:pack_10', idempotency_key: `deploy-verify-${Date.now()}` }) }); console.log(r.id ? '201' : `fail:${JSON.stringify(r).slice(0, 120)}`); }
})().catch((e) => { console.log(''); });

#!/usr/bin/env bash
# LaunchCraft × Creem Customer Credits — acceptance against the Creem API configured in .env (sandbox: CREEM_TEST_MODE=1).
# Usage: scripts/creem/sandbox-acceptance.sh   (starts a throwaway local server on :3050 with a mock SMTP on :3051; needs CREEM_* in .env)
set -uo pipefail
cd /Users/echo/workspace/LaunchCraft
set -a; . ./.env; set +a

SB=/tmp/lc-sandbox; rm -rf "$SB"; mkdir -p "$SB"; : > "$SB/otps.txt"
PORT=3050; BASE=http://127.0.0.1:$PORT; LOG=$SB/server.log
SMTP_PORT=3051; node "$(dirname "$0")/mock-smtp.mjs" $SMTP_PORT "$SB/otps.txt" > "$SB/smtp.log" 2>&1 & SMTP=$!
CREEM=https://test-api.creem.io
TS=$(date +%s); EMAIL="sandbox-$TS@launchcraft.test"
PASS=0; FAIL=0
ok()   { echo "  ✅ $1"; PASS=$((PASS+1)); }
bad()  { echo "  ❌ $1"; FAIL=$((FAIL+1)); }
check(){ if [ "$2" = "$3" ]; then ok "$1 (= $2)"; else bad "$1 (got '$2', want '$3')"; fi; }
J() { node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{console.log(JSON.stringify(JSON.parse(s),null,1))}catch{console.log(s)}})'; }

start_server() { # $1 = CREEM_API_KEY override
  env -i PATH="$PATH" HOME="$HOME" \
    NODE_ENV=production PORT=$PORT DATA_DIR=$SB APP_URL=$BASE ALLOWED_PUBLIC_HOSTS=127.0.0.1,localhost \
    AUTH_JWT_SECRET=sandbox-auth-jwt-secret-0123456789abcdef0123 OTP_PEPPER=sandbox-otp-pepper-0123456789abcdef MCP_KEY_ENC_SECRET=sandbox-mcp-enc-secret-0123456789abcdef01 \
    DEV_OTP_LOG=0 RESEND_API_KEY= SMTP_HOST=127.0.0.1 SMTP_PORT=$SMTP_PORT SMTP_SECURE=0 SMTP_USER=test SMTP_PASS=test MAIL_FROM="LaunchCraft <noreply@launch.test>" GOOGLE_CLIENT_ID= \
    BILLING_PROVIDER=creem CREEM_TEST_MODE=1 CREEM_API_KEY="$1" CREEM_WEBHOOK_SECRET="$CREEM_WEBHOOK_SECRET" \
    CREEM_PRODUCT_PACK_10="$CREEM_PRODUCT_PACK_10" CREEM_PRODUCT_PACK_30="$CREEM_PRODUCT_PACK_30" CREEM_PRODUCT_PACK_100="$CREEM_PRODUCT_PACK_100" CREEM_DEFAULT_PRODUCT_ID="$CREEM_DEFAULT_PRODUCT_ID" \
    CREEM_CUSTOMER_CREDITS=1 \
    GEMINI_API_KEY= DSH_BRAIN_URL= DSH_MCP_SHARED_SECRET= \
    D1_PROXY_URL= D1_PROXY_SECRET= R2_ACCOUNT_ID= R2_ENDPOINT= R2_ACCESS_KEY_ID= R2_SECRET_ACCESS_KEY= R2_USE_WORKER_PROXY= \
    npx tsx server.ts > "$LOG" 2>&1 &
  SRV=$!
  for _ in $(seq 1 60); do curl -sf -m 2 $BASE/api/health >/dev/null 2>&1 && break; sleep 0.5; done
  curl -sf -m 3 $BASE/api/health >/dev/null || { echo "server failed to start:"; tail -20 "$LOG"; exit 1; }
}
stop_server() { kill $SRV 2>/dev/null; lsof -ti tcp:$PORT 2>/dev/null | xargs kill 2>/dev/null; sleep 0.5; lsof -ti tcp:$PORT 2>/dev/null | xargs kill -9 2>/dev/null; wait $SRV 2>/dev/null; }
creem() { curl -s -m 20 -H "x-api-key: $CREEM_API_KEY" -H "Content-Type: application/json" "$@"; }
wallet() { # prints "customerId accountId balance"
  local cid aid
  cid=$(creem "$CREEM/v1/customers?email=$EMAIL" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>console.log(JSON.parse(s).id||""))')
  aid=$(creem "$CREEM/v1/customer-credits/accounts?customer_id=$cid" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const j=JSON.parse(s);console.log((j.data||[]).find(a=>a.name==="generation")?.id||"")})')
  local bal=""; [ -n "$aid" ] && bal=$(creem "$CREEM/v1/customer-credits/accounts/$aid/balance" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>console.log(JSON.parse(s).balance??""))')
  echo "$cid $aid $bal"
}
me_balance() { curl -s -b "$SB/jar" -H "Origin: $BASE" $BASE/api/auth/me | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const j=JSON.parse(s);const f=(o)=>{if(!o||typeof o!=="object")return;if("balanceCents"in o)return o.balanceCents;for(const k in o){const r=f(o[k]);if(r!==undefined)return r}};console.log(f(j)??"?")})'; }
post() { curl -s -o "$SB/resp.json" -w "%{http_code}" -b "$SB/jar" -c "$SB/jar" -H "Content-Type: application/json" -H "Origin: $BASE" -X POST "$BASE$1" -d "$2"; }
render() { post /api/ai/studio-chat "$(UID_="$UID_" node -e 'console.log(JSON.stringify({ownerId:process.env.UID_,appName:"Sandbox App",targetKind:"screenshot",platform:"apple",currentImageUrl:process.argv[2]||"",confirmRenderPlan:{prompt:process.argv[1],targetKind:"screenshot",platform:"apple",appName:"Sandbox App",imageSize:"1K"}}))' "$1" "$2")"; }

echo "════════ Phase A: production mode · test Creem · wallet ON · Gemini OFF (allow → debit → reverse) ════════"
start_server "$CREEM_API_KEY"; trap 'stop_server; kill $SMTP 2>/dev/null' EXIT
ok "server healthy (dbMode=$(curl -s $BASE/api/health | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>console.log(JSON.parse(s).dbMode))'), billingProvider=creem)"

# --- auth via OTP ---
code=$(post /api/auth/email/send-otp "{\"email\":\"$EMAIL\"}"); check "send-otp" "$code" "200"
OTP=""; for _ in $(seq 1 40); do OTP=$(tail -1 "$SB/otps.txt" 2>/dev/null); [ -n "$OTP" ] && break; sleep 0.25; done
[ -n "$OTP" ] && ok "OTP captured from mock SMTP" || bad "OTP not received by mock SMTP"
code=$(post /api/auth/email/verify "{\"email\":\"$EMAIL\",\"code\":\"$OTP\"}"); check "verify-otp → session" "$code" "200"
UID_=$(curl -s -b "$SB/jar" $BASE/api/auth/me | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const j=JSON.parse(s);console.log(j.user?.uid||j.uid||j.user?.id||"")})')
[ -n "$UID_" ] && ok "uid=$UID_" || bad "no uid"
check "welcome balance (local mirror)" "$(me_balance)" "75"

# --- 1. allow path: img2img with an uploaded reference → debit with moderation_id → render fails (no Gemini) → reverse ---
PNG="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=="
IMG=$(post /api/ai/upload-reference "{\"dataUrl\":\"$PNG\"}" >/dev/null; node -e 'console.log(JSON.parse(require("fs").readFileSync(process.argv[1])).imageUrl||"")' "$SB/resp.json")
[ -n "$IMG" ] && ok "reference uploaded → $IMG" || bad "upload-reference failed: $(cat $SB/resp.json)"
read -r _ _ BAL0 < <(wallet); [ -z "$BAL0" ] && BAL0="(no wallet yet)"
echo "  ℹ wallet before first spend: $BAL0"
code=$(render "A clean App Store screenshot for a fitness app with a bright gradient background" "$IMG")
echo "  render (allow, Gemini off) → HTTP $code · $(head -c 120 $SB/resp.json)"
check "allow path debits, render fails → 502 (refund path)" "$code" "502"
read -r CID AID BAL1 < <(wallet)
[ -n "$CID" ] && ok "Creem customer auto-created: $CID" || bad "no Creem customer"
[ -n "$AID" ] && ok "generation wallet auto-created: $AID" || bad "no generation wallet"
check "wallet balance after debit+reverse (seeded 75)" "$BAL1" "75"
check "local mirror after reverse" "$(me_balance)" "75"
ENTRIES=$(creem "$CREEM/v1/customer-credits/accounts/$AID/entries?limit=10")
echo "$ENTRIES" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const e=JSON.parse(s).data||[];console.log("  ℹ Creem ledger: "+e.map(x=>`${x.side} ${x.amount}`).join(" → "))})'
ND=$(echo "$ENTRIES" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>console.log((JSON.parse(s).data||[]).filter(x=>x.side==="debit").length))')
NR=$(echo "$ENTRIES" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>console.log((JSON.parse(s).data||[]).filter(x=>x.side==="credit"&&x.amount!=="75").length))')
check "Creem ledger has exactly 1 debit (carried moderation_id)" "$ND" "1"
check "Creem ledger has exactly 1 reversal credit" "$NR" "1"
CUST=$(creem "$CREEM/v1/customers?email=$EMAIL"); EXT=$(echo "$CUST" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>console.log(JSON.parse(s).external_id||""))')
check "customer.external_id == our uid" "$EXT" "$UID_"
# wallet ids persisted → second spend = exactly 1 debit + 1 balance read, no provisioning calls
code=$(render "A minimal weather app screenshot, soft blue palette" ""); read -r _ _ BAL2 < <(wallet)
check "second spend still ends at 75 (debit+reverse again)" "$BAL2" "75"
ND2=$(creem "$CREEM/v1/customer-credits/accounts/$AID/entries?limit=20" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>console.log((JSON.parse(s).data||[]).filter(x=>x.side==="debit").length))')
check "2 debits total after 2 spends" "$ND2" "2"

# --- 2. purchase → Creem credits wallet → webhook only syncs mirror (no double credit) ---
code=$(curl -s -o "$SB/credit.json" -w "%{http_code}" -X POST "$CREEM/v1/customer-credits/accounts/$AID/credit" -H "x-api-key: $CREEM_API_KEY" -H "Content-Type: application/json" -d '{"amount":"600","reference":"sandbox:pack_10","idempotency_key":"sandbox-pack-'$TS'"}')
check "simulate purchase: Creem credits wallet +600" "$code" "201"
read -r _ _ BAL3 < <(wallet); check "Creem balance now 675" "$BAL3" "675"
check "local mirror NOT touched by Creem credit alone" "$(me_balance)" "75"
BODY=$(node -e 'console.log(JSON.stringify({id:"evt_sandbox_'$TS'",eventType:"checkout.completed",object:{id:"ch_sandbox",metadata:{ownerId:process.argv[1],skuId:"pack_10"},customer:{email:process.argv[2]}}}))' "$UID_" "$EMAIL")
SIG=$(printf '%s' "$BODY" | openssl dgst -sha256 -hmac "$CREEM_WEBHOOK_SECRET" | awk '{print $NF}')
code=$(curl -s -o "$SB/wh.json" -w "%{http_code}" -X POST "$BASE/api/billing/webhook/creem" -H "Content-Type: application/json" -H "creem-signature: $SIG" -d "$BODY")
check "checkout.completed webhook accepted" "$code" "200"; echo "  ℹ $(cat $SB/wh.json)"
check "mirror synced to Creem (675, no double credit)" "$(me_balance)" "675"
code=$(curl -s -o "$SB/wh2.json" -w "%{http_code}" -X POST "$BASE/api/billing/webhook/creem" -H "Content-Type: application/json" -H "creem-signature: $SIG" -d "$BODY")
DUP=$(node -e 'console.log(JSON.parse(require("fs").readFileSync(process.argv[1])).duplicate)' "$SB/wh2.json"); check "webhook replay flagged duplicate, balance unchanged" "$DUP/$(me_balance)" "true/675"
code=$(curl -s -o /dev/null -w "%{http_code}" -X POST "$BASE/api/billing/webhook/creem" -H "Content-Type: application/json" -H "creem-signature: deadbeef" -d "$BODY"); check "bad signature rejected" "$code" "401"
# spend after top-up: debit 30 stands if render succeeds… Gemini off → reverses; just confirm balance arithmetic on Creem
read -r _ _ BAL4 < <(wallet); check "Creem balance still 675 after replay" "$BAL4" "675"
stop_server; trap - EXIT

echo "════════ Phase B: fail-closed — bogus CREEM_API_KEY ════════"
start_server "creem_test_bogus_key_for_failclosed"; trap 'stop_server; kill $SMTP 2>/dev/null' EXIT
check "Phase A session survives restart (same AUTH_JWT_SECRET + DATA_DIR)" "$(me_balance)" "675"
code=$(render "A clean App Store screenshot for a fitness app with a bright gradient background" "")
echo "  render with bad key → HTTP $code · $(head -c 160 $SB/resp.json)"
check "moderation unreachable → 403, no generation" "$code" "403"
read -r _ _ BAL5 < <(wallet); check "no debit happened on Creem" "$BAL5" "675"
check "local balance untouched" "$(me_balance)" "675"
grep -qiE "unhandled|TypeError|ReferenceError" "$LOG" && bad "server log shows unhandled errors: $(grep -iE 'unhandled|TypeError|ReferenceError' "$LOG" | head -2)" || ok "no unhandled errors in server log"
stop_server; trap - EXIT

echo; echo "════════ RESULT: $PASS passed, $FAIL failed ════════"; [ $FAIL -eq 0 ]

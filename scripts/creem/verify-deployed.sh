#!/usr/bin/env bash
# ora3-side verification of the Creem Customer Credits flow on the DEPLOYED server (127.0.0.1:3001), test mode.
# Verifies the DEPLOYED container (127.0.0.1:3001) end-to-end against the Creem API configured in .env.
# Usage (on the host, repo dir): verify-deployed.sh <uid> <email> <jwt>   — creemq.mjs must be at /tmp and in the container (/tmp)
# Mint a session for a dedicated test user: docker exec -w /app launchcraft-studio tsx /tmp/mint.ts <uid> <email> <name>
set -uo pipefail
cd /home/echo/workspace/LaunchCraft
set -a; . <(grep -E "^CREEM_[A-Z_0-9]+=" .env); set +a
UID_="$1"; EMAIL="$2"; JWT="$3"
BASE=http://127.0.0.1:3001; CREEM=https://test-api.creem.io; W=/tmp/lc-verify; mkdir -p $W
PASS=0; FAIL=0
ok() { echo "  ✅ $1"; PASS=$((PASS+1)); }; bad() { echo "  ❌ $1"; FAIL=$((FAIL+1)); }
check() { if [ "$2" = "$3" ]; then ok "$1 (= $2)"; else bad "$1 (got '$2', want '$3')"; fi; }
j() { node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{const j=JSON.parse(s);console.log(eval(process.argv[1]))}catch{console.log("")}})' "$1"; }
req() { curl -s -o $W/r.json -w "%{http_code}" -X POST "$BASE$1" -H "Authorization: Bearer $JWT" -H "Content-Type: application/json" -d "$2"; }
creemq() { docker exec -e CREEM_API_KEY -e CREEM_TEST_MODE launchcraft-studio node /tmp/creemq.mjs "$@"; }
cbal() { creemq balance "$EMAIL"; }
ledger() { creemq ledger "$EMAIL"; }
bal() { curl -s -m 15 -H "Authorization: Bearer $JWT" $BASE/api/mcp/keys/me | j 'j.credits.balanceCents'; }

echo "── deployed wallet flow · user $UID_ ──"
check "start balance (local mirror)" "$(bal)" "75"
PNG="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=="
code=$(req /api/ai/upload-reference "{\"ownerId\":\"$UID_\",\"dataUrl\":\"$PNG\"}"); IMG=$(j 'j.imageUrl' < $W/r.json); [ "$code" = "200" ] && [ -n "$IMG" ] && ok "reference uploaded → $IMG" || bad "upload-reference → $code $(cat $W/r.json | head -c 120)"

echo "── 1) render fails after debit (bad reference) → debit must be reversed ──"
code=$(req /api/ai/studio-chat "$(node -e 'console.log(JSON.stringify({ownerId:process.argv[1],appName:"Verify App",targetKind:"screenshot",platform:"apple",currentImageUrl:"/generated/does-not-exist.png",confirmRenderPlan:{prompt:"A clean App Store screenshot for a notes app, soft blue palette",targetKind:"screenshot",platform:"apple",appName:"Verify App",imageSize:"1K"}}))' "$UID_")")
echo "  ℹ HTTP $code · $(head -c 110 $W/r.json)"
check "wallet auto-provisioned on Creem, balance back to 75 after debit+reverse" "$(cbal)" "75"
L=$(ledger); echo "  ℹ Creem ledger: $L"; check "every debit so far has a matching reversal (nothing stands)" "$(echo "$L" | grep -oE 'debit ' | wc -l | tr -d ' ')/$(( $(echo "$L" | grep -oE 'credit ' | wc -l) - 1 ))" "$(echo "$L" | grep -oE 'debit ' | wc -l | tr -d ' ')/$(echo "$L" | grep -oE 'debit ' | wc -l | tr -d ' ')"
check "local mirror after reverse" "$(bal)" "75"

echo "── 2) real render (Gemini live) → debit stands, no reversal ──"
code=$(req /api/ai/studio-chat "$(node -e 'console.log(JSON.stringify({ownerId:process.argv[1],appName:"Verify App",targetKind:"screenshot",platform:"apple",confirmRenderPlan:{prompt:"A clean App Store screenshot for a notes app, soft blue palette, minimal device frame",targetKind:"screenshot",platform:"apple",appName:"Verify App",imageSize:"1K"}}))' "$UID_")")
echo "  ℹ HTTP $code · $(head -c 140 $W/r.json)"
if [ "$code" = "200" ]; then ok "render succeeded → $(j 'j.imageUrl||j.newImageUrl||""')"; B_STAND=1; else echo "  ⚠ real render → HTTP $code (model-side failure, e.g. Gemini quota); debit must be reversed"; B_STAND=0; fi
check "Creem balance == local mirror after step 2" "$(cbal)" "$(bal)"
echo "  ℹ Creem ledger: $(ledger)"
echo "── 2b) paid text tool (translate-batch) → debit stands if the text model answers ──"
B0=$(bal)
code=$(req /api/ai/translate-batch "{\"ownerId\":\"$UID_\",\"appName\":\"Verify App\",\"sourceLocale\":\"en-US\",\"targetLocales\":[\"zh-Hans\",\"ja-JP\",\"ko-KR\",\"de-DE\",\"fr-FR\",\"es-ES\",\"pt-BR\"],\"slots\":[{\"slotIndex\":1,\"headline\":\"Plan your day\",\"subline\":\"Simple notes and reminders\"}]}")
echo "  ℹ HTTP $code · $(head -c 140 $W/r.json)"
B1=$(bal); check "Creem balance == local mirror after step 2b" "$(cbal)" "$B1"
if [ "$code" = "200" ]; then [ "$B1" -lt "$B0" ] 2>/dev/null && ok "debit stands: balance $B0 → $B1 on Creem and locally" || bad "balance did not drop ($B0 → $B1)"; else [ "$B1" = "$B0" ] && ok "tool failed → debit reversed, balance unchanged ($B1)"; fi
STAND=$B1

echo "── 3) purchase → Creem credits wallet → webhook syncs mirror, no double credit ──"
code=$(creemq credit "$EMAIL" 600); check "Creem credits +600" "$code" "201"
check "mirror not touched before webhook" "$(bal)" "$STAND"
BODY=$(node -e 'console.log(JSON.stringify({id:"evt_deploy_'$(date +%s)'",eventType:"checkout.completed",object:{id:"ch_verify",metadata:{ownerId:process.argv[1],skuId:"pack_10"},customer:{email:process.argv[2]}}}))' "$UID_" "$EMAIL")
SIG=$(printf '%s' "$BODY" | openssl dgst -sha256 -hmac "$CREEM_WEBHOOK_SECRET" | awk '{print $NF}')
code=$(curl -s -o $W/wh.json -w "%{http_code}" -X POST "$BASE/api/billing/webhook/creem" -H "Content-Type: application/json" -H "creem-signature: $SIG" -d "$BODY"); check "webhook accepted" "$code" "200"; echo "  ℹ $(cat $W/wh.json)"
check "mirror synced to Creem (+600, no double credit)" "$(bal)" "$((STAND+600))"
check "customer.external_id == uid" "$(creemq extid "$EMAIL")" "$UID_"
echo; echo "══ RESULT: $PASS passed, $FAIL failed ══"; [ $FAIL -eq 0 ]

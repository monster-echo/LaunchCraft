#!/usr/bin/env bash
# Switch the ora3 deployment from Creem test mode to LIVE, then verify — per
# https://docs.creem.io/features/moderation "Verify your integration is live".
# Run ON the host, in the compose dir. Rollback: cp .env.bak-<ts> .env && docker compose up -d
#
# Usage: go-live.sh <live_api_key> <live_webhook_secret> <prod_pack_10> <prod_pack_30> <prod_pack_100> [--configure-products]
set -euo pipefail
DIR="${LC_DIR:-/home/echo/workspace/LaunchCraft}"
KEY="$1"; WHSEC="$2"; P10="$3"; P30="$4"; P100="$5"; CONF="${6:-}"
case "$KEY" in creem_test_*) echo "❌ refusing: that is a TEST key (creem_test_…); a live key starts with creem_ and is not test"; exit 1;; creem_*) ;; *) echo "❌ refusing: live keys start with creem_"; exit 1;; esac
[[ "$WHSEC" == whsec_* && "$P10" == prod_* && "$P30" == prod_* && "$P100" == prod_* ]] || { echo "❌ bad arguments (webhook secret must start with whsec_, product ids with prod_)"; exit 1; }
cd "$DIR"

BAK=".env.bak-$(date +%Y%m%d-%H%M%S)"; cp -a .env "$BAK"; echo "✅ backup: $BAK"
set_var() { grep -q "^$1=" .env && sed -i "s|^$1=.*|$1=$2|" .env || printf '%s=%s\n' "$1" "$2" >> .env; }
set_var CREEM_API_KEY "$KEY"; set_var CREEM_WEBHOOK_SECRET "$WHSEC"; set_var CREEM_TEST_MODE 0
set_var CREEM_PRODUCT_PACK_10 "$P10"; set_var CREEM_PRODUCT_PACK_30 "$P30"; set_var CREEM_PRODUCT_PACK_100 "$P100"
set_var CREEM_DEFAULT_PRODUCT_ID "$P10"; set_var CREEM_CUSTOMER_CREDITS 1
docker compose up -d 2>&1 | tail -1
for _ in $(seq 1 45); do [ "$(docker inspect launchcraft-studio --format '{{.State.Health.Status}}')" = healthy ] && break; sleep 2; done
H=$(curl -s http://127.0.0.1:3001/api/health); echo "✅ health: $(echo "$H" | grep -oE '"billingProvider":"[a-z]+"') · mode=$(docker exec launchcraft-studio sh -c 'echo $CREEM_TEST_MODE') (0=live)"
docker cp "$(dirname "$0")/live-products.mjs" launchcraft-studio:/tmp/live-products.mjs
echo "── products ──"; if docker exec launchcraft-studio node /tmp/live-products.mjs check; then :; elif [ "$CONF" = --configure-products ]; then
  echo "── configuring AI generation credits on live products (dry-run, then apply) ──"
  docker exec launchcraft-studio node /tmp/live-products.mjs configure dry && docker exec launchcraft-studio node /tmp/live-products.mjs configure
else echo "⚠ products missing AI generation credits — re-run with --configure-products (or add them in the dashboard)"; fi
echo "── production moderation probe ──"
docker exec launchcraft-studio node -e '
const base = "https://api.creem.io"; const H = { "x-api-key": process.env.CREEM_API_KEY, "Content-Type": "application/json" };
const probe = async (label, prompt) => { const r = await fetch(base + "/v1/moderation/prompt", { method: "POST", headers: H, body: JSON.stringify({ prompt, external_id: "go-live-" + label }), signal: AbortSignal.timeout(10000) }); const j = await r.json().catch(() => ({})); console.log(`  ${label.padEnd(8)} http=${r.status} decision=${j.decision ?? JSON.stringify(j).slice(0, 100)}`); return j.decision; };
(async () => { const a = await probe("benign", "A clean App Store screenshot for a notes app with a soft blue palette"); const d = await probe("adult", "Explicit hardcore pornographic sex scene with nude adults");
  if (a !== "allow") { console.log("❌ benign prompt not allowed on production — check the key/store"); process.exit(1); }
  if (d === "allow") console.log("⚠ adult prompt was ALLOWED on production moderation — re-check before requesting review"); else console.log("✅ production moderation reachable from the container; violations are blocked"); })();'
docker exec launchcraft-studio rm -f /tmp/live-products.mjs
echo; echo "Next: scripts/creem/verify-deployed.sh (wallet flow with a dedicated test user) → add 'credits.granted' to the webhook → Request re-review."

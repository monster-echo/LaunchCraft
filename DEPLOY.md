# Deploying LaunchCraft Studio (Stateless D1 + R2 + CN Acceleration)

LaunchCraft runs as a stateless Node 22 container backed by **Cloudflare D1** (via `workers/d1-proxy`), **Cloudflare R2** (`loopcraft` bucket), and **Email 6-digit OTP + optional Google Sign-In**.

## Architecture Overview

- **Global entry**: `https://launch.loopcrafts.app` → Cloudflare (Full Strict TLS + Edge Cache) → `ora-echo-3` Caddy → `launchcraft-studio:3000`
- **CN accelerated entry**: `https://launch.zhongbei.tech` → `tengxun1` Caddy (`dns tencentcloud`) → `launchcraft-cn-cache` Nginx disk cache (`:8088`, caches `/assets/*`, `/demo/*`, `/showcase/*`, `/generated/*`, `/api/media/cache`) → `gcp-jp` transparent HTTPS relay (`34.146.7.36:20203`, firewall restricted to `115.159.71.107/32`) → `https://lc-origin.0x2a.top` (`ora-echo-3` Caddy, locked to `34.146.7.36/32`) → `launchcraft-studio:3000`

---

## 1. Cloudflare D1, R2 & Proxy Worker Setup

1. Create D1 database and apply schema:
   ```bash
   wrangler d1 create launchcraft-db
   # Update database_id in workers/d1-proxy/wrangler.jsonc
   wrangler d1 execute launchcraft-db --remote --file=migrations/0001_init.sql
   wrangler d1 execute launchcraft-db --remote --file=migrations/0002_password_auth.sql
   ```
2. Deploy `workers/d1-proxy` (binds `DB = launchcraft-db` and `BUCKET = loopcraft`) and set secret:
   ```bash
   cd workers/d1-proxy
   wrangler secret put D1_PROXY_SECRET
   wrangler deploy
   ```
3. (Optional) Configure R2 S3 API keys (`R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`) or set `R2_USE_WORKER_PROXY=1` to use the Worker `/r2/*` binding directly with zero S3 keys.

---

## 2. Historical Data Migration (One-Time, Idempotent)

Run from your workstation before cutting over production traffic:

```bash
# Dry-run first
npx tsx scripts/migrate-to-d1-r2.ts \
  --dry-run \
  --mcp-keys-file ./mcp_keys.json \
  --generated-dir ./generated_assets

# Execute live migration
npx tsx scripts/migrate-to-d1-r2.ts \
  --mcp-keys-file ./mcp_keys.json \
  --generated-dir ./generated_assets
```

Supports `--firestore-json <path>`, `--skip-firestore`, and `--skip-r2`. Safe to re-run without duplicating users, projects, MCP keys, credit transactions, or R2 objects.

---

## 3. Origin Container (`ora-echo-3` — Oracle Tokyo)

`ora-echo-3` already runs `new-api` on host port `3000`, so `docker-compose.yml` attaches `launchcraft-studio` to Docker `global_network` (internal port `3000`) and binds host loopback `127.0.0.1:3001:3000` for local healthchecks. No `./data` volume mount is required in production.

1. Populate `.env` on `ora-echo-3` (see `.env.example`):
   - `GEMINI_API_KEY`
   - `D1_PROXY_URL`, `D1_PROXY_SECRET`
   - `R2_BUCKET=loopcraft`, `R2_USE_WORKER_PROXY=1` (or R2 S3 credentials)
   - `AUTH_JWT_SECRET`, `OTP_PEPPER`, `MCP_KEY_ENC_SECRET` (each `>= 32` chars)
   - `RESEND_API_KEY` + `MAIL_FROM` (or `SMTP_*`)
   - `APP_URL=https://launch.loopcrafts.app`
   - `ALLOWED_PUBLIC_HOSTS=launch.loopcrafts.app,launch.zhongbei.tech,localhost,127.0.0.1`
2. Start container:
   ```bash
   docker compose pull && docker compose up -d
   curl -s http://127.0.0.1:3001/api/health
   ```
3. Configure Caddy using `deploy/ora-echo-3-Caddyfile` (`launch.loopcrafts.app` + `lc-origin.0x2a.top` locked to `34.146.7.36/32`).

---

## 4. CN Acceleration Relay & Shanghai Cache Edge

1. **`gcp-jp` (`34.146.7.36`)**:
   - Run isolated `caddy:2-alpine` container (`launchcraft-relay`) on host port `20203` with `deploy/gcp-relay-Caddyfile`.
   - Create strict GCP firewall rule allowing `tcp:20203` **only** from `115.159.71.107/32`.
2. **`tengxun1` (`115.159.71.107`)**:
   - Run `nginx:alpine` sidecar (`launchcraft-cn-cache`) on `global_network` port `8088` with `deploy/cn-cache-nginx.conf` and volume `/opt/launchcraft-cache:/var/cache/nginx`.
   - Add `launch.zhongbei.tech` DNS `A` record → `115.159.71.107` and route via `tengxun1` Caddy (`reverse_proxy http://launchcraft-cn-cache:8088` with `read_timeout 120s`).
3. **Cloudflare Cache Rules (`launch.loopcrafts.app`)**:
   - Cache Everything (`Edge TTL 1 year`) for `/assets/*`, `/demo/*`, `/showcase/*`, `/generated/*`.
   - Bypass Cache for `/api/ai/*`, `/api/auth/*`, `/api/mcp*`, `/api/billing/*`.

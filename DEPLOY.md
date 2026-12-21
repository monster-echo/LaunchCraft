# Deploying LaunchCraft Studio (Overseas Production)

Recommended stack: **Japan or Singapore VPS** (`docker compose`) + **Cloudflare** (Global CDN, Auto HTTPS, WAF, DDoS protection). Total added infra cost: **$0/mo** on top of your existing VPS.

## 1. Server Setup (Japan / Singapore VPS — Prebuilt GHCR Image)

GitHub Actions (`.github/workflows/docker-publish.yml`) automatically builds and publishes multi-arch (`linux/amd64`, `linux/arm64`) images to `ghcr.io/monster-echo/launchcraft:latest` on every push to `main` or `v*` tag.

On your VPS, you only need `docker-compose.yaml`, `.env`, and `./data/`:

```bash
mkdir -p LaunchCraft && cd LaunchCraft
# Place docker-compose.yaml and .env (with GEMINI_API_KEY, etc.)
docker compose pull && docker compose up -d
```

To update to a new release later:

```bash
docker compose pull && docker compose up -d
```

Verify health:

```bash
curl -s http://127.0.0.1:3000/api/health
```

## 2. Reverse Proxy (Caddy — Auto TLS)

Point your domain's `A` record to your VPS IP (Cloudflare proxy ON / Full Strict), and put Caddy in front of `127.0.0.1:3000`:

```caddy
launchcraft.yourdomain.com {
    encode zstd gzip
    reverse_proxy 127.0.0.1:3000 {
        transport http {
            read_timeout 120s
        }
    }
}
```

## 3. Cloudflare Cache & Timeout Rules

- **Static assets (`/assets/*`, `/demo/*`)**: Cache Everything, Edge TTL `1 year`.
- **AI & MCP APIs (`/api/ai/*`, `/api/mcp*`, `/api/auth/*`)**: Bypass Cache (Nano Banana 3 renders take 15–30s; Cloudflare's default 100s origin timeout covers this cleanly).
- **Persistent Data**: `./data` on the host stores `mcp_keys.json`, `mcp_packages/`, and `generated_assets/`. User auth & cloud workspaces sync via Firebase.
- **Firebase Authorized Domains**: Add your production domain (`launchcraft.yourdomain.com`) in Firebase Console → Authentication → Settings → Authorized domains.

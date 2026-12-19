# LaunchCraft

Storefront visual studio, real benchmark template library, and live Web MCP workspace for **Apple App Store**, **Google Play**, and **HarmonyOS AppGallery**.

## Key Capabilities

- **253+ Real Published Store Templates**
  - Curated and live-synced top-chart apps and games (US / CN / JP / GB) with real icons, screenshots, ratings, and 5-slot composition blueprints.
  - Search any live App Store listing or paste an App Store / Google Play URL to extract reusable visual templates.
- **3-Storefront Mirror Canvas & Batch 5-Slot ZIP Export**
  - Pixel-accurate previews for Apple 6.3" Search 3-up / Product Page, Google Play 1024×500 Feature Graphic safe zones, and HarmonyOS AppGallery specs.
  - One-click **Export All (ZIP)** bundling 24-bit opaque PNG screenshots, app icon, `listing-package.json`, and Fastlane metadata `.txt` files.
- **Gemini Compare & Banana 3 Layered Remake**
  - Side-by-side Gemini visual diagnosis against real benchmark frames.
  - Layered Nano Banana 3 remake with masked local region refinement and batch 5-slot remake.
- **46-Rule 3-Store Compliance Audit**
  - Real-time checks across Apple (6.3" Dynamic Island, 886×1920 App Preview, ATT / PrivacyInfo / UIScene, root-domain `app-ads.txt` probe), Google Play (16KB page size, `extractNativeLibs`, AD_ID, Data Safety), and HarmonyOS (17-char brief intro, ICP / copyright / privacy gates).
- **Personal Streamable HTTP Web MCP**
  - Connect Cursor, Claude, or Antigravity directly via `/api/mcp` with a personal Bearer API key (`$1.00` welcome credit on sign-in) covering all 11 store audit, template, remake, and export tools.
- **Cloud Sync + IndexedDB Persistence**
  - Automatic Firebase sync when signed in with Google; high-capacity IndexedDB local persistence for guests.

## Quick Start

```bash
npm install
cp .env.example .env
# Add GEMINI_API_KEY in .env (optional: templates, previews, 46-rule audit & MCP export work without it)
```

Optional model overrides in `.env`:
- `GEMINI_TEXT_MODEL` (default: `gemini-helium`)
- `GEMINI_IMAGE_MODEL` (default: `gemini-nano-banana-3`)

## Scripts

```bash
npm run dev     # Start Express API + Vite HMR (port 3000)
npm run lint    # TypeScript type check (tsc --noEmit)
npm test        # Run unit tests
npm run build   # Build production bundle
npm start       # Serve production build
```

## Contact

Independent maker project — [rwecho@live.com](mailto:rwecho@live.com)

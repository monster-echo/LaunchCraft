# LaunchCraft

Conversation-first store screenshot studio with a real benchmark template library and a live MCP workspace for **Apple App Store**, **Google Play**, and **HarmonyOS AppGallery**.

## Key Capabilities

- **Conversation-first Studio**
  - Describe the visual, attach references, or paste a store link in chat. LaunchCraft plans renders, shows the credit cost, and updates the canvas.
  - Edits stay scoped to the selected store and can be undone from the chat.
- **253+ Real Published Store Templates**
  - Curated and live-synced top-chart apps and games (US / CN / JP / GB) with real icons, screenshots, ratings, and 5-slot composition blueprints.
  - Search any live App Store listing or paste an App Store / Google Play URL to extract reusable visual templates.
- **Three-storefront previews & batch ZIP export**
  - Pixel-accurate previews for Apple 6.3" Search 3-up / Product Page, Google Play 1024×500 Feature Graphic safe zones, and HarmonyOS AppGallery specs.
  - One-click **Export All (ZIP)** bundling 24-bit opaque PNG screenshots, app icon, `listing-package.json`, and Fastlane metadata `.txt` files.
- **Personal Streamable HTTP Web MCP**
  - Connect Cursor, Claude Code, Codex, or Antigravity via `/api/mcp` with a personal Bearer API key. Studio credits are shared with MCP usage.
- **Cloud sync + local persistence**
  - Sign in to sync project details and credits across devices. Guest projects stay in this browser's IndexedDB until exported.

## Quick Start

```bash
npm install
cp .env.example .env
# Fill in the required keys in .env; see .env.example for the full list
npm run dev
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

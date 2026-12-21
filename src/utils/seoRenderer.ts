import type { StoreTemplate } from '../types/storeListing';

export const BRAND_LINKS = `<link rel="icon" href="/favicon.ico" sizes="16x16 32x32 48x48" />
  <link rel="icon" href="/favicon-16x16.png" type="image/png" sizes="16x16" />
  <link rel="icon" href="/favicon-32x32.png" type="image/png" sizes="32x32" />
  <link rel="icon" href="/favicon.svg" type="image/svg+xml" sizes="any" />
  <link rel="apple-touch-icon" href="/apple-touch-icon.png" sizes="180x180" />
  <link rel="manifest" href="/site.webmanifest" />`;

export function escapeHtml(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function slugifyTemplate(tpl: Pick<StoreTemplate, 'id' | 'name' | 'sourceAppName'>): string {
  const base = (tpl.sourceAppName || tpl.name || tpl.id)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  if (base.length >= 2) return base;
  return tpl.id.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'template';
}

export function buildTemplateSlugMap(templates: StoreTemplate[]): Map<string, StoreTemplate> {
  const map = new Map<string, StoreTemplate>();
  for (const tpl of templates) {
    const base = slugifyTemplate(tpl);
    let slug = base;
    let i = 2;
    while (map.has(slug)) {
      slug = `${base}-${i}`;
      i += 1;
    }
    map.set(slug, tpl);
  }
  return map;
}

const SHARED_CSS = `
:root {
  --lc-dark-bg: #0E0E10;
  --lc-dark-surface: #16161A;
  --lc-dark-border: rgba(255,255,255,0.10);
  --lc-dark-ink: #F5F5F7;
  --lc-dark-muted: #A1A1AA;
  --lc-light-bg: #F6F5F1;
  --lc-light-surface: #FFFFFF;
  --lc-light-border: rgba(17,17,17,0.10);
  --lc-light-ink: #111111;
  --lc-light-muted: #52525B;
}
* { box-sizing: border-box; }
body {
  margin: 0;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Inter, Roboto, sans-serif;
  background: var(--lc-dark-bg);
  color: var(--lc-dark-ink);
  -webkit-font-smoothing: antialiased;
  line-height: 1.6;
}
a { color: inherit; text-decoration: none; }
.wrap { max-width: 1120px; margin: 0 auto; padding: 0 20px; }
header.nav {
  position: sticky; top: 0; z-index: 20;
  background: rgba(14,14,16,0.92); backdrop-filter: blur(10px);
  border-bottom: 1px solid var(--lc-dark-border);
}
.nav-inner { height: 60px; display: flex; align-items: center; justify-content: space-between; gap: 16px; }
.brand { display: flex; flex-shrink: 0; }
.nav-links { display: flex; align-items: center; gap: 18px; font-size: 13px; color: var(--lc-dark-muted); }
.nav-links a:hover { color: var(--lc-dark-ink); }
.btn {
  display: inline-flex; align-items: center; justify-content: center; gap: 6px;
  padding: 10px 18px; border-radius: 999px; font-size: 13px; font-weight: 600;
  border: 1px solid var(--lc-dark-border); cursor: pointer; transition: opacity .15s;
}
.btn-primary { background: var(--lc-dark-ink); color: var(--lc-dark-bg); border-color: var(--lc-dark-ink); }
.btn-primary:hover { opacity: 0.9; }
.btn-ghost { background: transparent; color: var(--lc-dark-ink); }
.btn-ghost:hover { background: rgba(255,255,255,0.06); }
.eyebrow {
  display: inline-block; font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 11px; letter-spacing: 0.08em; text-transform: uppercase;
  padding: 5px 12px; border-radius: 999px; border: 1px solid var(--lc-dark-border);
  color: var(--lc-dark-muted);
}
h1 { font-size: clamp(30px, 4.5vw, 52px); line-height: 1.08; letter-spacing: -0.03em; margin: 16px 0; }
h2 { font-size: 24px; letter-spacing: -0.02em; margin: 0 0 14px; }
.muted { color: var(--lc-dark-muted); }
.section { padding: 56px 0; border-bottom: 1px solid var(--lc-dark-border); }
.section-light { background: var(--lc-light-bg); color: var(--lc-light-ink); border-bottom: 1px solid var(--lc-light-border); }
.section-light .muted { color: var(--lc-light-muted); }
.card {
  background: var(--lc-dark-surface); border: 1px solid var(--lc-dark-border);
  border-radius: 16px; padding: 20px;
}
.section-light .card {
  background: var(--lc-light-surface); border: 1px solid var(--lc-light-border);
}
.grid { display: grid; gap: 16px; }
.grid-2 { grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); }
.grid-3 { grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); }
.grid-5 { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 14px; }
table { width: 100%; border-collapse: collapse; font-size: 13px; }
th, td { text-align: left; padding: 12px 14px; border-bottom: 1px solid var(--lc-dark-border); }
.section-light th, .section-light td { border-bottom-color: var(--lc-light-border); }
th { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 11px; text-transform: uppercase; letter-spacing: 0.06em; color: var(--lc-dark-muted); }
.section-light th { color: var(--lc-light-muted); }
footer { padding: 36px 0; font-size: 12px; color: var(--lc-dark-muted); display: flex; flex-wrap: wrap; justify-content: space-between; gap: 12px; }
@media (max-width: 640px) { .nav-links .hide-sm { display: none; } }
@media (max-width: 530px) {
  .nav-inner { height: auto; flex-direction: column; gap: 8px; padding-block: 10px; }
  .nav-links { gap: 10px; font-size: 12px; white-space: nowrap; }
  .nav-links .btn { font-size: inherit; }
  .nav-inner.wrap { padding-inline: 10px; }
}
`;

function renderPageShell(input: {
  baseUrl: string;
  title: string;
  description: string;
  canonicalUrl: string;
  jsonLd?: Record<string, unknown>;
  bodyHtml: string;
}): string {
  const jsonLdScript = input.jsonLd
    ? `<script type="application/ld+json">${JSON.stringify(input.jsonLd).replace(/</g, '\\u003c')}</script>`
    : '';
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(input.title)}</title>
  ${BRAND_LINKS}
  <meta name="description" content="${escapeHtml(input.description)}" />
  <link rel="canonical" href="${escapeHtml(input.canonicalUrl)}" />
  <meta property="og:title" content="${escapeHtml(input.title)}" />
  <meta property="og:description" content="${escapeHtml(input.description)}" />
  <meta property="og:type" content="website" />
  <meta property="og:url" content="${escapeHtml(input.canonicalUrl)}" />
  <meta property="og:image" content="${escapeHtml(input.baseUrl)}/launchcraft.jpg" />
  <meta property="og:image:alt" content="LaunchCraft" />
  <meta name="twitter:card" content="summary_large_image" />
  ${jsonLdScript}
  <style>${SHARED_CSS}</style>
</head>
<body>
  <header class="nav">
    <div class="wrap nav-inner">
      <a href="/" class="brand"><img src="/logo-dark.svg" width="147" height="28" alt="LaunchCraft" /></a>
      <nav class="nav-links">
        <a href="/templates">253+ Teardowns</a>
        <a href="/audit">Free Audit</a>
        <a href="/vs/appscreens" class="hide-sm">vs. AppScreens</a>
        <a href="/?studio=1" class="btn btn-primary" style="padding:7px 14px;">Open Studio</a>
      </nav>
    </div>
  </header>
  ${input.bodyHtml}
  <div class="wrap">
    <footer>
      <span>LaunchCraft Studio — Ship App Store &amp; Google Play listings from your IDE.</span>
      <div style="display:flex;gap:16px;">
        <a href="/templates">Templates</a>
        <a href="/audit">Compliance Audit</a>
        <a href="/vs/appscreens">vs. AppScreens</a>
        <a href="mailto:rwecho@live.com">rwecho@live.com</a>
      </div>
    </footer>
  </div>
</body>
</html>`;
}

export function renderTemplatesIndexHtml(
  slugMap: Map<string, StoreTemplate>,
  baseUrl: string
): string {
  const entries = Array.from(slugMap.entries());
  const cardsHtml = entries
    .map(([slug, tpl]) => {
      const icon = tpl.realListing?.iconUrl || tpl.previewUrl;
      const appName = tpl.realListing?.trackName || tpl.sourceAppName || tpl.name;
      const developer = tpl.realListing?.developer || tpl.category;
      const shotCount = tpl.realListing?.screenshots?.length || tpl.slotBlueprints?.length || 5;
      return `<a href="/templates/${escapeHtml(slug)}" class="card" style="display:flex;flex-direction:column;gap:12px;">
        <div style="display:flex;align-items:center;gap:12px;">
          ${icon ? `<img src="${escapeHtml(icon)}" alt="${escapeHtml(appName)} icon" width="44" height="44" loading="lazy" style="border-radius:11px;object-fit:cover;border:1px solid var(--lc-dark-border);" />` : ''}
          <div style="min-width:0;">
            <div style="font-weight:600;font-size:14px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(appName)}</div>
            <div class="muted" style="font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(developer)}</div>
          </div>
        </div>
        <div class="muted" style="font-size:12px;">${escapeHtml(tpl.category)} · ${shotCount} screens · 5-slot blueprint</div>
      </a>`;
    })
    .join('\n');

  return renderPageShell({
    title: `${entries.length}+ Real App Store Screenshot Teardowns & Templates | LaunchCraft`,
    description: `Browse ${entries.length}+ real published App Store and Google Play top-chart screenshot teardowns with 5-slot conversion blueprints, headline formulas, and Nano Banana 3 remake guides.`,
    baseUrl,
    canonicalUrl: `${baseUrl}/templates`,
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'CollectionPage',
      name: 'LaunchCraft App Store Screenshot Teardowns',
      url: `${baseUrl}/templates`,
      numberOfItems: entries.length,
    },
    bodyHtml: `
      <section class="section">
        <div class="wrap">
          <span class="eyebrow">${entries.length}+ Real Published Store Listings</span>
          <h1>Real Top-Chart App Store Screenshot Teardowns</h1>
          <p class="muted" style="max-width:680px;">Every template is extracted from a live top-grossing or top-free App Store / Google Play listing — complete with a 5-slot conversion breakdown you can clone with Nano Banana 3 and localize into 84 languages.</p>
          <div style="margin-top:20px;display:flex;flex-wrap:wrap;gap:10px;">
            <a href="/?studio=1" class="btn btn-primary">Open Interactive Studio</a>
            <a href="/audit" class="btn btn-ghost">Run Free 46-Rule Audit</a>
          </div>
        </div>
      </section>
      <section class="section">
        <div class="wrap">
          <div class="grid grid-3">${cardsHtml}</div>
        </div>
      </section>
    `,
  });
}

export function renderTemplateTeardownHtml(
  slug: string,
  tpl: StoreTemplate,
  related: Array<{ slug: string; tpl: StoreTemplate }>,
  baseUrl: string
): string {
  const appName = tpl.realListing?.trackName || tpl.sourceAppName || tpl.name;
  const developer = tpl.realListing?.developer || 'Top Chart Publisher';
  const icon = tpl.realListing?.iconUrl || tpl.previewUrl;
  const shots = (tpl.realListing?.screenshots || []).slice(0, 5);

  const shotsHtml = shots
    .map(
      (url, idx) => `<div class="card" style="padding:10px;">
        <img src="${escapeHtml(url)}" alt="${escapeHtml(appName)} App Store screenshot ${idx + 1}" loading="lazy" style="width:100%;aspect-ratio:9/16;object-fit:cover;border-radius:10px;" />
        <div class="muted" style="font-size:11px;font-family:ui-monospace,monospace;margin-top:8px;">SLOT 0${idx + 1}</div>
      </div>`
    )
    .join('\n');

  const slotsHtml = (tpl.slotBlueprints || [])
    .map(
      (slot) => `<div class="card">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:8px;">
          <strong style="font-size:14px;">Slot 0${slot.slot} · ${escapeHtml(slot.role.en)}</strong>
          <span class="eyebrow">${escapeHtml(slot.headlineFormula.en)}</span>
        </div>
        <p style="font-size:13px;margin:0 0 8px;"><strong>Composition:</strong> ${escapeHtml(slot.compositionGuide?.en || slot.whatItShows.en)}</p>
        <p class="muted" style="font-size:13px;margin:0;"><strong>Why it converts:</strong> ${escapeHtml(slot.whyThisWorks?.en || slot.replicationSteps?.en || 'High-contrast hierarchy engineered for App Store search conversion.')}</p>
      </div>`
    )
    .join('\n');

  const relatedHtml = related
    .slice(0, 6)
    .map(
      (item) => `<a href="/templates/${escapeHtml(item.slug)}" class="card" style="padding:14px;">
        <div style="font-weight:600;font-size:13px;">${escapeHtml(item.tpl.realListing?.trackName || item.tpl.sourceAppName || item.tpl.name)}</div>
        <div class="muted" style="font-size:12px;margin-top:4px;">${escapeHtml(item.tpl.category)}</div>
      </a>`
    )
    .join('\n');

  return renderPageShell({
    title: `${appName} App Store Screenshot Teardown & 5-Slot Blueprint | LaunchCraft`,
    description: `Analyze ${appName} (${developer}) App Store screenshots: 5-slot composition breakdown, headline formula, and 1-click Nano Banana 3 + 84-locale remake in LaunchCraft Studio.`,
    baseUrl,
    canonicalUrl: `${baseUrl}/templates/${slug}`,
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'SoftwareApplication',
      name: appName,
      applicationCategory: tpl.category,
      operatingSystem: 'iOS, Android',
      image: icon,
      url: `${baseUrl}/templates/${slug}`,
    },
    bodyHtml: `
      <section class="section">
        <div class="wrap">
          <div style="display:flex;align-items:center;gap:14px;margin-bottom:16px;">
            ${icon ? `<img src="${escapeHtml(icon)}" alt="${escapeHtml(appName)} icon" width="60" height="60" style="border-radius:14px;border:1px solid var(--lc-dark-border);" />` : ''}
            <div>
              <span class="eyebrow">${escapeHtml(tpl.category)} · Real Store Teardown</span>
              <div class="muted" style="font-size:13px;margin-top:6px;">Publisher: ${escapeHtml(developer)}</div>
            </div>
          </div>
          <h1>${escapeHtml(appName)} — 5-Slot App Store Screenshot Blueprint</h1>
          <p class="muted" style="max-width:720px;">${escapeHtml(tpl.compositionSpec?.en || tpl.layoutNotes)}</p>
          <div style="margin-top:20px;display:flex;flex-wrap:wrap;gap:10px;">
            <a href="/?studio=1&template=${encodeURIComponent(tpl.id)}" class="btn btn-primary">Clone Blueprint with Nano Banana 3</a>
            <a href="/audit" class="btn btn-ghost">Audit Your Own Listing</a>
            <a href="/templates" class="btn btn-ghost">← All 253+ Teardowns</a>
          </div>
        </div>
      </section>
      ${shotsHtml ? `<section class="section"><div class="wrap"><h2>Live Storefront Screenshots</h2><div class="grid-5">${shotsHtml}</div></div></section>` : ''}
      <section class="section section-light">
        <div class="wrap">
          <h2>5-Slot Conversion Breakdown</h2>
          <div class="grid" style="margin-top:16px;">${slotsHtml}</div>
        </div>
      </section>
      <section class="section">
        <div class="wrap">
          <h2>Related Storefront Teardowns</h2>
          <div class="grid grid-3">${relatedHtml}</div>
        </div>
      </section>
    `,
  });
}

export function renderVsAppScreensHtml(baseUrl: string): string {
  const rows: Array<[string, string, string]> = [
    ['Visual Elevation (Raw Screenshot → Commercial Art)', 'Nano Banana 3 full remake, RGBA layer decomposition, PNG hard-mask edit & spatial move', 'Template frame wrapper only — cannot enhance in-app graphics or VFX'],
    ['Real Top-Chart Storefront Blueprints', '253+ real published App Store / Play teardowns with 5-slot funnel guides', 'Generic blank layout templates'],
    ['Deterministic Typography & Device Bezels', 'Hybrid SVG/Canvas overlay + Frameless / iPhone / iPad / Android bezels (0 credit marginal cost)', 'WYSIWYG editor with 2D/3D device frames'],
    ['Multi-Locale & Multi-Size Export', '84+ store locales + iPhone 6.9"/6.5"/iPad 13"/Android one-click ZIP + Fastlane', '80+ locales + responsive multi-size canvas'],
    ['Pre-Flight Rejection Compliance Audit', '46 automated checks (app-ads.txt live probe, Dynamic Island, Privacy Manifest, Play 16KB/AD_ID, HarmonyOS)', 'Basic ASO review only'],
    ['App Preview Video Generation', 'Built-in Gemini Omni 1.2 Flash keyframe-to-video (720p/1080p MP4)', 'Not included'],
    ['Direct Store Upload & AI Agent MCP', 'App Store Connect v1 + Google Play v3 + 13-tool Web MCP (75 free credits)', 'ASC & Play upload + MCP'],
    ['Pricing Flexibility for Indie Devs', '75 free credits + $9 non-expiring 600-credit pack (~40 2K renders, no annual lock-in)', '$8.25/mo annual lock-in ($99/yr) or ~$25/mo monthly'],
  ];

  const rowsHtml = rows
    .map(
      ([feature, lc, app]) =>
        `<tr><td><strong>${escapeHtml(feature)}</strong></td><td>${escapeHtml(lc)}</td><td class="muted">${escapeHtml(app)}</td></tr>`
    )
    .join('\n');

  return renderPageShell({
    title: 'LaunchCraft vs. AppScreens (2026) — AI App Store Screenshot Studio & MCP',
    description:
      'Compare LaunchCraft Studio vs. AppScreens for iOS & Android indie developers: Nano Banana 3 visual remakes, 253+ real top-chart teardowns, 84-locale export, 46-rule compliance audit, and non-expiring $9 credit packs.',
    baseUrl,
    canonicalUrl: `${baseUrl}/vs/appscreens`,
    bodyHtml: `
      <section class="section">
        <div class="wrap">
          <span class="eyebrow">2026 Comparison · LaunchCraft vs. AppScreens</span>
          <h1>Move Beyond Generic Screenshot Frames.</h1>
          <p class="muted" style="max-width:720px;">AppScreens is great for wrapping finished screenshots in device frames if you pay annually. LaunchCraft gives indie developers and AI-native teams everything needed to turn raw screenshots into top-chart storefront visuals, pass App Review on the first try, and ship directly from your IDE.</p>
          <div style="margin-top:20px;display:flex;flex-wrap:wrap;gap:10px;">
            <a href="/?studio=1" class="btn btn-primary">Try LaunchCraft Free (75 Credits)</a>
            <a href="/audit" class="btn btn-ghost">Run Free 46-Rule Compliance Audit</a>
          </div>
        </div>
      </section>
      <section class="section section-light">
        <div class="wrap">
          <h2>Side-by-Side Feature &amp; Pricing Matrix</h2>
          <div class="card" style="overflow-x:auto;padding:0;">
            <table>
              <thead>
                <tr><th>Capability</th><th>LaunchCraft Studio</th><th>AppScreens</th></tr>
              </thead>
              <tbody>${rowsHtml}</tbody>
            </table>
          </div>
        </div>
      </section>
      <section class="section">
        <div class="wrap" style="text-align:center;">
          <h2>Ship Your Next Release Without Annual Lock-In</h2>
          <p class="muted">Start with 75 free credits (a full 5-screen 2K store set), or grab a $9 non-expiring 600-credit pack whenever you launch.</p>
          <div style="margin-top:18px;">
            <a href="/?studio=1" class="btn btn-primary">Open LaunchCraft Studio</a>
          </div>
        </div>
      </section>
    `,
  });
}

export function renderPublicAuditHtml(baseUrl: string): string {
  return renderPageShell({
    title: 'Free 46-Rule App Store & Google Play Pre-Flight Compliance Audit | LaunchCraft',
    description:
      'Catch App Store and Google Play rejections before you submit. Check app-ads.txt root domains, 30-char title/subtitle limits, 100-char keyword hygiene, ATT consistency, and Android 16KB page rules instantly.',
    baseUrl,
    canonicalUrl: `${baseUrl}/audit`,
    bodyHtml: `
      <section class="section">
        <div class="wrap">
          <span class="eyebrow">Free Public Tool · Zero Sign-Up Required</span>
          <h1>46-Rule App Store &amp; Google Play Pre-Flight Audit</h1>
          <p class="muted" style="max-width:700px;">Paste your metadata below to run LaunchCraft's automated rejection checker across Apple App Store, Google Play, and HarmonyOS before submitting your build.</p>
        </div>
      </section>
      <section class="section section-light">
        <div class="wrap">
          <div class="grid grid-2">
            <form id="auditForm" class="card" style="display:flex;flex-direction:column;gap:12px;">
              <h2 style="font-size:18px;margin:0;">Listing Metadata</h2>
              <label style="font-size:12px;">App Title (Apple/Play ≤ 30 chars)
                <input name="title" value="ScrewOut 3D: Wood Puzzle" style="width:100%;margin-top:4px;padding:9px 12px;border-radius:10px;border:1px solid var(--lc-light-border);" />
              </label>
              <label style="font-size:12px;">Apple Subtitle (≤ 30 chars)
                <input name="subtitle" value="Unscrew &amp; Match Brain Teaser" style="width:100%;margin-top:4px;padding:9px 12px;border-radius:10px;border:1px solid var(--lc-light-border);" />
              </label>
              <label style="font-size:12px;">Apple Keywords (≤ 100 chars, no spaces after commas)
                <input name="keywords" value="screw,puzzle,wood,nuts,bolts,brain,relax,3d,sort,logic" style="width:100%;margin-top:4px;padding:9px 12px;border-radius:10px;border:1px solid var(--lc-light-border);" />
              </label>
              <label style="font-size:12px;">Marketing URL (root domain for app-ads.txt)
                <input name="marketingUrl" value="https://example.com" style="width:100%;margin-top:4px;padding:9px 12px;border-radius:10px;border:1px solid var(--lc-light-border);" />
              </label>
              <label style="font-size:12px;">Google Play Short Description (≤ 80 chars)
                <input name="shortDescription" value="Relaxing 3D screw pin puzzle with tactile wooden layers." style="width:100%;margin-top:4px;padding:9px 12px;border-radius:10px;border:1px solid var(--lc-light-border);" />
              </label>
              <button type="submit" class="btn btn-primary" style="background:#111111;color:#FFFFFF;border-color:#111111;margin-top:6px;">Run 46-Rule Audit</button>
            </form>
            <div class="card">
              <h2 style="font-size:18px;margin:0 0 10px;">Audit Result</h2>
              <div id="auditSummary" class="muted" style="font-size:13px;margin-bottom:12px;">Submit the form to see your GO / NO-GO readiness score and exact fix list.</div>
              <pre id="auditOutput" style="background:#0E0E10;color:#F5F5F7;padding:14px;border-radius:12px;font-size:11px;max-height:360px;overflow:auto;margin:0;">Ready.</pre>
            </div>
          </div>
        </div>
      </section>
      <script>
        document.getElementById('auditForm').addEventListener('submit', async function (e) {
          e.preventDefault();
          const fd = new FormData(e.target);
          const summaryEl = document.getElementById('auditSummary');
          const outEl = document.getElementById('auditOutput');
          summaryEl.textContent = 'Running 46-rule pre-flight audit...';
          try {
            const resp = await fetch('/api/public/audit', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(Object.fromEntries(fd.entries()))
            });
            const data = await resp.json();
            summaryEl.textContent = 'Verdict: ' + (data.verdict || 'DONE') + ' · Pass: ' + (data.passCount || 0) + ' · Warn: ' + (data.warnCount || 0) + ' · Fail: ' + (data.failCount || 0);
            outEl.textContent = JSON.stringify(data.issues || data, null, 2);
          } catch (err) {
            summaryEl.textContent = 'Audit failed: ' + err.message;
          }
        });
      </script>
    `,
  });
}

export function renderSitemapXml(
  slugMap: Map<string, StoreTemplate>,
  baseUrl: string
): string {
  const cleanBase = baseUrl.replace(/\/+$/, '');
  const staticUrls = ['/', '/templates', '/audit', '/vs/appscreens'];
  const templateUrls = Array.from(slugMap.keys()).map((slug) => `/templates/${slug}`);
  const allUrls = [...staticUrls, ...templateUrls];
  const items = allUrls
    .map(
      (u) =>
        `  <url>\n    <loc>${escapeHtml(`${cleanBase}${u}`)}</loc>\n    <changefreq>${u.startsWith('/templates/') ? 'weekly' : 'daily'}</changefreq>\n    <priority>${u === '/' ? '1.0' : u.startsWith('/templates/') ? '0.7' : '0.9'}</priority>\n  </url>`
    )
    .join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${items}\n</urlset>\n`;
}

export function renderRobotsTxt(baseUrl: string): string {
  const cleanBase = baseUrl.replace(/\/+$/, '');
  return `User-agent: *\nAllow: /\nDisallow: /api/\n\nSitemap: ${cleanBase}/sitemap.xml\n`;
}

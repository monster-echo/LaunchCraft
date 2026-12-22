import 'dotenv/config';
import { validBox } from './src/utils/regionSelection';
import { prepareMaskedEdit } from './src/utils/regionEdit';
import express from 'express';
import { requireAccount } from './src/utils/accountAuth';
import { createDatabaseClient } from './src/server/db';
import { D1Store, ForbiddenStoreError, type D1BillingRecord } from './src/server/d1Store';
import { createR2Storage } from './src/server/r2Storage';
import { createMailService } from './src/server/mailService';
import {
  createAuthRouter,
  createCsrfCookieGuard,
  getTrustedRequestOrigin,
  resolveAuthSecrets,
  verifySessionJwt,
} from './src/server/auth';
import {
  DSH_MCP_TOOL_DEFS,
  callDshBrainStudioChat,
  signDshUserContext,
  verifyDshUserContext,
  verifySharedSecret,
  type StudioRenderPlan,
} from './src/server/dshBridge';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import { CURATED_TEMPLATES, createDemoFocusCraftProject, createDemoScrewOutProject } from './src/data/presets';
import {
  buildAuditManifestJson,
  buildListingPackageJson,
  isRootDomainHttpsUrl,
  validateListingProject,
} from './src/utils/storeValidator';
import {
  isTrustedStoreImageUrl,
  normalizeItunesListing,
  normalizeStoreRegion,
  parseGooglePlayHtml,
  parseStoreUrlOrId,
  type ItunesLookupItem,
} from './src/utils/storeListingParser';
import {
  buildTemplateFromCatalogEntry,
  type RawCatalogEntry,
} from './src/utils/catalogTemplateBuilder';
import {
  CREDIT_COSTS_CENTS,
  WELCOME_CREDIT_CENTS,
  extractBearerOrHeaderKey,
  formatUsdFromCents,
  getLayerDecomposeCostCredits,
  getPreviewVideoCostCredits,
  getRemakeVisualCostCents,
  getTranslateBatchCostCredits,
  maskMcpKey,
  type McpKeyRecord,
} from './src/utils/mcpKeyStore';
import {
  BILLING_SKUS,
  checkoutAvailable,
  createHostedCheckout,
  getActiveBillingProvider,
  parseCreemWebhook,
  parseDodoWebhook,
  parseLemonSqueezyWebhook,
  screenPromptWithCreemModeration,
  verifyHmacHexSignature,
  verifyStandardWebhookSignature,
  type BillingSkuId,
} from './src/utils/billingProvider';
import {
  publishToAppStoreConnect,
  publishToGooglePlay,
} from './src/utils/storePublisher';
import {
  BRAND_LINKS,
  buildTemplateSlugMap,
  renderPublicAuditHtml,
  renderRobotsTxt,
  renderSitemapXml,
  renderTemplateTeardownHtml,
  renderTemplatesIndexHtml,
  renderVsAppScreensHtml,
} from './src/utils/seoRenderer';
import sharp from 'sharp';
import { StoreImageCache } from './src/utils/imageCacheStore';
import { ElementDetectionCache } from './src/utils/elementDetectionCache';
import {
  clampTranslationBundle,
  resolveLocaleSpec,
} from './src/utils/localizationBatch';
import type {
  BrandIngredientsKit,
  DecomposedLayer,
  DecomposedLayerRole,
  DetectedVisualElement,
  ImageResolutionTier,
  ListingProject,
  LocaleTranslationBundle,
  MoveBoxInstruction,
  NormalizedRegionBox,
  PlatformId,
  RealStoreListingSnapshot,
  StoreRegion,
  StoreTemplate,
  VisualLayerKind,
} from './src/types/storeListing';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3000);
const DATA_DIR = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : __dirname;
const GENERATED_DIR = path.resolve(DATA_DIR, 'generated_assets');
const IMAGE_CACHE_DIR = path.resolve(DATA_DIR, 'image_cache');
const DETECTION_CACHE_DIR = path.resolve(DATA_DIR, 'element_detection_cache');
const GEMINI_TEXT_MODEL = process.env.GEMINI_TEXT_MODEL || 'gemini-helium';
const GEMINI_IMAGE_MODEL = process.env.GEMINI_IMAGE_MODEL || 'gemini-nano-banana-3';
const GEMINI_VIDEO_MODEL = process.env.GEMINI_VIDEO_MODEL || 'gemini-omni-1.2-flash';
const DSH_BRAIN_URL = String(process.env.DSH_BRAIN_URL || '').trim().replace(/\/+$/, '');
const DSH_BRAIN_PROJECT_ID = String(process.env.DSH_BRAIN_PROJECT_ID || 'launchcraft').trim();
const DSH_BRAIN_APP_SECRET = String(process.env.DSH_BRAIN_APP_SECRET || '').trim();
const DSH_MCP_SHARED_SECRET = String(process.env.DSH_MCP_SHARED_SECRET || '').trim();

const secrets = resolveAuthSecrets();
const dbClient = createDatabaseClient();
const d1Store = new D1Store(dbClient, secrets.mcpKeyEncSecret);
const r2Storage = createR2Storage({ generatedDir: GENERATED_DIR, localRootDir: DATA_DIR });
const mailService = createMailService();
const storeImageCache = new StoreImageCache(
  IMAGE_CACHE_DIR,
  undefined,
  r2Storage.isRemote ? { objectStorage: r2Storage.scoped('image_cache') } : {}
);
const elementDetectionCache = new ElementDetectionCache(
  DETECTION_CACHE_DIR,
  500,
  2000,
  r2Storage.isRemote ? { objectStorage: r2Storage.scoped('element_detection_cache') } : {}
);

if (!r2Storage.isRemote) {
  fs.mkdirSync(GENERATED_DIR, { recursive: true });
}

function getAiClient(): GoogleGenAI {
  if (!process.env.GEMINI_API_KEY) {
    throw new Error('GEMINI_API_KEY is not configured in server environment.');
  }
  return new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY,
    httpOptions: {
      apiVersion: 'v1beta',
      timeout: 300_000,
    },
  });
}

// In-memory registry strictly for the two built-in demo packages
const mcpRegistry = new Map<string, ListingProject>();

function safePackageId(raw: string): string | null {
  const cleaned = String(raw || '').trim();
  if (!/^[a-zA-Z0-9_-]{2,80}$/.test(cleaned)) return null;
  return cleaned;
}

function seedMcpRegistry() {
  const demos = [createDemoScrewOutProject('studio'), createDemoFocusCraftProject('studio')];
  for (const proj of demos) {
    if (!mcpRegistry.has(proj.mcpPackageId)) {
      mcpRegistry.set(proj.mcpPackageId, proj);
    }
  }
}
seedMcpRegistry();

function parseGitHubRepoUrl(raw: string): { owner: string; repo: string } | null {
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== 'https:' || parsed.hostname.toLowerCase() !== 'github.com') {
      return null;
    }
    const parts = parsed.pathname.replace(/^\/+|\/+$/g, '').split('/');
    if (parts.length < 2) return null;
    const owner = parts[0];
    const repo = parts[1].replace(/\.git$/i, '');
    if (!/^[A-Za-z0-9_.-]{1,100}$/.test(owner) || !/^[A-Za-z0-9_.-]{1,100}$/.test(repo)) {
      return null;
    }
    return { owner, repo };
  } catch {
    return null;
  }
}

function extractBase64Parts(dataUrl: string): { mimeType: string; data: string } | null {
  const match = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=\s]+)$/.exec(dataUrl.trim());
  if (!match) return null;
  const data = match[2].replace(/\s+/g, '');
  if (data.length > 20_000_000) return null;
  return { mimeType: match[1], data };
}

function buildFastlaneExport(project: ListingProject) {
  return {
    'fastlane/metadata/apple/en-US/name.txt': project.apple.title,
    'fastlane/metadata/apple/en-US/subtitle.txt': project.apple.subtitle,
    'fastlane/metadata/apple/en-US/promotional_text.txt': project.apple.promotionalText,
    'fastlane/metadata/apple/en-US/keywords.txt': project.apple.keywords,
    'fastlane/metadata/apple/en-US/description.txt': project.apple.description,
    'fastlane/metadata/apple/en-US/release_notes.txt': project.apple.whatsNew,
    'fastlane/metadata/apple/en-US/marketing_url.txt': project.contact.marketingUrl,
    'fastlane/metadata/apple/en-US/support_url.txt': project.contact.supportUrl,
    'fastlane/metadata/apple/en-US/privacy_url.txt': project.contact.privacyPolicyUrl,
    'fastlane/metadata/android/en-US/title.txt': project.googlePlay.title,
    'fastlane/metadata/android/en-US/short_description.txt': project.googlePlay.shortDescription,
    'fastlane/metadata/android/en-US/full_description.txt': project.googlePlay.fullDescription,
    'fastlane/metadata/harmonyos/zh-CN/app_name.txt': project.harmonyOs.appName,
    'fastlane/metadata/harmonyos/zh-CN/brief_intro.txt': project.harmonyOs.briefIntro,
    'fastlane/metadata/harmonyos/zh-CN/full_description.txt': project.harmonyOs.fullDescription,
    'public/app-ads.txt': project.contact.appAdsTxtContent,
  };
}

const PLATFORM_SPEC_GUIDE: Record<PlatformId, object> = {
  apple: {
    store: 'Apple App Store (App Store Connect)',
    title_max: 30,
    title_sweet_spot: '≤ 25 Latin / ≤ 15 CJK',
    subtitle_max: 30,
    promotional_text_max: 170,
    keywords_max: 100,
    keywords_rules: 'Comma-separated with NO spaces after comma, no duplicates, no overlap with title/subtitle',
    icon: '1024x1024 24-bit opaque RGB PNG (no alpha, no pre-rounded corners, no badges)',
    required_phone_screenshots: '6.3" Dynamic Island: 1206x2622 or 1179x2556 (1-10 opaque PNG/JPEG)',
    required_ipad_screenshots: '13" iPad: 2064x2752 or 2048x2732 (when iPad supported)',
    app_preview_video: '886x1920 iPhone (NOT 1080x1920), 15-30s, <=30fps, non-black poster_timestamp_sec >= 0.5',
    header_and_search_banners: '5244x2950 (universal 16:9) or 3840x1646 Header + 3840x2560 Search',
    app_ads_txt_field: 'Marketing URL (NOT Support URL)',
    tech_gates: ['UIApplicationSceneManifest + SceneDelegate.mm', 'PrivacyInfo.xcprivacy', 'ATT aligned with App Privacy'],
  },
  google_play: {
    store: 'Google Play Console',
    title_max: 30,
    short_description_max: 80,
    full_description_max: 4000,
    icon: '512x512 PNG + Adaptive Icon foreground within 58%-66% safe zone',
    feature_graphic: '1024x500 opaque PNG/JPEG, 15% outer safe margin, center play button clearance, NO device mockups',
    phone_screenshots: '2-8 opaque PNG/JPEG, 1080x1920 recommended, aspect ratio <= 2.0, NO iPhone Dynamic Island or Home Indicator',
    promo_video: 'YouTube 16:9 URL with ad monetization disabled (ads_disabled: true)',
    app_ads_txt_field: 'Developer Website',
    tech_gates: ['16KB Page Size (NDK 27.2+, NO extractNativeLibs="true")', 'Target API 35+', 'AD_ID aligned with Data Safety'],
  },
  harmonyos: {
    store: 'HarmonyOS AppGallery Connect',
    app_name_max: 30,
    app_name_china_game_rule: 'Pure Chinese name matching software copyright exactly; no English/digits/软件',
    brief_intro_china_max: 17,
    brief_intro_china_recommended: 15,
    full_description_range: '100-8000 chars, must not copy brief_intro',
    icon: '512x512 or 1024x1024 static PNG/WebP, no pre-rounded corners, no red-dot/VIP/New badges',
    phone_screenshots: '3-10 static 1080x1920 screenshots, NO iPhone bezels, NO cross-store words',
    banned_words: ['第一', '最佳', '最极致', '全网最强', '国家级', '顶级', '100%', 'App Store', 'Google Play', 'iOS', 'Android'],
    china_compliance_gates: [
      'HarmonyOS-specific ICP registration (bundleName + signing fingerprint)',
      'Software copyright exact match + valid finish date chain',
      'Equal-weight first-launch privacy dialog + zero SDK init before consent',
    ],
  },
};

// In-memory TTL cache for real App Store & Google Play snapshots (30 min)
const STORE_CACHE_TTL_MS = 30 * 60 * 1000;
const storeListingCache = new Map<string, { data: RealStoreListingSnapshot; expiresAt: number }>();

async function fetchAppStoreBatch(
  appIds: string[],
  country: StoreRegion
): Promise<Map<string, RealStoreListingSnapshot>> {
  const result = new Map<string, RealStoreListingSnapshot>();
  const uniqueIds = Array.from(new Set(appIds.filter((id) => /^\d{6,14}$/.test(id))));
  if (uniqueIds.length === 0) return result;

  const url = `https://itunes.apple.com/lookup?id=${uniqueIds.join(',')}&country=${country}&entity=software`;
  const resp = await fetch(url, {
    headers: { 'User-Agent': 'LaunchCraft-Studio/1.0' },
    signal: AbortSignal.timeout(10_000),
  });
  if (!resp.ok) return result;
  const json = (await resp.json()) as { results?: ItunesLookupItem[] };
  for (const item of json.results || []) {
    if (!item.trackId) continue;
    const normalized = normalizeItunesListing(item, country);
    result.set(normalized.storeId, normalized);
    storeListingCache.set(`app_store:${country}:${normalized.storeId}`, {
      data: normalized,
      expiresAt: Date.now() + STORE_CACHE_TTL_MS,
    });
  }
  return result;
}

async function fetchRealAppStoreListing(
  appId: string,
  country: StoreRegion,
  bypassCache = false
): Promise<RealStoreListingSnapshot | null> {
  const cacheKey = `app_store:${country}:${appId}`;
  if (!bypassCache) {
    const hit = storeListingCache.get(cacheKey);
    if (hit && hit.expiresAt > Date.now()) return hit.data;
  }
  const batch = await fetchAppStoreBatch([appId], country);
  const direct = batch.get(appId);
  if (direct) return direct;

  // Fallback to US storefront when an app is unavailable in CN/JP/GB
  if (country !== 'us') {
    const usBatch = await fetchAppStoreBatch([appId], 'us');
    return usBatch.get(appId) || null;
  }
  return null;
}

async function fetchRealGooglePlayListing(
  packageId: string,
  country: StoreRegion,
  bypassCache = false
): Promise<RealStoreListingSnapshot | null> {
  const cacheKey = `google_play:${country}:${packageId}`;
  if (!bypassCache) {
    const hit = storeListingCache.get(cacheKey);
    if (hit && hit.expiresAt > Date.now()) return hit.data;
  }
  const hl = country === 'cn' ? 'zh_CN' : country === 'jp' ? 'ja' : 'en';
  const url = `https://play.google.com/store/apps/details?id=${encodeURIComponent(packageId)}&hl=${hl}&gl=${country.toUpperCase()}`;
  const resp = await fetch(url, {
    headers: {
      'User-Agent':
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
      'Accept-Language': country === 'cn' ? 'zh-CN,zh;q=0.9,en;q=0.8' : 'en-US,en;q=0.9',
    },
    signal: AbortSignal.timeout(10_000),
  });
  if (!resp.ok) return null;
  const html = await resp.text();
  const parsed = parseGooglePlayHtml(html, packageId, country);
  if (parsed) {
    storeListingCache.set(cacheKey, {
      data: parsed,
      expiresAt: Date.now() + STORE_CACHE_TTL_MS,
    });
  }
  return parsed;
}

async function fetchRemoteTrustedImageAsBase64(
  url: string
): Promise<{ mimeType: string; data: string } | null> {
  if (!isTrustedStoreImageUrl(url)) return null;
  try {
    const resp = await fetch(url, {
      headers: { 'User-Agent': 'LaunchCraft-Studio/1.0' },
      signal: AbortSignal.timeout(8_000),
    });
    if (!resp.ok) return null;
    const ct = (resp.headers.get('content-type') || 'image/jpeg').split(';')[0].trim().toLowerCase();
    const mimeType =
      ct === 'image/png' || ct === 'image/webp' || ct === 'image/jpeg' ? ct : 'image/jpeg';
    const buf = Buffer.from(await resp.arrayBuffer());
    if (buf.byteLength === 0 || buf.byteLength > 6_000_000) return null;
    return { mimeType, data: buf.toString('base64') };
  } catch {
    return null;
  }
}

function buildFallbackTemplateFromRealListing(listing: RealStoreListingSnapshot): StoreTemplate {
  const isGame = /game|puzzle|action|casual|strategy|arcade|游戏|益智/i.test(listing.primaryGenre);
  const track: StoreTemplate['track'] = isGame ? 'game_popout' : 'app_editorial';
  const sector: StoreTemplate['sector'] = isGame
    ? 'game'
    : /productivity|business|developer|utilities|效率|工具/i.test(listing.primaryGenre)
      ? 'productivity'
      : 'consumer';
  const palette = isGame
    ? ['#0B1B4D', '#2563EB', '#F59E0B', '#10B981', '#F8FAFC']
    : ['#F8FAFC', '#0B0F19', '#2563EB', '#64748B', '#FFFFFF'];

  const slotBlueprints: StoreTemplate['slotBlueprints'] = [1, 2, 3, 4, 5].map((n) => {
    const slotNum = n as 1 | 2 | 3 | 4 | 5;
    const roles: Record<number, { en: string; zh: string }> = {
      1: { en: 'Slot 1 · Scroll-Stopper Hook', zh: '第 1 张 · 停滑核心钩子' },
      2: { en: 'Slot 2 · Core Loop / Key Feature', zh: '第 2 张 · 核心玩法 / 主功能' },
      3: { en: 'Slot 3 · Depth & Differentiation', zh: '第 3 张 · 差异化深度卖点' },
      4: { en: 'Slot 4 · Power / Customization', zh: '第 4 张 · 进阶能力 / 个性化' },
      5: { en: 'Slot 5 · Retention & Trust Proof', zh: '第 5 张 · 留存场景与信任收口' },
    };
    const compGuides: Record<number, { en: string; zh: string }> = {
      1: {
        en: 'Top 20% crisp high-contrast headline; lower 78% unobstructed hero moment from the real app without heavy bezels.',
        zh: '顶部 20% 放高反差短标题，下方 78% 直接呈现最具代表性的核心爽点画面（无厚黑手机框）。',
      },
      2: {
        en: 'Straight-on core interface occupying 78%–82% of frame so the primary action reads in 1 second.',
        zh: '居中正视展示核心主流程/主界面占 78%–82%，让用户 1 秒看懂“怎么操作、怎么用”。',
      },
      3: {
        en: '1.3× zoomed focal module or progression showcase distinguishing the product from generic competitors.',
        zh: '局部放大 1.3 倍聚焦差异化亮点或成长深度，在搜索三联图第 3 格建立竞争壁垒。',
      },
      4: {
        en: 'Layered cards or boosted feature highlight showing breadth of modes, templates, or customization.',
        zh: '用错层卡片或功能特写展示进阶模式、强力道具或个性化配置，满足深度用户期待。',
      },
      5: {
        en: 'Clean closing composition highlighting daily habit, sync, offline freedom, or community trust.',
        zh: '舒展简洁的收尾构图，聚焦每日挑战、多端同步、离线可用或隐私可靠，完成转化收口。',
      },
    };
    const whyWorks: Record<number, { en: string; zh: string }> = {
      1: {
        en: 'Search results shrink Slot 1 to ~20% width—leading with instant payoff beats login screens every time.',
        zh: '搜索页首图缩略尺寸很小，直接给核心结果爽点比放登录/引导页更能拉高点击率。',
      },
      2: {
        en: 'Immediately answers "How does it actually work?" right after Slot 1 sparks interest.',
        zh: '承接第 1 张的兴趣，立刻用清晰实机画面回答“具体怎么玩/怎么用”，打消上手顾虑。',
      },
      3: {
        en: 'Closes the visible 3-up search strip by proving depth and long-term value.',
        zh: '作为搜索三联图最后一格，用差异化深度证明“不是一次性工具/小游戏”。',
      },
      4: {
        en: 'Users swiping to Slot 4 are actively evaluating feature richness and polish.',
        zh: '主动滑到第 4 张的用户已有较强下载意愿，展示进阶能力与质感能加速决策。',
      },
      5: {
        en: 'Removes final objections (offline support, sync, daily value) to seal the install.',
        zh: '在最后一张消除“用几天就腻/换设备丢数据/没网用不了”等残余顾虑，促成下载。',
      },
    };
    const repSteps: Record<number, { en: string; zh: string }> = {
      1: {
        en: `Mirror ${listing.trackName} Slot 1: capture your product’s peak moment, keep top 20% clean for a 2–4 word hook.`,
        zh: `对照 ${listing.trackName} 第 1 张：截取你产品最爽的高光瞬间，顶部留 20% 放 4–6 字大钩子。`,
      },
      2: {
        en: `Mirror ${listing.trackName} Slot 2: show 1 clear user action → result flow with zero clutter.`,
        zh: `对照 ${listing.trackName} 第 2 张：只讲 1 个核心操作→结果闭环，删掉杂乱无关按钮。`,
      },
      3: {
        en: `Mirror ${listing.trackName} Slot 3: zoom 1.3× into your standout feature or collection depth.`,
        zh: `对照 ${listing.trackName} 第 3 张：把你最有差异化的功能/图鉴局部放大 1.3 倍特写。`,
      },
      4: {
        en: `Mirror ${listing.trackName} Slot 4: highlight secondary modes, presets, or power-ups cleanly.`,
        zh: `对照 ${listing.trackName} 第 4 张：清爽展示进阶模式、强力道具或个性化选项。`,
      },
      5: {
        en: `Mirror ${listing.trackName} Slot 5: close with widgets, sync, offline play, or daily rewards.`,
        zh: `对照 ${listing.trackName} 第 5 张：用小组件、多端同步、离线畅玩或每日福利做信任收尾。`,
      },
    };
    const framings: Record<number, 'hero_popout' | 'core_ui' | 'zoom_card' | 'depth_proof' | 'panoramic_bridge'> = {
      1: 'hero_popout',
      2: 'core_ui',
      3: 'zoom_card',
      4: 'panoramic_bridge',
      5: 'depth_proof',
    };
    return {
      slot: slotNum,
      role: roles[slotNum],
      whatItShows: {
        en: `Real ${listing.trackName} screenshot #${slotNum} visual reference`,
        zh: `${listing.trackName} 真实上架第 ${slotNum} 张截图参考`,
      },
      compositionGuide: compGuides[slotNum],
      whyThisWorks: whyWorks[slotNum],
      replicationSteps: repSteps[slotNum],
      headlineFormula: {
        en: [`Hook for ${listing.trackName}`, 'Core Action Made Easy', 'Standout Depth', 'Power & Modes', 'Ready Anytime'][slotNum - 1],
        zh: ['一秒看懂 核心爽点', '核心流程 极简上手', '深度亮点 差异领先', '进阶模式 自由定制', '随时随地 安心陪伴'][slotNum - 1],
      },
      framing: framings[slotNum],
    };
  });

  return {
    id: `tpl_real_${listing.source}_${listing.storeId.replace(/[^a-zA-Z0-9]/g, '_').slice(0, 36)}_${listing.country}`,
    name: `${listing.trackName} · 真实上架模板`,
    nameEn: `${listing.trackName} · Live Store Listing`,
    sourceAppName: `${listing.trackName} (${listing.developer})`,
    appleAppId: listing.source === 'app_store' ? listing.storeId : undefined,
    googlePlayPackageId: listing.source === 'google_play' ? listing.storeId : undefined,
    realListing: listing,
    copyStrategy: {
      titleFormula: {
        en: `Real title "${listing.trackName}" pairs brand recognition with clear ${listing.primaryGenre} positioning.`,
        zh: `真实标题「${listing.trackName}」将品牌辨识度与 ${listing.primaryGenre} 品类心智紧密结合。`,
      },
      firstThreeLinesStrategy: {
        en: 'Leads with the #1 user outcome in the first 170 characters before the store "More" fold.',
        zh: '商店详情页折叠前的前三行直接交代核心价值与最大卖点，确保不展开也能看懂为什么下载。',
      },
      whyThisCopyWorks: {
        en: `Real live listing (${listing.rating ? `★ ${listing.rating}` : listing.primaryGenre}) balances scannable short hooks with clear feature proof.`,
        zh: `基于真实线上高分表现（${listing.rating ? `★ ${listing.rating}` : listing.primaryGenre}），用短句钩子配合具体场景说明降低用户决策成本。`,
      },
    },
    storeRank: {
      en: `${listing.source === 'app_store' ? 'App Store' : 'Google Play'} (${listing.country.toUpperCase()}) · ${listing.primaryGenre}${listing.rating ? ` · ★ ${listing.rating}` : ''}`,
      zh: `${listing.source === 'app_store' ? 'App Store' : 'Google Play'} (${listing.country.toUpperCase()}) · ${listing.primaryGenre}${listing.rating ? ` · ★ ${listing.rating}` : ''}`,
    },
    category: listing.primaryGenre,
    sector,
    track,
    palette,
    slotBlueprints,
    typographyStyle: isGame
      ? '高对比粗体展示标题，顶部 20% 安全区 + 强爽感实机画面'
      : '简洁无衬线大标题 + 真实产品核心界面聚焦',
    layoutNotes: `基于 ${listing.trackName}（${listing.developer}）真实上架截图（${listing.screenshots.length} 张）与商店文案构建的逐图拆解复刻模板。`,
    promptRecipe: `Commercial store listing visual inspired by real published ${listing.primaryGenre} app "${listing.trackName}" by ${listing.developer}. Preserve authentic high-craft framing, 75%-82% hero UI coverage, clean top 20% headline headroom, opaque background, zero heavy black phone bezel, zero fake store badges.`,
    previewUrl: listing.screenshots[0] || listing.iconUrl || '',
    isCustom: true,
  };
}

const ASSETS_IMAGES_DIR = path.resolve(__dirname, 'src', 'assets', 'images');

function loadLocalOrDataImage(url: string): { mimeType: string; data: string } | null {
  if (!url) return null;
  if (url.startsWith('data:image/')) {
    return extractBase64Parts(url);
  }
  let resolved: string | null = null;
  if (url.startsWith('/generated/')) {
    const rel = url.slice('/generated/'.length).replace(/^\/+/, '');
    const candidate = path.resolve(GENERATED_DIR, rel);
    if (candidate.startsWith(GENERATED_DIR + path.sep)) resolved = candidate;
  } else if (/^\/demo\/screwout\/(icon|feature_graphic|slot_0[1-5]|slot_01_remake)\.(png|jpg)$/.test(url)) {
    resolved = path.join(__dirname, 'public', url);
  } else if (url.startsWith('/src/assets/images/')) {
    const rel = url.slice('/src/assets/images/'.length).replace(/^\/+/, '');
    const candidate = path.resolve(ASSETS_IMAGES_DIR, rel);
    if (candidate.startsWith(ASSETS_IMAGES_DIR + path.sep)) resolved = candidate;
  }
  if (!resolved || !fs.existsSync(resolved) || !fs.statSync(resolved).isFile()) return null;
  const ext = path.extname(resolved).toLowerCase();
  if (!['.jpg', '.png', '.jpeg', '.webp'].includes(ext)) return null;
  const mimeType = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
  return { mimeType, data: fs.readFileSync(resolved).toString('base64') };
}

async function resolveImageAnySource(url: string): Promise<{ mimeType: string; data: string } | null> {
  if (!url) return null;
  const local = loadLocalOrDataImage(url);
  if (local) return local;
  if (url.startsWith('/generated/') && r2Storage.isRemote) {
    const rawName = url.slice('/generated/'.length).split('?')[0];
    if (
      rawName &&
      !rawName.includes('/') &&
      !rawName.includes('\\') &&
      !rawName.includes('..') &&
      !rawName.includes('\0') &&
      /^[a-zA-Z0-9_-]+\.(png|jpg|jpeg|webp)$/.test(rawName)
    ) {
      try {
        const obj = await r2Storage.getGenerated(rawName);
        if (obj && obj.status === 200 && obj.buffer) {
          const ct = obj.contentType.split(';')[0].trim().toLowerCase();
          return {
            mimeType: ct === 'image/jpeg' || ct === 'image/webp' ? ct : 'image/png',
            data: obj.buffer.toString('base64'),
          };
        }
      } catch {
        // Fall through
      }
    }
  }
  return await fetchRemoteTrustedImageAsBase64(url);
}

type AiInputContent =
  | { type: 'text'; text: string }
  | {
      type: 'image';
      mime_type: string;
      data: string;
      annotations?: Array<{ type: 'image_metadata'; reference_type: 'base_image' | 'mask' }>;
    };

function parseRequestedImageSize(raw?: string): ImageResolutionTier | undefined {
  const norm = String(raw || '').trim().toUpperCase();
  if (norm === '1K' || norm === '2K' || norm === '4K' || norm === '8K') {
    return norm;
  }
  return undefined;
}

function normalizeImageSizeTier(raw?: string): ImageResolutionTier {
  return parseRequestedImageSize(raw) || '1K';
}

async function resolveBrandIngredientsInputs(
  brandIngredients: BrandIngredientsKit | undefined,
  existingImageCount: number
): Promise<{ imageParts: AiInputContent[]; promptBlock: string }> {
  if (!brandIngredients?.enabled) {
    return { imageParts: [], promptBlock: '' };
  }

  const maxExtraImages = Math.max(0, 14 - existingImageCount);
  const candidateUrls: string[] = [];
  if (brandIngredients.appIconUrl) candidateUrls.push(brandIngredients.appIconUrl);
  if (brandIngredients.heroStyleRefUrl) candidateUrls.push(brandIngredients.heroStyleRefUrl);
  if (Array.isArray(brandIngredients.extraRefUrls)) {
    for (const u of brandIngredients.extraRefUrls.slice(0, 3)) {
      if (u) candidateUrls.push(u);
    }
  }

  const uniqueUrls = Array.from(new Set(candidateUrls)).slice(0, maxExtraImages);
  const resolved = await Promise.all(uniqueUrls.map((u) => resolveImageAnySource(u)));
  const imageParts: AiInputContent[] = [];
  for (const img of resolved) {
    if (img) {
      imageParts.push({
        type: 'image',
        mime_type: img.mimeType,
        data: img.data,
      });
    }
  }

  const paletteList = Array.isArray(brandIngredients.brandPalette)
    ? brandIngredients.brandPalette.filter(Boolean).slice(0, 5)
    : [];
  const lines: string[] = ['BRAND INGREDIENTS KIT (STRICT VISUAL COHESION):'];
  if (paletteList.length > 0) {
    lines.push(`- Locked Brand Palette (use consistently across backdrop, accents & lighting): ${paletteList.join(', ')}`);
  }
  if (brandIngredients.styleDirective?.trim()) {
    lines.push(`- Brand Style Directive: ${brandIngredients.styleDirective.trim()}`);
  }
  if (imageParts.length > 0) {
    lines.push(
      `- Attached ${imageParts.length} brand reference image(s) (App Icon / Hero Style / Brand Props): preserve cohesive color harmony, material finish, lighting, and brand identity across every slot & reframe without pasting raw unedited frames.`
    );
  }

  return {
    imageParts,
    promptBlock: `\n${lines.join('\n')}`,
  };
}

function inferLayerRoleFromText(
  text: string,
  index: number,
  mode: 'layers' | 'cutout'
): DecomposedLayerRole {
  if (mode === 'cutout') return 'subject';
  if (index === 0) return 'background';
  const lower = text.toLowerCase();
  if (/text|headline|title|typography|font|caption|subtitle|copy/.test(lower)) {
    return 'typography';
  }
  if (/banner|ribbon|badge|ui|card|button|hud|interface|screen|panel|overlay/.test(lower)) {
    return 'ui';
  }
  if (/vfx|spark|glow|particle|effect|trail|prop|flare|burst/.test(lower)) {
    return 'vfx';
  }
  if (/subject|character|hero|foreground|object|mascot|device/.test(lower)) {
    return 'subject';
  }
  if (index === 1) return 'subject';
  if (index === 2) return 'vfx';
  if (index === 3) return 'ui';
  if (index === 4) return 'typography';
  return 'other';
}

const INTERNAL_MCP_SECRET = crypto.randomBytes(24).toString('hex');

async function resolveMcpPackage(packageId: string): Promise<ListingProject | null> {
  const pkgId = safePackageId(packageId);
  if (!pkgId) return null;
  const inMem = mcpRegistry.get(pkgId);
  if (inMem) return inMem;
  return d1Store.getPublishedMcpProject(pkgId);
}

async function resolveRestBillingRecord(
  req: express.Request,
  ownerId?: string,
  res?: express.Response
): Promise<D1BillingRecord | null> {
  if (res?.locals?.internalMcp) {
    return null;
  }
  if (res?.locals?.apiKeyRecord) {
    return res.locals.apiKeyRecord as D1BillingRecord;
  }
  const headerKey = String(req.get('x-launchcraft-key') || req.get('x-api-key') || '').trim();
  const queryKey = typeof req.query.apiKey === 'string' ? req.query.apiKey.trim() : '';
  const bearerToken = req.get('authorization')?.match(/^Bearer\s+(\S+)$/i)?.[1] || '';
  const rawKey =
    headerKey ||
    queryKey ||
    (bearerToken.startsWith('lc_live_') ? bearerToken : '');
  if (rawKey) {
    const found = await d1Store.verifyAndTouchMcpKey(rawKey);
    if (found) return found;
  }
  const verifiedAccount = res?.locals?.account as
    | { uid?: string; email?: string; name?: string }
    | undefined;
  const safeOwner = safePackageId(String(verifiedAccount?.uid || ownerId || ''));
  if (safeOwner) {
    return d1Store.getBillingRecordForAccount(
      safeOwner,
      String(verifiedAccount?.email || req.body?.ownerEmail || '').slice(0, 200),
      String(verifiedAccount?.name || req.body?.ownerName || '').slice(0, 120)
    );
  }
  return null;
}

function insufficientCreditsPayload(action: string, requiredCents: number, balanceCents: number) {
  return {
    error: `Insufficient credits for ${action}: requires ${requiredCents} credits, remaining balance ${balanceCents} credits.`,
    requiredCents,
    requiredCredits: requiredCents,
    balanceCents,
    balanceCredits: balanceCents,
  };
}

class SlidingWindowUserLimiter {
  private readonly buckets = new Map<string, number[]>();

  consume(key: string, maxRequests: number, windowMs: number): { allowed: boolean; retryAfterSeconds: number } {
    const now = Date.now();
    const cutoff = now - windowMs;
    const prev = this.buckets.get(key) || [];
    const recent = prev.filter((ts) => ts > cutoff);
    if (recent.length >= maxRequests) {
      this.buckets.set(key, recent);
      const retryAfterSeconds = Math.max(1, Math.ceil((recent[0] + windowMs - now) / 1000));
      return { allowed: false, retryAfterSeconds };
    }
    recent.push(now);
    this.buckets.set(key, recent);
    if (this.buckets.size > 4000) {
      for (const [k, stamps] of this.buckets.entries()) {
        if (stamps.length === 0 || stamps[stamps.length - 1] <= cutoff) {
          this.buckets.delete(k);
        }
      }
    }
    return { allowed: true, retryAfterSeconds: 0 };
  }
}

const freeAiRateLimiter = new SlidingWindowUserLimiter();

function checkFreeAiRateLimitOr429(
  req: express.Request,
  res: express.Response,
  bucket: string,
  maxPerHour: number
): boolean {
  if (res.locals?.internalMcp) return true;
  const acct = res.locals?.account as { uid?: string } | undefined;
  const apiRec = res.locals?.apiKeyRecord as D1BillingRecord | undefined;
  const userKey = acct?.uid || apiRec?.userId || req.ip || 'anon';
  const result = freeAiRateLimiter.consume(`${bucket}:${userKey}`, maxPerHour, 60 * 60 * 1000);
  if (!result.allowed) {
    res.setHeader('Retry-After', String(result.retryAfterSeconds));
    res.status(429).json({
      error: `Rate limit reached for ${bucket}. Please retry in ${result.retryAfterSeconds}s.`,
      retryAfterSeconds: result.retryAfterSeconds,
    });
    return false;
  }
  return true;
}

/**
 * Creem requires every generation to be screened, including ones without user text (uploads, fixed templates).
 * Screen only the user-controlled text when present; otherwise the descriptive prompt that drives the tool.
 */
function mcpToolModerationPrompt(toolName: string, args: Record<string, unknown>, fallbackName: string): string {
  const userText = [args.prompt, args.headline, args.subline, args.notes]
    .filter((value): value is string => typeof value === 'string')
    .map((value) => value.trim())
    .filter(Boolean)
    .join('\n');
  if (userText) return userText;
  return `${toolName.replace(/_/g, ' ')} for ${String(args.appName || fallbackName || 'app').trim()}`;
}

interface CreditReservation {
  ok: true;
  reserved: boolean;
  balanceCents?: number;
  refund: () => Promise<void>;
}

async function reserveRestCreditsOr402(
  res: express.Response,
  billingRecord: D1BillingRecord | null,
  costCents: number,
  action: string,
  moderationId?: string
): Promise<CreditReservation | { ok: false }> {
  if (res.locals?.internalMcp || costCents <= 0) {
    return {
      ok: true,
      reserved: false,
      balanceCents: billingRecord?.balanceCents,
      refund: async () => {},
    };
  }
  if (!billingRecord) {
    res.status(401).json({
      error: `Sign in to use AI editing (includes ${WELCOME_CREDIT_CENTS} free credits).`,
    });
    return { ok: false };
  }
  const charged = await d1Store.chargeCredits({
    userId: billingRecord.userId,
    mcpKeyId: billingRecord.mcpKeyId,
    action,
    costCents,
    moderationId,
  });
  if (!charged.ok) {
    res.status(402).json(insufficientCreditsPayload(action, costCents, charged.balanceCents));
    return { ok: false };
  }
  let refunded = false;
  return {
    ok: true,
    reserved: true,
    balanceCents: charged.balanceCents,
    refund: async () => {
      if (refunded) return;
      refunded = true;
      await d1Store
        .refundCredits({
          userId: billingRecord.userId,
          mcpKeyId: billingRecord.mcpKeyId,
          action,
          refundCents: costCents,
          providerTxnId: charged.providerTxnId,
        })
        .catch(() => {});
    },
  };
}

function buildReservedMeteringFields(
  billingRecord: D1BillingRecord | null,
  action: string,
  costCents: number,
  reservation: CreditReservation,
  resolution?: ImageResolutionTier
) {
  const metering = {
    action,
    costCents,
    costCredits: costCents,
    costUsd: formatUsdFromCents(costCents),
    ...(resolution ? { resolution } : {}),
  };
  if (!billingRecord) {
    return { metering };
  }
  const balanceCents = reservation.balanceCents ?? billingRecord.balanceCents;
  return {
    metering,
    credits: {
      costCents,
      costCredits: costCents,
      costUsd: formatUsdFromCents(costCents),
      balanceCents,
      balanceCredits: balanceCents,
      balanceUsd: formatUsdFromCents(balanceCents),
      ...(resolution ? { resolution } : {}),
    },
  };
}

// Load pre-synced 240+ real published top-chart app templates on boot (zero client bundle bloat)
const CATALOG_SNAPSHOT_FILE = path.resolve(__dirname, 'src', 'data', 'liveCatalogSnapshots.json');
let LIVE_CATALOG_TEMPLATES: StoreTemplate[] = [];
try {
  if (fs.existsSync(CATALOG_SNAPSHOT_FILE)) {
    const rawEntries = JSON.parse(
      fs.readFileSync(CATALOG_SNAPSHOT_FILE, 'utf-8')
    ) as RawCatalogEntry[];
    if (Array.isArray(rawEntries)) {
      LIVE_CATALOG_TEMPLATES = rawEntries.map(buildTemplateFromCatalogEntry);
    }
  }
} catch {
  LIVE_CATALOG_TEMPLATES = [];
}

async function startServer() {
  const app = express();
  const extraTrustedProxies = String(process.env.TRUSTED_PROXY_IPS || '')
    .split(',')
    .map((ip) => ip.trim())
    .filter(Boolean);
  app.set('trust proxy', [
    'loopback',
    'linklocal',
    'uniquelocal',
    '115.159.71.107',
    '34.146.7.36',
    ...extraTrustedProxies,
  ]);
  app.use(
    express.json({
      limit: '50mb',
      verify: (req, _res, buf) => {
        (req as express.Request & { rawBody?: Buffer }).rawBody = buf;
      },
    })
  );

  app.use(createCsrfCookieGuard());

  const account = requireAccount((token) => verifySessionJwt(token, secrets.authJwtSecret));
  app.use('/api/auth', createAuthRouter({ store: d1Store, mailService, secrets }));
  app.use(
    [
      '/api/mcp/keys',
      '/api/billing/checkout',
      '/api/mcp/publish',
      '/api/projects',
      '/api/templates',
      '/api/github/analyze',
    ],
    account
  );
  app.use('/api/ai', async (req, res, next) => {
    const internalToken = req.get('x-internal-mcp-token');
    if (
      internalToken &&
      internalToken.length === INTERNAL_MCP_SECRET.length &&
      crypto.timingSafeEqual(Buffer.from(internalToken), Buffer.from(INTERNAL_MCP_SECRET))
    ) {
      res.locals.internalMcp = true;
      return next();
    }
    const headerKey = String(req.get('x-launchcraft-key') || req.get('x-api-key') || '').trim();
    const bearerToken = req.get('authorization')?.match(/^Bearer\s+(\S+)$/i)?.[1] || '';
    const rawApiKey = headerKey || (bearerToken.startsWith('lc_live_') ? bearerToken : '');
    if (rawApiKey) {
      const verified = await d1Store.verifyAndTouchMcpKey(rawApiKey);
      if (verified) {
        res.locals.apiKeyRecord = verified;
        return next();
      }
      return res.status(401).json({ error: 'Invalid API key.' });
    }
    return account(req, res, next);
  });

  app.use('/api/billing/webhook', (_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  // 0. Health check
  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'launchcraft-studio',
      dbMode: dbClient.mode,
      r2Mode: r2Storage.mode,
      mailProvider: mailService.provider,
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
      dshBrainConfigured: Boolean(DSH_BRAIN_URL && DSH_BRAIN_APP_SECRET),
      dshMcpConfigured: Boolean(DSH_MCP_SHARED_SECRET),
      billingProvider: getActiveBillingProvider(),
      models: {
        chatDirector:
          DSH_BRAIN_URL && DSH_BRAIN_APP_SECRET
            ? `dsh-brain/${DSH_BRAIN_PROJECT_ID}`
            : 'unconfigured',
        text: GEMINI_TEXT_MODEL,
        image: GEMINI_IMAGE_MODEL,
        video: GEMINI_VIDEO_MODEL,
      },
    });
  });

  // 0.1 Cloud Workspace Projects & Custom Templates CRUD (D1-backed)
  app.get('/api/projects', async (_req, res) => {
    try {
      const projects = await d1Store.listProjectsByOwner(res.locals.account.uid);
      res.json({ projects });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load projects.' });
    }
  });

  app.put('/api/projects/:id', async (req, res) => {
    try {
      const project = req.body?.project || req.body;
      if (!project || typeof project.name !== 'string' || !project.apple || !project.googlePlay) {
        return res.status(400).json({ error: 'Invalid listing project payload.' });
      }
      const saved = await d1Store.upsertProject(
        { ...project, id: req.params.id },
        res.locals.account.uid
      );
      return res.json({ ok: true, id: saved.id, mcpPackageId: saved.mcpPackageId, updatedAtIso: saved.updatedAtIso });
    } catch (err) {
      if (err instanceof ForbiddenStoreError) {
        return res.status(403).json({ error: err.message });
      }
      return res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to save project.' });
    }
  });

  app.delete('/api/projects/:id', async (req, res) => {
    try {
      const deleted = await d1Store.deleteProject(req.params.id, res.locals.account.uid);
      return res.json({ ok: true, deleted });
    } catch (err) {
      return res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to delete project.' });
    }
  });

  app.get('/api/templates', async (_req, res) => {
    try {
      const templates = await d1Store.listTemplatesByOwner(res.locals.account.uid);
      res.json({ templates });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load templates.' });
    }
  });

  app.put('/api/templates/:id', async (req, res) => {
    try {
      const tpl = req.body?.template || req.body;
      if (!tpl || typeof tpl.name !== 'string' || !tpl.track) {
        return res.status(400).json({ error: 'Invalid custom template payload.' });
      }
      const saved = await d1Store.upsertTemplate(
        { ...tpl, id: req.params.id },
        res.locals.account.uid
      );
      return res.json({ ok: true, id: saved.id });
    } catch (err) {
      if (err instanceof ForbiddenStoreError) {
        return res.status(403).json({ error: err.message });
      }
      return res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to save template.' });
    }
  });

  app.delete('/api/templates/:id', async (req, res) => {
    try {
      const deleted = await d1Store.deleteTemplate(req.params.id, res.locals.account.uid);
      return res.json({ ok: true, deleted });
    } catch (err) {
      return res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to delete template.' });
    }
  });

  // 0a. Trusted App Store / Google Play Image Disk Cache Proxy (WebP resize + 30d immutable CDN headers)
  app.get('/api/media/cache', async (req, res) => {
    const rawUrl = String(req.query.url || '').trim();
    const width = req.query.w ? Number(req.query.w) : undefined;
    if (!rawUrl || !isTrustedStoreImageUrl(rawUrl)) {
      res.status(400).json({ error: 'Only trusted Apple App Store and Google Play CDN URLs are allowed.' });
      return;
    }
    try {
      const cached = await storeImageCache.getOrFetch(rawUrl, width);
      if (req.get('if-none-match') === cached.etag) {
        res.status(304).end();
        return;
      }
      res.setHeader('Content-Type', cached.contentType);
      res.setHeader('Cache-Control', 'public, max-age=2592000, immutable');
      res.setHeader('ETag', cached.etag);
      res.setHeader('X-LaunchCraft-Cache', cached.cacheStatus);
      res.send(cached.buffer);
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Failed to fetch cached store image.',
      });
    }
  });

  // 0b. Universal Billing (Creem / Lemon Squeezy — Non-Expiring Credit Packs & Subscriptions)
  app.get('/api/billing/skus', (_req, res) => {
    res.json({
      provider: getActiveBillingProvider(),
      configured: Boolean(getActiveBillingProvider()),
      skus: Object.values(BILLING_SKUS).map(sku => ({ ...sku, available: checkoutAvailable(sku.id) })),
    });
  });

  app.post('/api/billing/checkout', async (req, res) => {
    try {
      const skuId = String(req.body?.skuId || '').trim() as BillingSkuId;
      if (!Object.hasOwn(BILLING_SKUS, skuId)) return res.status(400).json({ error: 'Unknown product.' });
      if (!checkoutAvailable(skuId)) return res.status(503).json({ error: 'Checkout unavailable for this product.' });
      const ownerId = String(req.body?.ownerId || '').trim();
      const ownerEmail = String(req.body?.ownerEmail || '').trim() || undefined;
      if (!ownerId) {
        return res.status(400).json({ error: 'Sign in first so paid credits can be linked to your account.' });
      }
      const base = getTrustedRequestOrigin(req);
      const successUrl = `${base}/?billing=success&sku=${encodeURIComponent(skuId)}#pricing`;
      // Provision the Creem `generation` wallet first so the purchase credits land in this user's wallet.
      const providerCustomerId = await d1Store.ensureCreemWalletForOwner(ownerId, ownerEmail);
      const result = await createHostedCheckout({
        skuId,
        ownerId,
        ownerEmail,
        successUrl,
        providerCustomerId,
      });
      return res.json(result);
    } catch (error) {
      return res.status(500).json({
        error: error instanceof Error ? error.message : 'Checkout creation failed.',
      });
    }
  });

  app.post('/api/billing/webhook/creem', async (req, res) => {
    const secret = process.env.CREEM_WEBHOOK_SECRET?.trim() || '';
    const rawBody = (req as express.Request & { rawBody?: Buffer }).rawBody || JSON.stringify(req.body || {});
    if (!secret || !verifyHmacHexSignature(rawBody, req.get('creem-signature'), secret)) {
      return res.status(401).json({ error: 'Invalid Creem webhook signature.' });
    }
    const payload = (req.body || {}) as Record<string, unknown>;
    const rawEventType = String(payload.eventType || payload.type || '');
    const parsed = parseCreemWebhook(payload);
    if (!parsed) {
      // `credits.granted` carries no checkout metadata; re-sync the wallet mirror by customer email when possible.
      const customerEmail = String(
        ((payload.object as { customer?: { email?: string } } | undefined)?.customer?.email) || ''
      );
      const customer =
        rawEventType === 'credits.granted' && customerEmail ? await d1Store.getUserByEmail(customerEmail) : null;
      if (customer) await d1Store.refreshCreemWalletMirror(customer);
      return res.status(200).json({ received: true, ignored: customer ? 'resynced_by_email' : 'missing_owner_id' });
    }
    // Creem credits the wallet itself on payment; topUpCredits only re-syncs the local mirror for provider=creem.
    if (!parsed.paid && rawEventType !== 'credits.granted') {
      return res.status(200).json({ received: true, ignored: parsed.eventType });
    }
    const credited = await d1Store.topUpCredits({
      ownerId: parsed.ownerId,
      ownerEmail: parsed.ownerEmail,
      addCents: parsed.creditGrantCents,
      provider: parsed.provider,
      skuId: parsed.skuId,
      reason: `creem:${parsed.skuId}`,
      idempotencyKey: parsed.eventId,
    });
    return res.json({
      received: true,
      duplicate: credited.duplicate,
      balanceUsd: formatUsdFromCents(credited.balanceCents),
    });
  });

  app.post('/api/billing/webhook/dodo', async (req, res) => {
    const secret = process.env.DODO_PAYMENTS_WEBHOOK_SECRET?.trim() || '';
    const rawBody = (req as express.Request & { rawBody?: Buffer }).rawBody || JSON.stringify(req.body || {});
    const webhookId = req.get('webhook-id');
    if (
      !secret ||
      !verifyStandardWebhookSignature({
        rawBody,
        webhookId,
        webhookTimestamp: req.get('webhook-timestamp'),
        webhookSignature: req.get('webhook-signature'),
        secret,
      })
    ) {
      return res.status(401).json({ error: 'Invalid Dodo Payments webhook signature.' });
    }
    const parsed = parseDodoWebhook((req.body || {}) as Record<string, unknown>, webhookId);
    if (!parsed) return res.status(200).json({ received: true, ignored: 'missing_owner_id' });
    if (!parsed.paid) return res.status(200).json({ received: true, ignored: parsed.eventType });
    const credited = await d1Store.topUpCredits({
      ownerId: parsed.ownerId,
      ownerEmail: parsed.ownerEmail,
      addCents: parsed.creditGrantCents,
      provider: parsed.provider,
      skuId: parsed.skuId,
      reason: `dodo:${parsed.skuId}`,
      idempotencyKey: parsed.eventId,
    });
    return res.json({
      received: true,
      duplicate: credited.duplicate,
      balanceUsd: formatUsdFromCents(credited.balanceCents),
    });
  });

  app.post('/api/billing/webhook/lemonsqueezy', async (req, res) => {
    const secret = process.env.LEMONSQUEEZY_WEBHOOK_SECRET?.trim() || '';
    const rawBody = (req as express.Request & { rawBody?: Buffer }).rawBody || JSON.stringify(req.body || {});
    if (!secret || !verifyHmacHexSignature(rawBody, req.get('x-signature'), secret)) {
      return res.status(401).json({ error: 'Invalid Lemon Squeezy webhook signature.' });
    }
    const parsed = parseLemonSqueezyWebhook((req.body || {}) as Record<string, unknown>);
    if (!parsed) return res.status(200).json({ received: true, ignored: 'missing_owner_id' });
    if (!parsed.paid) return res.status(200).json({ received: true, ignored: parsed.eventType });
    const credited = await d1Store.topUpCredits({
      ownerId: parsed.ownerId,
      ownerEmail: parsed.ownerEmail,
      addCents: parsed.creditGrantCents,
      provider: parsed.provider,
      skuId: parsed.skuId,
      reason: `lemonsqueezy:${parsed.skuId}`,
      idempotencyKey: parsed.eventId,
    });
    return res.json({
      received: true,
      duplicate: credited.duplicate,
      balanceUsd: formatUsdFromCents(credited.balanceCents),
    });
  });

  // 0c. Direct Store Upload (App Store Connect API v1 & Google Play Android Publisher v3)
  app.post('/api/store/publish', async (req, res) => {
    try {
      const store = req.body?.store === 'google_play' ? 'google_play' : 'apple';
      const project = req.body?.project as ListingProject | undefined;
      if (!project?.apple || !project?.googlePlay) {
        return res.status(400).json({ error: 'Missing listing project payload.' });
      }
      const dryRun = req.body?.dryRun !== false;
      const result =
        store === 'google_play'
          ? await publishToGooglePlay({
              project,
              credentials: req.body?.credentials,
              dryRun,
            })
          : await publishToAppStoreConnect({
              project,
              credentials: req.body?.credentials,
              dryRun,
            });
      return res.json(result);
    } catch (error) {
      return res.status(500).json({
        error: error instanceof Error ? error.message : 'Direct store upload failed.',
      });
    }
  });

  // 0d. Gemini Omni 1.2 Flash App Preview Video Generator
  async function runOmniAppPreviewVideo(input: {
    firstFrameUrl: string;
    lastFrameUrl?: string;
    prompt: string;
    aspectRatio?: '9:16' | '16:9';
    resolution?: '720p' | '1080p';
    durationSec?: number;
  }) {
    const ai = getAiClient();
    const aspectRatio = input.aspectRatio === '16:9' ? '16:9' : '9:16';
    const resolution = input.resolution === '720p' ? '720p' : '1080p';
    const duration = Math.min(10, Math.max(3, Math.round(Number(input.durationSec || 6))));

    const firstImg = await resolveImageAnySource(input.firstFrameUrl);
    if (!firstImg) {
      throw new Error('Could not load first-frame screenshot for App Preview video.');
    }
    const lastImg = input.lastFrameUrl ? await resolveImageAnySource(input.lastFrameUrl) : null;

    if (input.lastFrameUrl && !lastImg) throw new Error('Could not load the last frame.');
    const inputParts: AiInputContent[] = [
      { type: 'image', data: firstImg.data, mime_type: firstImg.mimeType },
    ];
    if (lastImg) {
      inputParts.push({ type: 'image', data: lastImg.data, mime_type: lastImg.mimeType });
    }
    inputParts.push({
      type: 'text',
      text: [
        'Use the first image as the opening frame.',
        lastImg ? 'Use the second image as the final frame.' : '',
        input.prompt.trim() || 'Animate the product with restrained motion and synchronized sound effects. Preserve the UI and typography.',
      ].filter(Boolean).join(' '),
    });

    const interaction = await ai.interactions.create({
      model: GEMINI_VIDEO_MODEL,
      input: inputParts,
      response_format: {
        type: 'video',
        aspect_ratio: aspectRatio,
        resolution,
        duration: duration + 's',
        delivery: 'inline',
      },
      store: false,
    });
    const videoBuffer = interaction.output_video?.data
      ? Buffer.from(interaction.output_video.data, 'base64')
      : null;

    if (!videoBuffer || videoBuffer.length === 0) {
      throw new Error('Omni 1.2 Flash completed without returning a video binary.');
    }

    const filename = `omni_preview_${Date.now()}_${crypto.randomBytes(16).toString('hex')}.mp4`;
    await r2Storage.putGenerated(filename, videoBuffer, 'video/mp4');

    return {
      ok: true,
      videoUrl: `/generated/${filename}`,
      model: GEMINI_VIDEO_MODEL,
      aspectRatio,
      resolution,
      durationSec: duration,
      bytes: videoBuffer.length,
      applePreviewSpec:
        aspectRatio === '9:16'
          ? 'Apple App Preview portrait (transcode to 886x1920 H.264 30fps via ffmpeg for App Store Connect)'
          : 'Google Play / Landscape App Preview (1920x1080 H.264)',
    };
  }

  app.post('/api/ai/generate-preview-video', async (req, res) => {
    let reservation: CreditReservation | null = null;
    try {
      const firstFrameUrl = String(req.body?.firstFrameUrl || '').trim();
      if (!firstFrameUrl) {
        return res.status(400).json({ error: 'firstFrameUrl is required.' });
      }
      const resolution = req.body?.resolution === '720p' ? '720p' : '1080p';
      const durationSec = Math.min(10, Math.max(3, Math.round(Number(req.body?.durationSec || 6))));
      const costCents = getPreviewVideoCostCredits(resolution, durationSec);
      const ownerId = String(req.body?.ownerId || '').trim();
      const ownerRecord = await resolveRestBillingRecord(req, ownerId, res);
      const videoModeration = await screenPromptWithCreemModeration({
        prompt: `App Preview video generation (${resolution}, ${durationSec}s): ${String(req.body?.prompt || req.body?.appName || 'App Store preview video')}`,
        externalId: `video_${ownerId || 'anon'}_${Date.now()}`,
      });
      if (!videoModeration.allowed) {
        return res.status(403).json({
          error: videoModeration.reason || 'Content blocked by Creem Moderation API.',
          moderationId: videoModeration.moderationId,
        });
      }
      const reserved = await reserveRestCreditsOr402(
        res,
        ownerRecord,
        costCents,
        `generate_preview_video_${resolution}_${durationSec}s`,
        videoModeration.moderationId
      );
      if (!reserved.ok) {
        return;
      }
      reservation = reserved;

      const result = await runOmniAppPreviewVideo({
        firstFrameUrl,
        lastFrameUrl: req.body?.lastFrameUrl ? String(req.body.lastFrameUrl) : undefined,
        prompt: String(req.body?.prompt || ''),
        aspectRatio: req.body?.aspectRatio === '16:9' ? '16:9' : '9:16',
        resolution,
        durationSec,
      });

      const nextBalanceCents = reservation.balanceCents ?? ownerRecord?.balanceCents;
      return res.json({
        ...result,
        credits: ownerRecord
          ? {
              chargedCredits: costCents,
              balanceCredits: nextBalanceCents ?? ownerRecord.balanceCents,
              balanceCents: nextBalanceCents ?? ownerRecord.balanceCents,
              chargedUsd: formatUsdFromCents(costCents),
              balanceUsd: formatUsdFromCents(nextBalanceCents ?? ownerRecord.balanceCents),
            }
          : undefined,
      });
    } catch (error) {
      if (reservation) await reservation.refund();
      return res.status(500).json({
        error: error instanceof Error ? error.message : 'App Preview video generation failed.',
      });
    }
  });

  // 0a. Full 240+ Real Published Top-Chart Template Catalog (served from server so client bundle stays slim)
  app.get('/api/store/catalog', (req, res) => {
    const sector = String(req.query.sector || 'all').trim().toLowerCase();
    const q = String(req.query.q || '').trim().toLowerCase();
    let list = LIVE_CATALOG_TEMPLATES;
    if (sector !== 'all') {
      list = list.filter((t) => t.sector === sector);
    }
    if (q) {
      list = list.filter(
        (t) =>
          t.name.toLowerCase().includes(q) ||
          t.sourceAppName.toLowerCase().includes(q) ||
          t.category.toLowerCase().includes(q)
      );
    }
    res.json({
      total: LIVE_CATALOG_TEMPLATES.length,
      filtered: list.length,
      templates: list,
    });
  });

  // 0b. Real Published Store Listings: Hydrate Curated Templates (App Store US/CN/JP/GB)
  app.get('/api/store/curated', async (req, res) => {
    try {
      const country = normalizeStoreRegion(String(req.query.country || 'us'));
      const refresh = req.query.refresh === '1' || req.query.refresh === 'true';
      const ids = CURATED_TEMPLATES.map((t) => t.appleAppId).filter(
        (id): id is string => Boolean(id)
      );

      const listingsByTemplateId: Record<string, RealStoreListingSnapshot> = {};
      const missingIds: string[] = [];

      if (!refresh) {
        for (const tpl of CURATED_TEMPLATES) {
          if (!tpl.appleAppId) continue;
          const hit = storeListingCache.get(`app_store:${country}:${tpl.appleAppId}`);
          if (hit && hit.expiresAt > Date.now()) {
            listingsByTemplateId[tpl.id] = hit.data;
          } else {
            missingIds.push(tpl.appleAppId);
          }
        }
      } else {
        missingIds.push(...ids);
      }

      if (missingIds.length > 0) {
        const fetched = await fetchAppStoreBatch(missingIds, country);
        const stillMissing: string[] = [];
        for (const tpl of CURATED_TEMPLATES) {
          if (!tpl.appleAppId || listingsByTemplateId[tpl.id]) continue;
          const snap = fetched.get(tpl.appleAppId);
          if (snap) {
            listingsByTemplateId[tpl.id] = snap;
          } else {
            stillMissing.push(tpl.appleAppId);
          }
        }
        // Fallback to US store for apps unavailable in the requested region (e.g. ChatGPT in CN)
        if (stillMissing.length > 0 && country !== 'us') {
          const usFallback = await fetchAppStoreBatch(stillMissing, 'us');
          for (const tpl of CURATED_TEMPLATES) {
            if (!tpl.appleAppId || listingsByTemplateId[tpl.id]) continue;
            const snap = usFallback.get(tpl.appleAppId);
            if (snap) {
              listingsByTemplateId[tpl.id] = snap;
            }
          }
        }
      }

      res.json({
        country,
        count: Object.keys(listingsByTemplateId).length,
        listings: listingsByTemplateId,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to hydrate curated store listings';
      res.status(500).json({ error: message });
    }
  });

  // 0c. Search Real Published Apps on App Store (US / CN / JP / GB)
  app.get('/api/store/search', async (req, res) => {
    try {
      const term = String(req.query.term || '').trim();
      const country = normalizeStoreRegion(String(req.query.country || 'us'));
      const limit = Math.min(12, Math.max(1, Number(req.query.limit || 8)));
      if (!term) {
        res.status(400).json({ error: '请提供要搜索的应用名称或关键词' });
        return;
      }

      const url = `https://itunes.apple.com/search?term=${encodeURIComponent(term)}&country=${country}&entity=software&limit=${limit}`;
      const resp = await fetch(url, {
        headers: { 'User-Agent': 'LaunchCraft-Studio/1.0' },
        signal: AbortSignal.timeout(10_000),
      });
      if (!resp.ok) {
        res.status(502).json({ error: `App Store Search 返回 HTTP ${resp.status}` });
        return;
      }
      const json = (await resp.json()) as { results?: ItunesLookupItem[] };
      const results = (json.results || [])
        .filter((item) => Boolean(item.trackId && item.trackName))
        .map((item) => normalizeItunesListing(item, country));

      res.json({ country, term, results });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'App Store 搜索失败';
      res.status(500).json({ error: message });
    }
  });

  // 0d. Lookup Real Published App by App Store URL / ID or Google Play URL
  app.post('/api/store/lookup', async (req, res) => {
    try {
      const { queryOrUrl = '', country: rawCountry = 'us', refresh = false } = req.body as {
        queryOrUrl?: string;
        country?: string;
        refresh?: boolean;
      };
      const parsed = parseStoreUrlOrId(queryOrUrl);
      if (!parsed) {
        res.status(400).json({
          error:
            '请输入有效的 App Store 链接（apps.apple.com/.../id...）、App ID，或 Google Play 链接（play.google.com/store/apps/details?id=...）',
        });
        return;
      }
      const country = parsed.country || normalizeStoreRegion(rawCountry);
      const listing =
        parsed.source === 'app_store'
          ? await fetchRealAppStoreListing(parsed.storeId, country, Boolean(refresh))
          : await fetchRealGooglePlayListing(parsed.storeId, country, Boolean(refresh));

      if (!listing) {
        res.status(404).json({ error: '未找到该应用的公开商店上架信息，请检查链接或切换地区重试。' });
        return;
      }
      res.json({ listing });
    } catch (err) {
      const message = err instanceof Error ? err.message : '商店信息抓取失败';
      res.status(500).json({ error: message });
    }
  });

  // 0e. Convert a Real Published Store Listing into a Reusable Commercial Template
  app.post('/api/ai/template-from-store', async (req, res) => {
    try {
      if (!checkFreeAiRateLimitOr429(req, res, 'template_from_store', 20)) {
        return;
      }
      const {
        listing: providedListing,
        queryOrUrl = '',
        country: rawCountry = 'us',
      } = req.body as {
        listing?: RealStoreListingSnapshot;
        queryOrUrl?: string;
        country?: string;
      };

      let listing: RealStoreListingSnapshot | null = providedListing || null;
      if (!listing) {
        const parsed = parseStoreUrlOrId(queryOrUrl);
        if (!parsed) {
          res.status(400).json({ error: '请提供有效的 App Store / Google Play 链接或先选择搜索结果' });
          return;
        }
        const country = parsed.country || normalizeStoreRegion(rawCountry);
        listing =
          parsed.source === 'app_store'
            ? await fetchRealAppStoreListing(parsed.storeId, country)
            : await fetchRealGooglePlayListing(parsed.storeId, country);
      }

      if (!listing) {
        res.status(404).json({ error: '未能抓取到该应用的真实商店上架信息' });
        return;
      }

      const fallbackTemplate = buildFallbackTemplateFromRealListing(listing);

      // If GEMINI_API_KEY is available, enrich the real listing with multimodal AI teardown
      if (process.env.GEMINI_API_KEY) {
        try {
          const sampleShots = (
            await Promise.all(
              listing.screenshots.slice(0, 2).map((u) => fetchRemoteTrustedImageAsBase64(u))
            )
          ).filter((x): x is { mimeType: string; data: string } => x !== null);

          const ai = getAiClient();
          const inputParts: Array<
            { type: 'text'; text: string } | { type: 'image'; mime_type: string; data: string }
          > = sampleShots.map((img) => ({
            type: 'image',
            mime_type: img.mimeType,
            data: img.data,
          }));

          inputParts.push({
            type: 'text',
            text: `你是一位资深应用商店视觉总监与 ASO 专家。以下是真实已上架 App 的完整商店资料与实拍商店截图，请拆解其可复用的商业视觉模板配方：
- 应用名称：${listing.trackName}
- 开发者：${listing.developer}
- 商店与地区：${listing.source} (${listing.country.toUpperCase()})
- 分类：${listing.primaryGenre}
- 评分：${listing.rating ?? 'N/A'} (${listing.ratingCount ?? 0} 条评价)
- 真实简介摘录：${listing.description.slice(0, 800)}

请返回 JSON：
1. track：game_popout 或 app_editorial
2. palette：5 个精准十六进制 Hex 色值
3. typographyStyle：字体与标题层级特征（中文简述）
4. layoutNotes：真实截图的构图与转化拆解（中文，120 字内）
5. promptRecipe：可直接喂给 Nano Banana 3 生图模型复刻该真实 App 商业视觉质感的英文指令（要求 75%-82% 实机主体占比，无厚重黑手机框、无假五星）`,
          });

          const interaction = await ai.interactions.create({
            model: GEMINI_TEXT_MODEL,
            input: inputParts,
            generation_config: { thinking_level: 'low' },
            store: false,
            response_format: {
              type: 'text',
              mime_type: 'application/json',
              schema: {
                type: 'object',
                properties: {
                  track: { type: 'string', enum: ['game_popout', 'app_editorial'] },
                  palette: { type: 'array', items: { type: 'string' } },
                  typographyStyle: { type: 'string' },
                  layoutNotes: { type: 'string' },
                  promptRecipe: { type: 'string' },
                },
                required: ['track', 'palette', 'typographyStyle', 'layoutNotes', 'promptRecipe'],
              },
            },
          });

          const rawJson = interaction.output_text?.trim();
          if (rawJson) {
            const extracted = JSON.parse(rawJson) as {
              track?: StoreTemplate['track'];
              palette?: string[];
              typographyStyle?: string;
              layoutNotes?: string;
              promptRecipe?: string;
            };
            res.json({
              template: {
                ...fallbackTemplate,
                track: extracted.track || fallbackTemplate.track,
                palette:
                  Array.isArray(extracted.palette) && extracted.palette.length > 0
                    ? extracted.palette.slice(0, 5)
                    : fallbackTemplate.palette,
                typographyStyle: extracted.typographyStyle || fallbackTemplate.typographyStyle,
                layoutNotes: extracted.layoutNotes || fallbackTemplate.layoutNotes,
                promptRecipe: extracted.promptRecipe || fallbackTemplate.promptRecipe,
              },
              aiEnriched: true,
            });
            return;
          }
        } catch {
          // Gracefully fall back to structured real listing template if Gemini fails
        }
      }

      res.json({ template: fallbackTemplate, aiEnriched: false });
    } catch (err) {
      const message = err instanceof Error ? err.message : '导入真实商店模板失败';
      res.status(500).json({ error: message });
    }
  });

  // Bounded in-memory LRU cache for quantized WebP thumbnails/previews of /generated/* assets
  const THUMB_WIDTH_BUCKETS = [120, 240, 360, 540, 720, 960, 1280];
  const generatedThumbCache = new Map<string, Buffer>();
  const MAX_GENERATED_THUMB_CACHE = 180;

  function quantizeThumbWidth(raw: unknown): number {
    const n = Number(raw);
    if (!Number.isFinite(n) || n <= 0) return 0;
    const clamped = Math.max(64, Math.min(1600, Math.round(n)));
    for (const bucket of THUMB_WIDTH_BUCKETS) {
      if (clamped <= bucket) return bucket;
    }
    return THUMB_WIDTH_BUCKETS[THUMB_WIDTH_BUCKETS.length - 1];
  }

  function cacheGeneratedThumb(key: string, buf: Buffer): void {
    if (generatedThumbCache.has(key)) {
      generatedThumbCache.delete(key);
    } else if (generatedThumbCache.size >= MAX_GENERATED_THUMB_CACHE) {
      const oldestKey = generatedThumbCache.keys().next().value;
      if (oldestKey) generatedThumbCache.delete(oldestKey);
    }
    generatedThumbCache.set(key, buf);
  }

  // Serve generated Nano Banana 3 & Omni 1.2 Flash assets cleanly with R2 + Range + immutable cache headers + optional ?w=<px>&fm=webp thumbnail preview
  app.get('/generated/:filename', async (req, res) => {
    const rawFilename = String(req.params.filename || '');
    if (
      !rawFilename ||
      rawFilename === '.' ||
      rawFilename === '..' ||
      rawFilename.includes('/') ||
      rawFilename.includes('\\') ||
      rawFilename.includes('..') ||
      rawFilename.includes('\0') ||
      !/^[a-zA-Z0-9._-]+$/.test(rawFilename) ||
      (!/^[a-zA-Z0-9_-]+\.(png|jpg|jpeg|webp)$/.test(rawFilename) &&
        !/^omni_preview_\d+_[a-f0-9]+\.mp4$/.test(rawFilename))
    ) {
      res.status(400).json({ error: 'Invalid filename' });
      return;
    }
    const filename = rawFilename;
    const isImageFile = /\.(png|jpe?g|webp)$/i.test(filename);
    const thumbWidth = isImageFile ? quantizeThumbWidth(req.query.w) : 0;
    const thumbQuality = Math.max(
      60,
      Math.min(92, Number.isFinite(Number(req.query.q)) ? Math.round(Number(req.query.q)) : 80)
    );

    if (thumbWidth > 0) {
      const cacheKey = `${filename}:${thumbWidth}:${thumbQuality}`;
      const hit = generatedThumbCache.get(cacheKey);
      if (hit) {
        cacheGeneratedThumb(cacheKey, hit);
        res.setHeader('Content-Type', 'image/webp');
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        res.setHeader('Content-Length', String(hit.length));
        res.status(200).send(hit);
        return;
      }

      let rawBuf: Buffer | null = null;
      if (r2Storage.isRemote) {
        try {
          const obj = await r2Storage.getGenerated(filename);
          if (obj && obj.status === 200 && obj.buffer && obj.buffer.length > 0) {
            rawBuf = obj.buffer;
          }
        } catch (err) {
          res.status(502).json({
            error: err instanceof Error ? err.message : 'Failed to fetch asset from object storage',
          });
          return;
        }
      }
      if (!rawBuf) {
        const localTarget = path.resolve(GENERATED_DIR, filename);
        if (localTarget.startsWith(GENERATED_DIR + path.sep) && fs.existsSync(localTarget)) {
          rawBuf = await fs.promises.readFile(localTarget);
        }
      }
      if (!rawBuf) {
        res.status(404).json({ error: 'Asset not found' });
        return;
      }

      try {
        const webpBuf = await sharp(rawBuf)
          .rotate()
          .resize({ width: thumbWidth, withoutEnlargement: true })
          .webp({ quality: thumbQuality, effort: 3 })
          .toBuffer();
        cacheGeneratedThumb(cacheKey, webpBuf);
        res.setHeader('Content-Type', 'image/webp');
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        res.setHeader('Content-Length', String(webpBuf.length));
        res.status(200).send(webpBuf);
        return;
      } catch {
        // Fall through to original full-res asset if sharp fails
      }
    }

    if (r2Storage.isRemote) {
      try {
        const obj = await r2Storage.getGenerated(filename, {
          range: req.get('range'),
          ifNoneMatch: req.get('if-none-match'),
        });
        if (obj) {
          res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          if (obj.etag) res.setHeader('ETag', obj.etag);
          if (obj.status === 304) {
            res.status(304).end();
            return;
          }
          if (obj.status === 416) {
            if (obj.contentRange) res.setHeader('Content-Range', obj.contentRange);
            res.status(416).end();
            return;
          }
          res.setHeader('Content-Type', obj.contentType);
          res.setHeader('Accept-Ranges', 'bytes');
          if (obj.status === 206) {
            if (obj.contentRange) res.setHeader('Content-Range', obj.contentRange);
            if (obj.contentLength !== undefined) {
              res.setHeader('Content-Length', String(obj.contentLength));
            }
            res.status(206).send(obj.buffer);
            return;
          }
          if (obj.contentLength !== undefined) {
            res.setHeader('Content-Length', String(obj.contentLength));
          }
          res.status(200).send(obj.buffer);
          return;
        }
      } catch (err) {
        res.status(502).json({
          error: err instanceof Error ? err.message : 'Failed to fetch asset from object storage',
        });
        return;
      }
    }

    const target = path.resolve(GENERATED_DIR, filename);
    if (!target.startsWith(GENERATED_DIR + path.sep) || !fs.existsSync(target)) {
      res.status(404).json({ error: 'Asset not found' });
      return;
    }
    res.sendFile(target, { maxAge: '365d', immutable: true });
  });

  // 1. GitHub Repository & Multimodal Screenshot Analyzer (Gemini Interactions API)
  app.post('/api/github/analyze', async (req, res) => {
    try {
      if (!checkFreeAiRateLimitOr429(req, res, 'github_analyze', 15)) {
        return;
      }
      const { repoUrl = '', appIdea = '', screenshots = [] } = req.body as {
        repoUrl?: string;
        appIdea?: string;
        screenshots?: string[];
      };

      let repoContext = '';
      const discoveredImages: string[] = [];
      let inferredName = '';
      let inferredSlug = '';

      if (repoUrl.trim()) {
        const parsed = parseGitHubRepoUrl(repoUrl);
        if (!parsed) {
          res.status(400).json({ error: '请输入有效的公开 GitHub 仓库链接，例如 https://github.com/owner/repo' });
          return;
        }

        const ghHeaders = {
          Accept: 'application/vnd.github+json',
          'User-Agent': 'LaunchCraft-Studio',
        };

        const repoResp = await fetch(
          `https://api.github.com/repos/${parsed.owner}/${parsed.repo}`,
          { headers: ghHeaders, signal: AbortSignal.timeout(10_000) }
        );
        if (!repoResp.ok) {
          res.status(400).json({
            error: `无法读取该 GitHub 仓库（HTTP ${repoResp.status}）。请确认仓库为公开状态，或直接上传应用截图进行分析。`,
          });
          return;
        }

        const repoData = (await repoResp.json()) as {
          name?: string;
          description?: string;
          homepage?: string;
          language?: string;
          topics?: string[];
          default_branch?: string;
        };
        inferredName = repoData.name || parsed.repo;
        inferredSlug = inferredName.toLowerCase().replace(/[^a-z0-9-]/g, '-');
        const branch = repoData.default_branch || 'main';

        let readmeText = '';
        try {
          const readmeResp = await fetch(
            `https://api.github.com/repos/${parsed.owner}/${parsed.repo}/readme`,
            { headers: ghHeaders, signal: AbortSignal.timeout(8_000) }
          );
          if (readmeResp.ok) {
            const readmeJson = (await readmeResp.json()) as { content?: string };
            if (readmeJson.content) {
              readmeText = Buffer.from(readmeJson.content, 'base64')
                .toString('utf-8')
                .slice(0, 7000);
            }
          }
        } catch {
          // README optional
        }

        // Discover screenshot/image files in repo tree
        try {
          const treeResp = await fetch(
            `https://api.github.com/repos/${parsed.owner}/${parsed.repo}/git/trees/${encodeURIComponent(branch)}?recursive=1`,
            { headers: ghHeaders, signal: AbortSignal.timeout(8_000) }
          );
          if (treeResp.ok) {
            const treeJson = (await treeResp.json()) as { tree?: { path: string; type: string }[] };
            const imgCandidates = (treeJson.tree || [])
              .filter(
                (item) =>
                  item.type === 'blob' &&
                  /\.(png|jpg|jpeg|webp)$/i.test(item.path) &&
                  !/(node_modules|favicon|test|coverage)/i.test(item.path)
              )
              .sort((a, b) => {
                const score = (p: string) =>
                  /(screenshot|store_assets|preview|demo|showcase|screen)/i.test(p) ? 0 : 1;
                return score(a.path) - score(b.path);
              })
              .slice(0, 6);

            for (const c of imgCandidates) {
              const encodedPath = c.path
                .split('/')
                .map((seg) => encodeURIComponent(seg))
                .join('/');
              discoveredImages.push(
                `https://raw.githubusercontent.com/${parsed.owner}/${parsed.repo}/${encodeURIComponent(branch)}/${encodedPath}`
              );
            }
          }
        } catch {
          // Tree optional
        }

        repoContext = `GitHub Repo: ${parsed.owner}/${parsed.repo}
Description: ${repoData.description || 'N/A'}
Primary Language: ${repoData.language || 'Unknown'}
Topics: ${(repoData.topics || []).join(', ')}
Homepage: ${repoData.homepage || 'N/A'}
Discovered Visual Files: ${discoveredImages.length}
README Excerpt:
${readmeText || '(No README found)'}`;
      }

      const validScreenshots = (Array.isArray(screenshots) ? screenshots : [])
        .slice(0, 3)
        .map(extractBase64Parts)
        .filter((x): x is { mimeType: string; data: string } => x !== null);

      if (!repoContext && validScreenshots.length === 0 && !appIdea.trim()) {
        res.status(400).json({ error: '请提供公开 GitHub 仓库链接、上传至少 1 张应用截图，或填写应用简介。' });
        return;
      }

      const ai = getAiClient();
      const promptText = `你是一位精通 Apple App Store、Google Play 与鸿蒙 AppGallery 上架规范和商业 ASO 转化的资深发行专家。
请根据以下项目信息（仓库代码/文档/截图/用户描述），提炼核心上架卖点，并严格按照三端防拒审红线一次性生成完整上架元数据：

硬性红线（必须 100% 遵守）：
1. Apple App Store：title ≤ 25 英文或 ≤ 15 中文（绝不超 30）；subtitle ≤ 30 且绝不与 title 重复；promotionalText ≤ 170；keywords ≤ 100，英文逗号分隔，逗号后严禁空格，严禁与 title/subtitle 词重叠；description 中严禁出现 Google Play / Android / 鸿蒙。
2. Google Play：title ≤ 30（禁止全大写刷屏）；shortDescription ≤ 80；fullDescription 自然语言分段。
3. 鸿蒙 AppGallery（zh-CN）：appName ≤ 15 中文；briefIntro 严格 ≤ 15 汉字（绝对不可超过 17 字！）；fullDescription 必须 130–500 汉字且绝不照抄 briefIntro；所有鸿蒙字段与截图标题严禁出现《广告法》极限词（第一、最佳、最极致、全网最强、国家级、顶级、100%）以及跨商店词（App Store、Google Play、iOS、Android）。
4. 生成 5 个商店截图转化漏斗槽位标题（2–6 词短钩子）：Slot 1 停滑钩子、Slot 2 核心玩法/主流程、Slot 3 深度/爽点、Slot 4 道具/个性化、Slot 5 留存/离线/每日模式。

输入信息：
${repoContext || '(未提供 GitHub 仓库，基于用户截图与描述分析)'}
用户补充说明：${appIdea.trim() || '(无)'}`;

      const inputParts: Array<
        { type: 'text'; text: string } | { type: 'image'; mime_type: string; data: string }
      > = validScreenshots.map((img) => ({
        type: 'image',
        mime_type: img.mimeType,
        data: img.data,
      }));
      inputParts.push({ type: 'text', text: promptText });

      const interaction = await ai.interactions.create({
        model: GEMINI_TEXT_MODEL,
        input: inputParts,
        generation_config: { thinking_level: 'low' },
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              name: { type: 'string' },
              slug: { type: 'string' },
              productType: { type: 'string', enum: ['game', 'app'] },
              visualTrack: { type: 'string', enum: ['game_popout', 'app_editorial'] },
              sellingPoints: { type: 'array', items: { type: 'string' } },
              apple: {
                type: 'object',
                properties: {
                  title: { type: 'string' },
                  subtitle: { type: 'string' },
                  promotionalText: { type: 'string' },
                  keywords: { type: 'string' },
                  description: { type: 'string' },
                  whatsNew: { type: 'string' },
                  category: { type: 'string' },
                },
                required: ['title', 'subtitle', 'promotionalText', 'keywords', 'description', 'whatsNew', 'category'],
              },
              googlePlay: {
                type: 'object',
                properties: {
                  title: { type: 'string' },
                  shortDescription: { type: 'string' },
                  fullDescription: { type: 'string' },
                  whatsNew: { type: 'string' },
                  category: { type: 'string' },
                },
                required: ['title', 'shortDescription', 'fullDescription', 'whatsNew', 'category'],
              },
              harmonyOs: {
                type: 'object',
                properties: {
                  appName: { type: 'string' },
                  briefIntro: { type: 'string' },
                  fullDescription: { type: 'string' },
                  whatsNew: { type: 'string' },
                },
                required: ['appName', 'briefIntro', 'fullDescription', 'whatsNew'],
              },
              slotHeadlines: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    headline: { type: 'string' },
                    subline: { type: 'string' },
                  },
                  required: ['headline', 'subline'],
                },
              },
            },
            required: [
              'name',
              'slug',
              'productType',
              'visualTrack',
              'sellingPoints',
              'apple',
              'googlePlay',
              'harmonyOs',
              'slotHeadlines',
            ],
          },
        },
      });

      const rawJson = interaction.output_text?.trim();
      if (!rawJson) {
        throw new Error('Gemini returned an empty analysis response.');
      }
      const analysis = JSON.parse(rawJson);

      res.json({
        analysis: {
          ...analysis,
          name: analysis.name || inferredName || 'New Store App',
          slug: (analysis.slug || inferredSlug || 'new-store-app')
            .toLowerCase()
            .replace(/[^a-z0-9-]/g, '-'),
        },
        discoveredImages,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : '分析失败，请稍后重试';
      res.status(500).json({ error: message });
    }
  });

  // 2. Extract reusable visual template from a top-app reference screenshot ("吸图转模板")
  app.post('/api/ai/extract-template', async (req, res) => {
    try {
      if (!checkFreeAiRateLimitOr429(req, res, 'extract_template', 20)) {
        return;
      }
      const { referenceImage, sourceAppName = '' } = req.body as {
        referenceImage?: string;
        sourceAppName?: string;
      };
      const img = referenceImage ? extractBase64Parts(referenceImage) : null;
      if (!img) {
        res.status(400).json({ error: '请先上传一张优秀参考应用的商店海报或截图（PNG/JPG/WebP）' });
        return;
      }

      const ai = getAiClient();
      const interaction = await ai.interactions.create({
        model: GEMINI_TEXT_MODEL,
        input: [
          { type: 'image', mime_type: img.mimeType, data: img.data },
          {
            type: 'text',
            text: `你是一位资深应用商店商业视觉总监。请深度拆解这张参考 App 商店海报（来源参考：${sourceAppName || '优秀竞品'}）的视觉基因，并将其转化为可复用于我们自己产品的商业海报模板：
1. 判断适合视觉轨道：game_popout（休闲游戏破框爽感）或 app_editorial（工具/效率杂志美学）；
2. 抽取 5 个精确十六进制色板（Hex），保持高级克制；
3. 总结其商业字体风格与安全区排版特征；
4. 编写一段可直接交给 Nano Banana 3 生图模型复现该商业质感的英文 promptRecipe（禁止出现厚重黑手机框、禁止烤死假五星或假下载按钮，保证主体占比 70%-85%）。`,
          },
        ],
        generation_config: { thinking_level: 'low' },
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              name: { type: 'string' },
              track: { type: 'string', enum: ['game_popout', 'app_editorial'] },
              palette: { type: 'array', items: { type: 'string' } },
              typographyStyle: { type: 'string' },
              layoutNotes: { type: 'string' },
              promptRecipe: { type: 'string' },
            },
            required: ['name', 'track', 'palette', 'typographyStyle', 'layoutNotes', 'promptRecipe'],
          },
        },
      });

      const rawJson = interaction.output_text?.trim();
      if (!rawJson) throw new Error('未能从参考图中提取出视觉模板');
      const extracted = JSON.parse(rawJson);

      // Persist the uploaded reference preview in R2/disk so project/template metadata stays compact
      const ext = img.mimeType === 'image/jpeg' ? 'jpg' : img.mimeType === 'image/webp' ? 'webp' : 'png';
      const fileId = `ref_${Date.now()}_${crypto.randomBytes(16).toString('hex')}.${ext}`;
      await r2Storage.putGenerated(fileId, Buffer.from(img.data, 'base64'), img.mimeType);

      res.json({
        template: {
          id: `tpl_custom_${Date.now()}`,
          name: extracted.name,
          sourceAppName: sourceAppName.trim() || '吸图提取模板',
          category: '我的吸图模板',
          track: extracted.track,
          palette: (extracted.palette || ['#0B0F19', '#2563EB']).slice(0, 5),
          typographyStyle: extracted.typographyStyle,
          layoutNotes: extracted.layoutNotes,
          promptRecipe: extracted.promptRecipe,
          previewUrl: `/generated/${fileId}`,
          isCustom: true,
        },
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : '模板吸图解析失败';
      res.status(500).json({ error: message });
    }
  });

  // 3. Nano Banana 3 Commercial Store Asset Generator
  app.post('/api/ai/generate-visual', async (req, res) => {
    let reservation: CreditReservation | null = null;
    try {
      const {
        targetSlot = 'apple_screenshot',
        appName = 'App',
        headline = '',
        subline = '',
        templatePromptRecipe = '',
        palette = [],
        visualTrack = 'game_popout',
        sourceScreenshot = '',
        imageSize,
        ownerId,
      } = req.body as {
        targetSlot?: 'apple_screenshot' | 'google_feature_graphic' | 'app_icon' | 'harmony_screenshot' | 'apple_header';
        appName?: string;
        headline?: string;
        subline?: string;
        templatePromptRecipe?: string;
        palette?: string[];
        visualTrack?: string;
        sourceScreenshot?: string;
        imageSize?: ImageResolutionTier;
        ownerId?: string;
      };

      const requestedImageSize = parseRequestedImageSize(imageSize);
      const resolvedImageSize = normalizeImageSizeTier(imageSize);
      const costCents = getRemakeVisualCostCents(requestedImageSize);
      const billingRecord = await resolveRestBillingRecord(req, ownerId, res);

      const visualModeration = await screenPromptWithCreemModeration({
        prompt: `Store visual generation (${targetSlot}) for ${appName}: ${headline} ${subline} ${templatePromptRecipe}`.trim(),
        externalId: `visual_${ownerId || 'anon'}_${Date.now()}`,
      });
      if (!visualModeration.allowed) {
        res.status(403).json({
          error: visualModeration.reason || 'Content blocked by Creem Moderation API.',
          moderationId: visualModeration.moderationId,
        });
        return;
      }

      const reserved = await reserveRestCreditsOr402(res, billingRecord, costCents, 'generate_visual', visualModeration.moderationId);
      if (!reserved.ok) {
        return;
      }
      reservation = reserved;

      const aspectRatioMap: Record<string, '1:1' | '9:16' | '16:9' | '3:4'> = {
        app_icon: '1:1',
        google_feature_graphic: '16:9',
        apple_header: '16:9',
        apple_screenshot: '9:16',
        harmony_screenshot: '9:16',
      };
      const aspectRatio = aspectRatioMap[targetSlot] || '9:16';

      const slotDirectives: Record<string, string> = {
        app_icon:
          'Full-bleed square 1024x1024 commercial app icon, opaque background, centered iconic 3D symbol with 8% safe margin, readable at 29pt, NO rounded corners, NO promotional badges, NO text.',
        google_feature_graphic:
          'Google Play 1024x500 Feature Graphic artwork, vibrant 3D product visuals split cleanly on left third and right third leaving the exact center open for a play button overlay, 15% outer safe crop margin, opaque background, strictly NO phone mockups, NO iPhone notch, NO text clutter.',
        apple_header:
          'Apple App Store 16:9 Product Page Header banner, clean key art centered inside middle 60% width x 65% height safe area, studio lighting, zero text overlay so it never clashes with native store header.',
        apple_screenshot:
          'Apple App Store 6.3-inch vertical promotional poster, frameless or ultra-thin glass screen occupying 75%-82% of the lower frame, crisp upper 20% headroom with clean studio gradient, legible at 20% search thumbnail scale, NO heavy black bezel, NO fake 5-star badges, NO fake download buttons.',
        harmony_screenshot:
          'HarmonyOS AppGallery vertical promotional poster (1080x1920), frameless modern display occupying 75%-82% of the lower frame, strictly NO iPhone Dynamic Island, NO iOS Home Indicator, NO Apple hardware bezel, NO cross-store logos or promotional badges.',
      };

      const prompt = `Create a commercial-grade store listing visual for "${appName}".
Visual Track: ${visualTrack === 'game_popout' ? 'High-conversion Casual Game Pop-Out VFX Track' : 'Minimalist Apple Design Award Editorial App Track'}.
Target Slot Spec: ${slotDirectives[targetSlot] || slotDirectives.apple_screenshot}
Style Direction: ${templatePromptRecipe || 'Clean studio lighting, tactile high-contrast commercial presentation, sharp depth.'}
Brand Palette Hints: ${(Array.isArray(palette) ? palette : []).join(', ') || '#0B1B4D, #2563EB, #F8FAFC'}
${headline ? `Visual Mood / Theme inspired by headline: "${headline}" ${subline ? `(${subline})` : ''}. Keep artwork clean without messy garbled text.` : ''}
Strictly obey commercial store rules: opaque solid/gradient background, zero heavy black phone bezels, zero fake store UI chrome.`;

      const sourceImg = sourceScreenshot ? extractBase64Parts(sourceScreenshot) : null;
      const inputPayload = sourceImg
        ? [
            { type: 'image' as const, mime_type: sourceImg.mimeType, data: sourceImg.data },
            {
              type: 'text' as const,
              text: `${prompt}\nTransform and elevate the provided real app screenshot into this commercial-grade store visual while preserving the authentic core UI and gameplay clarity.`,
            },
          ]
        : prompt;

      const ai = getAiClient();
      const interaction = await ai.interactions.create({
        model: GEMINI_IMAGE_MODEL,
        input: inputPayload,
        response_format: {
          type: 'image',
          mime_type: 'image/png',
          aspect_ratio: aspectRatio,
          image_size: resolvedImageSize,
        },
        store: false,
      });

      const img = interaction.output_image;
      if (!img?.data) {
        throw new Error(`Nano Banana 3 did not return an image (status: ${interaction.status ?? 'unknown'}).`);
      }

      const mimeType = img.mime_type || 'image/png';
      const ext = mimeType.includes('jpeg') ? 'jpg' : mimeType.includes('webp') ? 'webp' : 'png';
      const filename = `nb3_${targetSlot}_${Date.now()}_${crypto.randomBytes(16).toString('hex')}.${ext}`;
      await r2Storage.putGenerated(filename, Buffer.from(img.data, 'base64'), mimeType);

      const meteringFields = buildReservedMeteringFields(
        billingRecord,
        'generate_visual',
        costCents,
        reservation,
        resolvedImageSize
      );

      res.json({
        imageUrl: `/generated/${filename}`,
        mimeType,
        aspectRatio,
        imageSize: resolvedImageSize,
        model: GEMINI_IMAGE_MODEL,
        ...meteringFields,
      });
    } catch (err) {
      if (reservation) await reservation.refund();
      const message = err instanceof Error ? err.message : 'Nano Banana 3 生图失败';
      res.status(500).json({ error: message });
    }
  });

  // 3a. Upload a lightweight reference image from the Studio chatbox to R2 (avoids sending Base64 into dsh-brain)
  app.post('/api/ai/upload-reference', async (req, res) => {
    try {
      if (!checkFreeAiRateLimitOr429(req, res, 'upload_reference', 30)) {
        return;
      }
      const { dataUrl = '' } = req.body as { dataUrl?: string };
      const match = String(dataUrl || '').match(/^data:(image\/(?:png|jpeg|jpg|webp));base64,([A-Za-z0-9+/=]+)$/i);
      if (!match) {
        return res.status(400).json({ error: 'Only PNG, JPEG, or WebP data URLs are supported.' });
      }
      const mimeType = match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase();
      const buf = Buffer.from(match[2], 'base64');
      if (buf.length === 0 || buf.length > 8 * 1024 * 1024) {
        return res.status(400).json({ error: 'Reference image must be between 1B and 8MB.' });
      }
      const ext = mimeType.includes('jpeg') ? 'jpg' : mimeType.includes('webp') ? 'webp' : 'png';
      const fname = `ref_chat_${Date.now()}_${crypto.randomBytes(12).toString('hex')}.${ext}`;
      await r2Storage.putGenerated(fname, buf, mimeType);
      return res.json({ imageUrl: `/generated/${fname}` });
    } catch (err) {
      return res.status(500).json({ error: err instanceof Error ? err.message : 'Reference upload failed.' });
    }
  });

  async function renderStudioVisualWithNanoBanana3(params: {
    prompt: string;
    platform: PlatformId;
    targetKind: 'screenshot' | 'icon' | 'feature_graphic' | 'header' | 'search_banner';
    appName: string;
    currentImageUrl?: string;
    referenceTemplateImageUrl?: string;
    extraReferenceImageUrls?: string[];
    imageSize?: ImageResolutionTier;
    reserveOverlayHeader?: boolean;
  }): Promise<{ imageUrl: string; aspectRatio: string; imageSize: ImageResolutionTier }> {
    const resolvedImageSize = normalizeImageSizeTier(params.imageSize);
    const sourceImg = params.currentImageUrl
      ? await resolveImageAnySource(params.currentImageUrl)
      : null;
    if (params.currentImageUrl && !sourceImg) {
      throw new Error('Could not load currentImageUrl.');
    }
    const templateRefImg = params.referenceTemplateImageUrl
      ? await resolveImageAnySource(params.referenceTemplateImageUrl)
      : null;
    const extraRefs: Array<{ mimeType: string; data: string }> = [];
    for (const refUrl of (params.extraReferenceImageUrls || []).slice(0, 3)) {
      if (typeof refUrl === 'string' && refUrl.trim()) {
        const resolved = await resolveImageAnySource(refUrl.trim());
        if (resolved) extraRefs.push(resolved);
      }
    }

    const aspectRatio: '1:1' | '16:9' | '9:16' | '21:9' | '3:2' =
      params.targetKind === 'icon'
        ? '1:1'
        : params.targetKind === 'header'
          ? '21:9'
          : params.targetKind === 'search_banner'
            ? '3:2'
            : params.targetKind === 'feature_graphic'
              ? '16:9'
              : '9:16';

    const platformGuard =
      params.platform === 'google_play'
        ? 'Strictly NO iPhone Dynamic Island, NO iOS Home Indicator, opaque commercial artwork.'
        : params.platform === 'harmonyos'
          ? 'Strictly NO Apple hardware frame, NO iPhone notch, NO cross-store logos, static opaque artwork.'
          : params.targetKind === 'header'
            ? 'Apple App Store Product Page Header (21:9, 3840x1646). Keep primary logo, title, and focal artwork inside the centered art safe area (middle 43% width x 40% height), opaque full-bleed background, zero transparency.'
            : params.targetKind === 'search_banner'
              ? 'Apple App Store Search Results asset (3:2, 3840x2560). Keep primary logo, title, and focal artwork inside the centered art safe area (middle 56% width x 40% height), opaque full-bleed background, zero transparency.'
              : 'Commercial Apple App Store 6.3-inch aesthetic, frameless or ultra-thin glass edge, opaque artwork, zero fake badges.';

    const overlayHeaderGuard =
      params.reserveOverlayHeader && params.targetKind === 'screenshot'
        ? '\nCRITICAL TEXT-SEPARATION RULE: Editable headline and subtitle typography will be overlaid separately by the Studio canvas in the top 24% header zone. Keep the top 24% area completely clean gradient/ambient headroom with ZERO baked-in headlines, subtitles, captions, or marketing text outside the device screen UI.'
        : '';
    const finalEditPrompt = `${params.prompt}\n${platformGuard}${overlayHeaderGuard}\nPreserve authentic app identity for "${params.appName}", clean upper 20% headroom, no messy garbled text, no heavy black phone bezel.`;

    const imgInputParts: Array<
      { type: 'text'; text: string } | { type: 'image'; mime_type: string; data: string }
    > = [];
    if (sourceImg) {
      imgInputParts.push({ type: 'image', mime_type: sourceImg.mimeType, data: sourceImg.data });
    }
    if (templateRefImg) {
      imgInputParts.push({
        type: 'image',
        mime_type: templateRefImg.mimeType,
        data: templateRefImg.data,
      });
    }
    for (const refImg of extraRefs) {
      imgInputParts.push({ type: 'image', mime_type: refImg.mimeType, data: refImg.data });
    }
    const extraRefNote =
      extraRefs.length > 0
        ? `\nThe user also attached ${extraRefs.length} reference image(s) at the end of the image list; blend their requested visual style/elements cleanly into the ${params.targetKind} for "${params.appName}".`
        : '';
    imgInputParts.push({
      type: 'text',
      text: templateRefImg
        ? sourceImg
          ? `${finalEditPrompt}\nUse the second provided image (real published top-app store screenshot) purely as visual layout, color lighting, and framing inspiration, while rendering the user's own app "${params.appName}".${extraRefNote}`
          : `${finalEditPrompt}\nUse the provided template reference image purely as visual layout, lighting, and color inspiration while generating a brand-new ${params.targetKind} for "${params.appName}".${extraRefNote}`
        : `${finalEditPrompt}${extraRefNote}`,
    });

    const ai = getAiClient();
    const imgInteraction = await ai.interactions.create({
      model: GEMINI_IMAGE_MODEL,
      input: imgInputParts.length === 1 ? finalEditPrompt : imgInputParts,
      response_format: {
        type: 'image',
        mime_type: 'image/png',
        aspect_ratio: aspectRatio,
        image_size: resolvedImageSize,
      },
      store: false,
    });

    const outImg = imgInteraction.output_image;
    if (!outImg?.data) {
      throw new Error(
        `Nano Banana 3 did not return an edited image (${imgInteraction.status ?? 'unknown'}).`
      );
    }

    const outMime = outImg.mime_type || 'image/png';
    const ext = outMime.includes('jpeg') ? 'jpg' : outMime.includes('webp') ? 'webp' : 'png';
    const fname = `nb3_chat_${params.platform}_${Date.now()}_${crypto.randomBytes(16).toString('hex')}.${ext}`;
    await r2Storage.putGenerated(fname, Buffer.from(outImg.data, 'base64'), outMime);
    return {
      imageUrl: `/generated/${fname}`,
      aspectRatio,
      imageSize: resolvedImageSize,
    };
  }

  async function materializeDshAssetUrl(
    rawUrl: unknown,
    prefix: 'canvas' | 'tpl' = 'canvas'
  ): Promise<string> {
    if (typeof rawUrl !== 'string') return '';
    const trimmed = rawUrl.trim();
    if (!trimmed) return '';
    const dataMatch = trimmed.match(
      /^data:(image\/(?:png|jpeg|jpg|webp));base64,([A-Za-z0-9+/=\s]+)$/i
    );
    if (dataMatch) {
      const mimeType =
        dataMatch[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : dataMatch[1].toLowerCase();
      const buf = Buffer.from(dataMatch[2].replace(/\s+/g, ''), 'base64');
      if (buf.length === 0 || buf.length > 10 * 1024 * 1024) {
        return '';
      }
      const ext = mimeType.includes('jpeg') ? 'jpg' : mimeType.includes('webp') ? 'webp' : 'png';
      const hash = crypto.createHash('sha256').update(buf).digest('hex').slice(0, 20);
      const fname = `${prefix}_dsh_${hash}.${ext}`;
      await r2Storage.putGenerated(fname, buf, mimeType);
      return `/generated/${fname}`;
    }
    // Never forward raw data: URIs or oversized payloads into dsh-brain text context
    if (/^data:/i.test(trimmed) || trimmed.length > 2048) {
      return '';
    }
    return trimmed;
  }

  // 3b. Studio Visual Copilot Chatbox (dsh-brain + LaunchCraft Skill + /api/dsh/mcp -> Nano Banana 3)
  app.post('/api/ai/studio-chat', async (req, res) => {
    let reservation: CreditReservation | null = null;
    try {
      const {
        projectId = '',
        message = '',
        targetKind = 'screenshot',
        platform = 'apple',
        slotIndex = 1,
        currentImageUrl = '',
        appName = 'App',
        currentHeadline = '',
        currentSubline = '',
        visualTrack = 'game_popout',
        templateRecipe = '',
        referenceTemplateImageUrl = '',
        referenceImageUrls = [],
        palette = [],
        locale = 'en',
        imageSize,
        ownerId,
        confirmRenderPlan,
      } = req.body as {
        projectId?: string;
        message?: string;
        history?: { role: 'user' | 'assistant'; text: string }[];
        targetKind?: 'screenshot' | 'icon' | 'feature_graphic' | 'header' | 'search_banner';
        platform?: PlatformId;
        slotIndex?: number;
        currentImageUrl?: string;
        appName?: string;
        currentHeadline?: string;
        currentSubline?: string;
        visualTrack?: string;
        templateRecipe?: string;
        referenceTemplateImageUrl?: string;
        referenceImageUrls?: string[];
        palette?: string[];
        locale?: 'en' | 'zh';
        imageSize?: ImageResolutionTier;
        ownerId?: string;
        confirmRenderPlan?: StudioRenderPlan;
      };

      const billingRecord = await resolveRestBillingRecord(req, ownerId, res);

      // Phase 2: User explicitly confirmed a RenderPlan -> execute Nano Banana 3 directly with exact server metering
      if (confirmRenderPlan && typeof confirmRenderPlan.prompt === 'string' && confirmRenderPlan.prompt.trim()) {
        const planSize = normalizeImageSizeTier(confirmRenderPlan.imageSize || imageSize);
        const planCostCents = getRemakeVisualCostCents(planSize);
        const planModeration = await screenPromptWithCreemModeration({
          prompt: confirmRenderPlan.prompt.trim(),
          externalId: `studio_render_${ownerId || 'anon'}_${Date.now()}`,
        });
        if (!planModeration.allowed) {
          return res.status(403).json({
            error: planModeration.reason || 'Content blocked by Creem Moderation API.',
            moderationId: planModeration.moderationId,
          });
        }
        const reserved = await reserveRestCreditsOr402(
          res,
          billingRecord,
          planCostCents,
          'studio_chat_image',
          planModeration.moderationId
        );
        if (!reserved.ok) {
          return;
        }
        reservation = reserved;
        const planPlatform: PlatformId =
          confirmRenderPlan.platform === 'google_play' || confirmRenderPlan.platform === 'harmonyos'
            ? confirmRenderPlan.platform
            : platform;
        const planKind = confirmRenderPlan.targetKind || targetKind;
        const planAppName = confirmRenderPlan.appName || appName;
        const planRefs = Array.isArray(confirmRenderPlan.referenceImageUrls)
          ? confirmRenderPlan.referenceImageUrls
          : Array.isArray(referenceImageUrls)
            ? referenceImageUrls
            : [];

        const hasOverlayCopy = Boolean(
          confirmRenderPlan.copyPatch?.headline?.trim() ||
            confirmRenderPlan.copyPatch?.subline?.trim() ||
            String(currentHeadline || '').trim() ||
            String(currentSubline || '').trim()
        );

        const rendered = await renderStudioVisualWithNanoBanana3({
          prompt: confirmRenderPlan.prompt.trim(),
          platform: planPlatform,
          targetKind: planKind,
          appName: planAppName,
          currentImageUrl: confirmRenderPlan.currentImageUrl ?? currentImageUrl,
          referenceTemplateImageUrl:
            confirmRenderPlan.referenceTemplateImageUrl ?? referenceTemplateImageUrl,
          extraReferenceImageUrls: planRefs,
          imageSize: planSize,
          reserveOverlayHeader: planKind === 'screenshot' && hasOverlayCopy,
        });

        const meteringFields = buildReservedMeteringFields(
          billingRecord,
          'studio_chat_image',
          planCostCents,
          reservation,
          planSize
        );

        const cleanedPatch: Record<string, string> = {};
        if (confirmRenderPlan.copyPatch) {
          for (const [k, v] of Object.entries(confirmRenderPlan.copyPatch)) {
            if (typeof v === 'string' && v.trim()) cleanedPatch[k] = v.trim();
          }
        }
        const hasCopy = Object.keys(cleanedPatch).length > 0;

        return res.json({
          action: hasCopy ? 'both' : 'edit_image',
          reply:
            locale === 'zh'
              ? `已完成制作（${planSize}）。如果不满意可以直接点撤销或继续微调。`
              : `Rendered at ${planSize}. You can undo anytime or ask for follow-up tweaks.`,
          newImageUrl: rendered.imageUrl,
          copyPatch: hasCopy ? cleanedPatch : undefined,
          choices:
            locale === 'zh'
              ? [
                  { label: '整体更亮更有质感', kind: 'followup', prompt: '在刚生成的画面基础上提亮整体光影并增强高级质感' },
                  { label: '标题再精简更有冲击力', kind: 'followup', prompt: '只优化当前截图的主副标题文案，让转化率更高（不重绘画面）' },
                  { label: '换一种配色氛围', kind: 'followup', prompt: '保留当前构图，给我推荐 2 种不同配色氛围的方向' },
                ]
              : [
                  { label: 'Brighter studio lighting', kind: 'followup', prompt: 'Refine the new render with brighter, crisper studio lighting' },
                  { label: 'Punchier headline (free)', kind: 'followup', prompt: 'Only tighten the headline and subline copy without redrawing the image' },
                  { label: 'Try another color mood', kind: 'followup', prompt: 'Keep this layout and suggest 2 alternative color mood directions' },
                ],
          ...meteringFields,
          brainEngine: 'dsh-brain-confirmed',
        });
      }

      if (!checkFreeAiRateLimitOr429(req, res, 'studio_chat', 60)) {
        return;
      }

      const trimmedMsg = String(message || '').trim().slice(0, 1200);
      if (!trimmedMsg) {
        res.status(400).json({ error: locale === 'zh' ? '请输入修改指令' : 'Please enter an edit instruction.' });
        return;
      }

      if (!DSH_BRAIN_URL || !DSH_BRAIN_APP_SECRET) {
        res.status(503).json({
          error:
            locale === 'zh'
              ? 'Studio 对话引擎（dsh-brain）未配置，请联系管理员检查服务端环境变量。'
              : 'Studio Copilot (dsh-brain) is not configured on this server.',
        });
        return;
      }

      const resolvedImageSize = normalizeImageSizeTier(imageSize);
      const cleanRefUrls = (Array.isArray(referenceImageUrls) ? referenceImageUrls : [])
        .filter((u): u is string => typeof u === 'string' && u.startsWith('/generated/'))
        .slice(0, 3);

      // Materialize any data:image/* canvas or template images to R2 /generated/* URLs
      // so we NEVER send multi-megabyte Base64 text into dsh-brain sessions.
      const safeCurrentImageUrl = await materializeDshAssetUrl(currentImageUrl, 'canvas');
      const safeTemplateImageUrl = await materializeDshAssetUrl(referenceTemplateImageUrl, 'tpl');

      // Phase 1: Route Studio Copilot orchestration exclusively through dsh-brain (DeepSeek Harness + LaunchCraft Skill + /api/dsh/mcp)
      // Hard gate: confirmedRender=false prevents paid rendering before explicit user confirmation.
      const verifiedAccount = res.locals.account as
        | { uid?: string; email?: string; name?: string }
        | undefined;
      const resolvedUid =
        String(verifiedAccount?.uid || billingRecord?.userId || safePackageId(String(ownerId || '')) || 'guest').trim();
      const userContextJwt = await signDshUserContext(
        {
          uid: resolvedUid,
          email: verifiedAccount?.email || billingRecord?.ownerEmail,
          name: verifiedAccount?.name,
          confirmedRender: false,
        },
        secrets.authJwtSecret
      );
      const safeProjectPart = safePackageId(String(projectId || 'default')) || 'default';
      // Scope dsh-brain session at project + platform level so switching slots/header/search keeps full context
      const safeSessionKey = `lc_${resolvedUid}_${safeProjectPart}_${platform}`
        .replace(/[^a-zA-Z0-9._:-]/g, '_')
        .slice(0, 120);

      const estimatedCredits = getRemakeVisualCostCents(resolvedImageSize);
      const estimatedUsd = formatUsdFromCents(estimatedCredits);
      const balanceCredits = billingRecord?.balanceCents;
      const balanceUsd =
        typeof balanceCredits === 'number' ? formatUsdFromCents(balanceCredits) : undefined;

      const brainResult = await callDshBrainStudioChat({
        brainUrl: DSH_BRAIN_URL,
        projectId: DSH_BRAIN_PROJECT_ID,
        appSecret: DSH_BRAIN_APP_SECRET,
        userContextJwt,
        userId: resolvedUid,
        sessionId: safeSessionKey,
        message: trimmedMsg,
        context: {
          projectId: safeProjectPart,
          appName,
          platform,
          targetKind,
          slotIndex,
          currentImageUrl: safeCurrentImageUrl,
          currentHeadline: currentHeadline || '',
          currentSubline: currentSubline || '',
          visualTrack,
          templateRecipe: templateRecipe || '',
          referenceTemplateImageUrl: safeTemplateImageUrl,
          referenceImageUrls: cleanRefUrls,
          palette: Array.isArray(palette) ? palette : [],
          locale,
          imageSize: resolvedImageSize,
          estimatedCredits,
          estimatedUsd,
          balanceCredits,
          balanceUsd,
          confirmedRender: false,
        },
        timeZone: locale === 'zh' ? 'Asia/Shanghai' : 'UTC',
      });

      if (brainResult.insufficientCreditsError) {
        return res.status(402).json({
          error: brainResult.insufficientCreditsError,
        });
      }

      // Attach authoritative server pricing & asset references to renderPlan (never trust LLM price guesses)
      let authoritativeRenderPlan: StudioRenderPlan | undefined;
      if (brainResult.renderPlan) {
        const planSize = normalizeImageSizeTier(brainResult.renderPlan.imageSize || resolvedImageSize);
        const unitCredits = getRemakeVisualCostCents(planSize);
        const itemCount =
          brainResult.renderPlan.items && brainResult.renderPlan.items.length > 0
            ? brainResult.renderPlan.items.length
            : 1;
        const totalCredits = unitCredits * itemCount;
        authoritativeRenderPlan = {
          ...brainResult.renderPlan,
          platform,
          targetKind,
          slotIndex,
          appName,
          imageSize: planSize,
          currentImageUrl: safeCurrentImageUrl || undefined,
          referenceTemplateImageUrl: safeTemplateImageUrl || undefined,
          referenceImageUrls: cleanRefUrls.length > 0 ? cleanRefUrls : undefined,
          unitCredits,
          estimatedCredits: totalCredits,
          estimatedUsd: formatUsdFromCents(totalCredits),
          balanceCredits,
          balanceUsd,
        };
      }

      const hasActionableOutput = Boolean(
        brainResult.reply ||
          brainResult.newImageUrl ||
          brainResult.copyPatch ||
          authoritativeRenderPlan ||
          (brainResult.choices && brainResult.choices.length > 0)
      );
      if (!hasActionableOutput) {
        console.error('[studio-chat] dsh-brain returned no reply or plan', {
          sessionId: safeSessionKey,
          action: brainResult.action,
        });
        return res.status(502).json({
          error:
            locale === 'zh'
              ? '对话引擎未返回有效内容，请稍后重试。'
              : 'Studio Copilot returned an empty response. Please try again.',
        });
      }

      return res.json({
        action: brainResult.action,
        reply:
          brainResult.reply ||
          (locale === 'zh' ? '已为你整理好方案，请确认下方卡片。' : 'Here is the proposed plan.'),
        newImageUrl: brainResult.newImageUrl || undefined,
        copyPatch: brainResult.copyPatch || undefined,
        renderPlan: authoritativeRenderPlan,
        choices: brainResult.choices,
        ...(brainResult.credits ? { credits: brainResult.credits } : {}),
        brainEngine: 'dsh-brain',
      });
    } catch (err) {
      if (reservation) await reservation.refund();
      const msg = err instanceof Error ? err.message : 'Studio Copilot chat failed';
      console.error('[studio-chat] dsh-brain error:', msg);
      const status = /Could not load (currentImageUrl|source|reference)/i.test(msg) ? 422 : 502;
      res.status(status).json({ error: msg });
    }
  });

  // 3c. Gemini Multimodal Benchmark Comparison & Pros/Cons Diagnosis (对比 -> 找优缺点 -> 生成分层与重做方案)
  app.post('/api/ai/compare-diagnose', async (req, res) => {
    let reservation: CreditReservation | null = null;
    try {
      const {
        userImageUrl = '',
        referenceImageUrl = '',
        appName = 'App',
        referenceAppName = 'Top Benchmark App',
        platform = 'apple',
        slotIndex = 1,
        slotGuide = {},
        locale = 'zh',
        ownerId,
      } = req.body as {
        userImageUrl?: string;
        referenceImageUrl?: string;
        appName?: string;
        referenceAppName?: string;
        platform?: PlatformId;
        slotIndex?: number;
        slotGuide?: {
          role?: string;
          compositionGuide?: string;
          whyThisWorks?: string;
          replicationSteps?: string;
        };
        locale?: 'en' | 'zh';
        ownerId?: string;
      };

      const userImg = await resolveImageAnySource(userImageUrl);
      const refImg = await resolveImageAnySource(referenceImageUrl);

      if (!userImg) {
        res.status(400).json({
          error: locale === 'zh' ? '未能读取当前画布图片，请先上传或选择一张截图。' : 'Could not load current canvas image.',
        });
        return;
      }

      const costCents = CREDIT_COSTS_CENTS.compare_diagnose;
      const billingRecord = await resolveRestBillingRecord(req, ownerId, res);
      // Paid text tool: the `generation` wallet only debits with a moderation result, so screen the user-supplied names.
      const diagnoseModeration = await screenPromptWithCreemModeration({
        prompt: `${appName} vs ${referenceAppName}`,
        externalId: `compare_diagnose_${ownerId || 'anon'}_${Date.now()}`,
      });
      if (!diagnoseModeration.allowed) {
        res.status(403).json({
          error: diagnoseModeration.reason || 'Content blocked by Creem Moderation API.',
          moderationId: diagnoseModeration.moderationId,
        });
        return;
      }
      const reserved = await reserveRestCreditsOr402(res, billingRecord, costCents, 'compare_diagnose', diagnoseModeration.moderationId);
      if (!reserved.ok) {
        return;
      }
      reservation = reserved;

      const ai = getAiClient();
      const inputParts: Array<
        { type: 'text'; text: string } | { type: 'image'; mime_type: string; data: string }
      > = [{ type: 'image', mime_type: userImg.mimeType, data: userImg.data }];

      if (refImg) {
        inputParts.push({ type: 'image', mime_type: refImg.mimeType, data: refImg.data });
      }

      const langInstruction =
        locale === 'zh'
          ? '请全部使用简洁、犀利、可落地的中文输出分析字段（仅 remakePrompt 与 suggestedLayers[].editPrompt 使用精准英文生图提示词）。'
          : 'Output all analysis fields in crisp, actionable English.';

      inputParts.push({
        type: 'text',
        text: `你是顶级移动游戏与应用商店转化率（CRO）视觉总监。
请仔细对比：
- 图 1：用户自己的应用「${appName}」在 ${platform} 商店的第 ${slotIndex} 张现有截图；
${refImg ? `- 图 2：同品类头部爆款「${referenceAppName}」在应用商店真实上架的第 ${slotIndex} 张标杆截图。` : `- 参考标杆方向：「${referenceAppName}」第 ${slotIndex} 张。`}

参考标杆槽位说明：
- 角色定位：${slotGuide.role || `Slot ${slotIndex}`}
- 标杆构图：${slotGuide.compositionGuide || '无框高主体占比 + 20% 缩略图 1 秒可读'}
- 为什么这样介绍：${slotGuide.whyThisWorks || '突出核心爽点与高转化对比'}

任务要求：
1. 给出 0-100 的商业转化评分（score）和一句话总评（summary）；
2. 列出 2-3 条「优点（strengths）」：图 1 做得好、重做时必须保留的视觉资产或特色；
3. 列出 3-4 条「缺点与转化折损点（weaknesses）」：直指具体视觉痛点（如外框导致主体缩小、中上部留白过多、0% 静态开局缺少局中动感、道具无特效、满屏 LOCKED 锁头等）；
4. 给出 3-4 条「具体改造清单（upgradePlan）」：一步步说明怎么改才能达到图 2 的商业质感；
5. 给出高转化短标题（recommendedHeadline，2-5 词）与副标题（recommendedSubline）；
6. 将这张图的重做拆解为 4 个可独立局部编辑的视觉分层（suggestedLayers）：background（背景氛围层）、gameplay（实机主体放大层）、vfx（道具与特效破框层）、banner（底部/顶部横幅与标题区），每层包含中文说明和英文 editPrompt；
7. 编写一段完整可直接喂给 Nano Banana 3 的英文 remakePrompt：
   - **严禁抄袭图 2 的具体图形、角色、道具造型或照搬图 2 的固定配色**！
   - 必须 **100% 保留图 1 用户的真实游戏画风、材质、UI 风格与核心元素**；
   - 只借鉴图 2 的**构图密度、去外框放大比例、视觉层级与转化节奏**，并把横幅颜色、描边、粒子和标题样式**改造为与图 1 自身品牌画风和谐统一的原创视觉风格**。

${langInstruction}
严格返回 JSON。`,
      });

      const interaction = await ai.interactions.create({
        model: GEMINI_TEXT_MODEL,
        input: inputParts,
        generation_config: { thinking_level: 'low' },
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              score: { type: 'number' },
              summary: { type: 'string' },
              strengths: { type: 'array', items: { type: 'string' } },
              weaknesses: { type: 'array', items: { type: 'string' } },
              upgradePlan: { type: 'array', items: { type: 'string' } },
              recommendedHeadline: { type: 'string' },
              recommendedSubline: { type: 'string' },
              suggestedLayers: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    id: { type: 'string' },
                    kind: { type: 'string', enum: ['background', 'gameplay', 'vfx', 'banner', 'headline'] },
                    name: { type: 'string' },
                    description: { type: 'string' },
                    editPrompt: { type: 'string' },
                  },
                  required: ['id', 'kind', 'name', 'description', 'editPrompt'],
                },
              },
              remakePrompt: { type: 'string' },
            },
            required: [
              'score',
              'summary',
              'strengths',
              'weaknesses',
              'upgradePlan',
              'recommendedHeadline',
              'recommendedSubline',
              'suggestedLayers',
              'remakePrompt',
            ],
          },
        },
      });

      const rawJson = interaction.output_text?.trim();
      if (!rawJson) {
        throw new Error('Gemini compare-diagnose returned empty output.');
      }
      const diagnosis = JSON.parse(rawJson);
      const meteringFields = buildReservedMeteringFields(
        billingRecord,
        'compare_diagnose',
        costCents,
        reservation
      );
      res.json({
        diagnosis,
        ...meteringFields,
      });
    } catch (err) {
      if (reservation) await reservation.refund();
      const msg = err instanceof Error ? err.message : '对比诊断失败';
      res.status(500).json({ error: msg });
    }
  });

  // 3d. Nano Banana 3 Remake & Layered / Local-Region Precision Editing (一键重做 + 分层局部精修 + Hard-Mask & Move + Brand Kit)
  app.post('/api/ai/remake-visual', async (req, res) => {
    let reservation: CreditReservation | null = null;
    try {
      const {
        mode = 'full_remake',
        userImageUrl = '',
        appName = 'App',
        platform = 'apple',
        targetKind = 'screenshot',
        aspectRatio: requestedAspectRatio,
        slotIndex = 1,
        remakePrompt = '',
        layerKind = 'gameplay',
        layerInstruction = '',
        regionBox,
        headline = '',
        locale = 'zh',
        imageSize,
        maskDataUrl = '',
        moveInstruction,
        brandIngredients,
        ownerId,
      } = req.body as {
        mode?: 'full_remake' | 'layer_edit' | 'selection_edit';
        userImageUrl?: string;
        referenceImageUrl?: string;
        appName?: string;
        platform?: PlatformId;
        targetKind?: 'screenshot' | 'ipad_screenshot' | 'icon' | 'feature_graphic' | 'header' | 'search_banner';
        aspectRatio?: '1:1' | '9:16' | '16:9' | '3:4' | '21:9' | '3:2';
        slotIndex?: number;
        remakePrompt?: string;
        layerKind?: VisualLayerKind;
        layerInstruction?: string;
        regionBox?: NormalizedRegionBox;
        headline?: string;
        locale?: 'en' | 'zh';
        imageSize?: ImageResolutionTier;
        maskDataUrl?: string;
        moveInstruction?: MoveBoxInstruction;
        brandIngredients?: BrandIngredientsKit;
        ownerId?: string;
      };

      const local = mode === 'selection_edit';
      if (local && (!validBox(regionBox) || typeof remakePrompt !== 'string' || !remakePrompt.trim() || imageSize !== '2K')) {
        return res.status(400).json({ error: locale === 'zh' ? '选区无效，请重新选择。' : 'Select a valid region.' });
      }
      const remakeModeration = await screenPromptWithCreemModeration({
        prompt: `Store visual ${mode} (${platform} ${targetKind}) for ${appName}: ${headline} ${remakePrompt} ${layerInstruction}`.trim(),
        externalId: `remake_${ownerId || 'anon'}_${Date.now()}`,
      });
      if (!remakeModeration.allowed) {
        res.status(403).json({
          error: remakeModeration.reason || 'Content blocked by Creem Moderation API.',
          moderationId: remakeModeration.moderationId,
        });
        return;
      }

      const userImg = await resolveImageAnySource(userImageUrl);

      if (!userImg) {
        res.status(400).json({
          error: locale === 'zh' ? '未能读取当前槽位图片' : 'Could not load current slot image.',
        });
        return;
      }

      const requestedImageSize = parseRequestedImageSize(imageSize);
      const resolvedImageSize = normalizeImageSizeTier(imageSize);
      const costCents = getRemakeVisualCostCents(requestedImageSize);
      const billingRecord = await resolveRestBillingRecord(req, ownerId, res);
      const reserved = await reserveRestCreditsOr402(res, billingRecord, costCents, 'remake_visual', remakeModeration.moderationId);
      if (!reserved.ok) {
        return;
      }
      reservation = reserved;

      const aspectRatio: '1:1' | '16:9' | '9:16' | '3:4' | '21:9' | '3:2' =
        requestedAspectRatio ||
        (targetKind === 'icon'
          ? '1:1'
          : targetKind === 'ipad_screenshot'
            ? '3:4'
            : targetKind === 'header'
              ? '21:9'
              : targetKind === 'search_banner'
                ? '3:2'
                : targetKind === 'feature_graphic'
                  ? '16:9'
                  : '9:16');

      const platformGuard =
        platform === 'google_play'
          ? 'Strictly NO iPhone Dynamic Island, NO iOS Home Indicator, opaque commercial artwork, zero fake store badges.'
          : platform === 'harmonyos'
            ? 'Strictly NO Apple hardware frame, NO iPhone notch, NO cross-store logos, static opaque artwork.'
            : targetKind === 'header'
              ? 'Apple App Store Product Page Header (21:9, 3840x1646). Keep focal subject and copy centered within the middle 43% x 40% art safe area, opaque full-bleed artwork, zero transparency.'
              : targetKind === 'search_banner'
                ? 'Apple App Store Search Results asset (3:2, 3840x2560). Keep focal subject and copy centered within the middle 56% x 40% art safe area, opaque full-bleed artwork, zero transparency.'
                : 'Commercial Apple App Store 6.3-inch aesthetic, full-bleed frameless layout, opaque artwork, zero fake 5-star badges.';

      const edit = local && regionBox
        ? await prepareMaskedEdit(Buffer.from(userImg.data, 'base64'), regionBox)
        : null;
      if (edit) {
        userImg.data = edit.base.toString('base64');
        userImg.mimeType = 'image/png';
      }
      const rawMask = maskDataUrl ? extractBase64Parts(maskDataUrl) : null;
      const validMask = edit
        ? { data: edit.mask.toString('base64'), mimeType: 'image/png' }
        : rawMask?.mimeType === 'image/png' ? rawMask : null;

      const movePromptBlock =
        moveInstruction?.fromBox && moveInstruction?.toBox
          ? `\nSPATIAL ELEMENT RELOCATION (fromBox -> toBox): Move "${moveInstruction.elementLabel || 'selected element'}" cleanly from [x=${Math.round(moveInstruction.fromBox.x)}%,y=${Math.round(moveInstruction.fromBox.y)}%,w=${Math.round(moveInstruction.fromBox.w)}%,h=${Math.round(moveInstruction.fromBox.h)}%] to [x=${Math.round(moveInstruction.toBox.x)}%,y=${Math.round(moveInstruction.toBox.y)}%,w=${Math.round(moveInstruction.toBox.w)}%,h=${Math.round(moveInstruction.toBox.h)}%]; seamlessly inpaint the vacated source region and preserve everything outside the masked regions.`
          : '';

      const baseImageCount = 1 + (validMask ? 1 : 0);
      const brandResolution = await resolveBrandIngredientsInputs(edit ? undefined : brandIngredients, baseImageCount);

      let finalPrompt = '';
      if (edit) {
        finalPrompt =
          'Modify only the specified object(s) inside the white mask. Keep the canvas size and all details the user did not ask to change intact. Do not add selection marks or a frame. ' +
          remakePrompt +
          movePromptBlock;
      } else if (mode === 'layer_edit') {
        const layerRules: Record<string, string> = {
          background:
            'Modify ONLY the background layer (backdrop gradient, ambient studio lighting, subtle rays/depth). Keep the foreground gameplay UI, characters, and text completely faithful and unchanged.',
          gameplay:
            'Modify ONLY the main gameplay/UI subject layer (enlarge subject cleanly, remove outer phone frame or excess whitespace, sharpen tactile 3D polish). Keep the rest of the composition consistent.',
          vfx:
            'Modify ONLY the VFX & interactive props layer (add glowing particles, motion trails, booster explosion/melt sparks, or pointer gesture cues). Keep the underlying board and layout intact.',
          banner:
            'Modify ONLY the banner / ribbon / callout layer (upgrade to a high-contrast commercial tilted riveted ribbon or crisp badge). Keep the main gameplay artwork intact.',
          headline:
            'Modify ONLY the headline typography & upper/lower title area for crisp 20% search-thumbnail legibility. Keep the core gameplay subject intact.',
        };

        const regionConstraint =
          regionBox && regionBox.w > 2 && regionBox.h > 2
            ? `\nSTRICT LOCAL REGION MASK: Focus the edit specifically inside the rectangular region starting at left=${Math.round(regionBox.x)}%, top=${Math.round(regionBox.y)}%, width=${Math.round(regionBox.w)}%, height=${Math.round(regionBox.h)}% of the image. Keep everything outside this region as faithful and untouched as possible.`
            : '';

        finalPrompt = `Surgical layered image edit for "${appName}" (${platform} store asset, Slot ${slotIndex}).
Target Layer: ${layerKind}.
${layerRules[layerKind] || layerRules.gameplay}${regionConstraint}${movePromptBlock}
User Edit Instruction: ${layerInstruction || remakePrompt || 'Enhance visual craft and clarity.'}${brandResolution.promptBlock}
${platformGuard}`;
      } else {
        finalPrompt = `Transform the provided real screenshot of "${appName}" into a top-grossing commercial store poster with its OWN cohesive brand identity.
${remakePrompt || 'Remove outer phone frame, enlarge the core gameplay/UI subject to fill 80% of the canvas, add active mid-game motion and high-contrast commercial polish.'}
${headline ? `Visual headline text: "${headline}".` : ''}${movePromptBlock}${brandResolution.promptBlock}
CRITICAL ORIGINALITY RULE:
- 100% preserve the authentic art style, materials, colors, UI chrome, and core gameplay assets of "${appName}" from the provided screenshot.
- Adapt banner colors, ribbon styling, lighting, and decorative accents to harmonize naturally with "${appName}"'s OWN brand palette (do NOT copy any competitor's literal shapes, boards, characters, or mismatched colors).
${platformGuard}`;
      }

      // Pass user's base image (annotated when mask is active), optional lossless PNG mask, and optional Brand Kit references (<= 14 total)
      const inputParts: AiInputContent[] = [
        validMask
          ? {
              type: 'image',
              mime_type: userImg.mimeType,
              data: userImg.data,
              annotations: [{ type: 'image_metadata', reference_type: 'base_image' }],
            }
          : {
              type: 'image',
              mime_type: userImg.mimeType,
              data: userImg.data,
            },
      ];

      if (validMask) {
        inputParts.push({
          type: 'image',
          mime_type: 'image/png',
          data: validMask.data,
          annotations: [{ type: 'image_metadata', reference_type: 'mask' }],
        });
      }

      for (const brandImg of brandResolution.imageParts) {
        inputParts.push(brandImg);
      }

      inputParts.push({ type: 'text', text: finalPrompt });

      const ai = getAiClient();
      const interaction = await ai.interactions.create({
        model: GEMINI_IMAGE_MODEL,
        input: inputParts,
        response_format: {
          type: 'image',
          mime_type: 'image/png',
          ...(edit ? {} : { aspect_ratio: aspectRatio }),
          image_size: resolvedImageSize,
        },
        store: false,
      });

      const outImg = interaction.output_image;
      if (!outImg?.data) {
        throw new Error(`Nano Banana 3 did not return an image (${interaction.status ?? 'unknown'}).`);
      }

      const outMime = edit ? 'image/png' : outImg.mime_type || 'image/png';
      const ext = outMime.includes('jpeg') ? 'jpg' : outMime.includes('webp') ? 'webp' : 'png';
      const fname = `nb3_${mode}_${layerKind}_${Date.now()}_${crypto.randomBytes(16).toString('hex')}.${ext}`;
      const output = Buffer.from(outImg.data, 'base64');
      await r2Storage.putGenerated(fname, edit ? await edit.finish(output) : output, outMime);

      const meteringFields = buildReservedMeteringFields(
        billingRecord,
        'remake_visual',
        costCents,
        reservation,
        resolvedImageSize
      );

      res.json({
        imageUrl: `/generated/${fname}`,
        mode,
        layerKind,
        imageSize: resolvedImageSize,
        model: GEMINI_IMAGE_MODEL,
        ...meteringFields,
      });
    } catch (err) {
      if (reservation) await reservation.refund();
      const msg = err instanceof Error ? err.message : 'Nano Banana 3 重做失败';
      res.status(500).json({ error: msg });
    }
  });

  // 3e. Nano Banana 3 Multi-Aspect AI Reframe / Outpaint (9:16 | 3:4 | 16:9 | 1:1)
  app.post('/api/ai/reframe', async (req, res) => {
    let reservation: CreditReservation | null = null;
    try {
      const {
        userImageUrl = '',
        targetAspectRatio = '9:16',
        imageSize,
        appName = 'App',
        platform = 'apple',
        visualTrack = 'game_popout',
        brandIngredients,
        ownerId,
        locale = 'en',
      } = req.body as {
        userImageUrl?: string;
        targetAspectRatio?: '9:16' | '3:4' | '16:9' | '1:1';
        imageSize?: ImageResolutionTier;
        appName?: string;
        platform?: PlatformId;
        visualTrack?: string;
        brandIngredients?: BrandIngredientsKit;
        ownerId?: string;
        locale?: 'en' | 'zh';
      };

      const validRatios = ['9:16', '3:4', '16:9', '1:1'] as const;
      const aspectRatio = validRatios.includes(targetAspectRatio) ? targetAspectRatio : '9:16';

      const userImg = await resolveImageAnySource(userImageUrl);
      if (!userImg) {
        res.status(400).json({
          error: locale === 'zh' ? '未能读取当前图片，请先上传或生成画面。' : 'Could not load source image for reframing.',
        });
        return;
      }

      const requestedImageSize = parseRequestedImageSize(imageSize);
      const resolvedImageSize = normalizeImageSizeTier(imageSize);
      const costCents = getRemakeVisualCostCents(requestedImageSize);
      const billingRecord = await resolveRestBillingRecord(req, ownerId, res);

      const reframeModeration = await screenPromptWithCreemModeration({
        prompt: `Store visual reframe (${platform} ${aspectRatio} ${visualTrack}) for ${appName}`,
        externalId: `reframe_${ownerId || 'anon'}_${Date.now()}`,
      });
      if (!reframeModeration.allowed) {
        res.status(403).json({
          error: reframeModeration.reason || 'Content blocked by Creem Moderation API.',
          moderationId: reframeModeration.moderationId,
        });
        return;
      }

      const reserved = await reserveRestCreditsOr402(res, billingRecord, costCents, 'reframe', reframeModeration.moderationId);
      if (!reserved.ok) {
        return;
      }
      reservation = reserved;

      const brandResolution = await resolveBrandIngredientsInputs(brandIngredients, 1);

      const platformGuard =
        platform === 'google_play'
          ? 'Strictly NO iPhone Dynamic Island, NO iOS Home Indicator, opaque commercial artwork.'
          : platform === 'harmonyos'
            ? 'Strictly NO Apple hardware frame, NO iPhone notch, NO cross-store logos, opaque artwork.'
            : 'Apple App Store commercial aesthetic, frameless high-craft presentation, opaque artwork.';

      const prompt = `Seamlessly reframe and outpaint this commercial store listing visual for "${appName}" (${visualTrack}, ${platform}) to target aspect ratio ${aspectRatio}.
Rules:
- Keep the core app UI / hero subject crisp, centered, and uncropped within the new ${aspectRatio} frame.
- Intelligently extend the background environment, studio lighting, gradients, and depth to fill the ${aspectRatio} canvas cleanly without stretching or distorting UI controls.
- Maintain clean upper headroom and high thumbnail legibility.${brandResolution.promptBlock}
${platformGuard}`;

      const inputParts: AiInputContent[] = [
        { type: 'image', mime_type: userImg.mimeType, data: userImg.data },
        ...brandResolution.imageParts,
        { type: 'text', text: prompt },
      ];

      const ai = getAiClient();
      const interaction = await ai.interactions.create({
        model: GEMINI_IMAGE_MODEL,
        input: inputParts,
        response_format: {
          type: 'image',
          mime_type: 'image/png',
          aspect_ratio: aspectRatio,
          image_size: resolvedImageSize,
        },
        store: false,
      });

      const outImg = interaction.output_image;
      if (!outImg?.data) {
        throw new Error(`Nano Banana 3 reframe did not return an image (${interaction.status ?? 'unknown'}).`);
      }

      const fname = `nb3_reframe_${Date.now()}_${crypto.randomBytes(16).toString('hex')}.png`;
      await r2Storage.putGenerated(fname, Buffer.from(outImg.data, 'base64'), 'image/png');

      const meteringFields = buildReservedMeteringFields(
        billingRecord,
        'reframe',
        costCents,
        reservation,
        resolvedImageSize
      );

      res.json({
        imageUrl: `/generated/${fname}`,
        aspectRatio,
        imageSize: resolvedImageSize,
        model: GEMINI_IMAGE_MODEL,
        ...meteringFields,
      });
    } catch (err) {
      if (reservation) await reservation.refund();
      const msg = err instanceof Error ? err.message : 'AI Reframe failed';
      res.status(500).json({ error: msg });
    }
  });

  // 3f. Nano Banana 3 RGBA Layer Decomposition (3-6 full-canvas registered PNG layers or transparent cutout)
  app.post('/api/ai/decompose-layers', async (req, res) => {
    let reservation: CreditReservation | null = null;
    try {
      const {
        userImageUrl = '',
        platform = 'apple',
        aspectRatio: requestedAspectRatio = '9:16',
        imageSize = '1K',
        mode = 'layers',
        ownerId,
      } = req.body as {
        userImageUrl?: string;
        platform?: PlatformId;
        aspectRatio?: '1:1' | '9:16' | '16:9' | '3:4';
        imageSize?: '1K' | '2K' | '4K';
        mode?: 'layers' | 'cutout';
        ownerId?: string;
      };

      const decomposeModeration = await screenPromptWithCreemModeration({
        prompt: `Store visual RGBA layer decomposition (${platform} ${mode} ${requestedAspectRatio})`,
        externalId: `decompose_${ownerId || 'anon'}_${Date.now()}`,
      });
      if (!decomposeModeration.allowed) {
        res.status(403).json({
          error: decomposeModeration.reason || 'Content blocked by Creem Moderation API.',
          moderationId: decomposeModeration.moderationId,
        });
        return;
      }

      const userImg = await resolveImageAnySource(userImageUrl);
      if (!userImg) {
        res.status(400).json({ error: 'Could not load source image for RGBA layer decomposition.' });
        return;
      }

      const validAspectRatios = ['1:1', '9:16', '16:9', '3:4'] as const;
      const aspectRatio = validAspectRatios.includes(requestedAspectRatio)
        ? requestedAspectRatio
        : '9:16';
      const validSizes = ['1K', '2K', '4K'] as const;
      const resolvedImageSize: ImageResolutionTier = validSizes.includes(imageSize as '1K' | '2K' | '4K')
        ? (imageSize as '1K' | '2K' | '4K')
        : '1K';
      const validMode: 'layers' | 'cutout' = mode === 'cutout' ? 'cutout' : 'layers';

      const costCents = getLayerDecomposeCostCredits(validMode, resolvedImageSize);
      const billingRecord = await resolveRestBillingRecord(req, ownerId, res);
      const reserved = await reserveRestCreditsOr402(
        res,
        billingRecord,
        costCents,
        `layer_decompose_${validMode}_${resolvedImageSize}`,
        decomposeModeration.moderationId
      );
      if (!reserved.ok) {
        return;
      }
      reservation = reserved;

      const prompt =
        validMode === 'cutout'
          ? `Extract the primary foreground subject / UI composition from this ${platform} store asset onto a clean transparent RGBA PNG cutout. Keep exact full-canvas registration and coordinates without re-centering or cropping, with crisp alpha edges.`
          : `Decompose this ${platform} store listing asset into 4 distinct, full-canvas pixel-registered PNG layers (do NOT re-center, crop, or scale any layer):
- Layer 0 (background): Clean opaque amodal inpainted background plate with all foreground subjects, UI frames, VFX, and text seamlessly removed and background filled.
- Layer 1 (subject): Primary foreground hero / gameplay / app UI layer on a transparent RGBA background.
- Layer 2 (vfx): Floating props, glowing VFX, particles, or device accents on a transparent RGBA background.
- Layer 3 (typography): Any headline text, callout banner, or ribbon overlay on a transparent RGBA background.
Output each layer as a separate image in exact z-order (Layer 0 first, followed by transparent RGBA foreground layers) and briefly label each layer in text.`;

      const ai = getAiClient();
      const interaction = await ai.interactions.create({
        model: GEMINI_IMAGE_MODEL,
        input: [
          { type: 'image', mime_type: userImg.mimeType, data: userImg.data },
          { type: 'text', text: prompt },
        ],
        response_modalities: ['text', 'image'],
        generation_config: { thinking_level: 'high' },
        response_format: {
          type: 'image',
          mime_type: 'image/png',
          aspect_ratio: aspectRatio,
          image_size: resolvedImageSize,
          background: validMode === 'cutout' ? 'transparent' : 'auto',
        },
        store: false,
      });

      const collected: Array<{ data: string; hintText: string }> = [];
      for (const step of interaction.steps ?? []) {
        if (step.type !== 'model_output') continue;
        let runningText = '';
        for (const block of step.content ?? []) {
          if (block.type === 'text' && block.text) {
            runningText = `${runningText} ${block.text}`.trim();
          } else if (block.type === 'image' && block.data) {
            collected.push({ data: block.data, hintText: runningText });
            runningText = '';
          }
        }
      }

      if (collected.length === 0 && interaction.output_image?.data) {
        collected.push({
          data: interaction.output_image.data,
          hintText: interaction.output_text || '',
        });
      }

      if (collected.length === 0) {
        throw new Error(
          `Nano Banana 3 layer decomposition did not return any layer images (${interaction.status ?? 'unknown'}).`
        );
      }

      const ts = Date.now();
      const layers: DecomposedLayer[] = await Promise.all(
        collected.map(async (item, i) => {
          const fname = `nb3_layer_${i}_${ts}_${crypto.randomBytes(16).toString('hex')}.png`;
          await r2Storage.putGenerated(fname, Buffer.from(item.data, 'base64'), 'image/png');

          const role = inferLayerRoleFromText(item.hintText, i, validMode);
          const hasAlpha = validMode === 'cutout' ? true : i > 0;
          const defaultLabels: Record<DecomposedLayerRole, string> = {
            background: 'Background Plate',
            subject: 'Foreground Subject / UI',
            vfx: 'VFX & Props',
            ui: 'UI / Callout Banner',
            typography: 'Typography Overlay',
            other: `Layer ${i + 1}`,
          };

          return {
            id: `layer_${i}_${ts}`,
            index: i,
            role,
            label: defaultLabels[role],
            imageUrl: `/generated/${fname}`,
            mimeType: 'image/png' as const,
            hasAlpha,
            visible: true,
          };
        })
      );

      const meteringFields = buildReservedMeteringFields(
        billingRecord,
        `layer_decompose_${validMode}_${resolvedImageSize}`,
        costCents,
        reservation,
        resolvedImageSize
      );

      res.json({
        layers,
        model: GEMINI_IMAGE_MODEL,
        ...meteringFields,
      });
    } catch (err) {
      if (reservation) await reservation.refund();
      const msg = err instanceof Error ? err.message : 'RGBA layer decomposition failed';
      res.status(500).json({ error: msg });
    }
  });

  // 3g. Auto-Detect Editable Store Poster Elements (Bounding Boxes 0..1000 -> 0..100%)
  app.post('/api/ai/detect-elements', async (req, res) => {
    try {
      if (!checkFreeAiRateLimitOr429(req, res, 'detect_elements', 60)) {
        return;
      }
      const {
        imageUrl = '',
        platform = 'apple',
        slotIndex = 1,
        locale = 'en',
        ownerId,
      } = req.body as {
        imageUrl?: string;
        platform?: PlatformId;
        slotIndex?: number;
        locale?: 'en' | 'zh';
        ownerId?: string;
      };

      const img = await resolveImageAnySource(imageUrl);
      if (!img) {
        res.status(400).json({
          error: locale === 'zh' ? '未能读取图片，无法识别可编辑元素。' : 'Could not load image for element detection.',
        });
        return;
      }

      const billingRecord = await resolveRestBillingRecord(req, ownerId, res);
      const rawBuffer = Buffer.from(img.data, 'base64');
      const cacheKey = ElementDetectionCache.buildKey(rawBuffer, locale, GEMINI_TEXT_MODEL);

      const { elements, cached } = await elementDetectionCache.getOrCompute(cacheKey, async () => {
        const ai = getAiClient();
        let detectData = img.data;
        let detectMime = img.mimeType;
        try {
          const resized = await sharp(rawBuffer)
            .rotate()
            .resize({ width: 768, height: 768, fit: 'inside', withoutEnlargement: true })
            .jpeg({ quality: 82 })
            .toBuffer();
          detectData = resized.toString('base64');
          detectMime = 'image/jpeg';
        } catch {
          /* Fall back to original image bytes if sharp cannot decode. */
        }

        const prompt = `Detect all key editable visual elements in this ${platform} store listing image (Slot ${slotIndex}).
Classify each element's layerKind as one of: "headline", "banner", "gameplay", "vfx", "background".
For each element, output a tight bounding box box_2d as [ymin, xmin, ymax, xmax] normalized from 0 to 1000 (where 0 is top/left edge and 1000 is bottom/right edge), plus a short human-readable label (${locale === 'zh' ? 'Chinese' : 'English'}) and confidence (0..1).
Return up to 8 distinct elements in JSON. Prefer individual objects, labels, characters, controls and separate headline and subtitle boxes over the entire interface. Avoid the full canvas.`;

        const interaction = await ai.interactions.create({
          model: GEMINI_TEXT_MODEL,
          input: [
            { type: 'image', mime_type: detectMime, data: detectData },
            { type: 'text', text: prompt },
          ],
          generation_config: { thinking_level: 'low' },
          store: false,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                elements: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      label: { type: 'string' },
                      layerKind: {
                        type: 'string',
                        enum: ['background', 'gameplay', 'vfx', 'banner', 'headline'],
                      },
                      box_2d: {
                        type: 'array',
                        items: { type: 'number' },
                      },
                      confidence: { type: 'number' },
                    },
                    required: ['label', 'layerKind', 'box_2d'],
                  },
                },
              },
              required: ['elements'],
            },
          },
        });

        const rawJson = interaction.output_text?.trim();
        if (!rawJson) {
          throw new Error('Element detection returned empty JSON.');
        }
        const parsed = JSON.parse(rawJson) as {
          elements?: Array<{
            label?: string;
            layerKind?: VisualLayerKind;
            box_2d?: number[];
            confidence?: number;
          }>;
        };

        const clamp0100 = (n: number) => Math.max(0, Math.min(100, Number.isFinite(n) ? n : 0));
        const validKinds: VisualLayerKind[] = ['background', 'gameplay', 'vfx', 'banner', 'headline'];

        return (parsed.elements || [])
          .filter((el) => Array.isArray(el.box_2d) && el.box_2d.length >= 4)
          .slice(0, 10)
          .map((el, idx) => {
            const [ymin, xmin, ymax, xmax] = el.box_2d!;
            const y1 = clamp0100(ymin / 10);
            const x1 = clamp0100(xmin / 10);
            const y2 = clamp0100(ymax / 10);
            const x2 = clamp0100(xmax / 10);
            const x = Math.round(Math.min(x1, x2) * 10) / 10;
            const y = Math.round(Math.min(y1, y2) * 10) / 10;
            const w = Math.max(2, Math.min(100 - x, Math.round(Math.abs(x2 - x1) * 10) / 10));
            const h = Math.max(2, Math.min(100 - y, Math.round(Math.abs(y2 - y1) * 10) / 10));

            const layerKind: VisualLayerKind =
              el.layerKind && validKinds.includes(el.layerKind) ? el.layerKind : 'gameplay';

            return {
              id: `el_${idx}_${Date.now()}`,
              label: String(el.label || layerKind).trim().slice(0, 60),
              layerKind,
              box: { x, y, w, h },
              confidence:
                typeof el.confidence === 'number'
                  ? Math.max(0, Math.min(1, el.confidence))
                  : undefined,
            };
          });
      });

      const freeReservation: CreditReservation = {
        ok: true,
        reserved: false,
        balanceCents: billingRecord?.balanceCents,
        refund: async () => {},
      };
      const meteringFields = buildReservedMeteringFields(
        billingRecord,
        'detect_elements',
        CREDIT_COSTS_CENTS.free_tool,
        freeReservation
      );

      res.setHeader('X-Detection-Cache', cached ? 'HIT' : 'MISS');
      res.json({
        elements,
        cached,
        ...meteringFields,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Element detection failed';
      res.status(500).json({ error: msg });
    }
  });

  // 3h. 1-Call Multi-Locale Batch Translation (1..85 App Store / Google Play Locales)
  app.post('/api/ai/translate-batch', async (req, res) => {
    let reservation: CreditReservation | null = null;
    try {
      const {
        platform = 'apple',
        appName = 'App',
        sourceLocale = 'en-US',
        targetLocales = [],
        slots = [],
        metadata,
        ownerId,
      } = req.body as {
        platform?: PlatformId;
        appName?: string;
        sourceLocale?: string;
        targetLocales?: string[];
        slots?: Array<{ slotIndex: number; headline: string; subline: string }>;
        metadata?: { title?: string; subtitle?: string; description?: string };
        ownerId?: string;
      };

      const cleanedLocales = Array.from(
        new Set(
          (Array.isArray(targetLocales) ? targetLocales : [])
            .map((c) => String(c || '').trim())
            .filter(Boolean)
        )
      ).slice(0, 85);

      if (cleanedLocales.length === 0) {
        res.status(400).json({ error: 'Please provide at least 1 target locale in targetLocales.' });
        return;
      }

      const normalizedSlots = (Array.isArray(slots) ? slots : [])
        .slice(0, 5)
        .map((s, idx) => ({
          slotIndex: typeof s.slotIndex === 'number' && s.slotIndex > 0 ? s.slotIndex : idx + 1,
          headline: String(s.headline || '').trim(),
          subline: String(s.subline || '').trim(),
        }));

      const includeFullDescription =
        cleanedLocales.length <= 10 && Boolean(metadata?.description?.trim());

      const capGuide =
        platform === 'apple'
          ? 'Apple App Store caps: appTitle <= 30 chars, appSubtitle <= 30 chars.'
          : platform === 'google_play'
            ? 'Google Play caps: appTitle <= 30 chars, appSubtitle (shortDescription) <= 80 chars.'
            : 'HarmonyOS caps: appTitle <= 30 chars, appSubtitle (briefIntro) <= 17 chars.';

      const prompt = `You are a senior App Store & Google Play ASO localization director.
Translate and culturally adapt the store listing copy for "${appName}" from source locale "${sourceLocale}" into ALL ${cleanedLocales.length} target locales in ONE response:
Target locales: ${cleanedLocales.join(', ')}

Rules:
1. ${capGuide}
2. Keep screenshot slot headlines punchy (2-5 words, high-contrast scannable marketing hooks) and sublines concise.
3. Return an entry for EVERY requested locale using its exact locale code from the target locales list.
4. ${includeFullDescription ? 'Translate appTitle, appSubtitle, and appDescription (up to 4000 chars) cleanly.' : 'Translate appTitle and appSubtitle cleanly; omit appDescription to keep payload compact.'}

Source Metadata:
- Title: ${metadata?.title || appName}
- Subtitle: ${metadata?.subtitle || ''}
${includeFullDescription ? `- Description:\n${String(metadata?.description || '').slice(0, 4000)}` : ''}

Source Screenshot Slots:
${normalizedSlots.map((s) => `Slot ${s.slotIndex}: headline="${s.headline}" | subline="${s.subline}"`).join('\n')}`;

      const billingRecord = await resolveRestBillingRecord(req, ownerId, res);
      const translateCostCents = getTranslateBatchCostCredits(cleanedLocales.length);
      if (translateCostCents === 0) {
        if (!checkFreeAiRateLimitOr429(req, res, 'translate_batch_free', 20)) {
          return;
        }
      }
      // Paid text tool: screen the user-supplied listing copy before debiting the `generation` wallet.
      const translateModeration = await screenPromptWithCreemModeration({
        prompt: [
          appName,
          ...slots.map((slot) => `${slot.headline} ${slot.subline}`),
          metadata?.subtitle,
          metadata?.description,
        ]
          .filter((part) => typeof part === 'string' && part.trim())
          .join('\n'),
        externalId: `translate_batch_${ownerId || 'anon'}_${Date.now()}`,
      });
      if (!translateModeration.allowed) {
        res.status(403).json({
          error: translateModeration.reason || 'Content blocked by Creem Moderation API.',
          moderationId: translateModeration.moderationId,
        });
        return;
      }
      const reserved = await reserveRestCreditsOr402(
        res,
        billingRecord,
        translateCostCents,
        `translate_batch_${cleanedLocales.length}`,
        translateModeration.moderationId
      );
      if (!reserved.ok) {
        return;
      }
      reservation = reserved;
      const ai = getAiClient();
      const interaction = await ai.interactions.create({
        model: GEMINI_TEXT_MODEL,
        input: prompt,
        generation_config: { thinking_level: 'low' },
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              translations: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    locale: { type: 'string' },
                    appTitle: { type: 'string' },
                    appSubtitle: { type: 'string' },
                    appDescription: { type: 'string' },
                    slots: {
                      type: 'array',
                      items: {
                        type: 'object',
                        properties: {
                          slotIndex: { type: 'number' },
                          headline: { type: 'string' },
                          subline: { type: 'string' },
                        },
                        required: ['slotIndex', 'headline', 'subline'],
                      },
                    },
                  },
                  required: ['locale', 'slots'],
                },
              },
            },
            required: ['translations'],
          },
        },
      });

      const rawJson = interaction.output_text?.trim();
      if (!rawJson) {
        throw new Error('Batch translation returned empty JSON.');
      }

      const parsed = JSON.parse(rawJson) as {
        translations?: Array<{
          locale?: string;
          appTitle?: string;
          appSubtitle?: string;
          appDescription?: string;
          slots?: Array<{ slotIndex?: number; headline?: string; subline?: string }>;
        }>;
      };

      const nowIso = new Date().toISOString();
      const translations: Record<string, LocaleTranslationBundle> = {};

      for (const entry of parsed.translations || []) {
        const rawLocale = String(entry.locale || '').trim();
        if (!rawLocale) continue;
        const spec = resolveLocaleSpec(rawLocale);
        const canonicalLocale = spec?.code || rawLocale;
        const bundle: LocaleTranslationBundle = {
          locale: canonicalLocale,
          dir: spec?.dir || 'ltr',
          slots: (Array.isArray(entry.slots) ? entry.slots : []).map((s, idx) => ({
            slotIndex:
              typeof s.slotIndex === 'number' && s.slotIndex > 0 ? s.slotIndex : idx + 1,
            headline: String(s.headline || '').trim(),
            subline: String(s.subline || '').trim(),
          })),
          appTitle: entry.appTitle,
          appSubtitle: entry.appSubtitle,
          appDescription:
            entry.appDescription ||
            (!includeFullDescription && metadata?.description ? metadata.description : undefined),
          translatedAtIso: nowIso,
        };
        const clamped = clampTranslationBundle(bundle, platform);
        translations[clamped.locale] = clamped;
      }

      const meteringFields = buildReservedMeteringFields(
        billingRecord,
        `translate_batch_${cleanedLocales.length}`,
        translateCostCents,
        reservation
      );

      res.json({
        translations,
        count: Object.keys(translations).length,
        ...meteringFields,
      });
    } catch (err) {
      if (reservation) await reservation.refund();
      const msg = err instanceof Error ? err.message : 'Batch translation failed';
      res.status(500).json({ error: msg });
    }
  });

  // 4. Live app-ads.txt Root Domain Probe (SSRF-hardened)
  app.post('/api/utils/check-app-ads', async (req, res) => {
    const { marketingUrl = '' } = req.body as { marketingUrl?: string };
    const check = isRootDomainHttpsUrl(marketingUrl);
    if (!check.valid) {
      res.status(400).json({ ok: false, reason: check.reason });
      return;
    }
    const parsed = new URL(marketingUrl.trim());
    const host = parsed.hostname.toLowerCase();
    // Block private IP literals, IPv6 literals, non-FQDN hosts & metadata endpoints
    if (
      !host.includes('.') ||
      host.includes(':') ||
      /^(127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[0-1])\.|0\.)/.test(host) ||
      host === 'localhost'
    ) {
      res.status(400).json({ ok: false, reason: '禁止检测内网、IPv6 或本机地址，请输入公开主域名' });
      return;
    }

    const targetUrl = `https://${host}/app-ads.txt`;
    try {
      const resp = await fetch(targetUrl, {
        method: 'GET',
        redirect: 'manual',
        headers: { 'User-Agent': 'LaunchCraft-AppAds-Verifier/1.0' },
        signal: AbortSignal.timeout(6000),
      });
      const contentType = resp.headers.get('content-type') || '';
      const text = (await resp.text()).slice(0, 600);
      const isPlain = contentType.toLowerCase().includes('text/plain');
      const ok = resp.status === 200 && isPlain && text.trim().length > 0;
      res.json({
        ok,
        url: targetUrl,
        status: resp.status,
        contentType,
        preview: text.slice(0, 240),
        reason: ok
          ? '验证通过：返回 HTTP 200 且 Content-Type 为 text/plain'
          : `状态码 HTTP ${resp.status}，Content-Type: ${contentType || '未知'}（要求 200 + text/plain 且无重定向）`,
      });
    } catch (err) {
      res.json({
        ok: false,
        url: targetUrl,
        status: 0,
        contentType: '',
        preview: '',
        reason: err instanceof Error ? `网络探测失败：${err.message}` : '网络探测失败',
      });
    }
  });

  function formatCreditsBlock(input: {
    grantedCents: number;
    balanceCents: number;
    spentCents: number;
    recentTransactions: McpKeyRecord['recentTransactions'];
  }) {
    return {
      welcomeGrantCredits: WELCOME_CREDIT_CENTS,
      welcomeGrantUsd: formatUsdFromCents(WELCOME_CREDIT_CENTS),
      grantedCents: input.grantedCents,
      balanceCents: input.balanceCents,
      spentCents: input.spentCents,
      grantedCredits: input.grantedCents,
      balanceCredits: input.balanceCents,
      spentCredits: input.spentCents,
      grantedUsd: formatUsdFromCents(input.grantedCents),
      balanceUsd: formatUsdFromCents(input.balanceCents),
      spentUsd: formatUsdFromCents(input.spentCents),
      pricing: {
        compareDiagnoseCredits: CREDIT_COSTS_CENTS.compare_diagnose,
        remakeVisualCredits: CREDIT_COSTS_CENTS.remake_visual,
        remakeVisual1kCredits: CREDIT_COSTS_CENTS.remake_visual_1k,
        remakeVisual2kCredits: CREDIT_COSTS_CENTS.remake_visual_2k,
        remakeVisual4kCredits: CREDIT_COSTS_CENTS.remake_visual_4k,
        remakeVisual8kCredits: CREDIT_COSTS_CENTS.remake_visual_8k,
        layerDecomposeCredits: CREDIT_COSTS_CENTS.layer_decompose,
        templatesAndAuditCredits: 0,
        compareDiagnoseUsd: formatUsdFromCents(CREDIT_COSTS_CENTS.compare_diagnose),
        remakeVisualUsd: formatUsdFromCents(CREDIT_COSTS_CENTS.remake_visual),
        remakeVisual1kUsd: formatUsdFromCents(CREDIT_COSTS_CENTS.remake_visual_1k),
        remakeVisual2kUsd: formatUsdFromCents(CREDIT_COSTS_CENTS.remake_visual_2k),
        remakeVisual4kUsd: formatUsdFromCents(CREDIT_COSTS_CENTS.remake_visual_4k),
        remakeVisual8kUsd: formatUsdFromCents(CREDIT_COSTS_CENTS.remake_visual_8k),
        layerDecomposeUsd: formatUsdFromCents(CREDIT_COSTS_CENTS.layer_decompose),
        templatesAndAuditUsd: '$0.00',
      },
      recentTransactions: input.recentTransactions,
    };
  }

  function formatKeyResponse(rec: McpKeyRecord, origin: string) {
    return {
      hasKey: true,
      key: rec.key,
      maskedKey: maskMcpKey(rec.key),
      ownerId: rec.ownerId,
      ownerEmail: rec.ownerEmail,
      createdAtIso: rec.createdAtIso,
      lastUsedAtIso: rec.lastUsedAtIso,
      callCount: rec.callCount,
      mcpEndpoint: `${origin}/api/mcp`,
      credits: formatCreditsBlock(rec),
    };
  }

  function isDemoPackage(project: ListingProject) {
    return project.ownerId === 'studio' && ['pkg-screwout-3d', 'pkg-focuscraft-ai'].includes(project.mcpPackageId);
  }
  function canReadPackage(project: ListingProject, key: McpKeyRecord | null) {
    return isDemoPackage(project) || (project.ownerId !== 'guest' && key?.ownerId === project.ownerId);
  }

  // 5. User MCP API Key Management & Authenticated Full-Power Web MCP Server
  app.get('/api/mcp/keys/me', async (req, res) => {
    const ownerId = safePackageId(res.locals.account.uid);
    if (!ownerId) {
      res.status(400).json({ error: 'Invalid ownerId' });
      return;
    }
    try {
      const origin = getTrustedRequestOrigin(req);
      const snapshot = await d1Store.getUserBillingSnapshot(ownerId);
      if (!snapshot) {
        const user = await d1Store.ensureUserPlaceholder(
          ownerId,
          res.locals.account.email || '',
          res.locals.account.name || ''
        );
        res.json({
          hasKey: false,
          mcpEndpoint: `${origin}/api/mcp`,
          welcomeBonusCredits: WELCOME_CREDIT_CENTS,
          welcomeBonusUsd: formatUsdFromCents(WELCOME_CREDIT_CENTS),
          credits: formatCreditsBlock({
            grantedCents: user.grantedCents,
            balanceCents: user.balanceCents,
            spentCents: user.spentCents,
            recentTransactions: await d1Store.getRecentTransactions(user.id, 20),
          }),
        });
        return;
      }
      if (!snapshot.activeKey) {
        res.json({
          hasKey: false,
          mcpEndpoint: `${origin}/api/mcp`,
          welcomeBonusCredits: WELCOME_CREDIT_CENTS,
          welcomeBonusUsd: formatUsdFromCents(WELCOME_CREDIT_CENTS),
          credits: formatCreditsBlock({
            grantedCents: snapshot.user.grantedCents,
            balanceCents: snapshot.user.balanceCents,
            spentCents: snapshot.user.spentCents,
            recentTransactions: snapshot.recentTransactions,
          }),
        });
        return;
      }
      const { credits, maskedKey } = formatKeyResponse(snapshot.activeKey, origin);
      res.json({ hasKey: true, credits, maskedKey });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load key info.' });
    }
  });

  app.post('/api/mcp/keys/issue', async (req, res) => {
    const { ownerId: rawOwner = '', ownerEmail = '', ownerName = '' } = req.body as {
      ownerId?: string;
      ownerEmail?: string;
      ownerName?: string;
    };
    const ownerId = safePackageId(rawOwner);
    if (!ownerId) {
      res.status(400).json({ error: `请先登录后再领取专属 MCP API Key 与 ${WELCOME_CREDIT_CENTS} 积分新用户额度` });
      return;
    }
    try {
      const rec = await d1Store.issueOrGetMcpKey(
        ownerId,
        String(ownerEmail || '').slice(0, 200),
        String(ownerName || '').slice(0, 120)
      );
      const origin = getTrustedRequestOrigin(req);
      res.json(formatKeyResponse(rec, origin));
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to issue MCP key.' });
    }
  });

  app.post('/api/mcp/keys/rotate', async (req, res) => {
    const { ownerId: rawOwner = '', ownerEmail = '', ownerName = '' } = req.body as {
      ownerId?: string;
      ownerEmail?: string;
      ownerName?: string;
    };
    const ownerId = safePackageId(rawOwner);
    if (!ownerId) {
      res.status(400).json({ error: 'Invalid ownerId' });
      return;
    }
    try {
      const rec = await d1Store.rotateMcpKey(
        ownerId,
        String(ownerEmail || '').slice(0, 200),
        String(ownerName || '').slice(0, 120)
      );
      const origin = getTrustedRequestOrigin(req);
      res.json(formatKeyResponse(rec, origin));
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to rotate MCP key.' });
    }
  });

  const ALL_MCP_TOOL_DEFS = [
    {
      name: 'search_store_templates',
      description:
        'Search 250+ real published App Store & Google Play top-chart templates (games & apps) by keyword or sector. Returns real icons, ratings, store URLs, and real screenshots.',
      inputSchema: {
        type: 'object',
        properties: {
          query: { type: 'string', description: 'Optional keyword (e.g. screw, puzzle, notion, fitness)' },
          sector: { type: 'string', enum: ['all', 'game', 'productivity', 'consumer'] },
          limit: { type: 'number', description: 'Max results (default 10, max 30)' },
        },
      },
    },
    {
      name: 'get_template_teardown',
      description:
        'Return the full 5-slot per-screenshot composition guide, conversion psychology (why this works), replication steps, copy strategy, and real published screenshots for any template ID.',
      inputSchema: {
        type: 'object',
        properties: {
          templateId: { type: 'string', description: 'Template ID from search_store_templates (e.g. tpl_screw_jam_benchmark)' },
        },
        required: ['templateId'],
      },
    },
    {
      name: 'import_real_app_template',
      description:
        'Fetch ANY live published App Store URL/ID or Google Play URL and convert it into a reusable 5-slot template with real screenshots and guidance.',
      inputSchema: {
        type: 'object',
        properties: {
          queryOrUrl: { type: 'string', description: 'App Store URL/ID or Google Play URL' },
          country: { type: 'string', enum: ['us', 'cn', 'jp', 'gb'] },
        },
        required: ['queryOrUrl'],
      },
    },
    {
      name: 'compare_and_diagnose_screenshot',
      description:
        'Run Gemini multimodal comparison between a user screenshot and a real top-chart benchmark template slot to get a 0-100 score, strengths, weaknesses, upgrade plan, 4 visual layers, and remake prompt.',
      inputSchema: {
        type: 'object',
        properties: {
          userImageUrl: { type: 'string', description: 'Local /src/assets/images/..., /generated/..., or data:image/... URL' },
          templateId: { type: 'string', description: 'Benchmark template ID (e.g. tpl_screw_jam_benchmark)' },
          slotIndex: { type: 'number', description: 'Slot 1..5' },
          appName: { type: 'string' },
          platform: { type: 'string', enum: ['apple', 'google_play', 'harmonyos'] },
          locale: { type: 'string', enum: ['zh', 'en'] },
        },
        required: ['userImageUrl'],
      },
    },
    {
      name: 'remake_store_visual',
      description:
        'Use Nano Banana 3 to generate an upgraded commercial store visual (full_remake or layered/local-region layer_edit) strictly preserving the user app art style. Supports 1K/2K/4K/8K, lossless PNG masks, fromBox->toBox moves, and Brand Ingredients Kit.',
      inputSchema: {
        type: 'object',
        properties: {
          mode: { type: 'string', enum: ['full_remake', 'layer_edit'] },
          userImageUrl: { type: 'string' },
          appName: { type: 'string' },
          platform: { type: 'string', enum: ['apple', 'google_play', 'harmonyos'] },
          targetKind: { type: 'string', enum: ['screenshot', 'ipad_screenshot', 'icon', 'feature_graphic', 'header'] },
          aspectRatio: { type: 'string', enum: ['1:1', '9:16', '16:9', '3:4'] },
          imageSize: { type: 'string', enum: ['1K', '2K', '4K', '8K'] },
          slotIndex: { type: 'number' },
          remakePrompt: { type: 'string' },
          layerKind: { type: 'string', enum: ['background', 'gameplay', 'vfx', 'banner', 'headline'] },
          layerInstruction: { type: 'string' },
          regionBox: { type: 'object' },
          maskDataUrl: { type: 'string' },
          moveInstruction: { type: 'object' },
          brandIngredients: { type: 'object' },
          headline: { type: 'string' },
        },
        required: ['userImageUrl'],
      },
    },
    {
      name: 'decompose_visual_layers',
      description:
        'Split a store screenshot or remake into separate full-canvas registered PNG layers (opaque background plate + transparent RGBA foreground subject/UI/VFX/typography layers) using Nano Banana 3.',
      inputSchema: {
        type: 'object',
        properties: {
          userImageUrl: { type: 'string' },
          platform: { type: 'string', enum: ['apple', 'google_play', 'harmonyos'] },
          aspectRatio: { type: 'string', enum: ['1:1', '9:16', '16:9', '3:4'] },
          imageSize: { type: 'string', enum: ['1K', '2K', '4K'] },
          mode: { type: 'string', enum: ['layers', 'cutout'] },
        },
        required: ['userImageUrl'],
      },
    },
    {
      name: 'reframe_store_visual',
      description:
        'Outpaint and reframe an existing store visual cleanly to another target aspect ratio (9:16, 3:4, 16:9, 1:1) using Nano Banana 3 with optional Brand Ingredients Kit cohesion.',
      inputSchema: {
        type: 'object',
        properties: {
          userImageUrl: { type: 'string' },
          targetAspectRatio: { type: 'string', enum: ['9:16', '3:4', '16:9', '1:1'] },
          imageSize: { type: 'string', enum: ['1K', '2K', '4K', '8K'] },
          appName: { type: 'string' },
          platform: { type: 'string', enum: ['apple', 'google_play', 'harmonyos'] },
          visualTrack: { type: 'string', enum: ['game_popout', 'app_editorial'] },
          brandIngredients: { type: 'object' },
        },
        required: ['userImageUrl', 'targetAspectRatio'],
      },
    },
    {
      name: 'localize_listing_batch',
      description:
        'Translate and culturally adapt all 5 store screenshot headlines/sublines and store metadata across up to 85 App Store & Google Play locales in 1 fast Gemini call, enforcing platform character caps.',
      inputSchema: {
        type: 'object',
        properties: {
          platform: { type: 'string', enum: ['apple', 'google_play', 'harmonyos'] },
          appName: { type: 'string' },
          sourceLocale: { type: 'string' },
          targetLocales: { type: 'array', items: { type: 'string' } },
          slots: { type: 'array', items: { type: 'object' } },
          metadata: { type: 'object' },
        },
        required: ['targetLocales', 'slots'],
      },
    },
    {
      name: 'get_listing_package',
      description:
        'Return the complete multi-platform listing-package.json (Apple App Store, Google Play, HarmonyOS AppGallery metadata, legal URLs, app-ads.txt, and exact asset dimensions/URLs).',
      inputSchema: { type: 'object', properties: { packageId: { type: 'string' } }, required: [] },
    },
    {
      name: 'get_audit_manifest',
      description:
        'Return the structured audit-manifest.json with GO/NO_GO status and all metadata, asset, and compliance checks.',
      inputSchema: { type: 'object', properties: { packageId: { type: 'string' } }, required: [] },
    },
    {
      name: 'validate_store_compliance',
      description:
        'Run automated pre-flight store compliance checks filtered by platform (apple, google_play, harmonyos, or all).',
      inputSchema: {
        type: 'object',
        properties: {
          platform: { type: 'string', enum: ['all', 'apple', 'google_play', 'harmonyos'] },
          packageId: { type: 'string' },
        },
      },
    },
    {
      name: 'get_platform_asset_specs',
      description:
        'Return exact pixel dimensions, safe zones, and hard rejection redlines for Apple App Store, Google Play, or HarmonyOS AppGallery.',
      inputSchema: {
        type: 'object',
        properties: { platform: { type: 'string', enum: ['apple', 'google_play', 'harmonyos'] } },
        required: ['platform'],
      },
    },
    {
      name: 'get_account_credits',
      description:
        `Check your remaining LaunchCraft credit balance (every new account receives ${WELCOME_CREDIT_CENTS} free welcome credits), per-tool pricing, and recent usage ledger.`,
      inputSchema: { type: 'object', properties: {}, required: [] },
    },
    {
      name: 'export_fastlane_metadata',
      description:
        'Return a file-path-to-content map ready to write into Fastlane / App Store Connect / Play Console / HarmonyOS submission folders.',
      inputSchema: { type: 'object', properties: { packageId: { type: 'string' } }, required: [] },
    },
    {
      name: 'upload_store_listing',
      description:
        'Dry-run verify or push localized metadata directly to App Store Connect API v1 or Google Play Android Publisher v3.',
      inputSchema: {
        type: 'object',
        properties: {
          packageId: { type: 'string' },
          store: { type: 'string', enum: ['apple', 'google_play'] },
          dryRun: { type: 'boolean', description: 'Default true. Set false with credentials to push live.' },
          credentials: {
            type: 'object',
            description: 'ASC (issuerId, keyId, privateKeyPem, appId/bundleId) or Google Play (clientEmail, privateKeyPem, packageName).',
          },
        },
        required: ['store'],
      },
    },
    {
      name: 'generate_app_preview_video',
      description:
        'Generate a 3-10s 720p (20 credits/s; 120 credits for 6s) or 1080p (30 credits/s; 180 credits for 6s) App Store / Google Play Preview video from first/last keyframe screenshots using Gemini Omni 1.2 Flash.',
      inputSchema: {
        type: 'object',
        properties: {
          firstFrameUrl: { type: 'string' },
          lastFrameUrl: { type: 'string' },
          prompt: { type: 'string' },
          aspectRatio: { type: 'string', enum: ['9:16', '16:9'] },
          resolution: { type: 'string', enum: ['720p', '1080p'] },
          durationSec: { type: 'number' },
        },
        required: ['firstFrameUrl'],
      },
    },
  ];

  async function handleMcpJsonRpc(
    req: express.Request,
    res: express.Response,
    defaultProject: ListingProject,
    requireApiKey: boolean
  ) {
    const rawKey = extractBearerOrHeaderKey(
      {
        authorization: req.get('authorization'),
        'x-launchcraft-key': req.get('x-launchcraft-key'),
        'x-api-key': req.get('x-api-key'),
      },
      typeof req.query.apiKey === 'string' ? req.query.apiKey : undefined
    );

    const { id = 1, method, params = {} } = req.body as {
      id?: string | number | null;
      method?: string;
      params?: Record<string, unknown>;
    };

    let verifiedRecord: D1BillingRecord | null = null;
    if (requireApiKey) {
      if (!rawKey) {
        res.status(401).json({
          jsonrpc: '2.0',
          id,
          error: {
            code: -32001,
            message: `Missing MCP API Key. Sign in to LaunchCraft to get your lc_live_... key (${WELCOME_CREDIT_CENTS} free credits included) and pass Authorization: Bearer <key>.`,
          },
        });
        return;
      }
      verifiedRecord = await d1Store.verifyAndTouchMcpKey(rawKey);
      if (!verifiedRecord) {
        res.status(401).json({
          jsonrpc: '2.0',
          id,
          error: {
            code: -32001,
            message: 'Invalid or revoked LaunchCraft MCP API Key.',
          },
        });
        return;
      }
    } else if (rawKey) {
      verifiedRecord = await d1Store.verifyAndTouchMcpKey(rawKey);
    }

    const origin = getTrustedRequestOrigin(req);
    if (!canReadPackage(defaultProject, verifiedRecord)) {
      res.status(403).json({ jsonrpc: '2.0', id, error: { code: -32003, message: 'Project access denied.' } });
      return;
    }
    const pkgId = defaultProject.mcpPackageId;

    if (method === 'initialize') {
      res.json({
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion: '2025-03-26',
          capabilities: { tools: { listChanged: false }, resources: { listChanged: false } },
          serverInfo: {
            name: requireApiKey ? 'launchcraft-studio-mcp' : `launchcraft-${defaultProject.slug}`,
            version: '2.1.0',
          },
        },
      });
      return;
    }

    if (method === 'notifications/initialized') {
      res.status(202).end();
      return;
    }

    if (method === 'tools/list') {
      res.json({
        jsonrpc: '2.0',
        id,
        result: { tools: ALL_MCP_TOOL_DEFS },
      });
      return;
    }

    if (method === 'tools/call') {
      const toolName = String(params.name || '');
      const args = (params.arguments as Record<string, unknown>) || {};
      const argPkgId = safePackageId(String(args.packageId || ''));
      const project = argPkgId ? await resolveMcpPackage(argPkgId) : defaultProject;
      if (!project) {
        res.status(404).json({ jsonrpc: '2.0', id, error: { code: -32004, message: 'Publish this project to MCP first.' } });
        return;
      }
      if (!canReadPackage(project, verifiedRecord)) {
        res.status(403).json({ jsonrpc: '2.0', id, error: { code: -32003, message: 'Project access denied.' } });
        return;
      }
      const allKnownTemplates = [...CURATED_TEMPLATES, ...LIVE_CATALOG_TEMPLATES];
      const toolCostCents =
        toolName === 'compare_and_diagnose_screenshot'
          ? CREDIT_COSTS_CENTS.compare_diagnose
          : toolName === 'remake_store_visual' || toolName === 'reframe_store_visual'
            ? getRemakeVisualCostCents(typeof args.imageSize === 'string' ? args.imageSize : undefined)
            : toolName === 'decompose_visual_layers'
              ? getLayerDecomposeCostCredits(
                  typeof args.mode === 'string' ? args.mode : 'layers',
                  typeof args.imageSize === 'string' ? args.imageSize : '1K'
                )
              : toolName === 'generate_app_preview_video'
                ? getPreviewVideoCostCredits(
                    args.resolution === '720p' ? '720p' : '1080p',
                    Number(args.durationSec || 6)
                  )
                : toolName === 'localize_listing_batch'
                  ? getTranslateBatchCostCredits(
                      Array.isArray(args.targetLocales) ? args.targetLocales.length : 0
                    )
                  : CREDIT_COSTS_CENTS.free_tool;

      // Every paid tool must be screened before its debit: the `generation` wallet only debits with a moderation result.
      let mcpModerationId: string | undefined;
      if (toolCostCents > 0) {
        const toolModeration = await screenPromptWithCreemModeration({
          prompt: mcpToolModerationPrompt(toolName, args, project.name),
          externalId: `mcp_${toolName}_${verifiedRecord?.userId || 'anon'}_${Date.now()}`,
        });
        if (!toolModeration.allowed) {
          res.status(403).json({
            jsonrpc: '2.0',
            id,
            error: {
              code: -32005,
              message: toolModeration.reason || 'Content blocked by Creem Moderation API.',
              data: { moderationId: toolModeration.moderationId },
            },
          });
          return;
        }
        mcpModerationId = toolModeration.moderationId;
      }

      let nextBalanceCents = verifiedRecord?.balanceCents;
      let reservedMcpCharge = false;
      let mcpProviderTxnId: string | undefined;
      if (verifiedRecord && toolCostCents > 0) {
        const preCharged = await d1Store.chargeCredits({
          userId: verifiedRecord.userId,
          mcpKeyId: verifiedRecord.mcpKeyId,
          action: toolName,
          costCents: toolCostCents,
          moderationId: mcpModerationId,
        });
        if (!preCharged.ok) {
          res.status(402).json({
            jsonrpc: '2.0',
            id,
            error: {
              code: -32002,
              message: `Insufficient LaunchCraft credits (${preCharged.balanceCents} credits remaining; ${toolName} costs ${toolCostCents} credits). Top up in LaunchCraft Studio to continue.`,
            },
          });
          return;
        }
        reservedMcpCharge = true;
        nextBalanceCents = preCharged.balanceCents;
        mcpProviderTxnId = preCharged.providerTxnId;
      }

      let payload: unknown;

      try {
        if (toolName === 'search_store_templates') {
          const q = String(args.query || '').trim().toLowerCase();
          const sector = String(args.sector || 'all').trim().toLowerCase();
          const lim = Math.min(30, Math.max(1, Number(args.limit || 10)));
          let list = allKnownTemplates;
          if (sector !== 'all') {
            list = list.filter((t) => t.sector === sector);
          }
          if (q) {
            list = list.filter(
              (t) =>
                t.name.toLowerCase().includes(q) ||
                t.sourceAppName.toLowerCase().includes(q) ||
                t.category.toLowerCase().includes(q)
            );
          }
          payload = {
            total_library_size: allKnownTemplates.length,
            matched: list.length,
            results: list.slice(0, lim).map((t) => ({
              id: t.id,
              name: t.realListing?.trackName || t.name,
              developer: t.realListing?.developer || t.sourceAppName,
              sector: t.sector,
              category: t.category,
              rating: t.realListing?.rating,
              storeUrl: t.realListing?.storeUrl,
              iconUrl: t.realListing?.iconUrl,
              screenshots: (t.realListing?.screenshots || []).slice(0, 5),
            })),
          };
        } else if (toolName === 'get_template_teardown') {
          const tplId = String(args.templateId || '').trim();
          const found = allKnownTemplates.find((t) => t.id === tplId);
          if (!found) {
            res.status(404).json({
              jsonrpc: '2.0',
              id,
              error: { code: -32004, message: `Template not found: ${tplId}` },
            });
            return;
          }
          let realListing = found.realListing;
          if (!realListing && found.appleAppId) {
            realListing = (await fetchRealAppStoreListing(found.appleAppId, 'us')) || undefined;
          }
          payload = {
            id: found.id,
            name: found.name,
            sourceAppName: found.sourceAppName,
            sector: found.sector,
            palette: found.palette,
            copyStrategy: found.copyStrategy,
            slotBlueprints: found.slotBlueprints,
            realListing,
          };
        } else if (toolName === 'import_real_app_template') {
          const queryOrUrl = String(args.queryOrUrl || '').trim();
          const parsed = parseStoreUrlOrId(queryOrUrl);
          if (!parsed) {
            res.status(400).json({
              jsonrpc: '2.0',
              id,
              error: { code: -32602, message: 'Provide a valid App Store URL/ID or Google Play URL.' },
            });
            return;
          }
          const country = parsed.country || normalizeStoreRegion(String(args.country || 'us'));
          const listing =
            parsed.source === 'app_store'
              ? await fetchRealAppStoreListing(parsed.storeId, country)
              : await fetchRealGooglePlayListing(parsed.storeId, country);
          if (!listing) {
            res.status(404).json({
              jsonrpc: '2.0',
              id,
              error: { code: -32004, message: 'Real store listing not found.' },
            });
            return;
          }
          payload = buildFallbackTemplateFromRealListing(listing);
        } else if (toolName === 'compare_and_diagnose_screenshot') {
          const userImageUrl = String(args.userImageUrl || '');
          const tplId = String(args.templateId || 'tpl_screw_jam_benchmark');
          const slotIndex = Math.min(5, Math.max(1, Number(args.slotIndex || 1)));
          const foundTpl = allKnownTemplates.find((t) => t.id === tplId);
          let refUrl = foundTpl?.realListing?.screenshots?.[slotIndex - 1] || '';
          if (!refUrl && foundTpl?.appleAppId) {
            const fetched = await fetchRealAppStoreListing(foundTpl.appleAppId, 'us');
            refUrl = fetched?.screenshots?.[slotIndex - 1] || fetched?.screenshots?.[0] || '';
          }
          const localPort = PORT;
          const diagResp = await fetch(`http://127.0.0.1:${localPort}/api/ai/compare-diagnose`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-internal-mcp-token': INTERNAL_MCP_SECRET },
            body: JSON.stringify({
              userImageUrl,
              referenceImageUrl: refUrl,
              appName: String(args.appName || project.name),
              referenceAppName: foundTpl?.realListing?.trackName || foundTpl?.name || 'Benchmark',
              platform: String(args.platform || 'apple'),
              slotIndex,
              locale: String(args.locale || 'zh'),
            }),
          });
          const diagJson = (await diagResp.json()) as { error?: string };
          if (!diagResp.ok) {
            throw new Error(diagJson.error || `compare-diagnose failed with HTTP ${diagResp.status}`);
          }
          payload = diagJson;
        } else if (toolName === 'remake_store_visual') {
          const localPort = PORT;
          const remakeResp = await fetch(`http://127.0.0.1:${localPort}/api/ai/remake-visual`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-internal-mcp-token': INTERNAL_MCP_SECRET },
            body: JSON.stringify({
              mode: String(args.mode || 'full_remake'),
              userImageUrl: String(args.userImageUrl || ''),
              appName: String(args.appName || project.name),
              platform: String(args.platform || 'apple'),
              targetKind: String(args.targetKind || 'screenshot'),
              aspectRatio: args.aspectRatio,
              imageSize: args.imageSize,
              slotIndex: Number(args.slotIndex || 1),
              remakePrompt: String(args.remakePrompt || ''),
              layerKind: String(args.layerKind || 'gameplay'),
              layerInstruction: String(args.layerInstruction || ''),
              regionBox: args.regionBox,
              maskDataUrl: args.maskDataUrl,
              moveInstruction: args.moveInstruction,
              brandIngredients: args.brandIngredients,
              headline: String(args.headline || ''),
            }),
          });
          const remakeJson = (await remakeResp.json()) as { imageUrl?: string; error?: string };
          if (!remakeResp.ok) {
            throw new Error(remakeJson.error || `remake-visual failed with HTTP ${remakeResp.status}`);
          }
          payload = remakeJson.imageUrl
            ? { ...remakeJson, fullImageUrl: `${origin}${remakeJson.imageUrl}` }
            : remakeJson;
        } else if (toolName === 'decompose_visual_layers') {
          const localPort = PORT;
          const decompResp = await fetch(`http://127.0.0.1:${localPort}/api/ai/decompose-layers`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-internal-mcp-token': INTERNAL_MCP_SECRET },
            body: JSON.stringify({
              userImageUrl: String(args.userImageUrl || ''),
              platform: String(args.platform || 'apple'),
              aspectRatio: args.aspectRatio || '9:16',
              imageSize: args.imageSize || '1K',
              mode: args.mode || 'layers',
            }),
          });
          const decompJson = (await decompResp.json()) as {
            layers?: DecomposedLayer[];
            error?: string;
          };
          if (!decompResp.ok) {
            throw new Error(decompJson.error || `decompose-layers failed with HTTP ${decompResp.status}`);
          }
          payload = decompJson.layers
            ? {
                ...decompJson,
                layers: decompJson.layers.map((layer) => ({
                  ...layer,
                  fullImageUrl: `${origin}${layer.imageUrl}`,
                })),
              }
            : decompJson;
        } else if (toolName === 'reframe_store_visual') {
          const localPort = PORT;
          const reframeResp = await fetch(`http://127.0.0.1:${localPort}/api/ai/reframe`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-internal-mcp-token': INTERNAL_MCP_SECRET },
            body: JSON.stringify({
              userImageUrl: String(args.userImageUrl || ''),
              targetAspectRatio: args.targetAspectRatio || '9:16',
              imageSize: args.imageSize,
              appName: String(args.appName || project.name),
              platform: String(args.platform || 'apple'),
              visualTrack: String(args.visualTrack || project.visualTrack || 'game_popout'),
              brandIngredients: args.brandIngredients,
            }),
          });
          const reframeJson = (await reframeResp.json()) as { imageUrl?: string; error?: string };
          if (!reframeResp.ok) {
            throw new Error(reframeJson.error || `reframe failed with HTTP ${reframeResp.status}`);
          }
          payload = reframeJson.imageUrl
            ? { ...reframeJson, fullImageUrl: `${origin}${reframeJson.imageUrl}` }
            : reframeJson;
        } else if (toolName === 'localize_listing_batch') {
          const localPort = PORT;
          const transResp = await fetch(`http://127.0.0.1:${localPort}/api/ai/translate-batch`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-internal-mcp-token': INTERNAL_MCP_SECRET },
            body: JSON.stringify({
              platform: String(args.platform || 'apple'),
              appName: String(args.appName || project.name),
              sourceLocale: String(args.sourceLocale || 'en-US'),
              targetLocales: args.targetLocales,
              slots: args.slots,
              metadata: args.metadata,
            }),
          });
          const transJson = (await transResp.json()) as { error?: string };
          if (!transResp.ok) {
            throw new Error(transJson.error || `translate-batch failed with HTTP ${transResp.status}`);
          }
          payload = transJson;
        } else if (toolName === 'get_listing_package') {
          payload = buildListingPackageJson(project, origin);
        } else if (toolName === 'get_audit_manifest') {
          payload = buildAuditManifestJson(project);
        } else if (toolName === 'validate_store_compliance') {
          const summary = validateListingProject(project);
          const pf = String(args.platform || 'all');
          payload = {
            platform_filter: pf,
            ready_to_submit: summary.readyToSubmit,
            fail_count: summary.failCount,
            warn_count: summary.warnCount,
            pass_count: summary.passCount,
            items:
              pf === 'all'
                ? summary.items
                : summary.items.filter((i) => i.platform === pf),
          };
        } else if (toolName === 'get_platform_asset_specs') {
          const pf = String(args.platform || 'apple') as PlatformId;
          payload = PLATFORM_SPEC_GUIDE[pf] || PLATFORM_SPEC_GUIDE.apple;
        } else if (toolName === 'get_account_credits') {
          payload = verifiedRecord
            ? {
                ownerEmail: verifiedRecord.ownerEmail || verifiedRecord.ownerId,
                balanceUsd: formatUsdFromCents(verifiedRecord.balanceCents),
                grantedUsd: formatUsdFromCents(verifiedRecord.grantedCents),
                spentUsd: formatUsdFromCents(verifiedRecord.spentCents),
                callCount: verifiedRecord.callCount,
                pricing: {
                  compare_and_diagnose_screenshot: formatUsdFromCents(CREDIT_COSTS_CENTS.compare_diagnose),
                  remake_store_visual: formatUsdFromCents(CREDIT_COSTS_CENTS.remake_visual),
                  layerDecomposeUsd: formatUsdFromCents(CREDIT_COSTS_CENTS.layer_decompose),
                  remakeVisual1kUsd: formatUsdFromCents(CREDIT_COSTS_CENTS.remake_visual_1k),
                  remakeVisual2kUsd: formatUsdFromCents(CREDIT_COSTS_CENTS.remake_visual_2k),
                  remakeVisual4kUsd: formatUsdFromCents(CREDIT_COSTS_CENTS.remake_visual_4k),
                  remakeVisual8kUsd: formatUsdFromCents(CREDIT_COSTS_CENTS.remake_visual_8k),
                  templates_and_audit_tools: '$0.00',
                },
                recentTransactions: verifiedRecord.recentTransactions.slice(0, 10),
              }
            : {
                welcomeBonusCredits: WELCOME_CREDIT_CENTS,
        welcomeBonusUsd: formatUsdFromCents(WELCOME_CREDIT_CENTS),
                note: 'Pass your personal Authorization: Bearer lc_live_... key to inspect your live balance.',
              };
        } else if (toolName === 'export_fastlane_metadata') {
          payload = buildFastlaneExport(project);
        } else if (toolName === 'upload_store_listing') {
          const store = args.store === 'google_play' ? 'google_play' : 'apple';
          const dryRun = args.dryRun !== false;
          payload =
            store === 'google_play'
              ? await publishToGooglePlay({
                  project,
                  credentials: args.credentials as Record<string, string> | undefined,
                  dryRun,
                })
              : await publishToAppStoreConnect({
                  project,
                  credentials: args.credentials as Record<string, string> | undefined,
                  dryRun,
                });
        } else if (toolName === 'generate_app_preview_video') {
          payload = await runOmniAppPreviewVideo({
            firstFrameUrl: String(args.firstFrameUrl || ''),
            lastFrameUrl: args.lastFrameUrl ? String(args.lastFrameUrl) : undefined,
            prompt: String(args.prompt || ''),
            aspectRatio: args.aspectRatio === '16:9' ? '16:9' : '9:16',
            resolution: args.resolution === '720p' ? '720p' : '1080p',
            durationSec: Number(args.durationSec || 6),
          });
        } else {
          if (reservedMcpCharge && verifiedRecord && toolCostCents > 0) {
            reservedMcpCharge = false;
            await d1Store
              .refundCredits({
                userId: verifiedRecord.userId,
                mcpKeyId: verifiedRecord.mcpKeyId,
                action: toolName,
                refundCents: toolCostCents,
                providerTxnId: mcpProviderTxnId,
              })
              .catch(() => {});
          }
          res.status(400).json({
            jsonrpc: '2.0',
            id,
            error: { code: -32601, message: `Unknown tool: ${toolName}` },
          });
          return;
        }

        res.json({
          jsonrpc: '2.0',
          id,
          result: {
            content: [{ type: 'text', text: JSON.stringify(payload, null, 2) }],
            structuredContent: payload,
            ...(verifiedRecord
              ? {
                  credits: {
                    chargedCredits: toolCostCents,
                    balanceCredits: nextBalanceCents ?? verifiedRecord.balanceCents,
                    chargedUsd: formatUsdFromCents(toolCostCents),
                    balanceUsd: formatUsdFromCents(nextBalanceCents ?? verifiedRecord.balanceCents),
                  },
                }
              : {}),
          },
        });
      } catch (err) {
        if (reservedMcpCharge && verifiedRecord && toolCostCents > 0) {
          reservedMcpCharge = false;
          await d1Store
            .refundCredits({
              userId: verifiedRecord.userId,
              mcpKeyId: verifiedRecord.mcpKeyId,
              action: toolName,
              refundCents: toolCostCents,
              providerTxnId: mcpProviderTxnId,
            })
            .catch(() => {});
        }
        res.status(500).json({
          jsonrpc: '2.0',
          id,
          error: {
            code: -32000,
            message: err instanceof Error ? err.message : 'MCP tool execution failed',
          },
        });
      }
      return;
    }

    if (method === 'resources/list') {
      res.json({
        jsonrpc: '2.0',
        id,
        result: {
          resources: [
            { uri: `listing://${pkgId}/listing-package.json`, name: 'listing-package.json', mimeType: 'application/json' },
            { uri: `listing://${pkgId}/audit-manifest.json`, name: 'audit-manifest.json', mimeType: 'application/json' },
            { uri: `listing://${pkgId}/app-ads.txt`, name: 'app-ads.txt', mimeType: 'text/plain' },
          ],
        },
      });
      return;
    }

    if (method === 'resources/read') {
      const uri = String(params.uri || '');
      if (uri.endsWith('/listing-package.json')) {
        res.json({
          jsonrpc: '2.0',
          id,
          result: {
            contents: [{ uri, mimeType: 'application/json', text: JSON.stringify(buildListingPackageJson(defaultProject, origin), null, 2) }],
          },
        });
        return;
      }
      if (uri.endsWith('/audit-manifest.json')) {
        res.json({
          jsonrpc: '2.0',
          id,
          result: {
            contents: [{ uri, mimeType: 'application/json', text: JSON.stringify(buildAuditManifestJson(defaultProject), null, 2) }],
          },
        });
        return;
      }
      if (uri.endsWith('/app-ads.txt')) {
        res.json({
          jsonrpc: '2.0',
          id,
          result: {
            contents: [{ uri, mimeType: 'text/plain', text: defaultProject.contact.appAdsTxtContent }],
          },
        });
        return;
      }
      res.status(404).json({
        jsonrpc: '2.0',
        id,
        error: { code: -32002, message: `Resource not found: ${uri}` },
      });
      return;
    }

    res.status(400).json({
      jsonrpc: '2.0',
      id,
      error: { code: -32601, message: `Unsupported MCP method: ${String(method)}` },
    });
  }

  // Dedicated Internal MCP Server exclusively for dsh.0x2a.top (separate from public user /api/mcp)
  app.get('/api/dsh/mcp', (req, res) => {
    if (!DSH_MCP_SHARED_SECRET || !verifySharedSecret(req.get('x-dsh-mcp-secret'), DSH_MCP_SHARED_SECRET)) {
      return res.status(403).json({ error: 'Forbidden: invalid X-Dsh-Mcp-Secret.' });
    }
    // Per MCP Streamable HTTP spec (2025-03-26), servers without server-initiated GET SSE MUST return 405
    // so MCP clients don't enter a tight 1s SSE reconnect loop.
    if (String(req.get('accept') || '').toLowerCase().includes('text/event-stream')) {
      return res
        .status(405)
        .set('Allow', 'POST')
        .json({ error: 'Method Not Allowed: server-initiated GET SSE stream is not supported; use POST.' });
    }
    res.json({
      name: 'launchcraft-dsh-internal-mcp',
      protocolVersion: '2025-03-26',
      transport: 'streamable-http',
      tools: DSH_MCP_TOOL_DEFS.map((t) => t.name),
    });
  });

  app.post('/api/dsh/mcp', async (req, res) => {
    const { id = 1, method, params = {} } = (req.body || {}) as {
      id?: string | number | null;
      method?: string;
      params?: Record<string, unknown>;
    };

    if (!DSH_MCP_SHARED_SECRET || !verifySharedSecret(req.get('x-dsh-mcp-secret'), DSH_MCP_SHARED_SECRET)) {
      res.status(403).json({
        jsonrpc: '2.0',
        id,
        error: { code: -32001, message: 'Forbidden: invalid X-Dsh-Mcp-Secret.' },
      });
      return;
    }

    if (method === 'initialize') {
      res.json({
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion: '2025-03-26',
          capabilities: { tools: { listChanged: false } },
          serverInfo: { name: 'launchcraft-dsh-internal-mcp', version: '1.0.0' },
        },
      });
      return;
    }

    if (method === 'notifications/initialized') {
      res.status(202).end();
      return;
    }

    if (method === 'tools/list') {
      res.json({
        jsonrpc: '2.0',
        id,
        result: { tools: DSH_MCP_TOOL_DEFS },
      });
      return;
    }

    if (method === 'tools/call') {
      const userToken = req.get('x-user-context') || '';
      let userCtx: { uid: string; email?: string; name?: string; confirmedRender?: boolean };
      try {
        userCtx = await verifyDshUserContext(userToken, secrets.authJwtSecret);
      } catch {
        res.status(401).json({
          jsonrpc: '2.0',
          id,
          error: { code: -32001, message: 'Invalid or missing X-User-Context token.' },
        });
        return;
      }

      const billingRecord = await d1Store.getBillingRecordForAccount(
        userCtx.uid,
        userCtx.email || '',
        userCtx.name || ''
      );
      const toolName = String(params.name || '');
      const args = (params.arguments as Record<string, unknown>) || {};
      const origin = getTrustedRequestOrigin(req);
      const allKnownTemplates = [...CURATED_TEMPLATES, ...LIVE_CATALOG_TEMPLATES];

      const toolCostCents =
        toolName === 'studio_render_visual' || toolName === 'reframe_store_visual'
          ? getRemakeVisualCostCents(typeof args.imageSize === 'string' ? args.imageSize : undefined)
          : toolName === 'decompose_visual_layers'
            ? getLayerDecomposeCostCredits(
                typeof args.mode === 'string' ? args.mode : 'layers',
                typeof args.imageSize === 'string' ? args.imageSize : '1K'
              )
            : CREDIT_COSTS_CENTS.free_tool;

      // Hard Confirmation Gate: block paid image rendering unless user explicitly confirmed
      if (toolCostCents > 0 && !userCtx.confirmedRender) {
        const confirmPayload = {
          code: 'CONFIRMATION_REQUIRED',
          tool: toolName,
          estimatedCredits: toolCostCents,
          estimatedUsd: formatUsdFromCents(toolCostCents),
          balanceCredits: billingRecord.balanceCents,
          balanceUsd: formatUsdFromCents(billingRecord.balanceCents),
          message:
            'User confirmation is required before spending credits. Output a <render_plan> JSON tag with summary, prompt, and imageSize so the user can review the credit cost and click Confirm.',
        };
        res.json({
          jsonrpc: '2.0',
          id,
          result: {
            isError: true,
            content: [{ type: 'text', text: JSON.stringify(confirmPayload, null, 2) }],
            structuredContent: confirmPayload,
          },
        });
        return;
      }

      let dshModerationId: string | undefined;
      if (toolCostCents > 0) {
        const toolModeration = await screenPromptWithCreemModeration({
          prompt: mcpToolModerationPrompt(toolName, args, 'app'),
          externalId: `dsh_${toolName}_${billingRecord.userId || 'anon'}_${Date.now()}`,
        });
        if (!toolModeration.allowed) {
          const blockedPayload = {
            code: 'CONTENT_BLOCKED',
            message: toolModeration.reason || 'Content blocked by Creem Moderation API.',
            moderationId: toolModeration.moderationId,
          };
          res.json({
            jsonrpc: '2.0',
            id,
            result: {
              isError: true,
              content: [{ type: 'text', text: JSON.stringify(blockedPayload, null, 2) }],
              structuredContent: blockedPayload,
            },
          });
          return;
        }
        dshModerationId = toolModeration.moderationId;
      }

      let nextBalanceCents = billingRecord.balanceCents;
      let reservedDshCharge = false;
      let dshProviderTxnId: string | undefined;
      if (toolCostCents > 0) {
        const preCharged = await d1Store.chargeCredits({
          userId: billingRecord.userId,
          action: `dsh_${toolName}`,
          costCents: toolCostCents,
          moderationId: dshModerationId,
        });
        if (!preCharged.ok) {
          const msg = `Insufficient LaunchCraft credits (${preCharged.balanceCents} credits remaining; ${toolName} costs ${toolCostCents} credits). Top up in LaunchCraft Studio to continue.`;
          const errPayload = {
            code: 'INSUFFICIENT_CREDITS',
            message: msg,
            balanceCents: preCharged.balanceCents,
            requiredCents: toolCostCents,
          };
          res.json({
            jsonrpc: '2.0',
            id,
            result: {
              isError: true,
              content: [{ type: 'text', text: JSON.stringify(errPayload, null, 2) }],
              structuredContent: errPayload,
            },
          });
          return;
        }
        reservedDshCharge = true;
        nextBalanceCents = preCharged.balanceCents;
        dshProviderTxnId = preCharged.providerTxnId;
      }

      try {
        let payload: Record<string, unknown>;

        if (toolName === 'studio_render_visual') {
          const validKinds = new Set(['screenshot', 'icon', 'feature_graphic', 'header', 'search_banner']);
          const rawKind = String(args.targetKind || 'screenshot');
          const targetKind = (validKinds.has(rawKind) ? rawKind : 'screenshot') as
            | 'screenshot'
            | 'icon'
            | 'feature_graphic'
            | 'header'
            | 'search_banner';
          const rawPlatform = String(args.platform || 'apple');
          const platform: PlatformId =
            rawPlatform === 'google_play' || rawPlatform === 'harmonyos' ? rawPlatform : 'apple';

          const rendered = await renderStudioVisualWithNanoBanana3({
            prompt: String(args.prompt || '').trim(),
            platform,
            targetKind,
            appName: String(args.appName || 'App').trim(),
            currentImageUrl: typeof args.currentImageUrl === 'string' ? args.currentImageUrl : undefined,
            referenceTemplateImageUrl:
              typeof args.referenceTemplateImageUrl === 'string'
                ? args.referenceTemplateImageUrl
                : undefined,
            imageSize: parseRequestedImageSize(
              typeof args.imageSize === 'string' ? args.imageSize : undefined
            ),
          });
          payload = {
            imageUrl: rendered.imageUrl,
            fullImageUrl: `${origin}${rendered.imageUrl}`,
            aspectRatio: rendered.aspectRatio,
            imageSize: rendered.imageSize,
          };
        } else if (toolName === 'search_store_templates') {
          const q = String(args.query || '').trim().toLowerCase();
          const sector = String(args.sector || 'all').trim().toLowerCase();
          const lim = Math.min(20, Math.max(1, Number(args.limit || 6)));
          let list = allKnownTemplates;
          if (sector !== 'all') list = list.filter((t) => t.sector === sector);
          if (q) {
            list = list.filter(
              (t) =>
                t.name.toLowerCase().includes(q) ||
                t.sourceAppName.toLowerCase().includes(q) ||
                t.category.toLowerCase().includes(q)
            );
          }
          payload = {
            total: allKnownTemplates.length,
            matched: list.length,
            results: list.slice(0, lim).map((t) => ({
              id: t.id,
              name: t.realListing?.trackName || t.name,
              sector: t.sector,
              category: t.category,
              palette: t.palette,
            })),
          };
        } else if (toolName === 'get_template_teardown') {
          const tplId = String(args.templateId || '').trim();
          const found = allKnownTemplates.find((t) => t.id === tplId);
          if (!found) {
            res.status(404).json({
              jsonrpc: '2.0',
              id,
              error: { code: -32004, message: `Template not found: ${tplId}` },
            });
            return;
          }
          payload = {
            id: found.id,
            name: found.name,
            sourceAppName: found.sourceAppName,
            sector: found.sector,
            palette: found.palette,
            copyStrategy: found.copyStrategy,
            slotBlueprints: found.slotBlueprints,
          };
        } else if (toolName === 'get_platform_asset_specs') {
          const pf = String(args.platform || 'apple') as PlatformId;
          payload = (PLATFORM_SPEC_GUIDE[pf] || PLATFORM_SPEC_GUIDE.apple) as unknown as Record<string, unknown>;
        } else if (toolName === 'reframe_store_visual') {
          const reframeResp = await fetch(`http://127.0.0.1:${PORT}/api/ai/reframe`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-internal-mcp-token': INTERNAL_MCP_SECRET },
            body: JSON.stringify({
              userImageUrl: String(args.userImageUrl || ''),
              targetAspectRatio: args.targetAspectRatio || '9:16',
              imageSize: args.imageSize,
              appName: String(args.appName || 'App'),
              platform: String(args.platform || 'apple'),
              visualTrack: String(args.visualTrack || 'game_popout'),
            }),
          });
          const reframeJson = (await reframeResp.json()) as { imageUrl?: string; error?: string };
          if (!reframeResp.ok) {
            throw new Error(reframeJson.error || `reframe failed with HTTP ${reframeResp.status}`);
          }
          payload = reframeJson.imageUrl
            ? { ...reframeJson, fullImageUrl: `${origin}${reframeJson.imageUrl}` }
            : reframeJson;
        } else if (toolName === 'decompose_visual_layers') {
          const decompResp = await fetch(`http://127.0.0.1:${PORT}/api/ai/decompose-layers`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-internal-mcp-token': INTERNAL_MCP_SECRET },
            body: JSON.stringify({
              userImageUrl: String(args.userImageUrl || ''),
              platform: String(args.platform || 'apple'),
              aspectRatio: args.aspectRatio || '9:16',
              imageSize: args.imageSize || '1K',
              mode: args.mode || 'layers',
            }),
          });
          const decompJson = (await decompResp.json()) as { layers?: DecomposedLayer[]; error?: string };
          if (!decompResp.ok) {
            throw new Error(decompJson.error || `decompose-layers failed with HTTP ${decompResp.status}`);
          }
          payload = decompJson.layers
            ? {
                ...decompJson,
                layers: decompJson.layers.map((layer) => ({
                  ...layer,
                  fullImageUrl: `${origin}${layer.imageUrl}`,
                })),
              }
            : decompJson;
        } else if (toolName === 'get_account_credits') {
          payload = {
            ownerEmail: billingRecord.ownerEmail || billingRecord.ownerId,
            balanceUsd: formatUsdFromCents(billingRecord.balanceCents),
            balanceCredits: billingRecord.balanceCents,
            pricing: {
              studio_render_1k: formatUsdFromCents(CREDIT_COSTS_CENTS.remake_visual_1k),
              studio_render_2k: formatUsdFromCents(CREDIT_COSTS_CENTS.remake_visual_2k),
              studio_render_4k: formatUsdFromCents(CREDIT_COSTS_CENTS.remake_visual_4k),
              layer_decompose: formatUsdFromCents(CREDIT_COSTS_CENTS.layer_decompose),
              templates_and_specs: '$0.00',
            },
          };
        } else {
          if (reservedDshCharge && toolCostCents > 0) {
            reservedDshCharge = false;
            await d1Store
              .refundCredits({
                userId: billingRecord.userId,
                action: `dsh_${toolName}`,
                refundCents: toolCostCents,
                providerTxnId: dshProviderTxnId,
              })
              .catch(() => {});
          }
          res.status(400).json({
            jsonrpc: '2.0',
            id,
            error: { code: -32601, message: `Unknown DSH MCP tool: ${toolName}` },
          });
          return;
        }

        const finalPayload = {
          ...payload,
          credits: {
            chargedCredits: toolCostCents,
            balanceCredits: nextBalanceCents,
            chargedUsd: formatUsdFromCents(toolCostCents),
            balanceUsd: formatUsdFromCents(nextBalanceCents),
          },
        };

        res.json({
          jsonrpc: '2.0',
          id,
          result: {
            content: [{ type: 'text', text: JSON.stringify(finalPayload, null, 2) }],
            structuredContent: finalPayload,
          },
        });
      } catch (err) {
        if (reservedDshCharge && toolCostCents > 0) {
          reservedDshCharge = false;
          await d1Store
            .refundCredits({
              userId: billingRecord.userId,
              action: `dsh_${toolName}`,
              refundCents: toolCostCents,
              providerTxnId: dshProviderTxnId,
            })
            .catch(() => {});
        }
        res.status(500).json({
          jsonrpc: '2.0',
          id,
          error: {
            code: -32000,
            message: err instanceof Error ? err.message : 'DSH MCP tool execution failed',
          },
        });
      }
      return;
    }

    res.status(400).json({
      jsonrpc: '2.0',
      id,
      error: { code: -32601, message: `Unsupported MCP method: ${String(method)}` },
    });
  });

  // Unified Authenticated User MCP Server (requires lc_live_... Bearer key)
  app.get('/api/mcp', (_req, res) => {
    res.json({
      name: 'launchcraft-studio-mcp',
      protocolVersion: '2025-03-26',
      transport: 'streamable-http',
      authentication: 'Authorization: Bearer lc_live_<your-key>',
      templatesCount: CURATED_TEMPLATES.length + LIVE_CATALOG_TEMPLATES.length,
      tools: ALL_MCP_TOOL_DEFS.map((t) => t.name),
    });
  });

  app.post('/api/mcp', async (req, res) => {
    const defaultProj =
      mcpRegistry.get('pkg-screwout-3d') ||
      createDemoScrewOutProject('studio');
    await handleMcpJsonRpc(req, res, defaultProj, true);
  });

  app.post('/api/mcp/publish', async (req, res) => {
    const { project } = req.body as { project?: ListingProject };
    if (!project || !project.name || !project.apple || !project.googlePlay) {
      res.status(400).json({ error: '无效的上架项目数据' });
      return;
    }
    try {
      const uid = res.locals.account.uid;
      const published = await d1Store.publishMcpProject(project, uid);
      const origin = getTrustedRequestOrigin(req);
      res.json({
        packageId: published.packageId,
        mcpEndpoint: `${origin}/api/mcp/${published.packageId}`,
        relativeEndpoint: `/api/mcp/${published.packageId}`,
        publishedAt: published.publishedAt,
      });
    } catch (err) {
      if (err instanceof ForbiddenStoreError) {
        return res.status(403).json({ error: err.message });
      }
      return res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to publish MCP package.' });
    }
  });

  app.get('/api/mcp/:packageId', async (req, res) => {
    const pkgId = safePackageId(req.params.packageId);
    const project = pkgId ? await resolveMcpPackage(pkgId) : null;
    if (!pkgId || !project) {
      res.status(404).json({ error: 'MCP package not found. Publish your project from LaunchCraft Studio first.' });
      return;
    }
    if (!isDemoPackage(project)) {
      const key = extractBearerOrHeaderKey({ authorization: req.get('authorization'), 'x-launchcraft-key': req.get('x-launchcraft-key'), 'x-api-key': req.get('x-api-key') });
      const verified = key ? await d1Store.verifyAndTouchMcpKey(key) : null;
      if (!canReadPackage(project, verified)) {
        return res.status(403).json({ error: 'Project access denied.' });
      }
    }
    res.json({
      name: `launchcraft-store-mcp/${project.slug}`,
      protocolVersion: '2025-03-26',
      transport: 'streamable-http',
      packageId: pkgId,
      projectName: project.name,
      updatedAt: project.updatedAtIso,
      tools: ALL_MCP_TOOL_DEFS.map((t) => t.name),
      resources: [
        `listing://${pkgId}/listing-package.json`,
        `listing://${pkgId}/audit-manifest.json`,
        `listing://${pkgId}/app-ads.txt`,
      ],
    });
  });

  app.post('/api/mcp/:packageId', async (req, res) => {
    const pkgId = safePackageId(req.params.packageId);
    const project = pkgId ? await resolveMcpPackage(pkgId) : null;
    if (!pkgId || !project) {
      res.status(404).json({
        jsonrpc: '2.0',
        id: req.body?.id ?? null,
        error: { code: -32004, message: 'MCP package not found' },
      });
      return;
    }
    await handleMcpJsonRpc(req, res, project, false);
  });

  // Phase 4: Programmatic SSR SEO Routes (253+ Real App Teardowns, /audit, /vs/appscreens, sitemap.xml, robots.txt)
  const getRequestBaseUrl = (req: express.Request): string => getTrustedRequestOrigin(req);

  const getAllSeoSlugMap = () => {
    const seen = new Set<string>();
    const combined: StoreTemplate[] = [];
    for (const tpl of [...CURATED_TEMPLATES, ...LIVE_CATALOG_TEMPLATES]) {
      if (seen.has(tpl.id)) continue;
      seen.add(tpl.id);
      combined.push(tpl);
    }
    return buildTemplateSlugMap(combined);
  };

  app.get('/robots.txt', (req, res) => {
    res.type('text/plain').send(renderRobotsTxt(getRequestBaseUrl(req)));
  });

  app.get('/sitemap.xml', (req, res) => {
    res.type('application/xml').send(renderSitemapXml(getAllSeoSlugMap(), getRequestBaseUrl(req)));
  });

  app.get('/templates', (req, res) => {
    res.type('text/html').send(renderTemplatesIndexHtml(getAllSeoSlugMap(), getRequestBaseUrl(req)));
  });

  app.get('/templates/:slug', (req, res) => {
    const slugMap = getAllSeoSlugMap();
    const slug = String(req.params.slug || '').trim().toLowerCase();
    const tpl = slugMap.get(slug);
    if (!tpl) {
      res.status(404).type('text/html').send(renderTemplatesIndexHtml(slugMap, getRequestBaseUrl(req)));
      return;
    }
    const related = Array.from(slugMap.entries())
      .filter(([s, t]) => s !== slug && t.sector === tpl.sector)
      .slice(0, 6)
      .map(([s, t]) => ({ slug: s, tpl: t }));
    res.type('text/html').send(renderTemplateTeardownHtml(slug, tpl, related, getRequestBaseUrl(req)));
  });

  app.get('/vs/appscreens', (req, res) => {
    res.type('text/html').send(renderVsAppScreensHtml(getRequestBaseUrl(req)));
  });

  app.get('/audit', (req, res) => {
    res.type('text/html').send(renderPublicAuditHtml(getRequestBaseUrl(req)));
  });

  const renderLegalPageHtml = (title: string, updated: string, bodyHtml: string) => `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${title} · LaunchCraft</title>
  ${BRAND_LINKS}
  <style>
    body { margin: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: #0b0c10; color: #e5e7eb; line-height: 1.7; }
    .wrap { max-width: 760px; margin: 0 auto; padding: 56px 24px 80px; }
    a { color: #a78bfa; text-decoration: none; }
    a:hover { text-decoration: underline; }
    h1 { font-size: 28px; color: #fff; margin: 0 0 8px; }
    h2 { font-size: 18px; color: #fff; margin: 28px 0 8px; }
    p, li { color: #cbd5e1; font-size: 15px; }
    .meta { color: #94a3b8; font-size: 13px; margin-bottom: 28px; }
    .nav { display: flex; align-items: center; flex-wrap: wrap; gap: 18px; margin-bottom: 32px; font-size: 13px; }
    .nav img { display: block; }
  </style>
</head>
<body>
  <div class="wrap">
    <div class="nav">
      <a href="/"><img src="/logo-dark.svg" width="147" height="28" alt="Back to LaunchCraft" /></a>
      <a href="/terms">Terms of Service</a>
      <a href="/privacy">Privacy Policy</a>
      <a href="/refund">Refund Policy</a>
    </div>
    <h1>${title}</h1>
    <div class="meta">Last updated: ${updated} · Contact: <a href="mailto:rwecho@live.com">rwecho@live.com</a></div>
    ${bodyHtml}
  </div>
</body>
</html>`;

  app.get('/terms', (_req, res) => {
    res.type('text/html').send(
      renderLegalPageHtml(
        'Terms of Service',
        'December 21, 2026',
        `<p>LaunchCraft ("Service") is a digital SaaS workspace operated by <strong>Zhenwei Ruan</strong> (sole trader, trading as LaunchCraft) providing app store screenshot templates, visual generation tools, 46-rule store compliance auditing, and Web MCP integration for Apple App Store, Google Play, and HarmonyOS AppGallery.</p>
        <h2>1. Accounts, Pricing &amp; Billing</h2>
        <p>Signing in grants ${WELCOME_CREDIT_CENTS} starter AI &amp; MCP credits. Additional non-expiring credit packs ($9 Indie Pack / 600 credits, $29 Launch Pack / 2,300 credits, $79 Studio Pack / 7,000 credits) are one-time digital purchases.</p>
        <p>Our order process is conducted by our online reseller <strong>Paddle.com</strong>. Paddle.com is the Merchant of Record for all our orders. Paddle provides all customer service inquiries and handles returns.</p>
        <h2>2. Acceptable Use</h2>
        <p>You may only use LaunchCraft for lawful software and app store marketing assets. Generating illegal, adult/NSFW, infringing, deceptive, or harmful content is strictly prohibited and may result in immediate account termination.</p>
        <h2>3. Intellectual Property</h2>
        <p>You retain full ownership of your uploaded assets and exported store listing packages. LaunchCraft retains rights to the platform software and underlying service.</p>
        <h2>4. Refunds</h2>
        <p>Purchases are covered by our <a href="/refund">14-day Refund Policy</a> and Paddle's Buyer Terms.</p>
        <h2>5. Contact</h2>
        <p>Operated by Zhenwei Ruan (Suzhou, Jiangsu, China). For support or legal inquiries, email <a href="mailto:rwecho@live.com">rwecho@live.com</a>.</p>`
      )
    );
  });

  app.get('/privacy', (req, res) => {
    let hostLabel = 'launch.loopcrafts.app';
    try {
      hostLabel = new URL(getTrustedRequestOrigin(req)).hostname;
    } catch {
      // keep default host label
    }
    res.type('text/html').send(
      renderLegalPageHtml(
        'Privacy Policy',
        'December 21, 2026',
        `<p>LaunchCraft (operated by Zhenwei Ruan) respects your privacy. This policy explains what data we collect and how it is used when you access ${hostLabel}.</p>
        <h2>1. Data We Collect</h2>
        <ul>
          <li>Account information (email address and profile identifier via email OTP or Google Sign-In) when you sign in.</li>
          <li>Project assets, store listing copy, and generated media you choose to sync or export.</li>
          <li>Order metadata (order ID, SKU, credit balance) received from our online reseller and Merchant of Record, <strong>Paddle.com</strong> (see <a href="https://www.paddle.com/legal/privacy" target="_blank" rel="noreferrer noopener">Paddle's Privacy Policy</a>). We never store credit card numbers or banking credentials.</li>
        </ul>
        <h2>2. How We Use Data</h2>
        <p>Data is used solely to provide store listing previews, AI visual generation, compliance auditing, MCP API access, and customer support. We do not sell personal data to third parties.</p>
        <h2>3. Deletion &amp; Contact</h2>
        <p>You may request access to or deletion of your account and stored data at any time by emailing <a href="mailto:rwecho@live.com">rwecho@live.com</a>.</p>`
      )
    );
  });

  app.get('/refund', (_req, res) => {
    res.type('text/html').send(
      renderLegalPageHtml(
        'Refund Policy',
        'December 21, 2026',
        `<p>Our order process is conducted by our online reseller <strong>Paddle.com</strong>. Paddle.com is the Merchant of Record for all LaunchCraft orders and handles payment processing, billing inquiries, and refunds in accordance with <a href="https://www.paddle.com/legal/checkout-buyer-terms" target="_blank" rel="noreferrer noopener">Paddle's Buyer Terms</a>.</p>
        <h2>1. 14-Day Refund Policy</h2>
        <p>You may request a full refund within <strong>14 calendar days</strong> of purchasing any LaunchCraft credit pack ($9 Indie Pack, $29 Launch Pack, or $79 Studio Pack), in accordance with Paddle's Buyer Terms and applicable consumer protection laws.</p>
        <h2>2. How to Request a Refund</h2>
        <p>Email <a href="mailto:rwecho@live.com">rwecho@live.com</a> with your order ID and account email, or contact Paddle Buyer Support directly via the link on your Paddle order receipt. Approved refunds are processed back to your original payment method within 5–10 business days.</p>
        <h2>3. Credit Adjustment on Refund</h2>
        <p>Once a refund is issued, the corresponding purchased credits from that order are removed from your LaunchCraft account balance.</p>`
      )
    );
  });

  app.post('/api/public/audit', (req, res) => {
    const base = createDemoScrewOutProject('public-audit');
    const body = (req.body || {}) as Record<string, string>;
    const title = String(body.title || base.apple.title).trim();
    const subtitle = String(body.subtitle || base.apple.subtitle).trim();
    const keywords = String(body.keywords || base.apple.keywords).trim();
    const marketingUrl = String(body.marketingUrl || base.contact.marketingUrl).trim();
    const shortDescription = String(body.shortDescription || base.googlePlay.shortDescription).trim();

    const synthetic: ListingProject = {
      ...base,
      name: title,
      contact: {
        ...base.contact,
        marketingUrl,
        appAdsTxtVerified: isRootDomainHttpsUrl(marketingUrl).valid,
      },
      apple: {
        ...base.apple,
        title,
        subtitle,
        keywords,
      },
      googlePlay: {
        ...base.googlePlay,
        title,
        shortDescription,
      },
    };
    const summary = validateListingProject(synthetic);
    res.json({
      verdict: summary.failCount > 0 ? 'NO-GO' : summary.warnCount > 0 ? 'GO_WITH_WARNINGS' : 'GO',
      passCount: summary.passCount,
      warnCount: summary.warnCount,
      failCount: summary.failCount,
      issues: summary.items.filter((i) => i.severity !== 'PASS'),
    });
  });

  // Mount Vite middleware in dev, or serve dist in production
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    const immutableStatic = { maxAge: '365d', immutable: true };
    app.use('/assets', express.static(path.join(distPath, 'assets'), immutableStatic));
    app.use('/demo', express.static(path.join(distPath, 'demo'), immutableStatic));
    app.use('/showcase', express.static(path.join(distPath, 'showcase'), immutableStatic));
    app.use(
      express.static(distPath, {
        index: false,
        maxAge: '1d',
        setHeaders: (res, filePath) => {
          if (filePath.endsWith('.html')) {
            res.setHeader('Cache-Control', 'no-cache');
          }
        },
      })
    );
    app.get('*', (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`LaunchCraft Studio listening on http://localhost:${PORT}`);
  });
}

startServer();

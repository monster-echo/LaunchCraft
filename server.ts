import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import { createDemoFocusCraftProject, createDemoScrewOutProject } from './src/data/presets';
import {
  buildAuditManifestJson,
  buildListingPackageJson,
  isRootDomainHttpsUrl,
  validateListingProject,
} from './src/utils/storeValidator';
import type { ListingProject, PlatformId } from './src/types/storeListing';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3000);
const GENERATED_DIR = path.resolve(__dirname, 'generated_assets');
const MCP_DIR = path.resolve(__dirname, 'mcp_packages');

fs.mkdirSync(GENERATED_DIR, { recursive: true });
fs.mkdirSync(MCP_DIR, { recursive: true });

function getAiClient(): GoogleGenAI {
  if (!process.env.GEMINI_API_KEY) {
    throw new Error('GEMINI_API_KEY is not configured in server environment.');
  }
  return new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

// In-memory + disk backed MCP package store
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
  try {
    const files = fs.readdirSync(MCP_DIR);
    for (const file of files) {
      if (!file.endsWith('.json')) continue;
      const fullPath = path.resolve(MCP_DIR, file);
      if (!fullPath.startsWith(MCP_DIR + path.sep)) continue;
      const parsed = JSON.parse(fs.readFileSync(fullPath, 'utf-8')) as ListingProject;
      if (parsed?.mcpPackageId) {
        mcpRegistry.set(parsed.mcpPackageId, parsed);
      }
    }
  } catch {
    // Ignore read errors on initial boot
  }
}
seedMcpRegistry();

function saveMcpPackage(project: ListingProject): string {
  const pkgId = safePackageId(project.mcpPackageId) || `pkg-${crypto.randomBytes(4).toString('hex')}`;
  const updated: ListingProject = {
    ...project,
    mcpPackageId: pkgId,
    updatedAtIso: new Date().toISOString(),
  };
  mcpRegistry.set(pkgId, updated);
  const targetFile = path.resolve(MCP_DIR, `${pkgId}.json`);
  if (targetFile.startsWith(MCP_DIR + path.sep)) {
    fs.writeFileSync(targetFile, JSON.stringify(updated, null, 2), 'utf-8');
  }
  return pkgId;
}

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
  if (data.length > 8_000_000) return null;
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

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '25mb' }));

  // Serve generated Nano Banana 3 assets cleanly with strict filename confinement
  app.get('/generated/:filename', (req, res) => {
    const filename = path.basename(req.params.filename);
    if (!/^[a-zA-Z0-9_-]+\.(png|jpg|jpeg|webp)$/.test(filename)) {
      res.status(400).json({ error: 'Invalid filename' });
      return;
    }
    const target = path.resolve(GENERATED_DIR, filename);
    if (!target.startsWith(GENERATED_DIR + path.sep) || !fs.existsSync(target)) {
      res.status(404).json({ error: 'Asset not found' });
      return;
    }
    res.sendFile(target);
  });

  // 1. GitHub Repository & Multimodal Screenshot Analyzer (Gemini Interactions API)
  app.post('/api/github/analyze', async (req, res) => {
    try {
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
        model: 'gemini-helium',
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
        model: 'gemini-helium',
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

      // Persist the uploaded reference preview as a compact local image so Firestore doesn't store base64
      const ext = img.mimeType === 'image/jpeg' ? 'jpg' : img.mimeType === 'image/webp' ? 'webp' : 'png';
      const fileId = `ref_${Date.now()}_${crypto.randomBytes(3).toString('hex')}.${ext}`;
      const filePath = path.resolve(GENERATED_DIR, fileId);
      if (filePath.startsWith(GENERATED_DIR + path.sep)) {
        fs.writeFileSync(filePath, Buffer.from(img.data, 'base64'));
      }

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
      } = req.body as {
        targetSlot?: 'apple_screenshot' | 'google_feature_graphic' | 'app_icon' | 'harmony_screenshot' | 'apple_header';
        appName?: string;
        headline?: string;
        subline?: string;
        templatePromptRecipe?: string;
        palette?: string[];
        visualTrack?: string;
        sourceScreenshot?: string;
      };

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
        model: 'gemini-nano-banana-3',
        input: inputPayload,
        response_format: {
          type: 'image',
          aspect_ratio: aspectRatio,
          image_size: '1K',
        },
        store: false,
      });

      const img = interaction.output_image;
      if (!img?.data) {
        throw new Error(`Nano Banana 3 did not return an image (status: ${interaction.status ?? 'unknown'}).`);
      }

      const mimeType = img.mime_type || 'image/png';
      const ext = mimeType.includes('jpeg') ? 'jpg' : mimeType.includes('webp') ? 'webp' : 'png';
      const filename = `nb3_${targetSlot}_${Date.now()}_${crypto.randomBytes(3).toString('hex')}.${ext}`;
      const outputPath = path.resolve(GENERATED_DIR, filename);
      if (!outputPath.startsWith(GENERATED_DIR + path.sep)) {
        throw new Error('Invalid output path');
      }
      fs.writeFileSync(outputPath, Buffer.from(img.data, 'base64'));

      res.json({
        imageUrl: `/generated/${filename}`,
        mimeType,
        aspectRatio,
        model: 'gemini-nano-banana-3',
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Nano Banana 3 生图失败';
      res.status(500).json({ error: message });
    }
  });

  // 3b. Gemini Visual Copilot Chatbox (Conversational Screenshot Editing via Nano Banana 3 + Live Copy Refinement)
  app.post('/api/ai/studio-chat', async (req, res) => {
    try {
      const {
        message = '',
        history = [],
        targetKind = 'screenshot',
        platform = 'apple',
        slotIndex = 1,
        currentImageUrl = '',
        appName = 'App',
        currentHeadline = '',
        currentSubline = '',
        visualTrack = 'game_popout',
        templateRecipe = '',
        palette = [],
        locale = 'en',
      } = req.body as {
        message?: string;
        history?: { role: 'user' | 'assistant'; text: string }[];
        targetKind?: 'screenshot' | 'icon' | 'feature_graphic' | 'header';
        platform?: PlatformId;
        slotIndex?: number;
        currentImageUrl?: string;
        appName?: string;
        currentHeadline?: string;
        currentSubline?: string;
        visualTrack?: string;
        templateRecipe?: string;
        palette?: string[];
        locale?: 'en' | 'zh';
      };

      const trimmedMsg = String(message || '').trim().slice(0, 1200);
      if (!trimmedMsg) {
        res.status(400).json({ error: locale === 'zh' ? '请输入修改指令' : 'Please enter an edit instruction.' });
        return;
      }

      // Safely resolve current image bytes if local (/generated/... or /src/assets/images/...) or data URL
      const loadLocalOrDataImage = (url: string): { mimeType: string; data: string } | null => {
        if (!url) return null;
        if (url.startsWith('data:image/')) {
          return extractBase64Parts(url);
        }
        const ASSETS_DIR = path.resolve(__dirname, 'src', 'assets', 'images');
        let resolved: string | null = null;
        if (url.startsWith('/generated/')) {
          const fname = path.basename(url);
          const candidate = path.resolve(GENERATED_DIR, fname);
          if (candidate.startsWith(GENERATED_DIR + path.sep)) resolved = candidate;
        } else if (url.startsWith('/src/assets/images/')) {
          const fname = path.basename(url);
          const candidate = path.resolve(ASSETS_DIR, fname);
          if (candidate.startsWith(ASSETS_DIR + path.sep)) resolved = candidate;
        }
        if (!resolved || !fs.existsSync(resolved)) return null;
        const ext = path.extname(resolved).toLowerCase();
        const mimeType = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
        return { mimeType, data: fs.readFileSync(resolved).toString('base64') };
      };

      const sourceImg = loadLocalOrDataImage(currentImageUrl);
      const ai = getAiClient();

      const recentHistory = (Array.isArray(history) ? history : [])
        .slice(-6)
        .map((h) => `${h.role === 'user' ? 'User' : 'Director'}: ${String(h.text || '').slice(0, 300)}`)
        .join('\n');

      const directorPrompt = `You are LaunchCraft's Principal Store Creative Director & ASO Strategist.
The user is editing a specific store asset in a visual studio canvas:
- App: "${appName}" (${visualTrack})
- Active Platform: ${platform}
- Active Slot: ${targetKind}${targetKind === 'screenshot' ? ` #${slotIndex}` : ''}
- Current Headline: "${currentHeadline}" | Subline: "${currentSubline}"
- Active Template Style: ${templateRecipe || 'Commercial high-craft studio'}
- Brand Palette: ${(Array.isArray(palette) ? palette : []).join(', ')}
- Response Language: ${locale === 'zh' ? 'Chinese (concise, natural)' : 'English (concise, crisp)'}

Recent Chat:
${recentHistory || '(First turn)'}

User Instruction:
"${trimmedMsg}"

Decide the best action:
- "edit_image": when the user asks to generate, restyle, brighten, change background, add VFX, remove bezels, or improve visual composition.
- "update_copy": when the user ONLY asks to rewrite/shorten/translate the title, headline, subline, or store copy.
- "both": when the user wants BOTH a new visual render AND updated hook copy.
- "advice": only if the user asks a pure question without requesting edits.

Strict Store Rules:
- Apple: no fake 5-star badges, no heavy black bezels, 20% thumbnail contrast.
- Google Play: 1024x500 Feature Graphic has NO phone mockups and clear center play-button area; screenshots have NO iPhone Dynamic Island or Home Indicator.
- HarmonyOS: briefIntro <= 17 chars (prefer <= 15), ZERO banned superlatives (第一/最佳/最极致/全网最强/顶级/100%), ZERO cross-store words (App Store/Google Play/iOS/Android), NO iPhone hardware frame.

Return strict JSON.`;

      const directorInput: Array<
        { type: 'text'; text: string } | { type: 'image'; mime_type: string; data: string }
      > = sourceImg
        ? [
            { type: 'image', mime_type: sourceImg.mimeType, data: sourceImg.data },
            { type: 'text', text: directorPrompt },
          ]
        : [{ type: 'text', text: directorPrompt }];

      const planInteraction = await ai.interactions.create({
        model: 'gemini-helium',
        input: directorInput,
        generation_config: { thinking_level: 'low' },
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              action: { type: 'string', enum: ['edit_image', 'update_copy', 'both', 'advice'] },
              assistantReply: { type: 'string' },
              imageEditPrompt: { type: 'string' },
              copyPatch: {
                type: 'object',
                properties: {
                  headline: { type: 'string' },
                  subline: { type: 'string' },
                  title: { type: 'string' },
                  subtitle: { type: 'string' },
                  shortDescription: { type: 'string' },
                  briefIntro: { type: 'string' },
                },
              },
            },
            required: ['action', 'assistantReply'],
          },
        },
      });

      const planRaw = planInteraction.output_text?.trim();
      if (!planRaw) throw new Error('Gemini director returned an empty plan.');
      const plan = JSON.parse(planRaw) as {
        action: 'edit_image' | 'update_copy' | 'both' | 'advice';
        assistantReply: string;
        imageEditPrompt?: string;
        copyPatch?: Record<string, string>;
      };

      let newImageUrl = '';
      if (plan.action === 'edit_image' || plan.action === 'both') {
        const aspectRatio: '1:1' | '16:9' | '9:16' =
          targetKind === 'icon'
            ? '1:1'
            : targetKind === 'feature_graphic' || targetKind === 'header'
              ? '16:9'
              : '9:16';

        const platformGuard =
          platform === 'google_play'
            ? 'Strictly NO iPhone Dynamic Island, NO iOS Home Indicator, opaque commercial artwork.'
            : platform === 'harmonyos'
              ? 'Strictly NO Apple hardware frame, NO iPhone notch, NO cross-store logos, static opaque artwork.'
              : 'Commercial Apple App Store 6.3-inch aesthetic, frameless or ultra-thin glass edge, opaque artwork, zero fake badges.';

        const finalEditPrompt = `${plan.imageEditPrompt || trimmedMsg}\n${platformGuard}\nPreserve authentic app identity for "${appName}", clean upper 20% headroom, no messy garbled text, no heavy black phone bezel.`;

        const imgInput = sourceImg
          ? [
              { type: 'image' as const, mime_type: sourceImg.mimeType, data: sourceImg.data },
              { type: 'text' as const, text: finalEditPrompt },
            ]
          : finalEditPrompt;

        const imgInteraction = await ai.interactions.create({
          model: 'gemini-nano-banana-3',
          input: imgInput,
          response_format: {
            type: 'image',
            aspect_ratio: aspectRatio,
            image_size: '1K',
          },
          store: false,
        });

        const outImg = imgInteraction.output_image;
        if (!outImg?.data) {
          throw new Error(`Nano Banana 3 did not return an edited image (${imgInteraction.status ?? 'unknown'}).`);
        }

        const outMime = outImg.mime_type || 'image/png';
        const ext = outMime.includes('jpeg') ? 'jpg' : outMime.includes('webp') ? 'webp' : 'png';
        const fname = `nb3_chat_${platform}_${Date.now()}_${crypto.randomBytes(3).toString('hex')}.${ext}`;
        const outPath = path.resolve(GENERATED_DIR, fname);
        if (!outPath.startsWith(GENERATED_DIR + path.sep)) {
          throw new Error('Invalid output path');
        }
        fs.writeFileSync(outPath, Buffer.from(outImg.data, 'base64'));
        newImageUrl = `/generated/${fname}`;
      }

      // Clean empty strings from copyPatch
      const cleanedPatch: Record<string, string> = {};
      if (plan.copyPatch) {
        for (const [k, v] of Object.entries(plan.copyPatch)) {
          if (typeof v === 'string' && v.trim()) {
            cleanedPatch[k] = v.trim();
          }
        }
      }

      res.json({
        action: plan.action,
        reply: plan.assistantReply,
        newImageUrl: newImageUrl || undefined,
        copyPatch: Object.keys(cleanedPatch).length > 0 ? cleanedPatch : undefined,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gemini visual chat failed';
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

  // 5. Web MCP Server: Publish & Live JSON-RPC 2.0 Endpoint
  app.post('/api/mcp/publish', (req, res) => {
    const { project } = req.body as { project?: ListingProject };
    if (!project || !project.name || !project.apple || !project.googlePlay) {
      res.status(400).json({ error: '无效的上架项目数据' });
      return;
    }
    const pkgId = saveMcpPackage(project);
    const origin = process.env.APP_URL?.replace(/\/$/, '') || `${req.protocol}://${req.get('host')}`;
    res.json({
      packageId: pkgId,
      mcpEndpoint: `${origin}/api/mcp/${pkgId}`,
      relativeEndpoint: `/api/mcp/${pkgId}`,
      publishedAt: new Date().toISOString(),
    });
  });

  app.get('/api/mcp/:packageId', (req, res) => {
    const pkgId = safePackageId(req.params.packageId);
    if (!pkgId || !mcpRegistry.has(pkgId)) {
      res.status(404).json({ error: 'MCP package not found. Publish your project from LaunchCraft Studio first.' });
      return;
    }
    const project = mcpRegistry.get(pkgId)!;
    res.json({
      name: `launchcraft-store-mcp/${project.slug}`,
      protocolVersion: '2025-03-26',
      transport: 'streamable-http',
      packageId: pkgId,
      projectName: project.name,
      updatedAt: project.updatedAtIso,
      tools: [
        'get_listing_package',
        'get_audit_manifest',
        'validate_store_compliance',
        'get_platform_asset_specs',
        'export_fastlane_metadata',
      ],
      resources: [
        `listing://${pkgId}/listing-package.json`,
        `listing://${pkgId}/audit-manifest.json`,
        `listing://${pkgId}/app-ads.txt`,
      ],
    });
  });

  app.post('/api/mcp/:packageId', (req, res) => {
    const pkgId = safePackageId(req.params.packageId);
    if (!pkgId || !mcpRegistry.has(pkgId)) {
      res.status(404).json({
        jsonrpc: '2.0',
        id: req.body?.id ?? null,
        error: { code: -32004, message: 'MCP package not found' },
      });
      return;
    }

    const project = mcpRegistry.get(pkgId)!;
    const { id = 1, method, params = {} } = req.body as {
      id?: string | number | null;
      method?: string;
      params?: Record<string, unknown>;
    };
    const origin = process.env.APP_URL?.replace(/\/$/, '') || `${req.protocol}://${req.get('host')}`;

    if (method === 'initialize') {
      res.json({
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion: '2025-03-26',
          capabilities: { tools: { listChanged: false }, resources: { listChanged: false } },
          serverInfo: {
            name: `launchcraft-${project.slug}`,
            version: '2.0.0',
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
        result: {
          tools: [
            {
              name: 'get_listing_package',
              description:
                'Return the complete multi-platform listing-package.json (Apple App Store, Google Play, HarmonyOS AppGallery metadata, legal URLs, app-ads.txt, and exact asset dimensions/URLs).',
              inputSchema: { type: 'object', properties: {}, required: [] },
            },
            {
              name: 'get_audit_manifest',
              description:
                'Return the structured audit-manifest.json with GO/NO_GO status and all metadata, asset, and compliance checks.',
              inputSchema: { type: 'object', properties: {}, required: [] },
            },
            {
              name: 'validate_store_compliance',
              description:
                'Run automated pre-flight store compliance checks filtered by platform (apple, google_play, harmonyos, or all).',
              inputSchema: {
                type: 'object',
                properties: {
                  platform: {
                    type: 'string',
                    enum: ['all', 'apple', 'google_play', 'harmonyos'],
                  },
                },
              },
            },
            {
              name: 'get_platform_asset_specs',
              description:
                'Return exact pixel dimensions, safe zones, and hard rejection redlines for Apple App Store, Google Play, or HarmonyOS AppGallery.',
              inputSchema: {
                type: 'object',
                properties: {
                  platform: {
                    type: 'string',
                    enum: ['apple', 'google_play', 'harmonyos'],
                  },
                },
                required: ['platform'],
              },
            },
            {
              name: 'export_fastlane_metadata',
              description:
                'Return a file-path-to-content map ready to write into Fastlane / App Store Connect / Play Console / HarmonyOS submission folders.',
              inputSchema: { type: 'object', properties: {}, required: [] },
            },
          ],
        },
      });
      return;
    }

    if (method === 'tools/call') {
      const toolName = String(params.name || '');
      const args = (params.arguments as Record<string, unknown>) || {};
      let payload: unknown;

      if (toolName === 'get_listing_package') {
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
      } else if (toolName === 'export_fastlane_metadata') {
        payload = buildFastlaneExport(project);
      } else {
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
        },
      });
      return;
    }

    if (method === 'resources/list') {
      res.json({
        jsonrpc: '2.0',
        id,
        result: {
          resources: [
            {
              uri: `listing://${pkgId}/listing-package.json`,
              name: 'listing-package.json',
              mimeType: 'application/json',
            },
            {
              uri: `listing://${pkgId}/audit-manifest.json`,
              name: 'audit-manifest.json',
              mimeType: 'application/json',
            },
            {
              uri: `listing://${pkgId}/app-ads.txt`,
              name: 'app-ads.txt',
              mimeType: 'text/plain',
            },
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
            contents: [
              {
                uri,
                mimeType: 'application/json',
                text: JSON.stringify(buildListingPackageJson(project, origin), null, 2),
              },
            ],
          },
        });
        return;
      }
      if (uri.endsWith('/audit-manifest.json')) {
        res.json({
          jsonrpc: '2.0',
          id,
          result: {
            contents: [
              {
                uri,
                mimeType: 'application/json',
                text: JSON.stringify(buildAuditManifestJson(project), null, 2),
              },
            ],
          },
        });
        return;
      }
      if (uri.endsWith('/app-ads.txt')) {
        res.json({
          jsonrpc: '2.0',
          id,
          result: {
            contents: [
              {
                uri,
                mimeType: 'text/plain',
                text: project.contact.appAdsTxtContent,
              },
            ],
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
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`LaunchCraft Studio listening on http://localhost:${PORT}`);
  });
}

startServer();

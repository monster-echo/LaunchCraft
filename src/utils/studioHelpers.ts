import type { ListingProject, PlatformId } from '../types/storeListing';

export type BillingCycle = 'monthly' | 'annual';
export type PlanId = 'starter' | 'pro' | 'enterprise';

export interface PricingTier {
  id: PlanId;
  audience: { en: string; zh: string };
  name: { en: string; zh: string };
  monthlyUsd: number;
  annualMonthlyUsd: number;
  highlighted?: boolean;
  creditsPerMonth: string;
  projectsLimit: string;
  mcpEndpoints: string;
  resolutionCap: string;
  highlights: { en: string[]; zh: string[] };
}

export const PRICING_TIERS: PricingTier[] = [
  {
    id: 'starter',
    audience: { en: 'For solo indie makers', zh: '适合独立开发者尝鲜' },
    name: { en: 'Starter', zh: 'Starter 免费版' },
    monthlyUsd: 0,
    annualMonthlyUsd: 0,
    creditsPerMonth: '5',
    projectsLimit: '2',
    mcpEndpoints: '1 (Demo)',
    resolutionCap: '1K PNG',
    highlights: {
      en: [
        '3-platform Storefront Mirror preview',
        '27-rule Apple / Play / HarmonyOS validator',
        '5 Nano Banana 3 renders per month',
        'listing-package.json & audit-manifest.json export',
      ],
      zh: [
        'Apple / Google Play / 鸿蒙三端实景映射预览',
        '27 项三端防拒审红线实时校验',
        '每月 5 次 Nano Banana 3 商业海报生成',
        '导出标准 listing-package.json 与验收清单',
      ],
    },
  },
  {
    id: 'pro',
    audience: { en: 'For shipping studios', zh: '适合独立工作室与增长团队' },
    name: { en: 'Pro Studio', zh: 'Pro Studio 专业版' },
    monthlyUsd: 29,
    annualMonthlyUsd: 23,
    highlighted: true,
    creditsPerMonth: '120',
    projectsLimit: 'Unlimited',
    mcpEndpoints: 'Unlimited Live MCP',
    resolutionCap: '4K Opaque PNG',
    highlights: {
      en: [
        'Gemini Visual Copilot multi-turn screenshot editing',
        '120 Nano Banana 3 commercial renders / mo',
        'Reference Top-App Style Extractor (unlimited)',
        'Live Streamable HTTP Web MCP for Cursor & Claude',
        'Cloud sync & exact-pixel 24-bit opaque export',
      ],
      zh: [
        'Gemini 视觉对话框多轮迭代改图与文案优化',
        '每月 120 次 Nano Banana 3 商业级高清生成',
        '优秀 App 无限次吸图转模板与云端资产库',
        '无限实时 Web MCP 端点（直连 Cursor / Claude）',
        '三端像素级 24-bit 无 Alpha PNG 一键裁切导出',
      ],
    },
  },
  {
    id: 'enterprise',
    audience: { en: 'For multi-app publishers', zh: '适合多产品发行矩阵与大厂团队' },
    name: { en: 'Publisher', zh: 'Publisher 矩阵版' },
    monthlyUsd: 99,
    annualMonthlyUsd: 79,
    creditsPerMonth: '600',
    projectsLimit: 'Unlimited + Teams',
    mcpEndpoints: 'Dedicated + CI/CD',
    resolutionCap: '4K + Fastlane Sync',
    highlights: {
      en: [
        '600 Nano Banana 3 renders / mo with priority queue',
        'Shared Brand Kits & 4-locale ASO (EN / ZH / JA / KO)',
        'Fastlane & App Store Connect MCP automation pack',
        'Automated app-ads.txt & China ICP / copyright checklist',
      ],
      zh: [
        '每月 600 次 Nano Banana 3 优先队列极速生图',
        '团队共享品牌色板与四语种（EN/ZH/JA/KO）ASO 矩阵',
        'Fastlane 与 App Store Connect 自动化提审 MCP 包',
        '批量 app-ads.txt 根域名探测与大陆合规审核归档',
      ],
    },
  },
];

export function computeTierPrice(tier: PricingTier, cycle: BillingCycle): number {
  return cycle === 'annual' ? tier.annualMonthlyUsd : tier.monthlyUsd;
}

export function computeAnnualSavings(tier: PricingTier): number {
  return Math.max(0, (tier.monthlyUsd - tier.annualMonthlyUsd) * 12);
}

export type EditableAssetTarget =
  | { kind: 'screenshot'; platform: PlatformId; slotIndex: number }
  | { kind: 'icon'; platform: PlatformId }
  | { kind: 'feature_graphic'; platform: 'google_play' }
  | { kind: 'header'; platform: 'apple' };

export interface StudioCopyPatch {
  headline?: string;
  subline?: string;
  title?: string;
  subtitle?: string;
  shortDescription?: string;
  briefIntro?: string;
}

export function getTargetImageUrl(
  project: ListingProject,
  target: EditableAssetTarget
): string {
  if (target.kind === 'icon') {
    return target.platform === 'apple'
      ? project.apple.iconUrl
      : target.platform === 'google_play'
        ? project.googlePlay.iconUrl
        : project.harmonyOs.iconUrl;
  }
  if (target.kind === 'feature_graphic') {
    return project.googlePlay.featureGraphicUrl;
  }
  if (target.kind === 'header') {
    return project.apple.headerUrl;
  }
  const list =
    target.platform === 'apple'
      ? project.apple.screenshots
      : target.platform === 'google_play'
        ? project.googlePlay.screenshots
        : project.harmonyOs.screenshots;
  return list.find((s) => s.slotIndex === target.slotIndex)?.imageUrl || '';
}

export function applyStudioChatPatch(
  project: ListingProject,
  target: EditableAssetTarget,
  newImageUrl?: string,
  copyPatch?: StudioCopyPatch
): ListingProject {
  let next: ListingProject = {
    ...project,
    updatedAtIso: new Date().toISOString(),
  };

  if (newImageUrl) {
    if (target.kind === 'icon') {
      next = {
        ...next,
        apple: { ...next.apple, iconUrl: newImageUrl, iconHasAlpha: false },
        googlePlay: { ...next.googlePlay, iconUrl: newImageUrl },
        harmonyOs: { ...next.harmonyOs, iconUrl: newImageUrl },
      };
    } else if (target.kind === 'feature_graphic') {
      next = {
        ...next,
        googlePlay: {
          ...next.googlePlay,
          featureGraphicUrl: newImageUrl,
          featureGraphicHasAlpha: false,
          featureGraphicHasDeviceMockup: false,
        },
      };
    } else if (target.kind === 'header') {
      next = {
        ...next,
        apple: {
          ...next.apple,
          headerUrl: newImageUrl,
          searchBannerUrl: newImageUrl,
        },
      };
    } else if (target.kind === 'screenshot') {
      if (target.platform === 'apple') {
        next = {
          ...next,
          apple: {
            ...next.apple,
            screenshots: next.apple.screenshots.map((s) =>
              s.slotIndex === target.slotIndex
                ? { ...s, imageUrl: newImageUrl, hasAlpha: false, hasBakedStoreChrome: false }
                : s
            ),
          },
        };
      } else if (target.platform === 'google_play') {
        next = {
          ...next,
          googlePlay: {
            ...next.googlePlay,
            screenshots: next.googlePlay.screenshots.map((s) =>
              s.slotIndex === target.slotIndex
                ? { ...s, imageUrl: newImageUrl, hasAlpha: false, hasCompetitorFrame: false }
                : s
            ),
          },
        };
      } else {
        next = {
          ...next,
          harmonyOs: {
            ...next.harmonyOs,
            screenshots: next.harmonyOs.screenshots.map((s) =>
              s.slotIndex === target.slotIndex
                ? { ...s, imageUrl: newImageUrl, hasCompetitorFrame: false }
                : s
            ),
          },
        };
      }
    }
  }

  if (copyPatch) {
    if (target.platform === 'apple') {
      next = {
        ...next,
        apple: {
          ...next.apple,
          title: copyPatch.title ? copyPatch.title.slice(0, 30) : next.apple.title,
          subtitle: copyPatch.subtitle ? copyPatch.subtitle.slice(0, 30) : next.apple.subtitle,
          screenshots:
            target.kind === 'screenshot' && (copyPatch.headline || copyPatch.subline)
              ? next.apple.screenshots.map((s) =>
                  s.slotIndex === target.slotIndex
                    ? {
                        ...s,
                        headline: copyPatch.headline || s.headline,
                        subline: copyPatch.subline || s.subline,
                      }
                    : s
                )
              : next.apple.screenshots,
        },
      };
    } else if (target.platform === 'google_play') {
      next = {
        ...next,
        googlePlay: {
          ...next.googlePlay,
          title: copyPatch.title ? copyPatch.title.slice(0, 30) : next.googlePlay.title,
          shortDescription: copyPatch.shortDescription
            ? copyPatch.shortDescription.slice(0, 80)
            : next.googlePlay.shortDescription,
          screenshots:
            target.kind === 'screenshot' && (copyPatch.headline || copyPatch.subline)
              ? next.googlePlay.screenshots.map((s) =>
                  s.slotIndex === target.slotIndex
                    ? {
                        ...s,
                        headline: copyPatch.headline || s.headline,
                        subline: copyPatch.subline || s.subline,
                      }
                    : s
                )
              : next.googlePlay.screenshots,
        },
      };
    } else {
      next = {
        ...next,
        harmonyOs: {
          ...next.harmonyOs,
          appName: copyPatch.title ? copyPatch.title.slice(0, 30) : next.harmonyOs.appName,
          briefIntro: copyPatch.briefIntro
            ? copyPatch.briefIntro.slice(0, 17)
            : next.harmonyOs.briefIntro,
          screenshots:
            target.kind === 'screenshot' && (copyPatch.headline || copyPatch.subline)
              ? next.harmonyOs.screenshots.map((s) =>
                  s.slotIndex === target.slotIndex
                    ? {
                        ...s,
                        headline: copyPatch.headline || s.headline,
                        subline: copyPatch.subline || s.subline,
                      }
                    : s
                )
              : next.harmonyOs.screenshots,
        },
      };
    }
  }

  return next;
}

export function applyTemplateBlueprintToProject(
  project: ListingProject,
  template: {
    id: string;
    track: ListingProject['visualTrack'];
    slotBlueprints?: {
      slot: 1 | 2 | 3 | 4 | 5;
      role: { en: string; zh: string };
      headlineFormula: { en: string; zh: string };
    }[];
  },
  locale: 'en' | 'zh' = 'en'
): ListingProject {
  const blueprints = template.slotBlueprints || [];
  const patchSlots = (
    slots: ListingProject['apple']['screenshots'],
    preferZh: boolean
  ) =>
    slots.map((slot) => {
      const bp = blueprints.find((b) => b.slot === slot.slotIndex);
      if (!bp) return slot;
      const lang = preferZh ? 'zh' : locale;
      return {
        ...slot,
        funnelRole: bp.role[lang],
        headline: bp.headlineFormula[lang],
      };
    });

  return {
    ...project,
    selectedTemplateId: template.id,
    visualTrack: template.track,
    apple: {
      ...project.apple,
      screenshots: patchSlots(project.apple.screenshots, false),
    },
    googlePlay: {
      ...project.googlePlay,
      screenshots: patchSlots(project.googlePlay.screenshots, false),
    },
    harmonyOs: {
      ...project.harmonyOs,
      screenshots: patchSlots(project.harmonyOs.screenshots, true),
    },
    updatedAtIso: new Date().toISOString(),
  };
}


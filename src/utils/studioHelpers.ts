import type {
  BrandIngredientsKit,
  ListingProject,
  PlatformId,
  StoreTemplate,
} from '../types/storeListing';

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
    creditsPerMonth: '100 credits (~12)',
    projectsLimit: '2',
    mcpEndpoints: '1 (Personal)',
    resolutionCap: '1K PNG',
    highlights: {
      en: [
        '253+ Real Templates & 3-Store Mirror preview',
        '46-rule Apple / Play / HarmonyOS compliance audit',
        '100 welcome credits (~12 Banana 3 renders or 50 audits)',
        'Batch 5-Slot ZIP & listing-package.json export',
      ],
      zh: [
        '253+ 真实上架模板与三端实景映射预览',
        '46 项 Apple / Google Play / 鸿蒙防拒审实时校验',
        '注册即赠 100 积分（约 12 次 Banana 3 生图或 50 次诊断）',
        '支持 5 槽位打包 ZIP 与标准 listing-package.json 导出',
      ],
    },
  },
  {
    id: 'pro',
    audience: { en: 'For shipping studios', zh: '适合独立工作室与增长团队' },
    name: { en: 'Pro Studio', zh: 'Pro Studio 专业版' },
    monthlyUsd: 19,
    annualMonthlyUsd: 15,
    highlighted: true,
    creditsPerMonth: '235 (8 credits/ea)',
    projectsLimit: 'Unlimited',
    mcpEndpoints: 'Unlimited Live MCP',
    resolutionCap: '4K Opaque PNG',
    highlights: {
      en: [
        'Banana 3 Layered Remake + masked local region refine',
        '235 Nano Banana 3 renders / mo (8 credits per render)',
        'Batch 5-Slot ZIP Export (24-bit opaque PNG + Fastlane)',
        '253+ Real Templates & 46-rule 3-Store Audit',
        'Live Streamable HTTP Web MCP for Cursor & Claude',
      ],
      zh: [
        'Banana 3 分层重绘与框选局部精修工作台',
        '每月 235 次 Nano Banana 3 商业级高清生图（8 积分/次）',
        '5 槽位一键打包 ZIP（24-bit 无 Alpha PNG + Fastlane）',
        '253+ 真实上架模板与 46 项三端合规红线校验',
        '无限实时 Web MCP 端点（直连 Cursor / Claude）',
      ],
    },
  },
  {
    id: 'enterprise',
    audience: { en: 'For multi-app publishers', zh: '适合多产品发行矩阵与大厂团队' },
    name: { en: 'Publisher', zh: 'Publisher 矩阵版' },
    monthlyUsd: 79,
    annualMonthlyUsd: 59,
    creditsPerMonth: '950 (8 credits/ea)',
    projectsLimit: 'Unlimited + Teams',
    mcpEndpoints: 'Dedicated + CI/CD',
    resolutionCap: '4K + Batch ZIP',
    highlights: {
      en: [
        '950 Nano Banana 3 renders / mo (8 credits per render) + priority queue',
        'Batch 5-Slot ZIP Export across Apple, Play & HarmonyOS',
        '253+ Real Templates, Banana 3 Layered Remake & 46-rule 3-Store Audit',
        'Automated app-ads.txt probe & Fastlane MCP automation pack',
      ],
      zh: [
        '每月 950 次 Nano Banana 3 优先队列生图（8 积分/次）',
        '三端 5 槽位一键批量重绘与全量 ZIP 打包导出',
        '253+ 真实模板、Banana 3 分层精修与 46 项三端合规审核',
        '批量 app-ads.txt 根域名探测与 Fastlane MCP 自动化',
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
  | { kind: 'header'; platform: 'apple' }
  | { kind: 'search_banner'; platform: 'apple' };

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
  if (target.kind === 'search_banner') {
    return project.apple.searchBannerUrl;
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
        },
      };
    } else if (target.kind === 'search_banner') {
      next = {
        ...next,
        apple: {
          ...next.apple,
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
            target.kind === 'screenshot' && (copyPatch.headline !== undefined || copyPatch.subline !== undefined)
              ? next.apple.screenshots.map((s) =>
                  s.slotIndex === target.slotIndex
                    ? {
                        ...s,
                        headline: copyPatch.headline ?? s.headline,
                        subline: copyPatch.subline ?? s.subline,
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
            target.kind === 'screenshot' && (copyPatch.headline !== undefined || copyPatch.subline !== undefined)
              ? next.googlePlay.screenshots.map((s) =>
                  s.slotIndex === target.slotIndex
                    ? {
                        ...s,
                        headline: copyPatch.headline ?? s.headline,
                        subline: copyPatch.subline ?? s.subline,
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
            target.kind === 'screenshot' && (copyPatch.headline !== undefined || copyPatch.subline !== undefined)
              ? next.harmonyOs.screenshots.map((s) =>
                  s.slotIndex === target.slotIndex
                    ? {
                        ...s,
                        headline: copyPatch.headline ?? s.headline,
                        subline: copyPatch.subline ?? s.subline,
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

export function resolveBrandPaletteForProject(
  project: ListingProject,
  activeTemplate?: Pick<StoreTemplate, 'palette'>
): string[] {
  const kitPalette = project.brandIngredients?.brandPalette?.filter(Boolean) || [];
  if (kitPalette.length > 0) return kitPalette.slice(0, 5);
  const tplPalette = activeTemplate?.palette?.filter(Boolean) || [];
  if (tplPalette.length > 0) return tplPalette.slice(0, 5);
  return ['#141413', '#F5F4F1', '#D97757'];
}

export function createDefaultBrandIngredients(
  project: ListingProject,
  activeTemplate?: Pick<StoreTemplate, 'palette' | 'typographyStyle' | 'realListing'>
): BrandIngredientsKit {
  const existing = project.brandIngredients;
  const appIconUrl =
    existing?.appIconUrl ||
    project.apple.iconUrl ||
    project.googlePlay.iconUrl ||
    project.harmonyOs.iconUrl ||
    '';
  const heroStyleRefUrl =
    existing?.heroStyleRefUrl ||
    project.uploadedRawScreenshots[0] ||
    project.apple.screenshots[0]?.imageUrl ||
    activeTemplate?.realListing?.screenshots?.[0] ||
    '';
  const extraRefUrls = (existing?.extraRefUrls || []).filter(Boolean).slice(0, 3);
  const brandPalette = resolveBrandPaletteForProject(project, activeTemplate);

  return {
    enabled: existing?.enabled ?? false,
    appIconUrl,
    heroStyleRefUrl,
    extraRefUrls,
    brandPalette,
    styleDirective: existing?.styleDirective ?? activeTemplate?.typographyStyle ?? '',
  };
}


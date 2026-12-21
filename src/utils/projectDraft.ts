import type { ListingProject, ProductType, ScreenshotSlot } from '../types/storeListing';

const DEFAULT_NAME_PATTERNS = [
  /^未命名项目(?:\s+\d+)?$/,
  /^Untitled Project(?:\s+\d+)?$/i,
  /^我的应用(?:\s+\d+)?$/,
  /^My App(?:\s+\d+)?$/i,
  /^App$/i,
];

export function isDefaultProjectName(name: string): boolean {
  const trimmed = name.trim();
  if (!trimmed) return true;
  return DEFAULT_NAME_PATTERNS.some((pattern) => pattern.test(trimmed));
}

export function nextDefaultProjectName(
  existing: Pick<ListingProject, 'name'>[],
  locale: 'zh' | 'en'
): string {
  const base = locale === 'zh' ? '未命名项目' : 'Untitled Project';
  const taken = new Set(existing.map((item) => item.name.trim().toLowerCase()));
  if (!taken.has(base.toLowerCase())) return base;
  let index = 2;
  while (taken.has(`${base} ${index}`.toLowerCase())) {
    index += 1;
  }
  return `${base} ${index}`;
}

export function renameProjectDraft(project: ListingProject, nextName: string): ListingProject {
  const title = nextName.trim().slice(0, 80);
  if (!title || title === project.name) return project;
  const slug =
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || project.slug;
  const shouldSync = (current: string) =>
    !current.trim() || current.trim() === project.name.trim() || isDefaultProjectName(current);
  return {
    ...project,
    name: title,
    slug,
    apple: {
      ...project.apple,
      title: shouldSync(project.apple.title) ? title.slice(0, 30) : project.apple.title,
    },
    googlePlay: {
      ...project.googlePlay,
      title: shouldSync(project.googlePlay.title) ? title.slice(0, 30) : project.googlePlay.title,
    },
    harmonyOs: {
      ...project.harmonyOs,
      appName: shouldSync(project.harmonyOs.appName) ? title.slice(0, 30) : project.harmonyOs.appName,
    },
    updatedAtIso: new Date().toISOString(),
  };
}

export function createProjectDraft(
  name: string,
  productType: ProductType,
  ownerId = 'guest'
): ListingProject {
  const title = name.trim();
  if (!title) throw new Error('Missing app name');
  const id = crypto.randomUUID();
  const slug =
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'app-' + id.slice(0, 8);
  const app = productType === 'app';
  const screenshots = (prefix: string): ScreenshotSlot[] =>
    Array.from({ length: 5 }, (_, i) => ({
      id: prefix + (i + 1),
      slotIndex: i + 1,
      funnelRole: '',
      headline: '',
      subline: '',
      imageUrl: '',
      width: prefix === 'a' ? 1206 : 1080,
      height: prefix === 'a' ? 2622 : 1920,
      hasAlpha: false,
      hasCompetitorFrame: false,
      hasBakedStoreChrome: false,
      deviceCoveragePercent: 0,
    }));
  return {
    id: 'proj_' + id,
    ownerId,
    name: title,
    slug,
    productType,
    repoUrl: '',
    mcpPackageId: 'pkg-' + id,
    visualTrack: app ? 'app_editorial' : 'game_popout',
    selectedTemplateId: '',
    sellingPoints: [],
    uploadedRawScreenshots: [],
    updatedAtIso: new Date().toISOString(),
    contact: {
      developerName: '',
      supportEmail: '',
      marketingUrl: '',
      supportUrl: '',
      privacyPolicyUrl: '',
      appAdsTxtVerified: false,
      appAdsTxtContent: '',
    },
    monetization: {
      model: 'free_no_ads',
      hasIap: false,
      usesAdMob: false,
      attEnabled: false,
      appPrivacyTracksUser: false,
    },
    apple: {
      title,
      subtitle: '',
      promotionalText: '',
      keywords: '',
      description: '',
      whatsNew: '',
      category: '',
      ageRating: '',
      excludeChinaMainland: false,
      hasUIScene: false,
      hasPrivacyManifest: false,
      iconUrl: '',
      iconHasAlpha: false,
      iconPreRounded: false,
      iconPromoBadges: false,
      headerUrl: '',
      searchBannerUrl: '',
      supportsIpad: false,
      previewVideoEnabled: false,
      previewVideoWidth: 0,
      previewVideoHeight: 0,
      previewVideoDurationSec: 0,
      posterTimestampSec: 0,
      screenshots: screenshots('a'),
    },
    googlePlay: {
      title,
      shortDescription: '',
      fullDescription: '',
      whatsNew: '',
      category: '',
      iconUrl: '',
      adaptiveForegroundRatio: 0,
      featureGraphicUrl: '',
      featureGraphicWidth: 1024,
      featureGraphicHeight: 500,
      featureGraphicHasAlpha: false,
      featureGraphicHasDeviceMockup: false,
      supports16kbPageSize: false,
      hasExtractNativeLibsTrue: false,
      targetApiLevel: 0,
      adIdDeclared: false,
      dataSafetyAligned: false,
      youtubePromoUrl: '',
      youtubeAdsDisabled: false,
      screenshots: screenshots('g'),
    },
    harmonyOs: {
      enabled: true,
      region: 'zh-CN',
      appName: title,
      briefIntro: '',
      fullDescription: '',
      whatsNew: '',
      iconUrl: '',
      iconAnimated: false,
      iconPromoBadges: false,
      bundleName: '',
      icpRegisteredForHarmony: false,
      icpNumber: '',
      copyrightMatched: false,
      copyrightFinishDateValid: false,
      isChinaGame: !app,
      hasGameIsbn: false,
      hasHealthSplash: false,
      hasAntiAddiction: false,
      equalWeightPrivacyDialog: false,
      zeroPreConsentSdk: false,
      screenshots: screenshots('h'),
    },
  };
}

// A source can seed empty slots, but it must never replace an edited canvas.
export function setSources(project: ListingProject, images: string[]): ListingProject {
  const fill = (slots: ScreenshotSlot[]) =>
    slots.map((slot, i) =>
      slot.imageUrl && slot.imageUrl !== project.uploadedRawScreenshots[i]
        ? slot
        : { ...slot, imageUrl: images[i] || '' }
    );
  return {
    ...project,
    uploadedRawScreenshots: images,
    apple: { ...project.apple, screenshots: fill(project.apple.screenshots) },
    googlePlay: { ...project.googlePlay, screenshots: fill(project.googlePlay.screenshots) },
    harmonyOs: { ...project.harmonyOs, screenshots: fill(project.harmonyOs.screenshots) },
    updatedAtIso: new Date().toISOString(),
  };
}

// Firestore compacts data URLs out of metadata. Keep these originals on this device.
export function mergeCloudProject(cloud: ListingProject, local?: ListingProject): ListingProject {
  if (!local || local.ownerId !== cloud.ownerId) return cloud;
  const pickChatHistory = (
    primary?: ListingProject['chatHistory'],
    secondary?: ListingProject['chatHistory']
  ) => {
    const a = Array.isArray(primary) ? primary : [];
    const b = Array.isArray(secondary) ? secondary : [];
    if (a.length === 0) return b.length > 0 ? b : undefined;
    if (b.length === 0) return a;
    return a.length >= b.length ? a : b;
  };
  const mergedChatHistory =
    local.updatedAtIso > cloud.updatedAtIso
      ? pickChatHistory(local.chatHistory, cloud.chatHistory)
      : pickChatHistory(cloud.chatHistory, local.chatHistory);
  if (local.updatedAtIso > cloud.updatedAtIso) {
    return mergedChatHistory !== local.chatHistory
      ? { ...local, chatHistory: mergedChatHistory }
      : local;
  }
  const restore = (url: string, previous?: string) =>
    !url && previous?.startsWith('data:') ? previous : url;
  const withLocalAssets = <T extends ListingProject['apple' | 'googlePlay' | 'harmonyOs']>(
    fresh: T,
    cached: T
  ) => ({
    ...fresh,
    iconUrl: restore(fresh.iconUrl, cached.iconUrl),
    screenshots: fresh.screenshots.map((s) => ({
      ...s,
      imageUrl: restore(s.imageUrl, cached.screenshots.find((old) => old.id === s.id)?.imageUrl),
    })),
  });
  return {
    ...cloud,
    ...(mergedChatHistory ? { chatHistory: mergedChatHistory } : {}),
    uploadedRawScreenshots: local.uploadedRawScreenshots,
    sourceVersion:local.sourceVersion,
    promoRuns:local.promoRuns,
    promoDraft:local.promoDraft,
    sellingPoints: cloud.sellingPoints.length ? cloud.sellingPoints : local.sellingPoints,
    brandIngredients: local.brandIngredients ?? cloud.brandIngredients,
    apple: {
      ...withLocalAssets(cloud.apple, local.apple),
      headerUrl: restore(cloud.apple.headerUrl, local.apple.headerUrl),
      searchBannerUrl: restore(cloud.apple.searchBannerUrl, local.apple.searchBannerUrl),
    },
    googlePlay: {
      ...withLocalAssets(cloud.googlePlay, local.googlePlay),
      featureGraphicUrl: restore(cloud.googlePlay.featureGraphicUrl, local.googlePlay.featureGraphicUrl),
    },
    harmonyOs: withLocalAssets(cloud.harmonyOs, local.harmonyOs),
  };
}

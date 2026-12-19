export type PlatformId = 'apple' | 'google_play' | 'harmonyos';
export type ProductType = 'game' | 'app';
export type VisualTrack = 'game_popout' | 'app_editorial';
export type ValidationSeverity = 'PASS' | 'WARN' | 'FAIL';
export type ValidationCategory = 'metadata' | 'assets' | 'compliance';

export interface ScreenshotSlot {
  id: string;
  slotIndex: number; // 1..5
  funnelRole: string;
  headline: string;
  subline: string;
  imageUrl: string;
  width: number;
  height: number;
  hasAlpha: boolean;
  hasCompetitorFrame: boolean;
  hasBakedStoreChrome: boolean;
  deviceCoveragePercent: number;
}

export interface ContactInfo {
  developerName: string;
  supportEmail: string;
  marketingUrl: string; // Used by Apple & Play for app-ads.txt root domain
  supportUrl: string;
  privacyPolicyUrl: string;
  appAdsTxtVerified: boolean;
  appAdsTxtContent: string;
}

export interface MonetizationConfig {
  model: 'iaa_rewarded_only' | 'freemium_iap' | 'paid' | 'free_no_ads';
  hasIap: boolean;
  usesAdMob: boolean;
  attEnabled: boolean;
  appPrivacyTracksUser: boolean;
}

export interface AppleListingConfig {
  title: string;
  subtitle: string;
  promotionalText: string;
  keywords: string;
  description: string;
  whatsNew: string;
  category: string;
  ageRating: string;
  excludeChinaMainland: boolean;
  hasUIScene: boolean;
  hasPrivacyManifest: boolean;
  iconUrl: string;
  iconHasAlpha: boolean;
  iconPreRounded: boolean;
  iconPromoBadges: boolean;
  headerUrl: string;
  searchBannerUrl: string;
  supportsIpad: boolean;
  previewVideoEnabled: boolean;
  previewVideoWidth: number;
  previewVideoHeight: number;
  previewVideoDurationSec: number;
  posterTimestampSec: number;
  screenshots: ScreenshotSlot[];
}

export interface GooglePlayListingConfig {
  title: string;
  shortDescription: string;
  fullDescription: string;
  whatsNew: string;
  category: string;
  iconUrl: string;
  adaptiveForegroundRatio: number; // 58..66 recommended
  featureGraphicUrl: string;
  featureGraphicWidth: number;
  featureGraphicHeight: number;
  featureGraphicHasAlpha: boolean;
  featureGraphicHasDeviceMockup: boolean;
  supports16kbPageSize: boolean;
  hasExtractNativeLibsTrue: boolean;
  targetApiLevel: number;
  adIdDeclared: boolean;
  dataSafetyAligned: boolean;
  youtubePromoUrl: string;
  youtubeAdsDisabled: boolean;
  screenshots: ScreenshotSlot[];
}

export interface HarmonyOsListingConfig {
  enabled: boolean;
  region: 'zh-CN' | 'overseas';
  appName: string;
  briefIntro: string;
  fullDescription: string;
  whatsNew: string;
  iconUrl: string;
  iconAnimated: boolean;
  iconPromoBadges: boolean;
  bundleName: string;
  icpRegisteredForHarmony: boolean;
  icpNumber: string;
  copyrightMatched: boolean;
  copyrightFinishDateValid: boolean;
  isChinaGame: boolean;
  hasGameIsbn: boolean;
  hasHealthSplash: boolean;
  hasAntiAddiction: boolean;
  equalWeightPrivacyDialog: boolean;
  zeroPreConsentSdk: boolean;
  screenshots: ScreenshotSlot[];
}

export interface ListingProject {
  id: string;
  ownerId: string;
  name: string;
  slug: string;
  productType: ProductType;
  visualTrack: VisualTrack;
  repoUrl: string;
  selectedTemplateId: string;
  mcpPackageId: string;
  sellingPoints: string[];
  uploadedRawScreenshots: string[];
  contact: ContactInfo;
  monetization: MonetizationConfig;
  apple: AppleListingConfig;
  googlePlay: GooglePlayListingConfig;
  harmonyOs: HarmonyOsListingConfig;
  updatedAtIso: string;
}

export interface LocalizedCopy {
  en: string;
  zh: string;
}

export interface TemplateSlotSpec {
  slot: 1 | 2 | 3;
  role: LocalizedCopy;
  whatItShows: LocalizedCopy;
  headlineFormula: LocalizedCopy;
  framing: 'hero_popout' | 'core_ui' | 'zoom_card' | 'depth_proof' | 'panoramic_bridge';
}

export interface StoreTemplate {
  id: string;
  name: string;
  nameEn?: string;
  sourceAppName: string;
  storeRank?: LocalizedCopy;
  category: string;
  sector?: 'game' | 'productivity' | 'consumer';
  track: VisualTrack;
  palette: string[];
  backdropCss?: string;
  backdropSpec?: LocalizedCopy;
  compositionSpec?: LocalizedCopy;
  playFeatureSpec?: LocalizedCopy;
  slotBlueprints?: TemplateSlotSpec[];
  typographyStyle: string;
  layoutNotes: string;
  promptRecipe: string;
  previewUrl: string;
  isCustom?: boolean;
}

export interface ValidationItem {
  id: string;
  platform: PlatformId;
  category: ValidationCategory;
  severity: ValidationSeverity;
  rule: string;
  detail: string;
  field?: string;
}

export interface ValidationSummary {
  items: ValidationItem[];
  failCount: number;
  warnCount: number;
  passCount: number;
  byCategory: Record<ValidationCategory, { fail: number; warn: number; pass: number }>;
  byPlatform: Record<PlatformId, { fail: number; warn: number; pass: number }>;
  readyToSubmit: boolean;
}

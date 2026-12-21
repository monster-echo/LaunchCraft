export type PlatformId = 'apple' | 'google_play' | 'harmonyos';
export type ProductType = 'game' | 'app';
export type VisualTrack = 'game_popout' | 'app_editorial';
export type ValidationSeverity = 'PASS' | 'WARN' | 'FAIL';
export type ValidationCategory = 'metadata' | 'assets' | 'compliance';

export type ImageResolutionTier = '1K' | '2K' | '4K' | '8K';

export type DecomposedLayerRole =
  | 'background'
  | 'subject'
  | 'ui'
  | 'typography'
  | 'vfx'
  | 'other';

export interface DecomposedLayer {
  id: string;
  index: number; // 0 = opaque background plate, 1..N = transparent RGBA foregrounds
  role: DecomposedLayerRole;
  label: string;
  imageUrl: string; // '/generated/...' PNG URL
  mimeType: 'image/png';
  hasAlpha: boolean;
  visible: boolean;
  offsetXPercent?: number; // -50..50 deterministic client transform
  offsetYPercent?: number; // -50..50 deterministic client transform
  scale?: number; // 0.25..2.5, default 1
}

export interface DetectedVisualElement {
  id: string;
  label: string;
  layerKind: VisualLayerKind;
  box: NormalizedRegionBox; // 0..100 percentages { x, y, w, h }
  confidence?: number;
}

export interface MoveBoxInstruction {
  fromBox: NormalizedRegionBox; // 0..100 percentages
  toBox: NormalizedRegionBox; // 0..100 percentages
  elementLabel?: string;
}

export interface BrandIngredientsKit {
  enabled: boolean;
  appIconUrl: string;
  heroStyleRefUrl: string;
  extraRefUrls: string[]; // up to 3 additional captures/props (total <= 14 refs per NB3 call)
  brandPalette: string[]; // up to 5 hex colors locked across slots & reframes
  styleDirective?: string;
}

export type DeviceBezelKind = 'none' | 'iphone_16_pro' | 'ipad_13' | 'android_modern';
export type OverlayPosition = 'top' | 'bottom' | 'center';
export type OverlayFontFamily = 'display' | 'serif_accent' | 'mono';

export interface SlotOverlayConfig {
  frameStyle?: import('../utils/frameStyles').FrameStyle;
  enabled: boolean;
  position: OverlayPosition;
  fontFamily: OverlayFontFamily;
  fontWeight: 600 | 700 | 800 | 900;
  headlineSizeScale: number; // 0.75..1.5, default 1
  textAlign: 'left' | 'center';
  textColor: string; // hex e.g. '#FFFFFF' or '#141413'
  scrimOpacity: number; // 0..0.95
  deviceBezel: DeviceBezelKind;
}

export interface LocalizedSlotCopy {
  slotIndex: number;
  headline: string;
  subline: string;
}

export interface LocaleTranslationBundle {
  locale: string; // e.g. 'ja', 'ko', 'de-DE', 'pt-BR', 'zh-Hant'
  dir: 'ltr' | 'rtl';
  slots: LocalizedSlotCopy[];
  appTitle?: string;
  appSubtitle?: string; // Apple subtitle / Play shortDescription / Harmony briefIntro
  appDescription?: string;
  translatedAtIso: string;
}

export interface StoreLocaleSpec {
  code: string; // Canonical App Store / Play code e.g. 'en-US', 'ja', 'pt-BR'
  label: string;
  nativeLabel: string;
  dir: 'ltr' | 'rtl';
  appleCode: string;
  playCode: string;
  topOverseas?: boolean;
}

export type DerivedSizeId = 'iphone_6_9' | 'iphone_6_5' | 'ipad_13' | 'android_phone';

export interface DerivedSizePreset {
  id: DerivedSizeId;
  label: string;
  width: number;
  height: number;
  aspectRatio: '9:16' | '3:4';
  platformHint: PlatformId;
  defaultBezel: DeviceBezelKind;
}

export interface StudioCanvasCreditProps {
  ownerId?: string;
  onCreditsUpdated?: (balanceUsd: string) => void;
}

export interface WorkbenchPhase2Props extends StudioCanvasCreditProps {
  brandIngredients?: BrandIngredientsKit;
  onUpdateBrandIngredients?: (kit: BrandIngredientsKit) => void;
  decomposedLayers?: DecomposedLayer[];
  onUpdateDecomposedLayers?: (layers: DecomposedLayer[]) => void;
  imageSize?: ImageResolutionTier;
  onChangeImageSize?: (size: ImageResolutionTier) => void;
}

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
  overlay?: SlotOverlayConfig;
  decomposedLayers?: DecomposedLayer[];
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

export interface PersistedChatTurn {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  scope?: string;
  targetLabel?: string;
  newImageUrl?: string;
  previousImageUrl?: string;
  attachedImages?: string[];
  choices?: Array<{
    label: string;
    prompt: string;
    description?: string;
    kind?: 'template' | 'direction' | 'followup';
    templateId?: string;
    palette?: string[];
  }>;
  renderPlan?: {
    summary: string;
    prompt: string;
    platform?: PlatformId;
    targetKind?: 'screenshot' | 'icon' | 'feature_graphic' | 'header' | 'search_banner';
    slotIndex?: number;
    appName?: string;
    imageSize?: ImageResolutionTier;
    currentImageUrl?: string;
    referenceTemplateImageUrl?: string;
    referenceImageUrls?: string[];
    unitCredits?: number;
    estimatedCredits?: number;
    estimatedUsd?: string;
    balanceCredits?: number;
    balanceUsd?: string;
    copyPatch?: {
      headline?: string;
      subline?: string;
      title?: string;
      subtitle?: string;
      shortDescription?: string;
      briefIntro?: string;
    };
    items?: Array<{
      id: string;
      label: string;
      platform?: PlatformId;
      targetKind: 'screenshot' | 'icon' | 'feature_graphic' | 'header' | 'search_banner';
      slotIndex: number;
      prompt: string;
      copyPatch?: {
        headline?: string;
        subline?: string;
        title?: string;
        subtitle?: string;
        shortDescription?: string;
        briefIntro?: string;
      };
    }>;
  };
  renderPlanSize?: ImageResolutionTier;
  renderPlanSelectedIds?: string[];
  renderPlanStatus?: 'pending' | 'confirmed' | 'dismissed';
}

export interface ListingProject {
  /** Local AI outputs are versioned independently of the manually edited artwork. */
  promoDraft?: {direction:string;language?:'en'|'zh';stores:PlatformId[]; composing?:boolean;reference?:import("../data/visualStyles").VisualStyle|null};
  promoRuns?: import('../utils/promo').PromoRun[];
  chatHistory?: PersistedChatTurn[];
  sourceVersion?: string;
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
  brandIngredients?: BrandIngredientsKit;
  translations?: Record<string, LocaleTranslationBundle>;
  updatedAtIso: string;
}

export interface LocalizedCopy {
  en: string;
  zh: string;
}

export type StoreRegion = 'us' | 'cn' | 'jp' | 'gb';
export type RealStoreSource = 'app_store' | 'google_play';

export interface RealStoreListingSnapshot {
  source: RealStoreSource;
  storeId: string; // Apple trackId (e.g. "1482155847") or Google Play packageId (e.g. "com.dreamgames.royalmatch")
  bundleId?: string;
  country: StoreRegion;
  storeUrl: string;
  trackName: string;
  developer: string;
  primaryGenre: string;
  genres?: string[];
  rating?: number;
  ratingCount?: number;
  version?: string;
  priceLabel?: string;
  ageRating?: string;
  subtitle?: string;
  description: string;
  releaseNotes?: string;
  iconUrl: string;
  screenshots: string[];
  ipadScreenshots?: string[];
  featureGraphicUrl?: string;
  fetchedAtIso: string;
}

export interface TemplateSlotSpec {
  slot: 1 | 2 | 3 | 4 | 5;
  role: LocalizedCopy;
  whatItShows: LocalizedCopy;
  /** Composition & layout instruction for replicating this exact frame */
  compositionGuide?: LocalizedCopy;
  /** Why this top app introduces/presents this slot this way (conversion psychology) */
  whyThisWorks?: LocalizedCopy;
  /** Step-by-step actionable guide for replicating this frame with your own app */
  replicationSteps?: LocalizedCopy;
  /** Optional targeted Nano Banana 3 prompt hint for this specific slot */
  promptHint?: string;
  headlineFormula: LocalizedCopy;
  framing: 'hero_popout' | 'core_ui' | 'zoom_card' | 'depth_proof' | 'panoramic_bridge';
}

export interface TemplateCopyStrategy {
  titleFormula: LocalizedCopy;
  firstThreeLinesStrategy: LocalizedCopy;
  whyThisCopyWorks: LocalizedCopy;
}

export interface StoreTemplate {
  id: string;
  name: string;
  nameEn?: string;
  sourceAppName: string;
  /** Official Apple App Store numeric trackId for live real-listing hydration */
  appleAppId?: string;
  /** Official Google Play package ID */
  googlePlayPackageId?: string;
  /** Real published store listing snapshot (icon, real screenshots, real copy, rating, store link) */
  realListing?: RealStoreListingSnapshot;
  /** Why this benchmark app writes its title, subtitle, and description the way it does */
  copyStrategy?: TemplateCopyStrategy;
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

export type VisualLayerKind = 'background' | 'gameplay' | 'vfx' | 'banner' | 'headline';

export interface VisualLayerSpec {
  id: string;
  kind: VisualLayerKind;
  name: string;
  description: string;
  editPrompt: string;
}

export interface NormalizedRegionBox {
  /** All percentages 0..100 relative to the image */
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface CompareDiagnosisResult {
  score: number;
  summary: string;
  strengths: string[];
  weaknesses: string[];
  upgradePlan: string[];
  recommendedHeadline: string;
  recommendedSubline: string;
  suggestedLayers: VisualLayerSpec[];
  remakePrompt: string;
}

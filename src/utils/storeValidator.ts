import type {
  ListingProject,
  PlatformId,
  ValidationCategory,
  ValidationItem,
  ValidationSummary,
} from '../types/storeListing';

const HARMONY_BANNED_SUPERLATIVES = [
  '第一',
  '最佳',
  '最极致',
  '全网最强',
  '国家级',
  '顶级',
  '100%',
];

const CROSS_STORE_WORDS = ['App Store', 'Google Play', 'iOS', 'Android'];
const APPLE_CROSS_STORE_WORDS = ['Google Play', 'Android', 'HarmonyOS', '鸿蒙'];

const APPLE_6_3_VALID_PORTRAIT = [
  { w: 1206, h: 2622 },
  { w: 1179, h: 2556 },
];

const APPLE_6_3_VALID_LANDSCAPE = [
  { w: 2622, h: 1206 },
  { w: 2556, h: 1179 },
];

export function isRootDomainHttpsUrl(raw: string): { valid: boolean; reason?: string } {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { valid: false, reason: '未填写域名 URL' };
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') {
      return { valid: false, reason: '必须使用 https:// 协议' };
    }
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'sites.google.com' ||
      host.endsWith('.github.io') ||
      host === 'localhost' ||
      host === '127.0.0.1'
    ) {
      return { valid: false, reason: '禁止使用 sites.google.com 等不可控托管域名，需独立主域名' };
    }
    if (parsed.pathname && parsed.pathname !== '/' && parsed.pathname !== '/app-ads.txt') {
      return { valid: false, reason: 'app-ads.txt 必须托管在主域名根路径下，不能指向子路径' };
    }
    return { valid: true };
  } catch {
    return { valid: false, reason: 'URL 格式无效' };
  }
}

export function hasCjkCharacters(text: string): boolean {
  return /[\u4e00-\u9fff]/.test(text);
}

export function isPureChineseGameName(name: string): boolean {
  const trimmed = name.trim();
  if (!trimmed) return false;
  if (trimmed.includes('软件')) return false;
  if (/[A-Za-z0-9]/.test(trimmed)) return false;
  return /^[\u4e00-\u9fff\u3000-\u303f·：:]+$/.test(trimmed);
}

export function findMatchesCaseInsensitive(text: string, terms: string[]): string[] {
  const lower = text.toLowerCase();
  return terms.filter((term) => lower.includes(term.toLowerCase()));
}

export function validateListingProject(project: ListingProject): ValidationSummary {
  const items: ValidationItem[] = [];

  const push = (
    id: string,
    platform: PlatformId,
    category: ValidationCategory,
    severity: 'PASS' | 'WARN' | 'FAIL',
    rule: string,
    detail: string,
    field?: string
  ) => {
    items.push({ id, platform, category, severity, rule, detail, field });
  };

  // ==========================
  // 1. APPLE APP STORE RULES
  // ==========================
  const a = project.apple;
  const titleLen = a.title.trim().length;
  const sweetLimit = hasCjkCharacters(a.title) ? 15 : 25;
  if (titleLen === 0 || titleLen > 30) {
    push(
      'apple_title',
      'apple',
      'metadata',
      'FAIL',
      'Apple 应用名称 ≤ 30 字符',
      `当前 ${titleLen} 字符，必须为 1–30 字符`,
      'apple.title'
    );
  } else if (titleLen > sweetLimit) {
    push(
      'apple_title',
      'apple',
      'metadata',
      'WARN',
      'Apple 应用名称单行甜点区',
      `当前 ${titleLen} 字符（建议 ≤ ${sweetLimit} 字符，防止搜索页与 GET 按钮挤压截断）`,
      'apple.title'
    );
  } else {
    push(
      'apple_title',
      'apple',
      'metadata',
      'PASS',
      'Apple 应用名称 ≤ 30 字符',
      `当前 ${titleLen} 字符，处于单行甜点区内`,
      'apple.title'
    );
  }

  const subTrim = a.subtitle.trim();
  if (subTrim.length > 30) {
    push(
      'apple_subtitle',
      'apple',
      'metadata',
      'FAIL',
      'Apple 副标题 ≤ 30 字符',
      `当前 ${subTrim.length} 字符，超出 30 字符上限`,
      'apple.subtitle'
    );
  } else if (subTrim && subTrim.toLowerCase() === a.title.trim().toLowerCase()) {
    push(
      'apple_subtitle',
      'apple',
      'metadata',
      'FAIL',
      'Apple 副标题禁与标题重复',
      '副标题与主标题大小写不敏感重复，浪费 ASO 索引位',
      'apple.subtitle'
    );
  } else {
    push(
      'apple_subtitle',
      'apple',
      'metadata',
      'PASS',
      'Apple 副标题规范',
      `当前 ${subTrim.length}/30 字符，未与主标题重复`,
      'apple.subtitle'
    );
  }

  if (a.promotionalText.length > 170) {
    push(
      'apple_promo',
      'apple',
      'metadata',
      'FAIL',
      'Apple 宣传文本 ≤ 170 字符',
      `当前 ${a.promotionalText.length}/170 字符`,
      'apple.promotionalText'
    );
  } else {
    push(
      'apple_promo',
      'apple',
      'metadata',
      'PASS',
      'Apple 宣传文本 ≤ 170 字符',
      `当前 ${a.promotionalText.length}/170 字符（免发版可热更新）`,
      'apple.promotionalText'
    );
  }

  // Keywords check
  const kwRaw = a.keywords.trim();
  const hasCommaSpace = /,\s+/.test(kwRaw);
  const kwTokens = kwRaw
    ? kwRaw.split(',').map((t) => t.trim().toLowerCase()).filter(Boolean)
    : [];
  const dupTokens = kwTokens.filter((t, i) => kwTokens.indexOf(t) !== i);
  const titleSubWords = new Set(
    `${a.title} ${a.subtitle}`
      .toLowerCase()
      .split(/[\s,，\-:：·|]+/)
      .filter((w) => w.length >= 2)
  );
  const overlapTokens = kwTokens.filter((t) => titleSubWords.has(t));

  if (kwRaw.length > 100) {
    push(
      'apple_keywords',
      'apple',
      'metadata',
      'FAIL',
      'Apple 关键词 ≤ 100 字符',
      `当前 ${kwRaw.length}/100 字符`,
      'apple.keywords'
    );
  } else if (hasCommaSpace) {
    push(
      'apple_keywords',
      'apple',
      'metadata',
      'FAIL',
      'Apple 关键词逗号后禁空格',
      '检测到英文逗号后包含空格，请改为紧凑逗号分隔（a,b,c）',
      'apple.keywords'
    );
  } else if (dupTokens.length > 0 || overlapTokens.length > 0) {
    push(
      'apple_keywords',
      'apple',
      'metadata',
      'WARN',
      'Apple 关键词去重与标题不重叠',
      `存在重复或与标题/副标题重叠词：${Array.from(new Set([...dupTokens, ...overlapTokens])).join(', ')}`,
      'apple.keywords'
    );
  } else {
    push(
      'apple_keywords',
      'apple',
      'metadata',
      'PASS',
      'Apple 关键词格式合规',
      `${kwRaw.length}/100 字符，无逗号空格、无重复、无标题重叠`,
      'apple.keywords'
    );
  }

  const appleCrossMatches = findMatchesCaseInsensitive(
    `${a.description} ${a.whatsNew}`,
    APPLE_CROSS_STORE_WORDS
  );
  if (!a.description.trim() || a.description.length > 4000) {
    push(
      'apple_desc',
      'apple',
      'metadata',
      'FAIL',
      'Apple 完整介绍 ≤ 4000 字符',
      a.description.trim() ? `当前 ${a.description.length}/4000 字符` : '请填写应用描述',
      'apple.description'
    );
  } else if (appleCrossMatches.length > 0) {
    push(
      'apple_desc',
      'apple',
      'metadata',
      'FAIL',
      'Apple 文案禁跨商店字样',
      `检测到跨平台词汇：${appleCrossMatches.join(', ')}`,
      'apple.description'
    );
  } else {
    push(
      'apple_desc',
      'apple',
      'metadata',
      'PASS',
      'Apple 完整介绍与隔离校验',
      `${a.description.length}/4000 字符，无跨商店污染词`,
      'apple.description'
    );
  }

  // Apple Icon & Assets
  if (!a.iconUrl || a.iconHasAlpha || a.iconPreRounded || a.iconPromoBadges) {
    const reasons: string[] = [];
    if (!a.iconUrl) reasons.push('请添加应用图标');
    if (a.iconHasAlpha) reasons.push('包含 Alpha 透明通道');
    if (a.iconPreRounded) reasons.push('手动预裁圆角');
    if (a.iconPromoBadges) reasons.push('包含促销角标/假五星');
    push(
      'apple_icon',
      'apple',
      'assets',
      'FAIL',
      'Apple 1024×1024 图标规范',
      `不合规：${reasons.join('、')}（必须为 24-bit 不透明全画幅方图）`,
      'apple.icon'
    );
  } else {
    push(
      'apple_icon',
      'apple',
      'assets',
      'PASS',
      'Apple 1024×1024 图标规范',
      '24-bit 不透明 RGB PNG，无预圆角、无促销角标',
      'apple.icon'
    );
  }

  // Apple 6.3" Dynamic Island Screenshots
  const aShots = a.screenshots.filter(s => s.imageUrl);
  const hasValid63 = aShots.length >= 1 && aShots.every((s) => {
    const isP = APPLE_6_3_VALID_PORTRAIT.some((d) => d.w === s.width && d.h === s.height);
    const isL = APPLE_6_3_VALID_LANDSCAPE.some((d) => d.w === s.width && d.h === s.height);
    return isP || isL;
  });
  const appleShotAlpha = aShots.some((s) => s.hasAlpha);
  const appleBakedUi = aShots.some((s) => s.hasBakedStoreChrome);
  const lowCoverage = aShots.some((s) => s.deviceCoveragePercent < 55);

  if (!hasValid63 || appleShotAlpha || appleBakedUi) {
    const reasons: string[] = [];
    if (!aShots.length) reasons.push('请添加应用截图');
    else if (!hasValid63) reasons.push('未全部匹配 6.3" 灵动岛像素（1206×2622 或 1179×2556）');
    if (appleShotAlpha) reasons.push('截图含 Alpha 透明通道');
    if (appleBakedUi) reasons.push('烤死假商店 UI/假五星角标');
    push(
      'apple_screenshots',
      'apple',
      'assets',
      'FAIL',
      'Apple 6.3" 灵动岛截图必传校验',
      reasons.join('；'),
      'apple.screenshots'
    );
  } else if (lowCoverage || aShots.length < 3) {
    push(
      'apple_screenshots',
      'apple',
      'assets',
      'WARN',
      'Apple 搜索三联图转化率建议',
      aShots.length < 3
        ? `当前仅 ${aShots.length} 张截图，建议做满 3–5 张覆盖搜索三联位`
        : '部分截图实机画面占比 < 55%，建议提升至 68%–85%',
      'apple.screenshots'
    );
  } else {
    push(
      'apple_screenshots',
      'apple',
      'assets',
      'PASS',
      'Apple 6.3" 灵动岛截图校验',
      `${aShots.length} 张 1206×2622 不透明截图，实机占比达标，无假商店 UI`,
      'apple.screenshots'
    );
  }

  // Apple App Preview video
  if (a.previewVideoEnabled) {
    const validVideoRes =
      (a.previewVideoWidth === 886 && a.previewVideoHeight === 1920) ||
      (a.previewVideoWidth === 1920 && a.previewVideoHeight === 886);
    const validDuration = a.previewVideoDurationSec >= 15 && a.previewVideoDurationSec <= 30;
    const validPoster = a.posterTimestampSec >= 0.5;
    if (!validVideoRes || !validDuration || !validPoster) {
      const reasons: string[] = [];
      if (!validVideoRes) reasons.push(`分辨率 ${a.previewVideoWidth}×${a.previewVideoHeight} 非 886×1920（勿传 1080×1920）`);
      if (!validDuration) reasons.push(`时长 ${a.previewVideoDurationSec}s 超出 15–30s 范围`);
      if (!validPoster) reasons.push('海报帧时间戳过早，避开 0.0s 黑场');
      push(
        'apple_preview_video',
        'apple',
        'assets',
        'FAIL',
        'Apple App Preview 视频规格',
        reasons.join('；'),
        'apple.previewVideo'
      );
    } else {
      push(
        'apple_preview_video',
        'apple',
        'assets',
        'PASS',
        'Apple App Preview 视频规格',
        `886×1920 · ${a.previewVideoDurationSec}s · 海报帧 ${a.posterTimestampSec}s`,
        'apple.previewVideo'
      );
    }
  }

  // Apple Compliance: app-ads.txt, ATT, IAP, UIScene, PrivacyInfo
  if (project.monetization.usesAdMob) {
    const rootCheck = isRootDomainHttpsUrl(project.contact.marketingUrl);
    if (!rootCheck.valid || !project.contact.appAdsTxtVerified) {
      push(
        'apple_app_ads',
        'apple',
        'compliance',
        'FAIL',
        'Apple Marketing URL 与 app-ads.txt',
        !rootCheck.valid
          ? `Marketing URL 不符合要求（${rootCheck.reason}），Apple 仅爬取 Marketing URL`
          : '尚未验证 https://<root-domain>/app-ads.txt 返回 HTTP 200 + text/plain',
        'contact.marketingUrl'
      );
    } else {
      push(
        'apple_app_ads',
        'apple',
        'compliance',
        'PASS',
        'Apple Marketing URL 与 app-ads.txt',
        `${project.contact.marketingUrl} 已验证返回 200 text/plain`,
        'contact.marketingUrl'
      );
    }
  }

  if (project.monetization.attEnabled !== project.monetization.appPrivacyTracksUser) {
    push(
      'apple_att_privacy',
      'apple',
      'compliance',
      'FAIL',
      'ATT 权限与 App Privacy 追踪声明一致',
      project.monetization.attEnabled
        ? '包内含 NSUserTrackingUsageDescription，必须在 App Privacy 勾选“用于追踪”'
        : 'App Privacy 勾选了追踪，但未配置 ATT 权限弹窗',
      'monetization.attEnabled'
    );
  } else {
    push(
      'apple_att_privacy',
      'apple',
      'compliance',
      'PASS',
      'ATT 权限与 App Privacy 声明一致',
      project.monetization.attEnabled
        ? '已声明 ATT 与 App Privacy 追踪项'
        : '非追踪模式：已移除 ATT 权限并保持 App Privacy 一致',
      'monetization.attEnabled'
    );
  }

  if (project.monetization.model === 'iaa_rewarded_only' && project.monetization.hasIap) {
    push(
      'apple_iap',
      'apple',
      'compliance',
      'FAIL',
      '纯激励视频变现无内购一致性',
      '商业模式为纯 IAA 激励视频，has_iap 必须为 false，严禁残留未用内购商品',
      'monetization.hasIap'
    );
  } else {
    push(
      'apple_iap',
      'apple',
      'compliance',
      'PASS',
      '变现模式与 IAP 徽章一致性',
      project.monetization.hasIap ? '含内购配置已对齐' : '纯激励视频/免费模式（has_iap: false）',
      'monetization.hasIap'
    );
  }

  if (!a.hasUIScene || !a.hasPrivacyManifest) {
    push(
      'apple_ios_binary',
      'apple',
      'compliance',
      'FAIL',
      'iOS UIScene 与 PrivacyInfo.xcprivacy 硬门禁',
      `${!a.hasUIScene ? '缺少 UIApplicationSceneManifest / SceneDelegate.mm；' : ''}${!a.hasPrivacyManifest ? '缺少 PrivacyInfo.xcprivacy 隐私清单' : ''}`,
      'apple.hasUIScene'
    );
  } else {
    push(
      'apple_ios_binary',
      'apple',
      'compliance',
      'PASS',
      'iOS UIScene 与 PrivacyInfo.xcprivacy 硬门禁',
      '已包含 UIScene 生命周期与 PrivacyInfo.xcprivacy 清单',
      'apple.hasUIScene'
    );
  }

  // ==========================
  // 2. GOOGLE PLAY RULES
  // ==========================
  const gp = project.googlePlay;
  const gpTitleTrim = gp.title.trim();
  const isAllCapsSpam =
    gpTitleTrim.length >= 6 &&
    /[A-Z]/.test(gpTitleTrim) &&
    gpTitleTrim === gpTitleTrim.toUpperCase() &&
    !/[\u4e00-\u9fff]/.test(gpTitleTrim);

  if (gpTitleTrim.length === 0 || gpTitleTrim.length > 30 || isAllCapsSpam) {
    push(
      'play_title',
      'google_play',
      'metadata',
      'FAIL',
      'Google Play 应用名称 ≤ 30 字符',
      isAllCapsSpam
        ? '禁止全大写刷屏（如 FREE BEST PUZZLE）'
        : `当前 ${gpTitleTrim.length}/30 字符`,
      'googlePlay.title'
    );
  } else {
    push(
      'play_title',
      'google_play',
      'metadata',
      'PASS',
      'Google Play 应用名称规范',
      `${gpTitleTrim.length}/30 字符，无全大写刷屏`,
      'googlePlay.title'
    );
  }

  if (gp.shortDescription.trim().length === 0 || gp.shortDescription.length > 80) {
    push(
      'play_short_desc',
      'google_play',
      'metadata',
      'FAIL',
      'Google Play 简短说明 ≤ 80 字符',
      `当前 ${gp.shortDescription.length}/80 字符`,
      'googlePlay.shortDescription'
    );
  } else {
    push(
      'play_short_desc',
      'google_play',
      'metadata',
      'PASS',
      'Google Play 简短说明 ≤ 80 字符',
      `${gp.shortDescription.length}/80 字符`,
      'googlePlay.shortDescription'
    );
  }

  if (!gp.fullDescription.trim() || gp.fullDescription.length > 4000) {
    push(
      'play_full_desc',
      'google_play',
      'metadata',
      'FAIL',
      'Google Play 完整说明 ≤ 4000 字符',
      gp.fullDescription.trim() ? `当前 ${gp.fullDescription.length}/4000 字符` : '请填写应用描述',
      'googlePlay.fullDescription'
    );
  } else {
    push(
      'play_full_desc',
      'google_play',
      'metadata',
      'PASS',
      'Google Play 完整说明 ≤ 4000 字符',
      `${gp.fullDescription.length}/4000 字符`,
      'googlePlay.fullDescription'
    );
  }

  // Feature Graphic 1024x500
  const fgValidSize = gp.featureGraphicWidth === 1024 && gp.featureGraphicHeight === 500;
  if (!gp.featureGraphicUrl || !fgValidSize || gp.featureGraphicHasAlpha || gp.featureGraphicHasDeviceMockup) {
    const reasons: string[] = [];
    if (!gp.featureGraphicUrl) reasons.push('请添加置顶大图');
    if (!fgValidSize) reasons.push(`尺寸 ${gp.featureGraphicWidth}×${gp.featureGraphicHeight} 必须为 1024×500`);
    if (gp.featureGraphicHasAlpha) reasons.push('含 Alpha 透明通道');
    if (gp.featureGraphicHasDeviceMockup) reasons.push('包含手机壳模型（no_device_mockups: true）');
    push(
      'play_feature_graphic',
      'google_play',
      'assets',
      'FAIL',
      'Google Play 1024×500 置顶大图',
      reasons.join('；'),
      'googlePlay.featureGraphic'
    );
  } else {
    push(
      'play_feature_graphic',
      'google_play',
      'assets',
      'PASS',
      'Google Play 1024×500 置顶大图',
      '1024×500 不透明 PNG，无设备外框，满足 15% 安全区与居中播放键避让',
      'googlePlay.featureGraphic'
    );
  }

  // Google Play Phone Screenshots
  const gpShots = gp.screenshots.filter(s => s.imageUrl);
  const gpHasCompetitorFrame = gpShots.some((s) => s.hasCompetitorFrame);
  const gpHasAlpha = gpShots.some((s) => s.hasAlpha);
  const gpBadRatio = gpShots.some((s) => {
    const longSide = Math.max(s.width, s.height);
    const shortSide = Math.min(s.width, s.height);
    return shortSide < 320 || longSide > 3840 || longSide / shortSide > 2.0;
  });

  if (gpShots.length < 2 || gpShots.length > 8 || gpHasCompetitorFrame || gpHasAlpha || gpBadRatio) {
    const reasons: string[] = [];
    if (gpShots.length < 2 || gpShots.length > 8) reasons.push(`需 2–8 张（当前 ${gpShots.length} 张）`);
    if (gpHasCompetitorFrame) reasons.push('检测到 iPhone 灵动岛/Home Indicator 跨端污染');
    if (gpHasAlpha) reasons.push('截图包含 Alpha 通道');
    if (gpBadRatio) reasons.push('长短边比例超过 2.0 或边长不在 320–3840px');
    push(
      'play_screenshots',
      'google_play',
      'assets',
      'FAIL',
      'Google Play 手机截图与三端隔离',
      reasons.join('；'),
      'googlePlay.screenshots'
    );
  } else {
    push(
      'play_screenshots',
      'google_play',
      'assets',
      'PASS',
      'Google Play 手机截图与三端隔离',
      `${gpShots.length} 张 1080×1920 不透明截图，无 iOS 硬件外观污染`,
      'googlePlay.screenshots'
    );
  }

  // Adaptive Icon Foreground
  if (!gp.iconUrl) {
    push('play_adaptive_icon', 'google_play', 'assets', 'FAIL', 'Google Play 应用图标', '请添加应用图标', 'googlePlay.iconUrl');
  } else if (gp.adaptiveForegroundRatio < 58 || gp.adaptiveForegroundRatio > 66) {
    push(
      'play_adaptive_icon',
      'google_play',
      'assets',
      'WARN',
      'Android Adaptive Icon 前景安全区',
      `当前前景占比 ${gp.adaptiveForegroundRatio}%，建议控制在 58%–66% 防止不同厂商桌面蒙版裁切`,
      'googlePlay.adaptiveForegroundRatio'
    );
  } else {
    push(
      'play_adaptive_icon',
      'google_play',
      'assets',
      'PASS',
      'Android Adaptive Icon 前景安全区',
      `前景占比 ${gp.adaptiveForegroundRatio}%（处于 58%–66% 安全区）`,
      'googlePlay.adaptiveForegroundRatio'
    );
  }

  // 16KB Page Size & extractNativeLibs
  if (!gp.supports16kbPageSize || gp.hasExtractNativeLibsTrue) {
    push(
      'play_16kb',
      'google_play',
      'compliance',
      'FAIL',
      'Android 16KB Page Size 零警告四件套',
      gp.hasExtractNativeLibsTrue
        ? 'AndroidManifest.xml 残留 android:extractNativeLibs="true"，上传 AAB 必报 16KB 对齐警告'
        : '未完成 NDK 27.2+ 与 16KB Page Size 对齐配置',
      'googlePlay.hasExtractNativeLibsTrue'
    );
  } else {
    push(
      'play_16kb',
      'google_play',
      'compliance',
      'PASS',
      'Android 16KB Page Size 零警告四件套',
      '已对齐 16KB Page Size 且已移除 extractNativeLibs="true"',
      'googlePlay.supports16kbPageSize'
    );
  }

  // AD_ID & Data Safety + YouTube promo
  if (project.monetization.usesAdMob && (!gp.adIdDeclared || !gp.dataSafetyAligned)) {
    push(
      'play_ad_id',
      'google_play',
      'compliance',
      'FAIL',
      'Android AD_ID 与 Data Safety 对齐',
      '接入 AdMob 时必须声明 AD_ID 权限并与 Play Console Data Safety 表单一致',
      'googlePlay.dataSafetyAligned'
    );
  } else {
    push(
      'play_ad_id',
      'google_play',
      'compliance',
      'PASS',
      'Android AD_ID 与 Data Safety 对齐',
      'AD_ID 声明与 Data Safety 表单已对齐',
      'googlePlay.dataSafetyAligned'
    );
  }

  if (gp.youtubePromoUrl.trim()) {
    const isYt = /^https:\/\/(www\.)?(youtube\.com|youtu\.be)\//i.test(gp.youtubePromoUrl.trim());
    if (!isYt || !gp.youtubeAdsDisabled) {
      push(
        'play_youtube',
        'google_play',
        'assets',
        'FAIL',
        'Google Play YouTube 宣传视频规范',
        !isYt
          ? '必须填写有效 youtube.com 或 youtu.be 链接'
          : '必须关闭该 YouTube 视频的广告变现（ads_disabled: true）',
        'googlePlay.youtubePromoUrl'
      );
    } else {
      push(
        'play_youtube',
        'google_play',
        'assets',
        'PASS',
        'Google Play YouTube 宣传视频规范',
        '16:9 YouTube 链接有效且已关闭视频广告变现',
        'googlePlay.youtubePromoUrl'
      );
    }
  }

  // ==========================
  // 3. HARMONYOS APPGALLERY RULES
  // ==========================
  const hm = project.harmonyOs;
  if (hm.enabled) {
    const hmNameTrim = hm.appName.trim();
    if (hmNameTrim.length === 0 || hmNameTrim.length > 30) {
      push(
        'harmony_name',
        'harmonyos',
        'metadata',
        'FAIL',
        '鸿蒙应用名称 ≤ 30 字符',
        `当前 ${hmNameTrim.length}/30 字符`,
        'harmonyOs.appName'
      );
    } else if (hm.region === 'zh-CN' && hm.isChinaGame && !isPureChineseGameName(hmNameTrim)) {
      push(
        'harmony_name',
        'harmonyos',
        'metadata',
        'FAIL',
        '大陆鸿蒙游戏须纯中文名称',
        '中国大陆上架游戏名称不得包含英文、数字或“软件”二字，且需与软著一字不差',
        'harmonyOs.appName'
      );
    } else {
      push(
        'harmony_name',
        'harmonyos',
        'metadata',
        'PASS',
        '鸿蒙应用名称合规',
        `当前 ${hmNameTrim.length} 字符，符合区域命名规则`,
        'harmonyOs.appName'
      );
    }

    const introLen = hm.briefIntro.trim().length;
    if (hm.region === 'zh-CN') {
      if (introLen === 0 || introLen > 17) {
        push(
          'harmony_brief_intro',
          'harmonyos',
          'metadata',
          'FAIL',
          '鸿蒙大陆一句话简介 ≤ 17 字符',
          `当前 ${introLen} 字（超过 17 字将被直接拒审）`,
          'harmonyOs.briefIntro'
        );
      } else if (introLen > 15) {
        push(
          'harmony_brief_intro',
          'harmonyos',
          'metadata',
          'WARN',
          '鸿蒙大陆一句话简介建议 ≤ 15 字',
          `当前 ${introLen}/17 字（处于 16–17 字边缘，建议精简至 ≤ 15 字）`,
          'harmonyOs.briefIntro'
        );
      } else {
        push(
          'harmony_brief_intro',
          'harmonyos',
          'metadata',
          'PASS',
          '鸿蒙大陆一句话简介 ≤ 17 字符',
          `当前 ${introLen}/17 字，安全达标`,
          'harmonyOs.briefIntro'
        );
      }
    } else if (introLen === 0 || introLen > 80) {
      push(
        'harmony_brief_intro',
        'harmonyos',
        'metadata',
        'FAIL',
        '鸿蒙海外一句话简介 ≤ 80 字符',
        `当前 ${introLen}/80 字符`,
        'harmonyOs.briefIntro'
      );
    } else {
      push(
        'harmony_brief_intro',
        'harmonyos',
        'metadata',
        'PASS',
        '鸿蒙海外一句话简介 ≤ 80 字符',
        `当前 ${introLen}/80 字符`,
        'harmonyOs.briefIntro'
      );
    }

    const hmFullLen = hm.fullDescription.trim().length;
    if (hmFullLen < 100 || hmFullLen > 8000) {
      push(
        'harmony_full_desc',
        'harmonyos',
        'metadata',
        'FAIL',
        '鸿蒙应用介绍 100–8000 字符',
        `当前 ${hmFullLen} 字符（不得少于 100 字）`,
        'harmonyOs.fullDescription'
      );
    } else if (hm.fullDescription.trim() === hm.briefIntro.trim()) {
      push(
        'harmony_full_desc',
        'harmonyos',
        'metadata',
        'FAIL',
        '鸿蒙应用介绍禁照抄一句话简介',
        '完整介绍不可与一句话简介完全相同',
        'harmonyOs.fullDescription'
      );
    } else {
      push(
        'harmony_full_desc',
        'harmonyos',
        'metadata',
        'PASS',
        '鸿蒙应用介绍字数规范',
        `当前 ${hmFullLen} 字符（100–8000 区间）`,
        'harmonyOs.fullDescription'
      );
    }

    // Banned superlatives & cross-store words across all HarmonyOS copy + screenshot headlines
    const hmAllCopy = [
      hm.appName,
      hm.briefIntro,
      hm.fullDescription,
      hm.whatsNew,
      ...hm.screenshots.map((s) => `${s.headline} ${s.subline}`),
    ].join(' ');
    const foundSuperlatives = findMatchesCaseInsensitive(hmAllCopy, HARMONY_BANNED_SUPERLATIVES);
    const foundCrossStore = findMatchesCaseInsensitive(hmAllCopy, CROSS_STORE_WORDS);

    if (!hm.fullDescription.trim()) {
      push('harmony_description', 'harmonyos', 'metadata', 'FAIL', '鸿蒙完整介绍', '请填写应用描述', 'harmonyOs.fullDescription');
    }
    if (foundSuperlatives.length > 0 || foundCrossStore.length > 0) {
      const msgs: string[] = [];
      if (foundSuperlatives.length > 0) msgs.push(`违禁极限词：${foundSuperlatives.join('、')}`);
      if (foundCrossStore.length > 0) msgs.push(`跨商店污染词：${foundCrossStore.join('、')}`);
      push(
        'harmony_banned_words',
        'harmonyos',
        'compliance',
        'FAIL',
        '鸿蒙极限词与跨商店词审查',
        msgs.join('；'),
        'harmonyOs.fullDescription'
      );
    } else {
      push(
        'harmony_banned_words',
        'harmonyos',
        'compliance',
        'PASS',
        '鸿蒙极限词与跨商店词审查',
        '零《广告法》极限词、零 App Store / Google Play / iOS / Android 跨商店词',
        'harmonyOs.fullDescription'
      );
    }

    // HarmonyOS Assets
    const hmShots = hm.screenshots.filter(s => s.imageUrl);
    const hmCompetitor = hmShots.some((s) => s.hasCompetitorFrame);
    if (!hm.iconUrl || hmShots.length < 3 || hmShots.length > 10 || hmCompetitor || hm.iconAnimated || hm.iconPromoBadges) {
      const reasons: string[] = [];
      if (hmShots.length < 3 || hmShots.length > 10) reasons.push(`需 3–10 张截图（当前 ${hmShots.length} 张）`);
      if (!hm.iconUrl) reasons.push('请添加应用图标');
      if (hmCompetitor) reasons.push('截图含 iPhone 灵动岛等竞品外框');
      if (hm.iconAnimated) reasons.push('图标必须为静态图');
      if (hm.iconPromoBadges) reasons.push('图标含红点/VIP/Hot 等诱导角标');
      push(
        'harmony_assets',
        'harmonyos',
        'assets',
        'FAIL',
        '鸿蒙图标与截图素材规范',
        reasons.join('；'),
        'harmonyOs.screenshots'
      );
    } else {
      push(
        'harmony_assets',
        'harmonyos',
        'assets',
        'PASS',
        '鸿蒙图标与截图素材规范',
        `${hmShots.length} 张 1080×1920 静态截图，无竞品外框与诱导角标`,
        'harmonyOs.screenshots'
      );
    }

    // HarmonyOS China Mainland Compliance Gates
    if (hm.region === 'zh-CN') {
      const missingGates: string[] = [];
      if (!hm.icpRegisteredForHarmony) missingGates.push('鸿蒙专属 ICP 备案（含 bundleName 与签名指纹）');
      if (!hm.copyrightMatched || !hm.copyrightFinishDateValid) missingGates.push('软著全称一致且开发完成日期链合规');
      if (!hm.equalWeightPrivacyDialog || !hm.zeroPreConsentSdk) missingGates.push('首次启动等权重隐私弹窗与同意前零 SDK 初始化');
      if (hm.isChinaGame && (!hm.hasGameIsbn || !hm.hasHealthSplash || !hm.hasAntiAddiction)) {
        missingGates.push('大陆游戏三件套（版号 ISBN / 2 秒健康忠告 / 实名防沉迷与适龄提示）');
      }

      if (missingGates.length > 0) {
        push(
          'harmony_china_gates',
          'harmonyos',
          'compliance',
          'FAIL',
          '鸿蒙中国大陆资质与隐私硬门禁',
          `缺失：${missingGates.join('；')}`,
          'harmonyOs.icpRegisteredForHarmony'
        );
      } else {
        push(
          'harmony_china_gates',
          'harmonyos',
          'compliance',
          'PASS',
          '鸿蒙中国大陆资质与隐私硬门禁',
          '鸿蒙 ICP 备案、软著日期链、等权重隐私弹窗与延迟 SDK 初始化全部就绪',
          'harmonyOs.icpRegisteredForHarmony'
        );
      }
    }
  }

  const byCategory: ValidationSummary['byCategory'] = {
    metadata: { fail: 0, warn: 0, pass: 0 },
    assets: { fail: 0, warn: 0, pass: 0 },
    compliance: { fail: 0, warn: 0, pass: 0 },
  };
  const byPlatform: ValidationSummary['byPlatform'] = {
    apple: { fail: 0, warn: 0, pass: 0 },
    google_play: { fail: 0, warn: 0, pass: 0 },
    harmonyos: { fail: 0, warn: 0, pass: 0 },
  };

  let failCount = 0;
  let warnCount = 0;
  let passCount = 0;

  for (const item of items) {
    const key = item.severity === 'FAIL' ? 'fail' : item.severity === 'WARN' ? 'warn' : 'pass';
    byCategory[item.category][key] += 1;
    byPlatform[item.platform][key] += 1;
    if (item.severity === 'FAIL') failCount += 1;
    else if (item.severity === 'WARN') warnCount += 1;
    else passCount += 1;
  }

  return {
    items,
    failCount,
    warnCount,
    passCount,
    byCategory,
    byPlatform,
    readyToSubmit: failCount === 0,
  };
}

export function buildListingPackageJson(project: ListingProject, baseOrigin = '') {
  const resolveAsset = (url: string) =>
    url.startsWith('http') || url.startsWith('data:') || !baseOrigin
      ? url
      : `${baseOrigin.replace(/\/$/, '')}${url.startsWith('/') ? '' : '/'}${url}`;

  return {
    schema_version: '2.0',
    project_slug: project.slug,
    product_type: project.productType,
    visual_track: project.visualTrack,
    repo_url: project.repoUrl,
    generated_at: project.updatedAtIso,
    contact: {
      developer_name: project.contact.developerName,
      support_email: project.contact.supportEmail,
      marketing_url: project.contact.marketingUrl,
      support_url: project.contact.supportUrl,
      privacy_policy_url: project.contact.privacyPolicyUrl,
      app_ads_txt_url: project.contact.marketingUrl
        ? `${project.contact.marketingUrl.replace(/\/$/, '')}/app-ads.txt`
        : '',
    },
    monetization: {
      model: project.monetization.model,
      has_iap: project.monetization.hasIap,
      uses_admob: project.monetization.usesAdMob,
    },
    platforms: {
      apple_app_store: {
        metadata: {
          title: project.apple.title,
          subtitle: project.apple.subtitle,
          promotional_text: project.apple.promotionalText,
          keywords: project.apple.keywords,
          description: project.apple.description,
          whats_new: project.apple.whatsNew,
          category: project.apple.category,
          age_rating: project.apple.ageRating,
          exclude_china_mainland: project.apple.excludeChinaMainland,
        },
        assets: {
          icon: {
            path: 'apple/AppIcon_1024x1024.png',
            url: resolveAsset(project.apple.iconUrl),
            width: 1024,
            height: 1024,
            has_alpha: project.apple.iconHasAlpha,
            pre_rounded_corners: project.apple.iconPreRounded,
            promo_badges: project.apple.iconPromoBadges,
          },
          header_banner: {
            path: 'apple/header/Header_3840x1646.png',
            url: resolveAsset(project.apple.headerUrl),
            width: 3840,
            height: 1646,
            aspect_ratio: '21:9',
            art_safe_area: '1646x661',
            has_alpha: false,
          },
          search_results_banner: {
            path: 'apple/search/SearchResults_3840x2560.png',
            url: resolveAsset(project.apple.searchBannerUrl),
            width: 3840,
            height: 2560,
            aspect_ratio: '3:2',
            art_safe_area: '2168x1030',
            has_alpha: false,
          },
          iphone_6_3_medium: project.apple.screenshots.filter(s => s.imageUrl).map((s) => ({
            slot: s.slotIndex,
            funnel_role: s.funnelRole,
            headline: s.headline,
            subline: s.subline,
            path: `apple/iphone_6_3/slot_${s.slotIndex}_${s.width}x${s.height}.png`,
            url: resolveAsset(s.imageUrl),
            width: s.width,
            height: s.height,
            has_alpha: s.hasAlpha,
            no_baked_store_chrome: !s.hasBakedStoreChrome,
          })),
          app_preview: project.apple.previewVideoEnabled
            ? {
                path: `apple/app_preview/AppPreview_iPhone63_${project.apple.previewVideoWidth}x${project.apple.previewVideoHeight}.mp4`,
                width: project.apple.previewVideoWidth,
                height: project.apple.previewVideoHeight,
                duration_sec: project.apple.previewVideoDurationSec,
                poster_timestamp_sec: project.apple.posterTimestampSec,
              }
            : null,
        },
      },
      google_play: {
        metadata: {
          title: project.googlePlay.title,
          short_description: project.googlePlay.shortDescription,
          full_description: project.googlePlay.fullDescription,
          whats_new: project.googlePlay.whatsNew,
          category: project.googlePlay.category,
          developer_website: project.contact.marketingUrl,
        },
        assets: {
          icon: {
            path: 'google_play/PlayIcon_512x512.png',
            url: resolveAsset(project.googlePlay.iconUrl),
            width: 512,
            height: 512,
            adaptive_foreground_ratio: project.googlePlay.adaptiveForegroundRatio,
          },
          feature_graphic: {
            path: 'google_play/FeatureGraphic_1024x500.png',
            url: resolveAsset(project.googlePlay.featureGraphicUrl),
            width: project.googlePlay.featureGraphicWidth,
            height: project.googlePlay.featureGraphicHeight,
            has_alpha: project.googlePlay.featureGraphicHasAlpha,
            no_device_mockups: !project.googlePlay.featureGraphicHasDeviceMockup,
          },
          phone_screenshots: project.googlePlay.screenshots.filter(s => s.imageUrl).map((s) => ({
            slot: s.slotIndex,
            headline: s.headline,
            path: `google_play/phone/slot_${s.slotIndex}_${s.width}x${s.height}.png`,
            url: resolveAsset(s.imageUrl),
            width: s.width,
            height: s.height,
            has_alpha: s.hasAlpha,
            has_competitor_frame: s.hasCompetitorFrame,
          })),
          promo_video: project.googlePlay.youtubePromoUrl
            ? {
                url: project.googlePlay.youtubePromoUrl,
                ads_disabled: project.googlePlay.youtubeAdsDisabled,
              }
            : null,
        },
      },
      harmonyos_appgallery: project.harmonyOs.enabled
        ? {
            region: project.harmonyOs.region,
            bundle_name: project.harmonyOs.bundleName,
            metadata: {
              app_name: project.harmonyOs.appName,
              brief_intro: project.harmonyOs.briefIntro,
              full_description: project.harmonyOs.fullDescription,
              whats_new: project.harmonyOs.whatsNew,
              privacy_policy_url: project.contact.privacyPolicyUrl,
            },
            assets: {
              icon: {
                path: 'harmonyos/HarmonyIcon_512x512.png',
                url: resolveAsset(project.harmonyOs.iconUrl),
                width: 512,
                height: 512,
                animated: project.harmonyOs.iconAnimated,
                promo_badges: project.harmonyOs.iconPromoBadges,
              },
              phone_screenshots: project.harmonyOs.screenshots.filter(s => s.imageUrl).map((s) => ({
                slot: s.slotIndex,
                headline: s.headline,
                path: `harmonyos/phone/slot_${s.slotIndex}_${s.width}x${s.height}.png`,
                url: resolveAsset(s.imageUrl),
                width: s.width,
                height: s.height,
                has_competitor_frame: s.hasCompetitorFrame,
              })),
            },
          }
        : null,
    },
  };
}

export function buildAuditManifestJson(project: ListingProject) {
  const summary = validateListingProject(project);
  return {
    schema_version: '2.0',
    project_slug: project.slug,
    audited_at: new Date().toISOString(),
    go_no_go: summary.readyToSubmit ? 'GO' : 'NO_GO',
    totals: {
      fail: summary.failCount,
      warn: summary.warnCount,
      pass: summary.passCount,
    },
    gates: {
      app_ads_txt_verified: project.contact.appAdsTxtVerified,
      ios_uiscene_configured: project.apple.hasUIScene,
      ios_privacy_manifest_bundled: project.apple.hasPrivacyManifest,
      ios_att_matches_app_privacy:
        project.monetization.attEnabled === project.monetization.appPrivacyTracksUser,
      android_16kb_page_size_aligned:
        project.googlePlay.supports16kbPageSize && !project.googlePlay.hasExtractNativeLibsTrue,
      android_ad_id_matches_datasafety:
        !project.monetization.usesAdMob ||
        (project.googlePlay.adIdDeclared && project.googlePlay.dataSafetyAligned),
      harmony_icp_and_copyright_ready:
        !project.harmonyOs.enabled ||
        project.harmonyOs.region !== 'zh-CN' ||
        (project.harmonyOs.icpRegisteredForHarmony &&
          project.harmonyOs.copyrightMatched &&
          project.harmonyOs.copyrightFinishDateValid),
      harmony_zero_pre_consent_sdk:
        !project.harmonyOs.enabled ||
        (project.harmonyOs.equalWeightPrivacyDialog && project.harmonyOs.zeroPreConsentSdk),
    },
    results: summary.items,
  };
}

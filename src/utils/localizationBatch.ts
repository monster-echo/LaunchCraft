import type {
  ListingProject,
  LocaleTranslationBundle,
  LocalizedSlotCopy,
  PlatformId,
  StoreLocaleSpec,
} from '../types/storeListing';

export const TOP_10_OVERSEAS_LOCALES: readonly string[] = [
  'en-US',
  'ja',
  'ko',
  'de-DE',
  'fr-FR',
  'es-ES',
  'pt-BR',
  'zh-Hant',
  'zh-Hans',
  'it',
] as const;

export const STORE_LOCALES_CATALOG: StoreLocaleSpec[] = [
  // Top 10 Overseas Growth Markets
  { code: 'en-US', label: 'English (US)', nativeLabel: 'English (US)', dir: 'ltr', appleCode: 'en-US', playCode: 'en-US', topOverseas: true },
  { code: 'ja', label: 'Japanese', nativeLabel: '日本語', dir: 'ltr', appleCode: 'ja', playCode: 'ja-JP', topOverseas: true },
  { code: 'ko', label: 'Korean', nativeLabel: '한국어', dir: 'ltr', appleCode: 'ko', playCode: 'ko-KR', topOverseas: true },
  { code: 'de-DE', label: 'German', nativeLabel: 'Deutsch', dir: 'ltr', appleCode: 'de-DE', playCode: 'de-DE', topOverseas: true },
  { code: 'fr-FR', label: 'French', nativeLabel: 'Français', dir: 'ltr', appleCode: 'fr-FR', playCode: 'fr-FR', topOverseas: true },
  { code: 'es-ES', label: 'Spanish (Spain)', nativeLabel: 'Español (España)', dir: 'ltr', appleCode: 'es-ES', playCode: 'es-ES', topOverseas: true },
  { code: 'pt-BR', label: 'Portuguese (Brazil)', nativeLabel: 'Português (Brasil)', dir: 'ltr', appleCode: 'pt-BR', playCode: 'pt-BR', topOverseas: true },
  { code: 'zh-Hant', label: 'Chinese (Traditional)', nativeLabel: '繁體中文', dir: 'ltr', appleCode: 'zh-Hant', playCode: 'zh-TW', topOverseas: true },
  { code: 'zh-Hans', label: 'Chinese (Simplified)', nativeLabel: '简体中文', dir: 'ltr', appleCode: 'zh-Hans', playCode: 'zh-CN', topOverseas: true },
  { code: 'it', label: 'Italian', nativeLabel: 'Italiano', dir: 'ltr', appleCode: 'it', playCode: 'it-IT', topOverseas: true },

  // English Variants
  { code: 'en-GB', label: 'English (UK)', nativeLabel: 'English (UK)', dir: 'ltr', appleCode: 'en-GB', playCode: 'en-GB' },
  { code: 'en-AU', label: 'English (Australia)', nativeLabel: 'English (Australia)', dir: 'ltr', appleCode: 'en-AU', playCode: 'en-AU' },
  { code: 'en-CA', label: 'English (Canada)', nativeLabel: 'English (Canada)', dir: 'ltr', appleCode: 'en-CA', playCode: 'en-CA' },
  { code: 'en-IN', label: 'English (India)', nativeLabel: 'English (India)', dir: 'ltr', appleCode: 'en-GB', playCode: 'en-IN' },
  { code: 'en-SG', label: 'English (Singapore)', nativeLabel: 'English (Singapore)', dir: 'ltr', appleCode: 'en-GB', playCode: 'en-SG' },
  { code: 'en-ZA', label: 'English (South Africa)', nativeLabel: 'English (South Africa)', dir: 'ltr', appleCode: 'en-GB', playCode: 'en-ZA' },

  // European & LATAM Variants
  { code: 'es-MX', label: 'Spanish (Mexico)', nativeLabel: 'Español (México)', dir: 'ltr', appleCode: 'es-MX', playCode: 'es-419' },
  { code: 'es-419', label: 'Spanish (Latin America)', nativeLabel: 'Español (Latinoamérica)', dir: 'ltr', appleCode: 'es-MX', playCode: 'es-419' },
  { code: 'es-US', label: 'Spanish (US)', nativeLabel: 'Español (EE. UU.)', dir: 'ltr', appleCode: 'es-MX', playCode: 'es-US' },
  { code: 'fr-CA', label: 'French (Canada)', nativeLabel: 'Français (Canada)', dir: 'ltr', appleCode: 'fr-CA', playCode: 'fr-CA' },
  { code: 'pt-PT', label: 'Portuguese (Portugal)', nativeLabel: 'Português (Portugal)', dir: 'ltr', appleCode: 'pt-PT', playCode: 'pt-PT' },
  { code: 'nl-NL', label: 'Dutch', nativeLabel: 'Nederlands', dir: 'ltr', appleCode: 'nl-NL', playCode: 'nl-NL' },
  { code: 'sv', label: 'Swedish', nativeLabel: 'Svenska', dir: 'ltr', appleCode: 'sv', playCode: 'sv-SE' },
  { code: 'da', label: 'Danish', nativeLabel: 'Dansk', dir: 'ltr', appleCode: 'da', playCode: 'da-DK' },
  { code: 'fi', label: 'Finnish', nativeLabel: 'Suomi', dir: 'ltr', appleCode: 'fi', playCode: 'fi-FI' },
  { code: 'no', label: 'Norwegian', nativeLabel: 'Norsk', dir: 'ltr', appleCode: 'no', playCode: 'no-NO' },
  { code: 'is', label: 'Icelandic', nativeLabel: 'Íslenska', dir: 'ltr', appleCode: 'en-GB', playCode: 'is-IS' },
  { code: 'pl', label: 'Polish', nativeLabel: 'Polski', dir: 'ltr', appleCode: 'pl', playCode: 'pl-PL' },
  { code: 'tr', label: 'Turkish', nativeLabel: 'Türkçe', dir: 'ltr', appleCode: 'tr', playCode: 'tr-TR' },
  { code: 'ru', label: 'Russian', nativeLabel: 'Русский', dir: 'ltr', appleCode: 'ru', playCode: 'ru-RU' },
  { code: 'uk', label: 'Ukrainian', nativeLabel: 'Українська', dir: 'ltr', appleCode: 'uk', playCode: 'uk' },
  { code: 'el', label: 'Greek', nativeLabel: 'Ελληνικά', dir: 'ltr', appleCode: 'el', playCode: 'el-GR' },
  { code: 'cs', label: 'Czech', nativeLabel: 'Čeština', dir: 'ltr', appleCode: 'cs', playCode: 'cs-CZ' },
  { code: 'hu', label: 'Hungarian', nativeLabel: 'Magyar', dir: 'ltr', appleCode: 'hu', playCode: 'hu-HU' },
  { code: 'ro', label: 'Romanian', nativeLabel: 'Română', dir: 'ltr', appleCode: 'ro', playCode: 'ro' },
  { code: 'sk', label: 'Slovak', nativeLabel: 'Slovenčina', dir: 'ltr', appleCode: 'sk', playCode: 'sk' },
  { code: 'hr', label: 'Croatian', nativeLabel: 'Hrvatski', dir: 'ltr', appleCode: 'hr', playCode: 'hr' },
  { code: 'bg', label: 'Bulgarian', nativeLabel: 'Български', dir: 'ltr', appleCode: 'bg', playCode: 'bg' },
  { code: 'ca', label: 'Catalan', nativeLabel: 'Català', dir: 'ltr', appleCode: 'ca', playCode: 'ca' },
  { code: 'sr', label: 'Serbian', nativeLabel: 'Српски', dir: 'ltr', appleCode: 'hr', playCode: 'sr' },
  { code: 'sl', label: 'Slovenian', nativeLabel: 'Slovenščina', dir: 'ltr', appleCode: 'en-GB', playCode: 'sl' },
  { code: 'et', label: 'Estonian', nativeLabel: 'Eesti', dir: 'ltr', appleCode: 'en-GB', playCode: 'et' },
  { code: 'lv', label: 'Latvian', nativeLabel: 'Latviešu', dir: 'ltr', appleCode: 'en-GB', playCode: 'lv' },
  { code: 'lt', label: 'Lithuanian', nativeLabel: 'Lietuvių', dir: 'ltr', appleCode: 'en-GB', playCode: 'lt' },
  { code: 'eu', label: 'Basque', nativeLabel: 'Euskara', dir: 'ltr', appleCode: 'es-ES', playCode: 'eu-ES' },
  { code: 'gl', label: 'Galician', nativeLabel: 'Galego', dir: 'ltr', appleCode: 'es-ES', playCode: 'gl-ES' },
  { code: 'be', label: 'Belarusian', nativeLabel: 'Беларуская', dir: 'ltr', appleCode: 'ru', playCode: 'be' },
  { code: 'mk', label: 'Macedonian', nativeLabel: 'Македонски', dir: 'ltr', appleCode: 'en-GB', playCode: 'mk-MK' },
  { code: 'sq', label: 'Albanian', nativeLabel: 'Shqip', dir: 'ltr', appleCode: 'en-GB', playCode: 'sq' },

  // APAC & South Asia
  { code: 'zh-HK', label: 'Chinese (Hong Kong)', nativeLabel: '中文（香港）', dir: 'ltr', appleCode: 'zh-Hant', playCode: 'zh-HK' },
  { code: 'th', label: 'Thai', nativeLabel: 'ไทย', dir: 'ltr', appleCode: 'th', playCode: 'th' },
  { code: 'vi', label: 'Vietnamese', nativeLabel: 'Tiếng Việt', dir: 'ltr', appleCode: 'vi', playCode: 'vi' },
  { code: 'id', label: 'Indonesian', nativeLabel: 'Bahasa Indonesia', dir: 'ltr', appleCode: 'id', playCode: 'id' },
  { code: 'ms', label: 'Malay', nativeLabel: 'Bahasa Melayu', dir: 'ltr', appleCode: 'ms', playCode: 'ms' },
  { code: 'fil', label: 'Filipino', nativeLabel: 'Filipino', dir: 'ltr', appleCode: 'en-US', playCode: 'fil' },
  { code: 'hi', label: 'Hindi', nativeLabel: 'हिन्दी', dir: 'ltr', appleCode: 'hi', playCode: 'hi-IN' },
  { code: 'ta', label: 'Tamil', nativeLabel: 'தமிழ்', dir: 'ltr', appleCode: 'en-GB', playCode: 'ta-IN' },
  { code: 'te', label: 'Telugu', nativeLabel: 'తెలుగు', dir: 'ltr', appleCode: 'en-GB', playCode: 'te-IN' },
  { code: 'bn', label: 'Bengali', nativeLabel: 'বাংলা', dir: 'ltr', appleCode: 'en-GB', playCode: 'bn-BD' },
  { code: 'mr', label: 'Marathi', nativeLabel: 'मराठी', dir: 'ltr', appleCode: 'en-GB', playCode: 'mr-IN' },
  { code: 'gu', label: 'Gujarati', nativeLabel: 'ગુજરાતી', dir: 'ltr', appleCode: 'en-GB', playCode: 'gu' },
  { code: 'kn', label: 'Kannada', nativeLabel: 'ಕನ್ನಡ', dir: 'ltr', appleCode: 'en-GB', playCode: 'kn-IN' },
  { code: 'ml', label: 'Malayalam', nativeLabel: 'മലയാളം', dir: 'ltr', appleCode: 'en-GB', playCode: 'ml-IN' },
  { code: 'pa', label: 'Punjabi', nativeLabel: 'ਪੰਜਾਬੀ', dir: 'ltr', appleCode: 'en-GB', playCode: 'pa' },
  { code: 'si', label: 'Sinhala', nativeLabel: 'සිංහල', dir: 'ltr', appleCode: 'en-GB', playCode: 'si-LK' },
  { code: 'ne', label: 'Nepali', nativeLabel: 'नेपाली', dir: 'ltr', appleCode: 'en-GB', playCode: 'ne-NP' },
  { code: 'my', label: 'Burmese', nativeLabel: 'မြန်မာ', dir: 'ltr', appleCode: 'en-GB', playCode: 'my-MM' },
  { code: 'km', label: 'Khmer', nativeLabel: 'ខ្មែរ', dir: 'ltr', appleCode: 'en-GB', playCode: 'km-KH' },
  { code: 'lo', label: 'Lao', nativeLabel: 'ລາວ', dir: 'ltr', appleCode: 'en-GB', playCode: 'lo-LA' },
  { code: 'mn', label: 'Mongolian', nativeLabel: 'Монгол', dir: 'ltr', appleCode: 'en-GB', playCode: 'mn-MN' },

  // MENA & RTL Markets
  { code: 'ar-SA', label: 'Arabic', nativeLabel: 'العربية', dir: 'rtl', appleCode: 'ar-SA', playCode: 'ar' },
  { code: 'he', label: 'Hebrew', nativeLabel: 'עברית', dir: 'rtl', appleCode: 'he', playCode: 'iw-IL' },
  { code: 'fa', label: 'Persian', nativeLabel: 'فارسی', dir: 'rtl', appleCode: 'ar-SA', playCode: 'fa' },
  { code: 'ur', label: 'Urdu', nativeLabel: 'اردو', dir: 'rtl', appleCode: 'en-GB', playCode: 'ur' },

  // Central Asia, Caucasus & Africa
  { code: 'ka', label: 'Georgian', nativeLabel: 'ქართული', dir: 'ltr', appleCode: 'en-GB', playCode: 'ka-GE' },
  { code: 'hy', label: 'Armenian', nativeLabel: 'Հայերեն', dir: 'ltr', appleCode: 'en-GB', playCode: 'hy-AM' },
  { code: 'az', label: 'Azerbaijani', nativeLabel: 'Azərbaycan', dir: 'ltr', appleCode: 'tr', playCode: 'az-AZ' },
  { code: 'kk', label: 'Kazakh', nativeLabel: 'Қазақша', dir: 'ltr', appleCode: 'ru', playCode: 'kk' },
  { code: 'uz', label: 'Uzbek', nativeLabel: 'Oʻzbekcha', dir: 'ltr', appleCode: 'ru', playCode: 'uz' },
  { code: 'ky', label: 'Kyrgyz', nativeLabel: 'Кыргызча', dir: 'ltr', appleCode: 'ru', playCode: 'ky-KG' },
  { code: 'sw', label: 'Swahili', nativeLabel: 'Kiswahili', dir: 'ltr', appleCode: 'en-GB', playCode: 'sw' },
  { code: 'af', label: 'Afrikaans', nativeLabel: 'Afrikaans', dir: 'ltr', appleCode: 'en-GB', playCode: 'af' },
  { code: 'am', label: 'Amharic', nativeLabel: 'አማርኛ', dir: 'ltr', appleCode: 'en-GB', playCode: 'am' },
  { code: 'zu', label: 'Zulu', nativeLabel: 'isiZulu', dir: 'ltr', appleCode: 'en-GB', playCode: 'zu' },
];

const LOCALE_ALIASES: Record<string, string> = {
  en: 'en-US',
  'en_us': 'en-US',
  'en_gb': 'en-GB',
  'ja-jp': 'ja',
  'ko-kr': 'ko',
  de: 'de-DE',
  fr: 'fr-FR',
  es: 'es-ES',
  pt: 'pt-BR',
  'zh-tw': 'zh-Hant',
  'zh_tw': 'zh-Hant',
  'zh-cn': 'zh-Hans',
  'zh_cn': 'zh-Hans',
  'it-it': 'it',
  ar: 'ar-SA',
  'iw-il': 'he',
  iw: 'he',
  'he-il': 'he',
  'nl': 'nl-NL',
  'sv-se': 'sv',
  'da-dk': 'da',
  'fi-fi': 'fi',
  'no-no': 'no',
  'pl-pl': 'pl',
  'tr-tr': 'tr',
  'ru-ru': 'ru',
  'hi-in': 'hi',
};

export function resolveLocaleSpec(code: string): StoreLocaleSpec | undefined {
  const raw = String(code || '').trim();
  if (!raw) return undefined;
  const lower = raw.toLowerCase();
  const normalized = lower.replace(/_/g, '-');

  const exact = STORE_LOCALES_CATALOG.find(
    (item) => item.code.toLowerCase() === normalized
  );
  if (exact) return exact;

  const aliasTarget = LOCALE_ALIASES[normalized] || LOCALE_ALIASES[lower];
  if (aliasTarget) {
    return STORE_LOCALES_CATALOG.find(
      (item) => item.code.toLowerCase() === aliasTarget.toLowerCase()
    );
  }

  return STORE_LOCALES_CATALOG.find(
    (item) =>
      item.appleCode.toLowerCase() === normalized ||
      item.playCode.toLowerCase() === normalized
  );
}

export function getStoreCharacterCaps(platform: PlatformId): {
  titleMax: number;
  subtitleMax: number;
  descriptionMax: number;
} {
  if (platform === 'apple') {
    return { titleMax: 30, subtitleMax: 30, descriptionMax: 4000 };
  }
  if (platform === 'google_play') {
    return { titleMax: 30, subtitleMax: 80, descriptionMax: 4000 };
  }
  return { titleMax: 30, subtitleMax: 17, descriptionMax: 4000 };
}

function clampString(value: string | undefined, maxLen: number): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed.length > maxLen ? trimmed.slice(0, maxLen).trimEnd() : trimmed;
}

export function clampTranslationBundle(
  bundle: LocaleTranslationBundle,
  platform: PlatformId
): LocaleTranslationBundle {
  const spec = resolveLocaleSpec(bundle.locale);
  const canonicalLocale = spec?.code || bundle.locale.trim() || 'en-US';
  const dir: 'ltr' | 'rtl' = spec?.dir || (bundle.dir === 'rtl' ? 'rtl' : 'ltr');
  const caps = getStoreCharacterCaps(platform);

  const normalizedSlots: LocalizedSlotCopy[] = Array.isArray(bundle.slots)
    ? bundle.slots.map((s, idx) => ({
        slotIndex: typeof s.slotIndex === 'number' && s.slotIndex > 0 ? s.slotIndex : idx + 1,
        headline: String(s.headline || '').trim(),
        subline: String(s.subline || '').trim(),
      }))
    : [];

  return {
    locale: canonicalLocale,
    dir,
    slots: normalizedSlots,
    appTitle: clampString(bundle.appTitle, caps.titleMax),
    appSubtitle: clampString(bundle.appSubtitle, caps.subtitleMax),
    appDescription: clampString(bundle.appDescription, caps.descriptionMax),
    translatedAtIso: bundle.translatedAtIso || new Date().toISOString(),
  };
}

export function buildLocaleSlotPngPath(localeCode: string, slotIndex: number): string {
  const safeLocale = String(localeCode || 'en-US')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '-');
  const safeSlot = Math.max(1, Math.min(99, Math.floor(slotIndex || 1)));
  return `locales/${safeLocale}/slot_${String(safeSlot).padStart(2, '0')}.png`;
}

export function buildFastlaneLocaleEntries(
  platform: PlatformId,
  localeCode: string,
  bundle: LocaleTranslationBundle,
  fallbackProject?: ListingProject
): Array<{ name: string; data: string }> {
  const spec = resolveLocaleSpec(localeCode);
  const safeLocale = String(spec?.code || localeCode || 'en-US')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '-');
  const clamped = clampTranslationBundle({ ...bundle, locale: safeLocale }, platform);
  const base = `fastlane/metadata/${safeLocale}`;

  if (platform === 'google_play') {
    const title = clamped.appTitle || fallbackProject?.googlePlay.title.slice(0, 30) || '';
    const shortDesc =
      clamped.appSubtitle || fallbackProject?.googlePlay.shortDescription.slice(0, 80) || '';
    const fullDesc =
      clamped.appDescription || fallbackProject?.googlePlay.fullDescription || '';
    return [
      { name: `${base}/title.txt`, data: title },
      { name: `${base}/short_description.txt`, data: shortDesc },
      { name: `${base}/full_description.txt`, data: fullDesc },
    ];
  }

  if (platform === 'harmonyos') {
    const title = clamped.appTitle || fallbackProject?.harmonyOs.appName.slice(0, 30) || '';
    const brief =
      clamped.appSubtitle || fallbackProject?.harmonyOs.briefIntro.slice(0, 17) || '';
    const fullDesc =
      clamped.appDescription || fallbackProject?.harmonyOs.fullDescription || '';
    return [
      { name: `${base}/name.txt`, data: title },
      { name: `${base}/brief_intro.txt`, data: brief },
      { name: `${base}/description.txt`, data: fullDesc },
    ];
  }

  const title = clamped.appTitle || fallbackProject?.apple.title.slice(0, 30) || '';
  const subtitle = clamped.appSubtitle || fallbackProject?.apple.subtitle.slice(0, 30) || '';
  const description = clamped.appDescription || fallbackProject?.apple.description || '';
  return [
    { name: `${base}/name.txt`, data: title },
    { name: `${base}/subtitle.txt`, data: subtitle },
    { name: `${base}/description.txt`, data: description },
  ];
}

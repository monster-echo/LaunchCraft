import test from 'node:test';
import assert from 'node:assert/strict';
import {
  STORE_LOCALES_CATALOG,
  TOP_10_OVERSEAS_LOCALES,
  buildFastlaneLocaleEntries,
  buildLocaleSlotPngPath,
  clampTranslationBundle,
  getStoreCharacterCaps,
  resolveLocaleSpec,
} from './localizationBatch';
import { createDemoScrewOutProject } from '../data/presets';
import type { LocaleTranslationBundle } from '../types/storeListing';

test('STORE_LOCALES_CATALOG contains >= 80 distinct locales including all TOP_10_OVERSEAS_LOCALES', () => {
  assert.ok(
    STORE_LOCALES_CATALOG.length >= 80,
    `Expected >= 80 locales, got ${STORE_LOCALES_CATALOG.length}`
  );

  const codes = new Set(STORE_LOCALES_CATALOG.map((l) => l.code));
  assert.equal(codes.size, STORE_LOCALES_CATALOG.length, 'Locale codes must be unique');

  assert.equal(TOP_10_OVERSEAS_LOCALES.length, 10);
  for (const code of TOP_10_OVERSEAS_LOCALES) {
    assert.ok(codes.has(code), `Missing top overseas locale: ${code}`);
  }
});

test('resolveLocaleSpec resolves canonical codes, aliases, and RTL directions accurately', () => {
  const ar = resolveLocaleSpec('ar-SA');
  assert.ok(ar);
  assert.equal(ar.dir, 'rtl');
  assert.equal(resolveLocaleSpec('ar')?.code, 'ar-SA');

  const he = resolveLocaleSpec('he');
  assert.ok(he);
  assert.equal(he.dir, 'rtl');
  assert.equal(resolveLocaleSpec('iw-IL')?.code, 'he');

  assert.equal(resolveLocaleSpec('zh-tw')?.code, 'zh-Hant');
  assert.equal(resolveLocaleSpec('zh_cn')?.code, 'zh-Hans');
  assert.equal(resolveLocaleSpec('ja-JP')?.code, 'ja');
  assert.equal(resolveLocaleSpec('en-US')?.dir, 'ltr');
  assert.equal(resolveLocaleSpec('nonexistent-locale'), undefined);
});

test('clampTranslationBundle enforces Apple (30/30), Play (30/80), and HarmonyOS (30/17) caps and resolves RTL', () => {
  assert.deepEqual(getStoreCharacterCaps('apple'), { titleMax: 30, subtitleMax: 30, descriptionMax: 4000 });
  assert.deepEqual(getStoreCharacterCaps('google_play'), { titleMax: 30, subtitleMax: 80, descriptionMax: 4000 });
  assert.deepEqual(getStoreCharacterCaps('harmonyos'), { titleMax: 30, subtitleMax: 17, descriptionMax: 4000 });

  const longBundle: LocaleTranslationBundle = {
    locale: 'ar',
    dir: 'ltr', // should be corrected to rtl from catalog
    slots: [
      { slotIndex: 1, headline: '  Fast Puzzle  ', subline: '  No Ads  ' },
    ],
    appTitle: 'A'.repeat(45),
    appSubtitle: 'B'.repeat(95),
    appDescription: 'C'.repeat(4200),
    translatedAtIso: '2026-01-01T00:00:00.000Z',
  };

  const appleClamped = clampTranslationBundle(longBundle, 'apple');
  assert.equal(appleClamped.locale, 'ar-SA');
  assert.equal(appleClamped.dir, 'rtl');
  assert.equal(appleClamped.appTitle?.length, 30);
  assert.equal(appleClamped.appSubtitle?.length, 30);
  assert.equal(appleClamped.appDescription?.length, 4000);
  assert.equal(appleClamped.slots[0].headline, 'Fast Puzzle');

  const playClamped = clampTranslationBundle(longBundle, 'google_play');
  assert.equal(playClamped.appTitle?.length, 30);
  assert.equal(playClamped.appSubtitle?.length, 80);

  const harmonyClamped = clampTranslationBundle(longBundle, 'harmonyos');
  assert.equal(harmonyClamped.appTitle?.length, 30);
  assert.equal(harmonyClamped.appSubtitle?.length, 17);
});

test('buildLocaleSlotPngPath and buildFastlaneLocaleEntries emit Fastlane and locale ZIP paths', () => {
  assert.equal(buildLocaleSlotPngPath('ja', 1), 'locales/ja/slot_01.png');
  assert.equal(buildLocaleSlotPngPath('pt-BR', 5), 'locales/pt-BR/slot_05.png');
  assert.equal(buildLocaleSlotPngPath('en-US', 0), 'locales/en-US/slot_01.png');

  const project = createDemoScrewOutProject('u1');
  const bundle: LocaleTranslationBundle = {
    locale: 'de-DE',
    dir: 'ltr',
    slots: [{ slotIndex: 1, headline: 'Schrauben-Puzzle', subline: 'Ohne Werbung' }],
    appTitle: 'ScrewOut: Holz-Puzzle Spiel Neu!',
    appSubtitle: 'Entspanne dich mit ueber fuenfzig echten Raetseln fuer jeden Tag unterwegs',
    appDescription: 'Vollstaendige deutsche Beschreibung.',
    translatedAtIso: '2026-01-01T00:00:00.000Z',
  };

  const appleFastlane = buildFastlaneLocaleEntries('apple', 'de-DE', bundle, project);
  assert.deepEqual(
    appleFastlane.map((e) => e.name),
    [
      'fastlane/metadata/de-DE/name.txt',
      'fastlane/metadata/de-DE/subtitle.txt',
      'fastlane/metadata/de-DE/description.txt',
    ]
  );
  assert.ok(appleFastlane[0].data.length <= 30);
  assert.ok(appleFastlane[1].data.length <= 30);

  const playFastlane = buildFastlaneLocaleEntries('google_play', 'de-DE', bundle, project);
  assert.deepEqual(
    playFastlane.map((e) => e.name),
    [
      'fastlane/metadata/de-DE/title.txt',
      'fastlane/metadata/de-DE/short_description.txt',
      'fastlane/metadata/de-DE/full_description.txt',
    ]
  );
  assert.ok(playFastlane[0].data.length <= 30);
  assert.ok(playFastlane[1].data.length <= 80);

  const harmonyFastlane = buildFastlaneLocaleEntries('harmonyos', 'zh-Hans', {
    ...bundle,
    locale: 'zh-Hans',
    appTitle: '螺丝消除大师测试应用名字超过三十个字符的截断检查测试',
    appSubtitle: '超长的一句话简介测试需要被截断到十七字以内',
  }, project);
  assert.deepEqual(
    harmonyFastlane.map((e) => e.name),
    [
      'fastlane/metadata/zh-Hans/name.txt',
      'fastlane/metadata/zh-Hans/brief_intro.txt',
      'fastlane/metadata/zh-Hans/description.txt',
    ]
  );
  assert.ok(harmonyFastlane[1].data.length <= 17);
});

test('regression: resolveLocaleSpec and clampTranslationBundle normalize underscore/uppercase locale codes', () => {
  const underscoreCases: Array<[string, string, 'ltr' | 'rtl']> = [
    ['ZH_HANS', 'zh-Hans', 'ltr'],
    ['zh_hant', 'zh-Hant', 'ltr'],
    ['pt_br', 'pt-BR', 'ltr'],
    ['de_de', 'de-DE', 'ltr'],
    ['AR_SA', 'ar-SA', 'rtl'],
  ];

  for (const [input, expectedCode, expectedDir] of underscoreCases) {
    const spec = resolveLocaleSpec(input);
    assert.ok(spec, `Expected resolveLocaleSpec(${input}) to resolve`);
    assert.equal(spec.code, expectedCode);
    assert.equal(spec.dir, expectedDir);
  }

  const clampedAr = clampTranslationBundle(
    { locale: 'AR_SA', dir: 'ltr', slots: [], translatedAtIso: '' },
    'apple'
  );
  assert.equal(clampedAr.locale, 'ar-SA');
  assert.equal(clampedAr.dir, 'rtl');
});

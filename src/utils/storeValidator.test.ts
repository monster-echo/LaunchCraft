import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAuditManifestJson,
  buildListingPackageJson,
  isPureChineseGameName,
  isRootDomainHttpsUrl,
  validateListingProject,
} from './storeValidator';
import { createDemoScrewOutProject } from '../data/presets';

test('demo ScrewOut project passes all three-platform validation rules with 0 FAIL', () => {
  const project = createDemoScrewOutProject('test-user');
  const summary = validateListingProject(project);
  assert.equal(summary.failCount, 0, `Expected 0 FAILs, got: ${JSON.stringify(summary.items.filter((i) => i.severity === 'FAIL'))}`);
  assert.equal(summary.readyToSubmit, true);
});

test('Apple validation catches comma-space keywords, duplicate subtitle, alpha icon, and wrong 1080x1920 preview video', () => {
  const project = createDemoScrewOutProject('test-user');
  project.apple.subtitle = project.apple.title.toLowerCase();
  project.apple.keywords = 'screw, bolt, puzzle';
  project.apple.iconHasAlpha = true;
  project.apple.previewVideoWidth = 1080;
  project.apple.previewVideoHeight = 1920;

  const summary = validateListingProject(project);
  const failedIds = new Set(summary.items.filter((i) => i.severity === 'FAIL').map((i) => i.id));
  assert.equal(failedIds.has('apple_subtitle'), true);
  assert.equal(failedIds.has('apple_keywords'), true);
  assert.equal(failedIds.has('apple_icon'), true);
  assert.equal(failedIds.has('apple_preview_video'), true);
  assert.equal(summary.readyToSubmit, false);
});

test('Apple ATT mismatch and IAA hasIap=true fail compliance', () => {
  const project = createDemoScrewOutProject('test-user');
  project.monetization.attEnabled = true;
  project.monetization.appPrivacyTracksUser = false;
  project.monetization.model = 'iaa_rewarded_only';
  project.monetization.hasIap = true;

  const summary = validateListingProject(project);
  const failedIds = new Set(summary.items.filter((i) => i.severity === 'FAIL').map((i) => i.id));
  assert.equal(failedIds.has('apple_att_privacy'), true);
  assert.equal(failedIds.has('apple_iap'), true);
});

test('Google Play validation catches 16KB extractNativeLibs=true, iPhone Dynamic Island frame, and Feature Graphic mockup', () => {
  const project = createDemoScrewOutProject('test-user');
  project.googlePlay.hasExtractNativeLibsTrue = true;
  project.googlePlay.featureGraphicHasDeviceMockup = true;
  project.googlePlay.screenshots[0].hasCompetitorFrame = true;

  const summary = validateListingProject(project);
  const failedIds = new Set(summary.items.filter((i) => i.severity === 'FAIL').map((i) => i.id));
  assert.equal(failedIds.has('play_16kb'), true);
  assert.equal(failedIds.has('play_feature_graphic'), true);
  assert.equal(failedIds.has('play_screenshots'), true);
});

test('HarmonyOS validation enforces briefIntro <= 17, >15 warn, zero superlatives, and zero cross-store contamination', () => {
  const project = createDemoScrewOutProject('test-user');
  project.harmonyOs.briefIntro = '这是一段十六个字的鸿蒙一句话简介'; // 16 chars -> WARN
  let summary = validateListingProject(project);
  assert.equal(
    summary.items.find((i) => i.id === 'harmony_brief_intro')?.severity,
    'WARN'
  );

  project.harmonyOs.briefIntro = '这段鸿蒙一句话简介超过了十七个字符限制'; // 18 chars -> FAIL
  project.harmonyOs.fullDescription += ' 欢迎前往 App Store 下载全网最强版本！';
  summary = validateListingProject(project);
  assert.equal(
    summary.items.find((i) => i.id === 'harmony_brief_intro')?.severity,
    'FAIL'
  );
  assert.equal(
    summary.items.find((i) => i.id === 'harmony_banned_words')?.severity,
    'FAIL'
  );
});

test('app-ads.txt root domain check rejects sites.google.com and subpaths', () => {
  assert.equal(isRootDomainHttpsUrl('https://launchcraft.studio/').valid, true);
  assert.equal(isRootDomainHttpsUrl('https://sites.google.com/view/mygame').valid, false);
  assert.equal(isRootDomainHttpsUrl('https://launchcraft.studio/games/screwout').valid, false);
  assert.equal(isRootDomainHttpsUrl('http://launchcraft.studio/').valid, false);
});

test('HarmonyOS China game name validator rejects English, digits, and 软件', () => {
  assert.equal(isPureChineseGameName('螺趣空间'), true);
  assert.equal(isPureChineseGameName('螺趣空间3D'), false);
  assert.equal(isPureChineseGameName('螺趣软件'), false);
  assert.equal(isPureChineseGameName('ScrewOut'), false);
});

test('buildListingPackageJson and buildAuditManifestJson emit structured MCP-ready payloads', () => {
  const project = createDemoScrewOutProject('test-user');
  const pkg = buildListingPackageJson(project, 'https://launchcraft.example');
  const audit = buildAuditManifestJson(project);

  assert.equal(pkg.project_slug, 'screwout-3d');
  assert.equal(pkg.contact.app_ads_txt_url, 'https://launchcraft.studio/app-ads.txt');
  assert.equal(pkg.platforms.apple_app_store.assets.iphone_6_3_medium.length, 5);
  assert.equal(audit.go_no_go, 'GO');
  assert.equal(audit.totals.fail, 0);
});

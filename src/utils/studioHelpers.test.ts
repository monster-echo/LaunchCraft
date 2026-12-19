import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PRICING_TIERS,
  applyStudioChatPatch,
  applyTemplateBlueprintToProject,
  computeAnnualSavings,
  computeTierPrice,
  getTargetImageUrl,
} from './studioHelpers';
import { CURATED_TEMPLATES, createDemoScrewOutProject } from '../data/presets';

test('pricing billing cycle calculations return accurate monthly vs annual discounts', () => {
  const pro = PRICING_TIERS.find((t) => t.id === 'pro')!;
  const starter = PRICING_TIERS.find((t) => t.id === 'starter')!;

  assert.equal(computeTierPrice(pro, 'monthly'), 19);
  assert.equal(computeTierPrice(pro, 'annual'), 15);
  assert.equal(computeAnnualSavings(pro), 48);
  assert.equal(computeAnnualSavings(starter), 0);
});

test('applyStudioChatPatch updates targeted Apple screenshot and headline without mutating other slots', () => {
  const project = createDemoScrewOutProject('u1');
  const updated = applyStudioChatPatch(
    project,
    { kind: 'screenshot', platform: 'apple', slotIndex: 2 },
    '/generated/nb3_chat_test.png',
    { headline: 'Unscrew Fast', subline: 'Zero Ads Interruption' }
  );

  assert.equal(
    getTargetImageUrl(updated, { kind: 'screenshot', platform: 'apple', slotIndex: 2 }),
    '/generated/nb3_chat_test.png'
  );
  assert.equal(updated.apple.screenshots[1].headline, 'Unscrew Fast');
  assert.equal(updated.apple.screenshots[0].headline, project.apple.screenshots[0].headline);
  assert.equal(updated.apple.screenshots[1].hasAlpha, false);
});

test('applyStudioChatPatch enforces HarmonyOS <= 17 char briefIntro cap and updates Google Play Feature Graphic cleanly', () => {
  const project = createDemoScrewOutProject('u1');
  const hmUpdated = applyStudioChatPatch(
    project,
    { kind: 'screenshot', platform: 'harmonyos', slotIndex: 1 },
    undefined,
    { briefIntro: '这是一段超过十七个字符限制的鸿蒙简介测试文本' }
  );
  assert.equal(hmUpdated.harmonyOs.briefIntro.length, 17);

  const gpUpdated = applyStudioChatPatch(
    project,
    { kind: 'feature_graphic', platform: 'google_play' },
    '/generated/play_fg.png'
  );
  assert.equal(gpUpdated.googlePlay.featureGraphicUrl, '/generated/play_fg.png');
  assert.equal(gpUpdated.googlePlay.featureGraphicHasDeviceMockup, false);
});

test('applyTemplateBlueprintToProject maps top-app Slot 1-5 blueprints cleanly onto all 3 platforms', () => {
  const project = createDemoScrewOutProject('u1');
  const duolingo = CURATED_TEMPLATES.find((t) => t.id === 'tpl_duolingo_gamified')!;
  const applied = applyTemplateBlueprintToProject(project, duolingo, 'en');

  assert.equal(applied.selectedTemplateId, 'tpl_duolingo_gamified');
  assert.equal(applied.visualTrack, 'app_editorial');
  assert.equal(applied.apple.screenshots[0].headline, '5 Minutes a Day');
  assert.equal(applied.googlePlay.screenshots[1].headline, 'Interactive & Fun');
  assert.equal(applied.harmonyOs.screenshots[0].headline, '每天五分钟 轻松坚持');
});

import fs from 'node:fs';
import path from 'node:path';
import { buildTemplateFromCatalogEntry, type RawCatalogEntry } from './catalogTemplateBuilder';

test('all 13 curated real-app templates provide real store IDs, copyStrategy, and 5-slot replication guides', () => {
  assert.equal(CURATED_TEMPLATES.length, 13);
  for (const tpl of CURATED_TEMPLATES) {
    assert.ok(tpl.appleAppId, `${tpl.id} missing appleAppId`);
    assert.ok(tpl.googlePlayPackageId, `${tpl.id} missing googlePlayPackageId`);
    assert.ok(tpl.copyStrategy?.whyThisCopyWorks.zh, `${tpl.id} missing copyStrategy`);
    assert.equal(tpl.slotBlueprints?.length, 5, `${tpl.id} must have 5 slot blueprints`);
    for (let i = 1; i <= 5; i++) {
      const slot = tpl.slotBlueprints!.find((s) => s.slot === i);
      assert.ok(slot, `${tpl.id} missing slot ${i}`);
      assert.ok(slot.compositionGuide?.zh, `${tpl.id} slot ${i} missing compositionGuide.zh`);
      assert.ok(slot.whyThisWorks?.zh, `${tpl.id} slot ${i} missing whyThisWorks.zh`);
      assert.ok(slot.replicationSteps?.zh, `${tpl.id} slot ${i} missing replicationSteps.zh`);
    }
  }
});

test('synced live catalog provides 200+ real published templates with 5-slot guides', () => {
  const catalogPath = path.resolve(process.cwd(), 'src/data/liveCatalogSnapshots.json');
  const raw = JSON.parse(fs.readFileSync(catalogPath, 'utf-8')) as RawCatalogEntry[];
  assert.ok(raw.length >= 200, `Expected >= 200 catalog templates, got ${raw.length}`);
  const built = raw.map(buildTemplateFromCatalogEntry);
  const games = built.filter((t) => t.sector === 'game');
  assert.ok(games.length >= 100, `Expected >= 100 game templates, got ${games.length}`);
  assert.equal(built[0].slotBlueprints?.length, 5);
  assert.ok(built[0].realListing?.screenshots.length && built[0].realListing.screenshots.length >= 2);
});

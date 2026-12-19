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

  assert.equal(computeTierPrice(pro, 'monthly'), 29);
  assert.equal(computeTierPrice(pro, 'annual'), 23);
  assert.equal(computeAnnualSavings(pro), 72);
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

test('applyTemplateBlueprintToProject maps top-app Slot 1-3 blueprints cleanly onto all 3 platforms', () => {
  const project = createDemoScrewOutProject('u1');
  const duolingo = CURATED_TEMPLATES.find((t) => t.id === 'tpl_duolingo_gamified')!;
  const applied = applyTemplateBlueprintToProject(project, duolingo, 'en');

  assert.equal(applied.selectedTemplateId, 'tpl_duolingo_gamified');
  assert.equal(applied.visualTrack, 'app_editorial');
  assert.equal(applied.apple.screenshots[0].headline, '5 Minutes a Day');
  assert.equal(applied.googlePlay.screenshots[1].headline, 'Interactive & Fun');
  assert.equal(applied.harmonyOs.screenshots[0].headline, '每天五分钟 轻松坚持');
});

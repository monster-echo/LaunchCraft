import { resolveOverlayForSlot } from './canvasOverlayRenderer';
import { styleNewProject, frameStyleKeys } from './frameStyles';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createProjectDraft,
  isDefaultProjectName,
  mergeCloudProject,
  nextDefaultProjectName,
  renameProjectDraft,
  setSources,
} from './projectDraft';
import { validateListingProject } from './storeValidator';
import { applyStudioChatPatch } from './studioHelpers';

test('fresh app has unique IDs and no inherited content or approval claims', () => {
  const project = createProjectDraft('  山间步道  ', 'app');
  assert.notEqual(project.id, createProjectDraft(project.name, 'app').id);
  assert.equal(project.apple.title, '山间步道');
  assert.equal(project.googlePlay.title, project.apple.title);
  assert.equal(project.harmonyOs.appName, project.apple.title);
  assert.equal(project.harmonyOs.icpRegisteredForHarmony, false);
  assert.equal(project.contact.supportEmail, '');
  assert.equal(project.apple.hasPrivacyManifest, false);
  assert.equal(project.selectedTemplateId, '');
  assert.equal(project.uploadedRawScreenshots.length, 0);
  assert.throws(() => createProjectDraft('  ', 'game'));
  const failures = validateListingProject(project).items.filter((i) => i.severity === 'FAIL');
  for (const rule of [
    'apple_icon',
    'apple_screenshots',
    'play_screenshots',
    'play_feature_graphic',
    'apple_desc',
    'play_full_desc',
  ]) {
    assert.ok(
      failures.some((item) => item.id === rule),
      rule
    );
  }
  assert.ok(failures.some((item) => item.field === 'harmonyOs.screenshots'));
});

test('source imports fill all stores while preserving individually edited art', () => {
  const draft = createProjectDraft('Song', 'app');
  const project = setSources(draft, ['first', 'second']);
  const edited = applyStudioChatPatch(
    project,
    { kind: 'screenshot', platform: 'apple', slotIndex: 2 },
    'edited'
  );
  const result = setSources(edited, ['second']);
  for (const store of [result.apple, result.googlePlay, result.harmonyOs]) {
    assert.equal(store.screenshots[0].imageUrl, 'second');
  }
  assert.equal(result.apple.screenshots[1].imageUrl, 'edited');
  assert.equal(result.googlePlay.screenshots[1].imageUrl, '');
  assert.equal(draft.apple.screenshots[0].imageUrl, '');
});

test('a headline can be fully cleared without losing its subline', () => {
  for (const platform of ['apple', 'google_play', 'harmonyos'] as const) {
    const target = { kind: 'screenshot' as const, platform, slotIndex: 1 };
    const original = applyStudioChatPatch(createProjectDraft('Trail', 'app'), target, 'image', {
      headline: 'Test',
      subline: 'Keep',
    });
    const updated = applyStudioChatPatch(original, target, undefined, { headline: '' });
    const slot = (
      platform === 'apple'
        ? updated.apple
        : platform === 'harmonyos'
          ? updated.harmonyOs
          : updated.googlePlay
    ).screenshots[0];
    assert.equal(slot.headline, '');
    assert.equal(slot.subline, 'Keep');
  }
});

test('cloud metadata keeps local-only files for matching owners', () => {
  const remote = createProjectDraft('Trail', 'app', 'alice');
  const local = setSources(remote, ['data:image/png;base64,local']);
  remote.updatedAtIso = '2099-01-01';
  remote.apple.title = 'Edited remotely';
  const merged = mergeCloudProject(remote, local);
  assert.equal(merged.apple.title, 'Edited remotely');
  assert.equal(merged.apple.screenshots[0].imageUrl, local.uploadedRawScreenshots[0]);
  assert.deepEqual(merged.uploadedRawScreenshots, local.uploadedRawScreenshots);
  assert.equal(mergeCloudProject(remote, { ...local, ownerId: 'bob' }), remote);
});

test('mergeCloudProject preserves non-empty chatHistory from cloud or local', () => {
  const base = createProjectDraft('ScrewOut', 'game', 'alice');
  const turns = [
    { id: 'u1', role: 'user' as const, text: '帮我规划 5 张 App Store 截图' },
    { id: 'a1', role: 'assistant' as const, text: '已为你生成 5 张规划方案' },
  ];
  const cloudWithChat = { ...base, updatedAtIso: '2026-12-21T10:00:00Z', chatHistory: turns };
  const localNewerWithoutChat = { ...base, updatedAtIso: '2026-12-21T10:05:00Z', chatHistory: [] };
  const mergedLocalNewer = mergeCloudProject(cloudWithChat, localNewerWithoutChat);
  assert.equal(mergedLocalNewer.chatHistory?.length, 2);

  const cloudNewerWithoutChat = { ...base, updatedAtIso: '2026-12-21T10:10:00Z', chatHistory: [] };
  const localWithChat = { ...base, updatedAtIso: '2026-12-21T10:00:00Z', chatHistory: turns };
  const mergedCloudNewer = mergeCloudProject(cloudNewerWithoutChat, localWithChat);
  assert.equal(mergedCloudNewer.chatHistory?.length, 2);
});

test('workflow styles carry over to new artwork without importing sample content', () => {
  const plain = createProjectDraft('Trails', 'app');
  for (const style of frameStyleKeys) {
    const styled = setSources(styleNewProject(plain, style), ['photo']);
    for (const [platform, slots] of [
      ['apple', styled.apple.screenshots],
      ['google_play', styled.googlePlay.screenshots],
      ['harmonyos', styled.harmonyOs.screenshots],
    ] as const) {
      assert.equal(slots[0].imageUrl, 'photo');
      assert.equal(slots[1].imageUrl, '');
      for (const slot of slots) {
        const overlay = resolveOverlayForSlot(slot, platform);
        assert.equal(overlay.deviceBezel, platform === 'apple' ? 'iphone_16_pro' : 'android_modern');
        assert.equal(overlay.frameStyle, style);
        assert.equal(slot.headline, '');
      }
    }
  }
  assert.equal(plain.apple.screenshots[0].overlay, undefined);
});

test('direct project creation generates unique default names and supports inline rename', () => {
  assert.equal(nextDefaultProjectName([], 'zh'), '未命名项目');
  assert.equal(nextDefaultProjectName([{ name: '未命名项目' }], 'zh'), '未命名项目 2');
  assert.equal(
    nextDefaultProjectName([{ name: '未命名项目' }, { name: '未命名项目 2' }], 'zh'),
    '未命名项目 3'
  );
  assert.equal(nextDefaultProjectName([], 'en'), 'Untitled Project');
  assert.equal(nextDefaultProjectName([{ name: 'Untitled Project' }], 'en'), 'Untitled Project 2');

  assert.equal(isDefaultProjectName('未命名项目'), true);
  assert.equal(isDefaultProjectName('未命名项目 3'), true);
  assert.equal(isDefaultProjectName('Untitled Project 2'), true);
  assert.equal(isDefaultProjectName('My App'), true);
  assert.equal(isDefaultProjectName('FocusForest'), false);

  const blank = createProjectDraft('未命名项目', 'app');
  const renamed = renameProjectDraft(blank, '  FocusForest  ');
  assert.equal(renamed.name, 'FocusForest');
  assert.equal(renamed.slug, 'focusforest');
  assert.equal(renamed.apple.title, 'FocusForest');
  assert.equal(renamed.googlePlay.title, 'FocusForest');
  assert.equal(renamed.harmonyOs.appName, 'FocusForest');

  // Custom store title is preserved on subsequent rename
  const customStore = {
    ...renamed,
    apple: { ...renamed.apple, title: 'FocusForest: Deep Timer' },
  };
  const renamedAgain = renameProjectDraft(customStore, 'ForestFlow');
  assert.equal(renamedAgain.name, 'ForestFlow');
  assert.equal(renamedAgain.apple.title, 'FocusForest: Deep Timer');
  assert.equal(renamedAgain.googlePlay.title, 'ForestFlow');
  assert.equal(renamedAgain.harmonyOs.appName, 'ForestFlow');
});

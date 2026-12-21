import { test } from 'node:test';
import assert from 'node:assert/strict';
import { prepareChatEdit, restoreFrame, canRestoreFrame } from './chatEdit';
import { createProjectDraft, setSources } from './projectDraft';
import { showcaseStyles, templateStyle } from '../data/visualStyles';
import { REAL_BENCHMARK_TEMPLATES } from '../data/realTemplates';

const target = { kind: 'screenshot', slotIndex: 1, platform: 'google_play' } as const;
const base = setSources(createProjectDraft('app', 'app'), ['raw', 'second']);

test('chat captions become visible in the editor and export, and undo restores the previous frame', () => {
  const { result, undo } = prepareChatEdit(base, target, undefined, { headline: 'Plan a better run' });
  assert.equal(result.googlePlay.screenshots[0].overlay?.enabled, true);
  assert.equal(result.googlePlay.screenshots[0].headline, 'Plan a better run');
  assert.equal(result.apple, base.apple);
  assert.ok(undo);
  assert.equal(restoreFrame(result, undo).googlePlay.screenshots[0], base.googlePlay.screenshots[0]);
});
test('undo is scoped to the original image and cannot overwrite a newer edit', () => {
  const a = prepareChatEdit(base, target, 'new', { headline: 'test' });
  const b = prepareChatEdit(a.result, { ...target, slotIndex: 2 }, 'other');
  assert.equal(canRestoreFrame(b.result, a.undo!), true);
  const restored = restoreFrame(b.result, a.undo!);
  assert.equal(restored.googlePlay.screenshots[1].imageUrl, 'other');
  assert.equal(restored.googlePlay.screenshots[0].imageUrl, 'raw');
  const c = prepareChatEdit(b.result, target, 'current');
  assert.equal(restoreFrame(c.result, a.undo!), c.result);
  assert.equal(restoreFrame(c.result, c.undo!).googlePlay.screenshots[0].imageUrl, 'new');
});
test('style references carry design guidance without app screenshots or title formulas', () => {
  assert.equal(new Set(showcaseStyles.map((style) => style.id)).size, 6);
  const tpl = REAL_BENCHMARK_TEMPLATES[0];
  const style = templateStyle(tpl);
  assert.deepEqual(Object.keys(style).sort(), ['en', 'id', 'recipe', 'zh']);
  assert.ok(style.recipe.length > 20);
  assert.ok(!style.recipe.includes('data:image'));
});

test('local edits bake captions once and undo recovers the editable version', () => {
  const withCaption = prepareChatEdit(base, target, undefined, { headline: 'Go now' }).result;
  const edit = prepareChatEdit(withCaption, target, 'rendered.png', undefined, true);
  const after = edit.result.googlePlay.screenshots[0];
  assert.equal(after.headline, '');
  assert.equal(after.overlay, undefined);
  assert.equal(after.imageUrl, 'rendered.png');
  assert.equal(
    restoreFrame(edit.result, edit.undo!).googlePlay.screenshots[0],
    withCaption.googlePlay.screenshots[0]
  );
});
test('shared icon undo recovers each original and respects subsequent store changes', () => {
  const project = {
    ...base,
    apple: { ...base.apple, iconUrl: 'ios', iconHasAlpha: true },
    googlePlay: { ...base.googlePlay, iconUrl: 'android' },
  };
  const { result, undo } = prepareChatEdit(
    project,
    { platform: 'google_play', kind: 'icon' },
    'new-icon',
    undefined,
    true
  );
  assert.ok(undo);
  assert.equal(result.apple.iconUrl, 'new-icon');
  assert.deepEqual(restoreFrame(result, undo).apple, project.apple);
  assert.deepEqual(restoreFrame(result, undo).googlePlay, project.googlePlay);
  assert.deepEqual(restoreFrame(result, undo).harmonyOs, project.harmonyOs);
  assert.equal(canRestoreFrame({ ...result, apple: project.apple }, undo), false);
});

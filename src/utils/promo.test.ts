import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createProjectDraft, setSources, mergeCloudProject } from './projectDraft';
import {
  editPromo,
  processPromo,
  promoClipPayload,
  promoCost,
  promoPath,
  promoPayload,
  promoTasks,
  recordPromo,
  revisePromo,
  withSourceVersion,
  type PromoRun,
} from './promo';

function batch(): PromoRun {
  return {
    id: 'batch-1',
    sourceVersion: '',
    direction: '突出夜间跑步',
    language: 'zh',
    style: 'blue',
    appName: 'Runner',
    created: '2026-12-20T00:00:00Z',
    tasks: promoTasks(2, ['apple', 'google_play', 'harmonyos']),
  };
}
function finished(): PromoRun {
  const run = batch();
  return { ...run, tasks: run.tasks.map((t, i) => ({ ...t, url: '/generated/image' + i + '.png' })) };
}
test('estimates one 2K render per source and distinct selected store and names PNGs by actual target size', () => {
  const run = batch();
  assert.equal(run.tasks.length, 6);
  assert.equal(promoCost(run.tasks.length), '90 credits');
  assert.equal(promoCost(run.tasks.length, true), '90 积分');
  assert.equal(promoTasks(12, ['apple', 'apple']).length, 5);
  assert.deepEqual(run.tasks.slice(3).map(promoPath), [
    'apple/02_1206x2622.png',
    'google_play/02_1080x1920.png',
    'harmonyos/02_1080x1920.png',
  ]);
});

test('preserves UI source, language, direction and series anchor across stores', () => {
  const run = batch();
  const before = promoPayload(run, run.tasks[0], 'base');
  assert.equal(before.brandIngredients, undefined);
  run.tasks[0].url = '/generated/hero.png';
  const request = promoPayload(run, run.tasks[4], 'second', 'signed-in');
  assert.equal(request.imageSize, '2K');
  assert.equal(request.slotIndex, 2);
  assert.equal(request.ownerId, 'signed-in');
  assert.equal(request.userImageUrl, 'second');
  assert.equal(request.brandIngredients?.heroStyleRefUrl, run.tasks[0].url);
  assert.match(request.remakePrompt, /Google Play/);
  assert.match(request.remakePrompt, /突出夜间跑步/);
  assert.match(request.remakePrompt, /Simplified Chinese/);
});

test('partial payment failure saves the first result, then resumes only missing screens', async () => {
  const snapshots: PromoRun[] = [];
  let calls = 0;
  const partial = await processPromo(
    batch(),
    async () => (++calls === 1 ? { url: 'ok' } : { failure: 'credits' }),
    (state, i) => {
      if (i < 0) snapshots.push(state);
    },
    () => false
  );
  assert.equal(calls, 2);
  assert.equal(snapshots.length, 2);
  assert.equal(partial.tasks[1].failure, 'credits');
  const result = await processPromo(
    partial,
    async () => ({ url: String(++calls) }),
    () => {},
    () => false
  );
  assert.equal(calls, 7);
  assert.equal(result.tasks[0].url, 'ok');
  assert.ok(result.tasks.every((t) => t.url && !t.failure));
  assert.equal(partial.tasks[1].url, undefined);
});

test('cancel waits for the active image and ambiguous failures never trigger automatic retries', async () => {
  let stopped = false;
  const partial = await processPromo(
    batch(),
    async () => {
      stopped = true;
      return { url: 'a' };
    },
    () => {},
    () => stopped
  );
  assert.equal(partial.tasks.filter((t) => t.url).length, 1);
  let calls = 0;
  const failed = await processPromo(
    partial,
    async () => {
      calls++;
      throw Error('offline');
    },
    () => {},
    () => false
  );
  assert.equal(calls, 1);
  assert.equal(failed.tasks[1].failure, 'unknown');
});

test('redo targets exactly one image, leaves the previous set and its clip intact', async () => {
  const old = { ...finished(), videoUrl: 'old.mp4' };
  const redo = revisePromo(old, old.tasks[4], '绿色');
  assert.notEqual(redo.id, old.id);
  assert.equal(redo.videoUrl, undefined);
  assert.equal(redo.tasks.filter((t) => !t.url).length, 1);
  assert.throws(() => revisePromo(redo, redo.tasks[0], ''));
  let calls = 0;
  const next = await processPromo(
    redo,
    async (run, t) => {
      calls++;
      assert.equal(t.platform, 'google_play');
      assert.equal(t.index, 1);
      assert.match(promoPayload(run, t, 'input').remakePrompt, /绿色/);
      return { url: 'fresh' };
    },
    () => {},
    () => false
  );
  assert.equal(calls, 1);
  assert.equal(old.tasks[4].url, '/generated/image4.png');
  assert.equal(next.tasks[4].url, 'fresh');
  assert.equal(next.tasks[5], old.tasks[5]);
  const history = recordPromo(
    recordPromo(recordPromo(createProjectDraft('run', 'app'), old), next),
    old
  );
  assert.deepEqual(history.promoRuns, [next, old]);
});

test('clip uses two screens of the same store and a single source never mixes stores', () => {
  const run = finished();
  const clip = promoClipPayload(run);
  assert.equal(clip.resolution, '720p');
  assert.equal(clip.durationSec, 6);
  assert.equal(clip.firstFrameUrl, run.tasks[1].url);
  assert.equal(clip.lastFrameUrl, run.tasks[4].url);
  assert.equal(promoClipPayload({ ...run, tasks: run.tasks.slice(0, 3) }).lastFrameUrl, undefined);
  assert.throws(() => promoClipPayload(batch()));
});

test('only changed sources invalidate pending jobs and cloud metadata retains local runs and draft', () => {
  const project = setSources(createProjectDraft('run', 'app'), ['a', 'b']);
  const current = recordPromo(
    { ...project, promoDraft: { stores: ['apple'], direction: 'test' } },
    finished()
  );
  const edited = withSourceVersion(current, editPromo(current, current.promoRuns![0].tasks[4]));
  assert.equal(edited.sourceVersion, current.sourceVersion);
  assert.equal(edited.googlePlay.screenshots[1].imageUrl, '/generated/image4.png');
  assert.equal(edited.apple.screenshots[1].imageUrl, 'b');
  const changed = withSourceVersion(edited, setSources(edited, ['b', 'a']));
  assert.notEqual(changed.sourceVersion, edited.sourceVersion);
  const restored = mergeCloudProject({ ...project, updatedAtIso: '2099-01-01' }, changed);
  assert.deepEqual(restored.promoRuns, changed.promoRuns);
  assert.deepEqual(restored.promoDraft, changed.promoDraft);
  assert.equal(restored.sourceVersion, changed.sourceVersion);
});

test('consecutive edits use the latest render and keep the original screenshot for verification', async () => {
  const input = finished();
  const v1 = revisePromo(input, input.tasks[1], '换成蓝色背景');
  const complete = await processPromo(
    v1,
    async () => ({ url: '/generated/new.png' }),
    () => {},
    () => false
  );
  const v2 = revisePromo(complete, complete.tasks[1], '标题放大');
  const req = promoPayload(v2, v2.tasks[1], 'original');
  assert.equal(req.userImageUrl, '/generated/new.png');
  assert.equal(req.brandIngredients?.heroStyleRefUrl, 'original');
  assert.match(req.remakePrompt, /标题放大/);
  assert.deepEqual(v2.tasks[1].edits, ['换成蓝色背景', '标题放大']);
  assert.equal(v2.tasks[2], input.tasks[2]);
  assert.equal(input.tasks[1].previousUrl, undefined);
});

test('a saved local revision carries its region but later whole-image edits do not inherit it', () => {
  const original = finished();
  const selection = { label: 'button', box: { x: 10, y: 80, w: 60, h: 12 } };
  const local = revisePromo(original, original.tasks[0], 'gold', selection);
  assert.deepEqual(JSON.parse(JSON.stringify(local)).tasks[0].selection, selection);
  local.tasks[0].url = '/generated/edited.png';
  const global = revisePromo(local, local.tasks[0], 'darker');
  assert.equal(global.tasks[0].selection, undefined);
  assert.equal(global.tasks[0].previousUrl, '/generated/edited.png');
});

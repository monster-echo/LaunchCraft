import assert from 'node:assert/strict';
import test from 'node:test';
import {
  aggregateDshBrainEvents,
  extractCopyPatchAndCleanReply,
  parseSseEventsFromText,
  signDshUserContext,
  verifyDshUserContext,
  verifySharedSecret,
} from '../server/dshBridge';

test('signDshUserContext and verifyDshUserContext roundtrip with confirmedRender flag', async () => {
  const secret = 'test-jwt-secret-must-be-at-least-32-chars-long';
  const token = await signDshUserContext(
    { uid: 'u_123', email: 'echo@example.com', name: 'Echo', confirmedRender: false },
    secret
  );
  const verified = await verifyDshUserContext(token, secret);
  assert.equal(verified.uid, 'u_123');
  assert.equal(verified.email, 'echo@example.com');
  assert.equal(verified.name, 'Echo');
  assert.equal(verified.confirmedRender, false);

  const confirmedToken = await signDshUserContext({ uid: 'u_123', confirmedRender: true }, secret);
  const verifiedConfirmed = await verifyDshUserContext(confirmedToken, secret);
  assert.equal(verifiedConfirmed.confirmedRender, true);

  await assert.rejects(() => verifyDshUserContext(token, 'wrong-secret-at-least-32-characters-long'));
});

test('verifySharedSecret enforces exact match', () => {
  assert.equal(verifySharedSecret('abc123', 'abc123'), true);
  assert.equal(verifySharedSecret('abc124', 'abc123'), false);
  assert.equal(verifySharedSecret('', 'abc123'), false);
});

test('extractCopyPatchAndCleanReply parses copy_patch, render_plan, and choices cleanly', () => {
  const raw = [
    '已为你整理好暗黑赛博风方案，预计消耗 12 积分。',
    '<render_plan>{"summary":"暗黑赛博风重绘","prompt":"Cyberpunk store screenshot","imageSize":"2K","copyPatch":{"headline":"霓虹冷萃"}}</render_plan>',
    '<choices>[{"label":"换明亮治愈风","description":"高明度暖色","kind":"direction","prompt":"换成明亮治愈风"},{"label":"套用游戏模板","kind":"template","templateId":"tpl_1","palette":["#FF6B35","#1D3557"],"prompt":"按模板1制作"}]</choices>',
  ].join('\n');

  const res = extractCopyPatchAndCleanReply(raw);
  assert.equal(res.reply, '已为你整理好暗黑赛博风方案，预计消耗 12 积分。');
  assert.equal(res.renderPlan?.summary, '暗黑赛博风重绘');
  assert.equal(res.renderPlan?.prompt, 'Cyberpunk store screenshot');
  assert.equal(res.renderPlan?.imageSize, '2K');
  assert.deepEqual(res.renderPlan?.copyPatch, { headline: '霓虹冷萃' });
  assert.equal(res.choices?.length, 2);
  assert.equal(res.choices?.[1].templateId, 'tpl_1');
  assert.deepEqual(res.choices?.[1].palette, ['#FF6B35', '#1D3557']);
});

test('parseSseEventsFromText and aggregateDshBrainEvents produce confirm_render action', () => {
  const sse = [
    ': ping',
    '',
    'event: text_delta',
    'data: {"delta":"方案如下，确认后开始制作。\\n<render_plan>{\\"summary\\":\\"极简风海报\\",\\"prompt\\":\\"Minimal poster\\",\\"imageSize\\":\\"1K\\"}</render_plan>"}',
    '',
    'event: done',
    'data: {"session_id":"lc_1","finish_reason":"completed","final_response":"方案如下，确认后开始制作。\\n<render_plan>{\\"summary\\":\\"极简风海报\\",\\"prompt\\":\\"Minimal poster\\",\\"imageSize\\":\\"1K\\"}</render_plan>"}',
    '',
  ].join('\n');

  const events = parseSseEventsFromText(sse);
  const agg = aggregateDshBrainEvents(events);
  assert.equal(agg.action, 'confirm_render');
  assert.equal(agg.renderPlan?.prompt, 'Minimal poster');
  assert.equal(agg.reply, '方案如下，确认后开始制作。');
});

test('extractCopyPatchAndCleanReply parses multi-item batch render_plan', () => {
  const raw =
    '整套 3 张截图方案已整理好。\n<render_plan>{"summary":"3张连贯故事线","imageSize":"2K","items":[{"label":"第1张·首屏","targetKind":"screenshot","slotIndex":1,"prompt":"Slot 1 prompt","copyPatch":{"headline":"一秒上手"}},{"label":"第2张·核心","targetKind":"screenshot","slotIndex":2,"prompt":"Slot 2 prompt"},{"label":"第3张·亮点","targetKind":"screenshot","slotIndex":3,"prompt":"Slot 3 prompt"}]}</render_plan>';
  const res = extractCopyPatchAndCleanReply(raw);
  assert.equal(res.reply, '整套 3 张截图方案已整理好。');
  assert.equal(res.renderPlan?.items?.length, 3);
  assert.equal(res.renderPlan?.items?.[0].slotIndex, 1);
  assert.deepEqual(res.renderPlan?.items?.[0].copyPatch, { headline: '一秒上手' });
  assert.equal(res.renderPlan?.imageSize, '2K');
});

test('extractCopyPatchAndCleanReply handles fenced JSON inside render_plan and choices', () => {
  const raw = [
    '方案如下：',
    '<render_plan>```json\n{"summary":"甜品风首屏","prompt":"Royal patisserie screenshot","imageSize":"1K"}\n```</render_plan>',
    '<choices>```json\n[{"label":"继续微调","prompt":"把标题换大"}]\n```</choices>',
  ].join('\n');
  const res = extractCopyPatchAndCleanReply(raw);
  assert.equal(res.reply, '方案如下：');
  assert.equal(res.renderPlan?.summary, '甜品风首屏');
  assert.equal(res.choices?.length, 1);
});

test('aggregateDshBrainEvents throws on empty done response or turn/end error', () => {
  const emptySse = [
    'event: done',
    'data: {"session_id":"lc_1","finish_reason":"error","final_response":""}',
    '',
  ].join('\n');
  assert.throws(() => aggregateDshBrainEvents(parseSseEventsFromText(emptySse)), /dsh-brain error/);

  const turnEndErrSse = [
    'event: turn/end',
    'data: {"turn":1,"reason":{"kind":"error","error":{"message":"token quota is not enough"}}}',
    '',
    'event: done',
    'data: {"session_id":"lc_1","finish_reason":"error","final_response":""}',
    '',
  ].join('\n');
  assert.throws(
    () => aggregateDshBrainEvents(parseSseEventsFromText(turnEndErrSse)),
    /token quota is not enough/
  );
});

test('extractCopyPatchAndCleanReply recovers unclosed render_plan and strips dangling tags', () => {
  const truncated =
    '为你准备好 2K 精修方案。\n<render_plan>{"summary":"2K 精修","prompt":"Dark sapphire studio remake","imageSize":"2K"}';
  const parsed = extractCopyPatchAndCleanReply(truncated);
  assert.equal(parsed.reply, '为你准备好 2K 精修方案。');
  assert.equal(parsed.renderPlan?.summary, '2K 精修');
  assert.equal(parsed.renderPlan?.imageSize, '2K');

  const brokenTail = '正在规划中\n<render_plan>{"summary":"未闭合';
  const cleaned = extractCopyPatchAndCleanReply(brokenTail);
  assert.equal(cleaned.reply, '正在规划中');
  assert.equal(cleaned.renderPlan, undefined);
});

test('aggregateDshBrainEvents prefers fuller streamed text when final_response is truncated', () => {
  const sse = [
    'event: text_delta',
    'data: {"delta":"已完成规划。\\n<render_plan>{\\"summary\\":\\"3张精修\\",\\"prompt\\":\\"Clean dark cobalt\\",\\"imageSize\\":\\"2K\\"}</render_plan>"}',
    '',
    'event: done',
    'data: {"session_id":"lc_2","finish_reason":"stop","final_response":"已完成规划。"}',
    '',
  ].join('\n');
  const result = aggregateDshBrainEvents(parseSseEventsFromText(sse));
  assert.equal(result.action, 'confirm_render');
  assert.equal(result.renderPlan?.imageSize, '2K');
});

import assert from 'node:assert/strict';
import test from 'node:test';
import { parseMarkdownBlocks } from './chatMarkdown';
import { quantizePreviewWidth, toPreviewImageUrl } from './previewUrl';

test('parseMarkdownBlocks parses headings, GFM tables, lists, and paragraphs', () => {
  const md = [
    '### 整套 5 张截图结构',
    '',
    '| 顺位 | 英文上屏文案 | 核心作用 |',
    '|---|---|---|',
    '| **1** | **UNSCREW & MATCH**<br>SWEET 3D COOKIE PUZZLES | 首屏停滑 |',
    '| **2** | **PEEL EVERY LAYER** | 核心循环 |',
    '',
    '- 配色：奶油白 `#FFF7EC`',
    '- 构图：满屏无黑边',
  ].join('\n');

  const blocks = parseMarkdownBlocks(md);
  assert.equal(blocks.length, 3);
  assert.equal(blocks[0].type, 'heading');
  if (blocks[0].type === 'heading') {
    assert.equal(blocks[0].level, 3);
    assert.equal(blocks[0].text, '整套 5 张截图结构');
  }
  assert.equal(blocks[1].type, 'table');
  if (blocks[1].type === 'table') {
    assert.deepEqual(blocks[1].headers, ['顺位', '英文上屏文案', '核心作用']);
    assert.equal(blocks[1].rows.length, 2);
    assert.equal(blocks[1].rows[0][0], '**1**');
  }
  assert.equal(blocks[2].type, 'ul');
  if (blocks[2].type === 'ul') {
    assert.equal(blocks[2].items.length, 2);
  }
});

test('toPreviewImageUrl quantizes widths and rewrites only /generated/* image paths', () => {
  assert.equal(quantizePreviewWidth(96), 120);
  assert.equal(quantizePreviewWidth(220), 240);
  assert.equal(quantizePreviewWidth(800), 960);
  assert.equal(quantizePreviewWidth(3000), 1280);

  assert.equal(
    toPreviewImageUrl('/generated/nb3_chat_apple_123_abc.png', 200),
    '/generated/nb3_chat_apple_123_abc.png?w=240&fm=webp'
  );
  assert.equal(
    toPreviewImageUrl('/generated/nb3_chat_apple_123_abc.png', 0),
    '/generated/nb3_chat_apple_123_abc.png'
  );
  assert.equal(
    toPreviewImageUrl('/generated/omni_preview_123_abc.mp4', 240),
    '/generated/omni_preview_123_abc.mp4'
  );
  assert.equal(
    toPreviewImageUrl('data:image/png;base64,AAAA', 240),
    'data:image/png;base64,AAAA'
  );
});

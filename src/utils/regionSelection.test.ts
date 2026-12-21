import { test } from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import {
  validBox,
  moveBox,
  boxFromPoints,
  elementAt,
  pixelBox,
  boxesDiffer,
  unionBox,
  buildBatchRegionPayload,
} from './regionSelection';
import { prepareMaskedEdit } from './regionEdit';

const box = { x: 10, y: 8, w: 72, h: 6 };
test('reject empty, off-canvas and malformed edits before sending a mask', () => {
  for (const item of [
    null,
    {},
    { ...box, x: -1 },
    { ...box, w: 0 },
    { ...box, h: NaN },
    { ...box, x: 35 },
    { ...box, y: '2' },
  ])
    assert.equal(validBox(item), false);
  assert.throws(() => pixelBox({ ...box, w: -2 }, 1206, 2622));
});
test('draw in either direction, clamp moves, prefer the smallest object under the pointer', () => {
  assert.deepEqual(boxFromPoints({ x: 82, y: 14 }, { x: 10, y: 8 }), box);
  assert.deepEqual(moveBox(box, 100, -20), { ...box, x: 28, y: 0 });
  const title = { id: 'a', label: 'Title', layerKind: 'headline' as const, box };
  const panel = { ...title, id: 'b', box: { x: 0, y: 0, w: 90, h: 90 } };
  assert.equal(elementAt([panel, title], { x: 44, y: 9 }), title);
  assert.equal(elementAt([panel, title], { x: 95, y: 92 }), undefined);
});
test('the mask matches the normalized base and a full-frame replacement leaves every exterior pixel intact', async () => {
  const width = 1206,
    height = 2622;
  const data = Buffer.alloc(width * height * 3);
  for (let i = 0; i < data.length; i++) data[i] = i % 251;
  const source = await sharp(data, { raw: { width, height, channels: 3 } })
    .png()
    .toBuffer();
  const { base, mask, finish } = await prepareMaskedEdit(source, box);
  const { data: bits, info } = await sharp(mask).greyscale().raw().toBuffer({ resolveWithObject: true });
  const meta = await sharp(base).metadata();
  assert.equal(meta.width, 942);
  assert.equal(meta.height, 2048);
  assert.equal(info.width, meta.width);
  assert.equal(info.height, meta.height);
  const rect = pixelBox(box, info.width, info.height);
  for (let i = 0; i < bits.length; i++) {
    const x = i % info.width,
      y = Math.floor(i / info.width);
    const inside =
      x >= rect.left && x < rect.left + rect.width && y >= rect.top && y < rect.top + rect.height;
    if (bits[i] !== (inside ? 255 : 0)) assert.fail('wrong mask pixel ' + i);
  }
  const blue = await sharp({
    create: { width: info.width, height: info.height, channels: 3, background: '#0000ff' },
  })
    .png()
    .toBuffer();
  const edited = await sharp(await finish(blue))
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  assert.equal(edited.info.width, width);
  assert.equal(edited.info.height, height);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const pos = (y * width + x) * 3;
      const inside = x >= 120 && x < 989 && y >= 209 && y < 368;
      for (let c = 0; c < 3; c++) {
        if (edited.data[pos + c] !== (inside ? (c === 2 ? 255 : 0) : data[pos + c]))
          assert.fail('wrong pixel ' + x + ',' + y);
      }
    }
  const square = await sharp(blue).resize(512, 512, { fit: 'fill' }).png().toBuffer();
  await assert.rejects(finish(square), /aspect ratio/);
});

test('batch pending edits combine union regionBox, moveInstruction, and recolor/delete prompts', () => {
  const fromBox = { x: 60, y: 20, w: 20, h: 30 };
  const toBox = { x: 40, y: 35, w: 20, h: 30 };
  assert.equal(boxesDiffer(fromBox, toBox), true);
  assert.equal(boxesDiffer(fromBox, { ...fromBox }), false);
  assert.deepEqual(unionBox(fromBox, toBox), { x: 40, y: 20, w: 40, h: 45 });

  const payload = buildBatchRegionPayload(
    [
      { id: '1', kind: 'move', label: 'Cat character', fromBox, toBox },
      { id: '2', kind: 'color', label: 'Beret', box: { x: 20, y: 15, w: 15, h: 10 }, color: '#D43E16' },
    ],
    'data:image/png;base64,AAA'
  );
  assert.equal(payload.mode, 'selection_edit');
  assert.deepEqual(payload.regionBox, { x: 20, y: 15, w: 60, h: 50 });
  assert.deepEqual(payload.moveInstruction, {
    elementLabel: 'Cat character',
    fromBox,
    toBox,
  });
  assert.match(payload.remakePrompt, /#D43E16/);
  assert.match(payload.remakePrompt, /Move "Cat character"/);
});

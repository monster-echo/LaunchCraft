import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildZipBlob,
  dedupeAndNormalizeZipEntries,
  normalizeZipEntryPath,
} from './zipExporter';

function computeExpectedCrc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc ^= bytes[i];
    for (let k = 0; k < 8; k++) {
      crc = (crc & 1) !== 0 ? 0xedb88320 ^ (crc >>> 1) : crc >>> 1;
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

interface ParsedZipEntry {
  name: string;
  compressionMethod: number;
  flags: number;
  crc32: number;
  compressedSize: number;
  uncompressedSize: number;
  payload: Uint8Array;
}

function parseStoreZip(buf: Uint8Array): ParsedZipEntry[] {
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const decoder = new TextDecoder();

  // Verify EOCD at end of buffer
  const eocdOffset = buf.length - 22;
  assert.ok(eocdOffset >= 0, 'ZIP too short for EOCD');
  assert.equal(view.getUint32(eocdOffset, true), 0x06054b50, 'Missing EOCD signature');
  const totalEntries = view.getUint16(eocdOffset + 10, true);
  const centralSize = view.getUint32(eocdOffset + 12, true);
  const centralOffset = view.getUint32(eocdOffset + 16, true);
  assert.equal(centralOffset + centralSize, eocdOffset, 'Central directory bounds mismatch');

  const entries: ParsedZipEntry[] = [];
  let cdCursor = centralOffset;

  for (let i = 0; i < totalEntries; i++) {
    assert.equal(view.getUint32(cdCursor, true), 0x02014b50, 'Missing Central Directory signature');
    const flags = view.getUint16(cdCursor + 8, true);
    const compressionMethod = view.getUint16(cdCursor + 10, true);
    const crc = view.getUint32(cdCursor + 16, true);
    const compSize = view.getUint32(cdCursor + 20, true);
    const uncompSize = view.getUint32(cdCursor + 24, true);
    const nameLen = view.getUint16(cdCursor + 28, true);
    const extraLen = view.getUint16(cdCursor + 30, true);
    const commentLen = view.getUint16(cdCursor + 32, true);
    const localOffset = view.getUint32(cdCursor + 42, true);

    const cdName = decoder.decode(buf.subarray(cdCursor + 46, cdCursor + 46 + nameLen));
    cdCursor += 46 + nameLen + extraLen + commentLen;

    // Verify corresponding Local File Header
    assert.equal(view.getUint32(localOffset, true), 0x04034b50, 'Missing Local File Header signature');
    assert.equal(view.getUint16(localOffset + 8, true), compressionMethod);
    assert.equal(view.getUint32(localOffset + 14, true), crc);
    assert.equal(view.getUint32(localOffset + 18, true), compSize);
    assert.equal(view.getUint32(localOffset + 22, true), uncompSize);
    const localNameLen = view.getUint16(localOffset + 26, true);
    const localExtraLen = view.getUint16(localOffset + 28, true);
    const localName = decoder.decode(buf.subarray(localOffset + 30, localOffset + 30 + localNameLen));
    assert.equal(localName, cdName);

    const dataStart = localOffset + 30 + localNameLen + localExtraLen;
    const payload = buf.subarray(dataStart, dataStart + compSize);

    entries.push({
      name: cdName,
      compressionMethod,
      flags,
      crc32: crc,
      compressedSize: compSize,
      uncompressedSize: uncompSize,
      payload,
    });
  }

  assert.equal(cdCursor, centralOffset + centralSize);
  return entries;
}

test('normalizeZipEntryPath and dedupeAndNormalizeZipEntries sanitize paths and apply last-wins deduplication', () => {
  assert.equal(normalizeZipEntryPath('/locales\\ja/./slot_01.png'), 'locales/ja/slot_01.png');
  assert.equal(normalizeZipEntryPath('../../etc/passwd'), 'etc/passwd');
  assert.equal(normalizeZipEntryPath('///./..//'), '');

  const deduped = dedupeAndNormalizeZipEntries([
    { name: '/locales/ja/slot_01.png', data: 'old' },
    { name: 'locales\\ja\\slot_01.png', data: 'new' },
    { name: './../', data: 'ignored' },
    { name: 'sizes/ipad_13/slot_01.png', data: new Uint8Array([1, 2, 3]) },
  ]);

  assert.equal(deduped.length, 2);
  assert.equal(deduped[0].name, 'locales/ja/slot_01.png');
  assert.equal(deduped[0].data, 'new');
  assert.equal(deduped[1].name, 'sizes/ipad_13/slot_01.png');
});

test('buildZipBlob produces a valid CRC32 Store-mode ZIP containing locales, fastlane/metadata, and sizes entries', async () => {
  const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0xff]);
  const ipadBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x01, 0x02, 0x03, 0x04]);
  const jaName = 'ネジ外しパズル';

  const blob = await buildZipBlob([
    { name: 'screenshots/01_hero.png', data: pngBytes },
    { name: 'locales/ja/slot_01.png', data: pngBytes },
    { name: '/locales/ja/slot_01.png', data: new Blob([pngBytes]) }, // duplicate path -> last-wins
    { name: 'fastlane/metadata/ja/name.txt', data: jaName },
    { name: 'fastlane/metadata/ar-SA/subtitle.txt', data: 'لغز سريع بدون إعلانات' },
    { name: 'sizes/ipad_13/slot_01.png', data: ipadBytes },
    { name: 'sizes/iphone_6_9/slot_01.png', data: pngBytes },
  ]);

  assert.equal(blob.type, 'application/zip');
  const raw = new Uint8Array(await blob.arrayBuffer());
  const parsed = parseStoreZip(raw);

  assert.equal(parsed.length, 6);
  const byName = new Map(parsed.map((e) => [e.name, e]));

  for (const requiredPath of [
    'screenshots/01_hero.png',
    'locales/ja/slot_01.png',
    'fastlane/metadata/ja/name.txt',
    'fastlane/metadata/ar-SA/subtitle.txt',
    'sizes/ipad_13/slot_01.png',
    'sizes/iphone_6_9/slot_01.png',
  ]) {
    const entry = byName.get(requiredPath);
    assert.ok(entry, `Missing ZIP entry ${requiredPath}`);
    assert.equal(entry.compressionMethod, 0, `${requiredPath} must use Store mode (0)`);
    assert.equal(entry.flags & 0x0800, 0x0800, `${requiredPath} must set UTF-8 flag`);
    assert.equal(entry.compressedSize, entry.uncompressedSize);
    assert.equal(entry.crc32, computeExpectedCrc32(entry.payload));
  }

  assert.equal(new TextDecoder().decode(byName.get('fastlane/metadata/ja/name.txt')!.payload), jaName);
  assert.deepEqual(byName.get('sizes/ipad_13/slot_01.png')!.payload, ipadBytes);
});

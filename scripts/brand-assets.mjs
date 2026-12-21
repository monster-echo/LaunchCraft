// Run with node scripts/brand-assets.mjs after editing the SVG masters.
import { readFile, writeFile } from 'node:fs/promises';
import sharp from 'sharp';

const mark = await readFile('public/mark.svg', 'utf8');
const small = await readFile('public/favicon.svg', 'utf8');
const type = await readFile('docs/brand/wordmark.svg', 'utf8');
const inner = svg => svg.slice(svg.indexOf('</title>') + 8, svg.indexOf('</svg>')).trimEnd();
const svg = (w, h, content) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}">
  <title>LaunchCraft</title>
  ${content}
</svg>\n`;
const raster = (source, size) => {
  const width = Number(source.match(/viewBox="0 0 (\d+)/)[1]);
  const density = 72 * Math.max(4, Math.ceil(2 * size / width));
  return sharp(Buffer.from(source), { density }).resize(size).png();
};

for (const dark of [false, true]) {
  const name = dark ? 'logo-dark' : 'logo';
  const logo = svg(1048, 200, `<g transform="scale(1.5625)">${inner(mark)}
  </g>
  <g transform="translate(230 47)" fill="${dark ? '#FFFFFF' : '#0B1830'}" fill-rule="evenodd">${inner(type)}
  </g>`);
  await writeFile(`public/${name}.svg`, logo);
  await raster(logo, 2096).toFile(`docs/brand/${name}.png`);
}
await raster(mark, 1024).toFile('docs/brand/mark.png');

// A full bleed background lets each platform apply its own corner mask.
for (const [name, size, inset] of [
  ['apple-touch-icon', 180, 14], ['icon-192', 192, 14], ['icon-512', 512, 14], ['icon-maskable', 512, 24],
]) {
  const tile = svg(128, 128, `<rect width="128" height="128" fill="#F4FAFF"/>
  <g transform="translate(${inset} ${inset}) scale(${1 - inset / 64})">${inner(mark)}</g>`);
  await raster(tile, size).toFile(`public/${name}.png`);
}

// ICO directory followed by one PNG payload per resolution.
const sizes = [16, 32, 48];
const directory = Buffer.alloc(6 + sizes.length * 16);
directory.writeUInt16LE(1, 2);
directory.writeUInt16LE(sizes.length, 4);
const chunks = [directory];
let offset = directory.length;
for (const [index, size] of sizes.entries()) {
  const png = await raster(small, size).toBuffer();
  const entry = 6 + index * 16;
  directory[entry] = directory[entry + 1] = size;
  directory.writeUInt16LE(1, entry + 4);
  directory.writeUInt16LE(32, entry + 6);
  directory.writeUInt32LE(png.length, entry + 8);
  directory.writeUInt32LE(offset, entry + 12);
  offset += png.length;
  chunks.push(png);
  if (size !== 48) await writeFile(`public/favicon-${size}x${size}.png`, png);
}
await writeFile('public/favicon.ico', Buffer.concat(chunks));

const trail = svg(1200, 630, `<rect width="1200" height="630" fill="#fff" opacity=".49"/>
  <path d="M-20 470C145 498 205 388 143 402S123 513 230 381" fill="none"
    stroke="#3984EF" stroke-width="3" stroke-dasharray="5 12" stroke-linecap="round"/>`);
const logo = await readFile('public/logo.svg', 'utf8');
await sharp('public/showcase/sky.webp').resize(1200, 630)
  .composite([{ input: Buffer.from(trail) }, { input: await raster(logo, 786).toBuffer(), left: 207, top: 240 }])
  .jpeg({ quality: 93, chromaSubsampling: '4:4:4' }).toFile('public/launchcraft.jpg');

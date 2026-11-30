// Draws the app icons from a dot bitmap, with no image dependencies.
import { writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

// "#" lit, "r" red, "." dim: a check mark whose newest dot is red.
const GRID = ['....r', '...##', '#..#.', '##.#.', '.##..'];
const COLOURS = { '#': [255, 255, 255], r: [215, 25, 33], '.': [44, 44, 46] };

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc = (buffer) => {
  let c = 0xffffffff;
  for (const byte of buffer) c = crcTable[(c ^ byte) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type, data) => {
  const body = Buffer.concat([Buffer.from(type), data]);
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(crc(body), body.length + 4);
  return out;
};

function png(size, scale) {
  const span = size * scale;
  const origin = (size - span) / 2;
  const pitch = span / GRID.length;
  const radius = pitch * 0.4;
  const raw = Buffer.alloc((size * 3 + 1) * size);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const column = Math.floor((x + 0.5 - origin) / pitch);
      const row = Math.floor((y + 0.5 - origin) / pitch);
      const mark = GRID[row]?.[column];
      if (!mark) continue;
      const distance = Math.hypot(
        x + 0.5 - (origin + (column + 0.5) * pitch),
        y + 0.5 - (origin + (row + 0.5) * pitch),
      );
      const cover = Math.max(0, Math.min(1, radius - distance + 0.5));
      COLOURS[mark].forEach((value, i) => {
        raw[y * (size * 3 + 1) + 1 + x * 3 + i] = Math.round(value * cover);
      });
    }
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const out = (name) => new URL(`../public/${name}`, import.meta.url);
writeFileSync(out('icon-192.png'), png(192, 0.76));
writeFileSync(out('icon-512.png'), png(512, 0.76));
// Maskable icons keep the art inside the central safe zone.
writeFileSync(out('icon-maskable-512.png'), png(512, 0.56));
writeFileSync(out('apple-touch-icon.png'), png(180, 0.72));

const dots = GRID.flatMap((line, row) =>
  [...line].map((mark, column) => {
    const [r, g, b] = COLOURS[mark];
    return `<circle cx="${18 + column * 16}" cy="${18 + row * 16}" r="6.4" fill="rgb(${r},${g},${b})"/>`;
  }),
).join('');
writeFileSync(
  out('favicon.svg'),
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" rx="22" fill="#000"/>${dots}</svg>\n`,
);

// Draws the app icons, a stitched pocket holding three dots, with no image dependencies.
import { writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

const BLACK = [0, 0, 0];
const CREAM = [250, 246, 242];
const RED = [215, 25, 33];
const DARK = [72, 72, 74];
const GREY = [152, 152, 157];

// The mark has its own coordinates: this point is its middle and this its width.
const VIEW = { x: 515, y: 326, span: 505 };
const DOTS = [
  { x: 395, y: 255, r: 66, colour: DARK },
  { x: 537, y: 213, r: 66, colour: GREY },
  { x: 678, y: 172, r: 66, colour: RED },
];
const POCKET =
  'M 266 258 Q 264 233 289 239 L 520 293 L 744 235 Q 766 230 765 253 L 764 374 ' +
  'C 762 475 695 545 604 545 L 424 545 C 333 545 266 475 266 374 Z';
// The dark line that separates the dots from the pocket.
const OUTLINE = 28;
const SEAM = 'M 308 282 L 308 372 C 308 447 372 501 446 501 L 586 501 C 660 501 722 447 722 372 L 722 282';
const STITCH = { count: 11, length: 36, width: 13 };

/** Turns "M x y L x y Q ... C ... Z" into a list of points. */
function flatten(path) {
  const tokens = path.match(/[MLQCZ]|-?[\d.]+/g);
  const points = [];
  let index = 0;
  const point = () => [Number(tokens[index++]), Number(tokens[index++])];
  while (index < tokens.length) {
    const command = tokens[index++];
    if (command === 'M' || command === 'L') points.push(point());
    else if (command === 'Z') points.push(points[0]);
    else {
      const controls = [points.at(-1), point(), point()];
      if (command === 'C') controls.push(point());
      for (let step = 1; step <= 24; step += 1) {
        const t = step / 24;
        let level = controls;
        while (level.length > 1) {
          level = level.slice(1).map(([x, y], i) => {
            const [px, py] = level[i];
            return [px + (x - px) * t, py + (y - py) * t];
          });
        }
        points.push(level[0]);
      }
    }
  }
  return points;
}

/** Evenly spaced dashes along a path, with one at each end. */
function dashes(path, { count, length }) {
  const points = flatten(path);
  const reached = [0];
  for (let i = 1; i < points.length; i += 1) {
    const [x, y] = points[i];
    const [px, py] = points[i - 1];
    reached.push(reached[i - 1] + Math.hypot(x - px, y - py));
  }
  const at = (distance) => {
    let i = 1;
    while (i < points.length - 1 && reached[i] < distance) i += 1;
    const t = (distance - reached[i - 1]) / (reached[i] - reached[i - 1] || 1);
    const [x, y] = points[i];
    const [px, py] = points[i - 1];
    return [px + (x - px) * t, py + (y - py) * t];
  };
  const gap = (reached.at(-1) - length) / (count - 1);
  return Array.from({ length: count }, (_, dash) =>
    Array.from({ length: 7 }, (_, step) => at(dash * gap + (length * step) / 6)),
  );
}

// Shapes: a colour, a bounding box and a test for whether a point is inside.
const bounds = (points, pad) => {
  const xs = points.map(([x]) => x);
  const ys = points.map(([, y]) => y);
  return [
    Math.min(...xs) - pad,
    Math.min(...ys) - pad,
    Math.max(...xs) + pad,
    Math.max(...ys) + pad,
  ];
};

const circle = ({ x, y, r, colour }) => ({
  colour,
  box: bounds([[x, y]], r),
  hit: (px, py) => Math.hypot(px - x, py - y) <= r,
});

const area = (points, colour) => ({
  colour,
  box: bounds(points, 0),
  hit(x, y) {
    let inside = false;
    for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
      const [ax, ay] = points[i];
      const [bx, by] = points[j];
      if (ay > y !== by > y && x < ax + ((y - ay) / (by - ay)) * (bx - ax)) inside = !inside;
    }
    return inside;
  },
});

const distanceToSegment = (x, y, [ax, ay], [bx, by]) => {
  const dx = bx - ax;
  const dy = by - ay;
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(x - ax - t * dx, y - ay - t * dy);
};

const line = (points, width, colour) => {
  const segments = points.slice(1).map((end, i) => ({
    start: points[i],
    end,
    box: bounds([points[i], end], width / 2),
  }));
  return {
    colour,
    box: bounds(points, width / 2),
    // The box test skips most segments before the slower distance test.
    hit: (x, y) =>
      segments.some(
        ({ start, end, box: [x0, y0, x1, y1] }) =>
          x >= x0 && x <= x1 && y >= y0 && y <= y1 &&
          distanceToSegment(x, y, start, end) <= width / 2,
      ),
  };
};

const pocket = flatten(POCKET);
const stitches = dashes(SEAM, STITCH);
const SHAPES = [
  ...DOTS.map(circle),
  line(pocket, OUTLINE, BLACK),
  area(pocket, CREAM),
  ...stitches.map((points) => line(points, STITCH.width, BLACK)),
];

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

/** A square black icon with the mark taking `scale` of its width. */
function png(size, scale) {
  const SAMPLES = 4;
  const zoom = (size * scale) / VIEW.span;
  const left = size / 2 - VIEW.x * zoom;
  const top = size / 2 - VIEW.y * zoom;
  const stride = size * 3 + 1;
  const raw = Buffer.alloc(stride * size);
  for (const { colour, box, hit } of SHAPES) {
    const [x0, y0, x1, y1] = box;
    for (let y = Math.floor(y0 * zoom + top); y <= y1 * zoom + top; y += 1) {
      for (let x = Math.floor(x0 * zoom + left); x <= x1 * zoom + left; x += 1) {
        let hits = 0;
        for (let i = 0; i < SAMPLES; i += 1) {
          for (let j = 0; j < SAMPLES; j += 1) {
            const px = (x + (i + 0.5) / SAMPLES - left) / zoom;
            const py = (y + (j + 0.5) / SAMPLES - top) / zoom;
            if (hit(px, py)) hits += 1;
          }
        }
        if (!hits) continue;
        const cover = hits / SAMPLES ** 2;
        colour.forEach((value, channel) => {
          const offset = y * stride + 1 + x * 3 + channel;
          raw[offset] = Math.round(raw[offset] * (1 - cover) + value * cover);
        });
      }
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

function svg(scale) {
  const rgb = (colour) => `rgb(${colour.join(',')})`;
  const zoom = (100 * scale) / VIEW.span;
  const round = (value) => Number(value.toFixed(4));
  const stitchPath = stitches
    .map((points) => `M${points.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L')}`)
    .join('');
  const art = [
    ...DOTS.map(
      ({ x, y, r, colour }) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${rgb(colour)}"/>`,
    ),
    `<path d="${POCKET}" fill="none" stroke="${rgb(BLACK)}" stroke-width="${OUTLINE}" stroke-linejoin="round"/>`,
    `<path d="${POCKET}" fill="${rgb(CREAM)}"/>`,
    `<path d="${stitchPath}" fill="none" stroke="${rgb(BLACK)}" stroke-width="${STITCH.width}" stroke-linecap="round" stroke-linejoin="round"/>`,
  ].join('');
  const move = `translate(${round(50 - VIEW.x * zoom)} ${round(50 - VIEW.y * zoom)}) scale(${round(zoom)})`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" rx="22" fill="#000"/><g transform="${move}">${art}</g></svg>\n`;
}

const out = (name) => new URL(`../public/${name}`, import.meta.url);
writeFileSync(out('icon-192.png'), png(192, 0.76));
writeFileSync(out('icon-512.png'), png(512, 0.76));
// Maskable icons keep the art inside the central safe zone.
writeFileSync(out('icon-maskable-512.png'), png(512, 0.64));
writeFileSync(out('apple-touch-icon.png'), png(180, 0.74));
writeFileSync(out('favicon.svg'), svg(0.8));

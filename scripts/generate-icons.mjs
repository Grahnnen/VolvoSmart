/**
 * Generates the placeholder PWA icons (PNG) without any image dependencies.
 * Run with: npm run icons
 *
 * Design: charcoal tile, brushed-silver ring, small warm "heater" dot.
 * Deliberately NOT the Volvo iron mark – this is a placeholder brand mark.
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const outDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'icons');
mkdirSync(outDir, { recursive: true });

const crcTable = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (buf) => {
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type, data) => {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
};
const encodePng = (size, rgba) => {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    rgba.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
};

const mix = (a, b, t) => a + (b - a) * t;

/** scale: size of the mark relative to the tile (smaller for maskable safe zone) */
function render(size, scale) {
  const px = Buffer.alloc(size * size * 4);
  const SS = 4; // supersampling
  const ringR = 0.30 * scale, ringW = 0.035 * scale, dotR = 0.055 * scale;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let r = 0, g = 0, b = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const u = (x + (sx + 0.5) / SS) / size, v = (y + (sy + 0.5) / SS) / size;
          // background: charcoal with soft top light
          const d0 = Math.hypot(u - 0.5, v - 0.25);
          let cr = mix(34, 14, Math.min(1, d0 * 1.4));
          let cg = mix(36, 15, Math.min(1, d0 * 1.4));
          let cb = mix(40, 17, Math.min(1, d0 * 1.4));
          const dx = u - 0.5, dy = v - 0.5, d = Math.hypot(dx, dy);
          if (Math.abs(d - ringR) < ringW / 2) {
            // brushed silver: lighter at top-left
            const t = 0.5 + 0.5 * (-dy / d) * 0.8 + 0.1 * (-dx / d);
            cr = mix(110, 226, t); cg = mix(114, 229, t); cb = mix(120, 234, t);
          } else if (d < dotR) {
            cr = 214; cg = 140; cb = 84; // warm copper accent
          }
          r += cr; g += cg; b += cb;
        }
      }
      const i = (y * size + x) * 4, n = SS * SS;
      px[i] = r / n; px[i + 1] = g / n; px[i + 2] = b / n; px[i + 3] = 255;
    }
  }
  return encodePng(size, px);
}

const targets = [
  ['icon-192.png', 192, 1],
  ['icon-512.png', 512, 1],
  ['icon-maskable-512.png', 512, 0.78],
  ['apple-touch-icon.png', 180, 1],
];
for (const [name, size, scale] of targets) {
  writeFileSync(join(outDir, name), render(size, scale));
  console.log('wrote', name);
}

writeFileSync(
  join(outDir, 'favicon.svg'),
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e2e5ea"/><stop offset="1" stop-color="#6e7278"/></linearGradient></defs>
  <rect width="64" height="64" rx="14" fill="#16171a"/>
  <circle cx="32" cy="32" r="19" fill="none" stroke="url(#s)" stroke-width="3"/>
  <circle cx="32" cy="32" r="3.6" fill="#d68c54"/>
</svg>
`,
);
console.log('wrote favicon.svg');

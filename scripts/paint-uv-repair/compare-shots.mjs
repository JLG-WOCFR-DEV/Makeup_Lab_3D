// skin-uv1-repair-v1 : écart entre les gros plans du même journal rendu sur le mapping historique (v0.21) et sur le
// mapping corrigé (v0.24), par vue et par moteur, et boîte englobante des pixels changés (où le correctif agit).
// Usage : node scripts/paint-uv-repair/compare-shots.mjs output/lot6-uv1/drive
import { readdirSync, writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { readPNG } from '../makeup-edges.mjs';
const dir = process.argv[2] ?? 'output/lot6-uv1/drive',
  report = {};
for (const file of readdirSync(dir).filter(
  f => f.endsWith('-v0.21-eyes.png') || f.endsWith('-v0.21-mouth-front.png') || f.endsWith('-v0.21-front.png'),
)) {
  const a = readPNG(`${dir}/${file}`),
    b = readPNG(`${dir}/${file.replace('-v0.21-', '-v0.24-')}`);
  let changed = 0,
    strong = 0,
    max = 0,
    box = [Infinity, Infinity, -1, -1];
  for (let y = 0; y < a.height; y++)
    for (let x = 0; x < a.width; x++) {
      const i = (y * a.width + x) * 4,
        d = Math.max(...[0, 1, 2].map(k => Math.abs(a.data[i + k] - b.data[i + k])));
      if (!d) continue;
      changed++;
      if (d >= 8) strong++;
      max = Math.max(max, d);
      box = [Math.min(box[0], x), Math.min(box[1], y), Math.max(box[2], x), Math.max(box[3], y)];
    }
  report[file.replace('-v0.21', '')] = {
    changed,
    share: +(changed / (a.width * a.height)).toFixed(5),
    atLeast8: strong,
    max,
    box,
  };
  // Planche avant / après / écart ×8 sur la zone changée, élargie de 24 px.
  if (box[2] >= 0) {
    const x0 = Math.max(0, box[0] - 24),
      y0 = Math.max(0, box[1] - 24),
      w = Math.min(a.width, box[2] + 25) - x0,
      h = Math.min(a.height, box[3] + 25) - y0;
    const sheet = new Uint8Array(w * h * 3 * 3);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const i = ((y + y0) * a.width + x + x0) * 4;
        for (let k = 0; k < 3; k++) {
          sheet[(y * w + x) * 3 + k] = a.data[i + k];
          sheet[((y + h) * w + x) * 3 + k] = b.data[i + k];
          sheet[((y + 2 * h) * w + x) * 3 + k] = Math.min(255, Math.abs(a.data[i + k] - b.data[i + k]) * 8);
        }
      }
    writeFileSync(`${dir}/${file.replace('-v0.21-', '-avant-apres-').replace('.png', '.png')}`, png(w, h * 3, sheet));
  }
}
writeFileSync(`${dir}/shots-diff.json`, JSON.stringify(report, null, 1));
console.log(JSON.stringify(report, null, 1));

function png(width, height, rgb) {
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = buf => {
    let c = 0xffffffff;
    for (const byte of buf) c = crcTable[(c ^ byte) & 255] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (name, data) => {
    const head = Buffer.alloc(8);
    head.writeUInt32BE(data.length, 0);
    head.write(name, 4, 'ascii');
    const tail = Buffer.alloc(4);
    tail.writeUInt32BE(crc(Buffer.concat([Buffer.from(name, 'ascii'), data])), 0);
    return Buffer.concat([head, data, tail]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const raw = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (width * 3 + 1)] = 0;
    Buffer.from(rgb.buffer, y * width * 3, width * 3).copy(raw, y * (width * 3 + 1) + 1);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

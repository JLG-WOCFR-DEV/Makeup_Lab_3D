import { readFileSync, writeFileSync } from 'node:fs';
import { crc32, deflateSync } from 'node:zlib';
import { it } from 'vitest';
import { parseCanonicalOBJ, regionClassifier } from '../packages/face-canonical/src/model';
import { FACE_IDS, decodePNG, loadFace, triangles } from './anatomy-metrics';
function png(width: number, height: number, rgb: Uint8Array) {
  const raw = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (width * 3 + 1)] = 0;
    Buffer.from(rgb.buffer, y * width * 3, width * 3).copy(raw, y * (width * 3 + 1) + 1);
  }
  const chunk = (type: string, data: Buffer) => {
    const b = Buffer.alloc(12 + data.length);
    b.writeUInt32BE(data.length, 0);
    b.write(type, 4, 'ascii');
    data.copy(b, 8);
    b.writeUInt32BE(crc32(Buffer.concat([Buffer.from(type, 'ascii'), data])), 8 + data.length);
    return b;
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}
// Diagnostic visuel facultatif : fournir PROBE_OUT pour générer la planche locale.
const output = process.env.PROBE_OUT;
it.runIf(output)('planche de contrôle des contours de lèvres', async () => {
  const face = parseCanonicalOBJ(
    readFileSync('apps/web-studio/public/assets/canonical/canonical_face_model.obj', 'utf8'),
  );
  const classify = regionClassifier(face, 'p1-regions-v2');
  const W = 360,
    H = 200,
    sheet = new Uint8Array(W * 2 * H * FACE_IDS.length * 3);
  for (const [row, id] of FACE_IDS.entries()) {
    const loaded = await loadFace(id, face),
      image = await decodePNG(loaded.basecolor),
      list = triangles(loaded, classify).triangles;
    const uv0 = loaded.skin.geometry.getAttribute('uv');
    const lips = list.filter(t => t.region === 'upperLip' || t.region === 'lowerLip');
    let u0 = 1,
      u1 = 0,
      v0 = 1,
      v1 = 0;
    for (const t of lips)
      for (const i of t.ids) {
        u0 = Math.min(u0, uv0.getX(i));
        u1 = Math.max(u1, uv0.getX(i));
        v0 = Math.min(v0, uv0.getY(i));
        v1 = Math.max(v1, uv0.getY(i));
      }
    const cu = (u0 + u1) / 2,
      cv = (v0 + v1) / 2,
      span = Math.max(u1 - u0, ((v1 - v0) * W) / H) * 1.5;
    const mark = new Uint8Array(W * H);
    for (const t of lips) {
      const p = t.ids.map(i => [((uv0.getX(i) - cu) / span) * W + W / 2, ((uv0.getY(i) - cv) / span) * W + H / 2]);
      const [a, b, c] = p as [number[], number[], number[]],
        den = (b[1]! - c[1]!) * (a[0]! - c[0]!) + (c[0]! - b[0]!) * (a[1]! - c[1]!);
      if (!den) continue;
      for (let y = Math.floor(Math.min(a[1]!, b[1]!, c[1]!)); y <= Math.ceil(Math.max(a[1]!, b[1]!, c[1]!)); y++)
        for (let x = Math.floor(Math.min(a[0]!, b[0]!, c[0]!)); x <= Math.ceil(Math.max(a[0]!, b[0]!, c[0]!)); x++) {
          const w0 = ((b[1]! - c[1]!) * (x - c[0]!) + (c[0]! - b[0]!) * (y - c[1]!)) / den,
            w1 = ((c[1]! - a[1]!) * (x - c[0]!) + (a[0]! - c[0]!) * (y - c[1]!)) / den;
          if (w0 >= 0 && w1 >= 0 && w0 + w1 <= 1 && x >= 0 && y >= 0 && x < W && y < H) mark[y * W + x] = 1;
        }
    }
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const u = cu + ((x - W / 2) / W) * span,
          v = cv + ((y - H / 2) / W) * span;
        const px = Math.min(image.width - 1, Math.max(0, Math.floor(u * image.width))),
          py = Math.min(image.height - 1, Math.max(0, Math.floor(v * image.height))),
          k = (py * image.width + px) * 4;
        const edge =
          mark[y * W + x] &&
          (!mark[y * W + x - 1] || !mark[y * W + x + 1] || !mark[(y - 1) * W + x] || !mark[(y + 1) * W + x]);
        for (const [col, overlay] of [
          [0, false],
          [1, true],
        ] as const) {
          const o = ((row * H + y) * W * 2 + col * W + x) * 3;
          const rgb = [image.pixels[k]!, image.pixels[k + 1]!, image.pixels[k + 2]!];
          const out = overlay && edge ? [0, 255, 0] : rgb;
          sheet.set(out, o);
        }
      }
    loaded.surface.dispose();
  }
  writeFileSync(output!, png(W * 2, H * FACE_IDS.length, sheet));
});

import { describe, expect, it } from 'vitest';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { deflateSync } from 'node:zlib';
// @ts-expect-error module de script en JavaScript, sans déclaration de types
import { edgeSharpness, readPNG } from '../scripts/makeup-edges.mjs';

/** PNG RGB 8 bits minimal (filtre 0), pour fabriquer des captures synthétiques. */
function writePNG(
  file: string,
  width: number,
  height: number,
  pixel: (x: number, y: number) => [number, number, number],
) {
  const raw = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) raw.set(pixel(x, y), y * (width * 3 + 1) + 1 + x * 3);
  const chunk = (name: string, data: Buffer) => {
    const out = Buffer.alloc(12 + data.length);
    out.writeUInt32BE(data.length, 0);
    out.write(name, 4, 'ascii');
    data.copy(out, 8);
    return out;
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 2;
  writeFileSync(
    file,
    Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      chunk('IHDR', header),
      chunk('IDAT', deflateSync(raw)),
      chunk('IEND', Buffer.alloc(0)),
    ]),
  );
}
const dir = mkdtempSync(join(tmpdir(), 'edges-'));
const skin: [number, number, number] = [196, 150, 128],
  shadow: [number, number, number] = [120, 70, 60];
const mix = (t: number): [number, number, number] =>
  skin.map((c, i) => Math.round(c + (shadow[i]! - c) * t)) as [number, number, number];
const disk = (ramp: number) => (x: number, y: number) => {
  const d = Math.hypot(x - 80, y - 60) - 30;
  return mix(Math.max(0, Math.min(1, ramp ? 0.5 - d / ramp : d < 0 ? 1 : 0)));
};

describe('netteté des bords (makeup-edges-v1)', () => {
  writePNG(join(dir, 'nu.png'), 160, 120, () => skin);
  writePNG(join(dir, 'dur.png'), 160, 120, disk(0));
  writePNG(join(dir, 'fondu.png'), 160, 120, disk(24));
  it('relit exactement un PNG écrit', () => {
    const image = readPNG(join(dir, 'dur.png'));
    expect([image.width, image.height]).toEqual([160, 120]);
    expect(Array.from(image.data.slice((60 * 160 + 80) * 4, (60 * 160 + 80) * 4 + 4))).toEqual([...shadow, 255]);
  });
  it('un fard au bord net est signalé, le même fard fondu ne l’est pas', () => {
    const hard = edgeSharpness(join(dir, 'nu.png'), join(dir, 'dur.png')),
      soft = edgeSharpness(join(dir, 'nu.png'), join(dir, 'fondu.png'));
    expect(hard.hard).toBeGreaterThan(0.5);
    expect(soft.hard).toBeLessThan(0.08);
    expect(soft.widthPx).toBeGreaterThan(hard.widthPx * 3);
    expect(Math.abs(hard.amplitude - soft.amplitude)).toBeLessThan(2);
  });
  it('sans maquillage perceptible, aucune transition n’est jugée', () => {
    const none = edgeSharpness(join(dir, 'nu.png'), join(dir, 'nu.png'));
    expect(none.band).toBe(0);
    expect(none.widthPx).toBeNull();
  });
});

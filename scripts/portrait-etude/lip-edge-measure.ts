// Mesure du bord du rouge à lèvres sur la référence CPU, en opacité vue α = 1 − exp(−2,3 q) de la composition (aucun rendu, aucune écriture hors stdout).
// npx vitest run --config scripts/portrait-etude/lip-edge.config.ts   (variables LIP, LIPS, LIP_PRESSURE)
import { readFileSync } from 'node:fs';
import { it } from 'vitest';
import { buildMask, parseCanonicalOBJ, regionGrid, REGION_IDS } from '../../packages/face-canonical/src/model';
import { PaintAtlas } from '../../packages/paint-engine/src/atlas';
import { studyLook } from './study-look';

const OBJ = readFileSync('apps/web-studio/public/assets/canonical/canonical_face_model.obj', 'utf8');
const face = parseCanonicalOBJ(OBJ);
const CONTOURS = {
  upperLip: { outer: [61, 185, 40, 39, 37, 0, 267, 269, 270, 409, 291], inner: [78, 191, 80, 81, 82, 13, 312, 311, 310, 415, 308] },
  lowerLip: { outer: [61, 146, 91, 181, 84, 17, 314, 405, 321, 375, 291], inner: [78, 95, 88, 178, 87, 14, 317, 402, 318, 324, 308] },
} as const;
const uv = (i: number) => ({ u: face.uv[i * 2]!, v: face.uv[i * 2 + 1]! });
const pos = (i: number) => [face.positions[i * 3]!, face.positions[i * 3 + 1]!, face.positions[i * 3 + 2]!];
const median = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); return s[Math.floor(s.length / 2)]!; };

it('bord du rouge à lèvres', async () => {
  const look = await studyLook(process.env.LIP ?? 'lipstick-carmin', process.env.LIPS ?? 'crisp', Number(process.env.LIP_PRESSURE ?? 1), OBJ, process.env.BANDS ? JSON.parse(process.env.BANDS.replace(/(^|[^0-9])\./g, '$10.')) : undefined);
  const version = (look as unknown as { atlas: { regionMaskVersion: string } }).atlas.regionMaskVersion as Parameters<typeof buildMask>[2], size = 1024;
  const atlas = new PaintAtlas(size, buildMask(face, size, version), (region, resolution) => regionGrid(face, version, region, resolution));
  atlas.replay(look);
  // Échelle : commissure à commissure en 3D (canonique en cm) sur la même distance en UV.
  const mmPerUV = Math.hypot(...pos(61).map((x, k) => x - pos(291)[k]!)) * 10 / Math.hypot(uv(61).u - uv(291).u, uv(61).v - uv(291).v);
  const lipId = process.env.LIP ?? 'lipstick-carmin';
  for (const [region, { outer, inner }] of Object.entries(CONTOURS)) {
    const layer = look.layers.find(l => l.region === region && l.productId === lipId)!;
    const field = atlas.fields.get(layer.id)!, grid = atlas.gridOf(layer.id), code = REGION_IDS.indexOf(region as typeof REGION_IDS[number]) + 1;
    const at = (u: number, v: number) => {
      const x = Math.floor(u * grid.resolution) - grid.x0, y = Math.floor((1 - v) * grid.resolution) - grid.y0;
      if (x < 0 || y < 0 || x >= grid.width || y >= grid.height) return { q: 0, inside: false };
      return { q: 1 - Math.exp(-2.3 * field[y * grid.width + x]!), inside: grid.mask[y * grid.width + x] === code };
    };
    const refs: number[] = [], worst: number[] = [], thick: number[] = [], flat: number[] = [], widths: number[] = [], cuts: number[] = [], reach: number[] = [], gaps: number[] = [];
    // Profils le long des segments intérieur → extérieur, prolongés au-delà du contour ; commissures exclues.
    for (let s = 1; s < outer.length - 1; s++) for (const t0 of [0, .5]) {
      const a = s + t0 >= outer.length - 1 ? null : t0;
      if (a === null) continue;
      const lerp = (ids: readonly number[]) => { const p = uv(ids[s]!), q = uv(ids[Math.min(s + 1, ids.length - 1)]!); return { u: p.u + (q.u - p.u) * a, v: p.v + (q.v - p.v) * a }; };
      const o = lerp(outer), i = lerp(inner), w = Math.hypot(o.u - i.u, o.v - i.v);
      const profile: { t: number; q: number; inside: boolean }[] = [];
      for (let t = 0; t <= 1.4; t += .005) profile.push({ t, ...at(i.u + (o.u - i.u) * t, i.v + (o.v - i.v) * t) });
      const peak = profile.find(p => p.t >= .8)!.q; if (peak <= 0) continue;
      const down = profile.filter(p => p.t >= .8);
      const cross = (level: number) => down.find(p => p.q <= level * peak)?.t ?? 1.4;
      const edge = down.find(p => !p.inside)?.t ?? 1.4, before = [...down].reverse().find(p => p.t < edge);
      const body = profile.filter(p => p.t >= .15 && p.t <= .8).map(p => p.q); thick.push(w * mmPerUV); flat.push(Math.min(...body) / Math.max(...body));
      widths.push((cross(.1) - cross(.9)) * w * mmPerUV); reach.push(cross(.5));
      cuts.push(before ? before.q / peak : 0); worst.push(s + a); refs.push(peak); gaps.push((edge - cross(.5)) * w * mmPerUV);
    }
    console.log(JSON.stringify({ region, layout: process.env.LIPS ?? 'crisp', thicknessMm: +median(thick).toFixed(1), plateauMinOverMax: +median(flat).toFixed(2), product: lipId, profiles: widths.length,
      edge10to90mm: +median(widths).toFixed(2), edge10to90mmP90: +[...widths].sort((x, y) => x - y)[Math.floor(widths.length * .9)]!.toFixed(2),
      halfReach: +median(reach).toFixed(3), halfToMaskMm: +median(gaps).toFixed(2), cutAtMask: +median(cuts).toFixed(3), cutAtMaskMax: +Math.max(...cuts).toFixed(3), worstAt: worst[cuts.indexOf(Math.max(...cuts))], alphaAt08: +median(refs).toFixed(2) }));
  }
}, 120_000);

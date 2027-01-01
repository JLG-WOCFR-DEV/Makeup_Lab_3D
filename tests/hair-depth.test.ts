import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import '../apps/web-studio/src/hair-scalp-radii';
import { HAIR_DEPTH, computeHairDepth, depthRays, type DepthStrands } from '../apps/web-studio/src/hair-depth-map';
import { HairStrands, type StrandSet } from '../apps/web-studio/src/hair-strands';
import { createHairMaterial } from '../apps/web-studio/src/hair-shading';
import { HEAD_CENTRE } from '../apps/web-studio/src/hair-scalp-geometry';
import { sameBits } from './same-bits';

/** Rideau de mèches droites : `deep` nappes espacées de 1 mm, `wide` mèches par nappe, puis une mèche seule au loin. */
function curtain(deep = 20, wide = 120): StrandSet {
  const points: number[] = [],
    starts = [0],
    strand = (x: number, z: number) => {
      for (let i = 0; i < 12; i++) points.push(x, 1.6 - i * 0.01, z);
      starts.push(starts.at(-1)! + 12);
    };
  for (let d = 0; d < deep; d++) for (let w = 0; w < wide; w++) strand(w * 0.0005, -d * 0.001);
  strand(0.03, 0.08);
  return { count: starts.length - 1, starts: Uint32Array.from(starts), points: Float32Array.from(points), width: 5e-4 };
}
/** Lumière gardée au milieu d'une mèche. */
const kept = (depth: Uint8Array, strand: number) => depth[(strand * 12 + 6) * 2]!,
  extra = (depth: Uint8Array, strand: number) => depth[(strand * 12 + 6) * 2 + 1]!;

describe('hair-depth-v1', () => {
  it('garde ses constantes : en changer une demande un nouveau modèle', () => {
    expect(HAIR_DEPTH).toEqual({
      model: 'hair-depth-v1',
      cell: 0.002,
      reach: 0.016,
      rays: 48,
      extinction: 0.8,
      open: 0.35,
      floor: 0.12,
      cells: 12_000_000,
    });
  });
  it('couvre toute la sphère sans côté préféré', () => {
    const rays = depthRays();
    expect(rays).toHaveLength(HAIR_DEPTH.rays);
    for (const c of [0, 1, 2]) expect(Math.abs(rays.reduce((sum, ray) => sum + ray[c]!, 0))).toBeLessThan(0.5);
    for (const ray of rays) expect(Math.hypot(...ray)).toBeCloseTo(1, 10);
  });
  it('assombrit le cœur de la masse, jamais sa surface ni une mèche seule', () => {
    const depth = computeHairDepth(curtain()),
      front = kept(depth, 60),
      middle = kept(depth, 10 * 120 + 60),
      back = kept(depth, 19 * 120 + 60),
      alone = 20 * 120;
    expect(front).toBeGreaterThan(240);
    expect(back).toBeGreaterThan(240);
    expect(middle).toBeLessThan(front * 0.4);
    expect(middle).toBeGreaterThanOrEqual(Math.floor(HAIR_DEPTH.floor * 255));
    expect(kept(depth, alone)).toBe(255);
    expect(extra(depth, alone)).toBeGreaterThan(200);
    expect(extra(depth, 10 * 120 + 60)).toBe(0);
  });
  it('donne les mêmes octets à chaque calcul, et éclaircit une masse dont on retire des mèches', () => {
    const set: DepthStrands = curtain(),
      whole = computeHairDepth(set);
    sameBits(computeHairDepth(set), whole);
    const some = Uint8Array.from({ length: set.count }, (_, s) => (s % 4 ? 0 : 1));
    expect(kept(computeHairDepth({ ...set, kept: some }), 10 * 120 + 60)).toBeGreaterThan(kept(whole, 10 * 120 + 60));
  });
  it('ne rend jamais plus de lumière aux mèches dégagées que les creux n’en perdent', () => {
    for (const set of [curtain(), curtain(3, 20), curtain(1, 12)]) {
      const depth = computeHairDepth(set);
      let taken = 0,
        given = 0;
      for (let i = 0; i < depth.length; i += 2) {
        taken += 255 - depth[i]!;
        given += depth[i + 1]!;
      }
      // Un demi-pas d'arrondi par point.
      expect(given).toBeLessThanOrEqual(taken + depth.length / 2);
    }
  });
  it('accepte une coupe vide', () => {
    expect(
      computeHairDepth({ count: 0, starts: new Uint32Array(1), points: new Float32Array(0), width: 1 }),
    ).toHaveLength(0);
  });
  it('se pose sur les deux bords du ruban, et rend exactement l’état de départ une fois éteinte', async () => {
    const source = curtain(6, 40),
      blank = new THREE.Texture(),
      { points } = source;
    for (let i = 0; i < points.length; i += 3) {
      points[i + 1] = points[i + 1]! + HEAD_CENTRE.y - 1.5;
      points[i + 2] = points[i + 2]! + 0.16;
    }
    const strands = new HairStrands(source, createHairMaterial(blank, blank, true, true, true, true)),
      bytes = () => strands.mesh.geometry.getAttribute('hairDepth').array as Uint8Array,
      open = bytes().slice();
    expect([...open.subarray(0, 4)]).toEqual([255, 0, 0, 0]);
    const depth = await strands.measureDepth();
    expect(strands.setDepth(depth)).toBe(true);
    for (let i = 0; i < depth.length / 2; i += 37) {
      expect([...bytes().subarray(i * 8, i * 8 + 2)]).toEqual([depth[i * 2], depth[i * 2 + 1]]);
      expect([...bytes().subarray(i * 8 + 4, i * 8 + 6)]).toEqual([depth[i * 2], depth[i * 2 + 1]]);
    }
    // Une mesure d'un autre découpage est refusée, sans rien changer.
    const before = bytes().slice();
    expect(strands.setDepth(depth.subarray(2))).toBe(false);
    sameBits(bytes(), before);
    // Salon : la profondeur reste affichée le temps de la nouvelle mesure.
    strands.adopt(source);
    sameBits(bytes(), before);
    strands.setDepth(null);
    sameBits(bytes(), open);
    strands.dispose();
  });
});

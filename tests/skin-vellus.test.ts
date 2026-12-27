import { readFileSync } from 'node:fs';
import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { SKIN_VELLUS, rootVellus, sowVellus, vellusAt, vellusDepth } from '../apps/web-studio/src/skin-vellus';
import { parseCanonicalOBJ, regionAt } from '../packages/face-canonical/src/model';

const face = parseCanonicalOBJ(
  readFileSync(new URL('../apps/web-studio/public/assets/canonical/canonical_face_model.obj', import.meta.url), 'utf8'),
);
/** Peau plate de 16 × 20 cm (unité : cm), UV canonique direct ; `valid` à zéro rend une bande non peignable. */
function flatSkin(steps = 40) {
  const geometry = new THREE.PlaneGeometry(16, 20, steps, steps),
    uv = geometry.getAttribute('uv'),
    lid = new Float32Array(uv.count * 4);
  for (let i = 0; i < uv.count; i++) lid.set([uv.getX(i), 1 - uv.getY(i), uv.getX(i) > 0.9 ? 0 : 1, 0], i * 4);
  geometry.setAttribute('lidUV', new THREE.BufferAttribute(lid, 4));
  return geometry;
}
const arrays = (count: number) => ({
  root: new Float32Array(count * 4),
  normal: new Float32Array(count * 4),
  tangent: new Float32Array(count * 4),
});

describe('skin-vellus-v1', () => {
  it('pousse sur la lèvre supérieure, les tempes et les joues, jamais sur le nez, les lèvres ni les yeux', () => {
    const moustache = vellusAt(0.42, 0.37),
      cheek = vellusAt(0.27, 0.4),
      temple = vellusAt(0.04, 0.55);
    expect(moustache.density).toBeGreaterThan(cheek.density * 2);
    expect(temple.length[1]).toBeGreaterThan(moustache.length[1]);
    expect(cheek.density).toBeGreaterThan(10);
    for (const [u, v] of [
      [0.5, 0.47],
      [0.5, 0.31],
      [0.31, 0.62],
    ] as const)
      expect(vellusAt(u, v).density).toBeLessThan(2);
    for (const [u, v] of [
      [0.4, 0.37],
      [0.1, 0.3],
      [0.3, 0.85],
    ] as const)
      expect(vellusAt(1 - u, v).density).toBeCloseTo(vellusAt(u, v).density, 9);
  });
  it('sème les mêmes poils à chaque fois, dans les seules zones de peau', () => {
    const geometry = flatSkin(),
      a = sowVellus(geometry, face, 100),
      b = sowVellus(geometry, face, 100);
    expect(a.count).toBeGreaterThan(2000);
    expect(a.count).toBeLessThanOrEqual(SKIN_VELLUS.most);
    expect([...a.seed]).toEqual([...b.seed]);
    expect(sowVellus(geometry, face, 100, 500).count).toBe(500);
    const lid = geometry.getAttribute('lidUV');
    for (let i = 0; i < a.count; i += 7) {
      let u = 0,
        v = 0;
      for (let k = 0; k < 3; k++) {
        const id = a.corners[i * 3 + k]!,
          w = a.weights[i * 3 + k]!;
        expect(lid.getZ(id)).toBe(1);
        u += lid.getX(id) * w;
        v += (1 - lid.getY(id)) * w;
      }
      expect(['faceSkin', 'rightCheek', 'leftCheek']).toContain(regionAt(face, { u, v }, 'p1-regions-v9'));
    }
  });
  it('la moustache descend et part vers les commissures ; tangente dans la peau', () => {
    const geometry = flatSkin(),
      roots = sowVellus(geometry, face, 100),
      into = arrays(roots.count);
    rootVellus(roots, geometry, into);
    let out = 0,
      down = 0,
      seen = 0;
    for (let i = 0; i < roots.count; i++) {
      const [x, y] = [into.root[i * 4]! / 16, into.root[i * 4 + 1]! / 20 + 0.5],
        [tx, ty, tz] = [0, 1, 2].map(k => into.tangent[i * 4 + k]!) as [number, number, number];
      expect(Math.hypot(tx, ty, tz)).toBeCloseTo(1, 5);
      expect(Math.abs(tz)).toBeLessThan(1e-6);
      if (Math.abs(x) < 0.04 || Math.abs(x) > 0.11 || y < 0.34 || y > 0.39) continue;
      seen++;
      out += Math.sign(tx) === Math.sign(x) ? 1 : 0;
      down += ty < 0 ? 1 : 0;
    }
    expect(seen).toBeGreaterThan(50);
    expect(down / seen).toBeGreaterThan(0.95);
    expect(out / seen).toBeGreaterThan(0.75);
  });
  it('les racines suivent une peau déformée', () => {
    const geometry = flatSkin(),
      roots = sowVellus(geometry, face, 100, 300),
      before = arrays(300),
      after = arrays(300);
    rootVellus(roots, geometry, before);
    geometry.translate(1, 2, 3);
    rootVellus(roots, geometry, after);
    for (let i = 0; i < 300; i++)
      for (let k = 0; k < 3; k++)
        expect(after.root[i * 4 + k]! - before.root[i * 4 + k]!).toBeCloseTo([1, 2, 3][k]!, 4);
  });
  it('duvet plus foncé sur peau foncée, inchangé sur peau claire', () => {
    expect(vellusDepth(0.25)).toBe(1);
    expect(vellusDepth(null)).toBe(1);
    expect(vellusDepth(0.02)).toBeCloseTo(SKIN_VELLUS.deep.gain, 9);
    expect(vellusDepth(0.05)).toBeGreaterThan(vellusDepth(0.08));
  });
});

import { describe, expect, it } from 'vitest';
import { creativeEntry } from '../packages/domain/src/creative-catalog';
import {
  GLITTER_BRDF_V3,
  MAKEUP_FX_RENDER,
  cellHash,
  glitterIridescence,
  glitterResponse,
  glitterResponseV3,
} from '../packages/paint-engine/src/makeup-fx';

type Vec = readonly [number, number, number];
const normalize = (v: Vec): [number, number, number] => {
  const length = Math.hypot(...v);
  return [v[0] / length, v[1] / length, v[2] / length];
};
// Studio synthétique en repère tangent de la joue (+z vers la caméra de face) : trois boîtes à lumière de 25° de
// demi-angle (clé haute à gauche, remplissage à droite, contre-jour au-dessus), murs gris sombres partout ailleurs.
const SOFTBOXES = [normalize([-0.5, 0.45, 0.75]), normalize([0.6, 0.1, 0.8]), normalize([0, 0.95, 0.3])];
const studio = (direction: Vec) =>
  SOFTBOXES.some(box => box[0] * direction[0] + box[1] * direction[1] + box[2] * direction[2] > Math.cos(0.44))
    ? 6
    : 0.12;

const glitter = creativeEntry('paillettes-galaxie')!.product.fx!.glitter!;
const view = (degrees: number) => {
  const angle = (degrees * Math.PI) / 180;
  return [Math.sin(angle), 0, Math.cos(angle)] as const;
};
const light = normalize([0.35, 0.45, 1]);
/** Paillettes allumées vues au germe de chaque cellule (160 000 cellules, environ 30 cm² de peau). */
function litFlakes(degrees: number, model: 'v2' | 'v3') {
  const { density, sizeMm } = glitter;
  const cells = MAKEUP_FX_RENDER.glitter.faceMm / sizeMm;
  const peak = (MAKEUP_FX_RENDER.glitter.gain / (Math.PI * MAKEUP_FX_RENDER.glitter.alpha ** 2)) * light[2];
  const v = view(degrees),
    set = new Set<string>();
  for (let y = 1000; y < 1400; y++)
    for (let x = 1000; x < 1400; x++) {
      const u = (x + cellHash(x, y, 22)) / cells,
        w = (y + cellHash(x, y, 23)) / cells;
      if (model === 'v2') {
        // Même critère que le test du lot 30 : au moins 20 % du pic du lobe.
        if (glitterResponse(u, w, density, sizeMm, light, v) > peak * 0.2) set.add(`${x}:${y}`);
      } else {
        const response = glitterResponseV3(u, w, density, sizeMm, light, v, studio);
        // Reflet d'une boîte à lumière (≥ 2 × la radiance des murs × réflectance) ou du lobe de la clé.
        if (response.environment > 1 || response.key > peak * 0.2) set.add(`${x}:${y}`);
      }
    }
  return set;
}
const changed = (a: Set<string>, b: Set<string>) => {
  const union = new Set([...a, ...b]);
  return [...union].filter(key => a.has(key) !== b.has(key)).length / union.size;
};

describe('glitter-brdf-v3', () => {
  it('garde le lobe de la lumière clé de glitter-brdf-v2 au bit près', () => {
    const { density, sizeMm } = glitter;
    for (const [u, w] of [
      [0.31, 0.31],
      [0.2712, 0.4904],
      [0.5, 0.6],
    ] as const)
      for (const degrees of [0, 5, 20])
        expect(glitterResponseV3(u, w, density, sizeMm, light, view(degrees), studio).key).toBe(
          glitterResponse(u, w, density, sizeMm, light, view(degrees)),
        );
    expect(glitterResponseV3(0.31, 0.31, 0, sizeMm, light, view(0), studio)).toEqual({
      key: 0,
      environment: 0,
      iridescence: [1, 1, 1],
    });
  });

  it('allume bien plus de paillettes que v2 sous un studio, et scintille encore à 5°', () => {
    const v2 = [litFlakes(0, 'v2'), litFlakes(5, 'v2')],
      v3 = [litFlakes(0, 'v3'), litFlakes(5, 'v3')];
    const report = {
      v2: { lit: v2.map(set => set.size), changed: +changed(v2[0]!, v2[1]!).toFixed(3) },
      v3: { lit: v3.map(set => set.size), changed: +changed(v3[0]!, v3[1]!).toFixed(3) },
    };
    console.info('paillettes allumées sur 160 000 cellules, et part changée à 5° :', JSON.stringify(report));
    // Au moins dix fois plus de paillettes allumées à la fois.
    expect(v3[0]!.size).toBeGreaterThan(10 * v2[0]!.size);
    // Le semis bouge encore : au moins 15 % des paillettes allumées changent d'état pour 5° de rotation.
    expect(report.v3.changed).toBeGreaterThan(0.15);
  });

  it("donne une irisation de moyenne 1, bornée par l'amplitude, qui tourne avec l'angle de vue", () => {
    let spread = 0;
    for (let x = 0; x < 200; x++) {
      const colour = glitterIridescence(x, 7, 0.8);
      expect((colour[0] + colour[1] + colour[2]) / 3).toBeCloseTo(1, 12);
      for (const channel of colour) expect(Math.abs(channel - 1)).toBeLessThanOrEqual(GLITTER_BRDF_V3.iridescence);
      spread = Math.max(spread, ...colour.map(channel => Math.abs(channel - 1)));
    }
    expect(spread).toBeGreaterThan(GLITTER_BRDF_V3.iridescence * 0.8);
    expect(glitterIridescence(3, 7, 0.8)).not.toEqual(glitterIridescence(3, 7, 0.9));
  });
});

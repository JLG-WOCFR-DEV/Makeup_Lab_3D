import { describe, expect, it } from 'vitest';
import { creativeEntry } from '../packages/domain/src/creative-catalog';
import {
  GLITTER_BRDF_V3,
  GLITTER_BRDF_V4,
  MAKEUP_FX_RENDER,
  cellHash,
  glitterIridescence,
  glitterResponseV3,
  glitterResponseV4,
} from '../packages/paint-engine/src/makeup-fx';

type Vec = readonly [number, number, number];
const normalize = (v: Vec): [number, number, number] => {
  const length = Math.hypot(...v);
  return [v[0] / length, v[1] / length, v[2] / length];
};
// Même studio synthétique que le test de glitter-brdf-v3 : trois boîtes à lumière de 25° de demi-angle.
const SOFTBOXES = [normalize([-0.5, 0.45, 0.75]), normalize([0.6, 0.1, 0.8]), normalize([0, 0.95, 0.3])];
const studio = (direction: Vec) =>
  SOFTBOXES.some(box => box[0] * direction[0] + box[1] * direction[1] + box[2] * direction[2] > Math.cos(0.44))
    ? 6
    : 0.12;
const light = normalize([0.35, 0.45, 1]);
const view = (degrees: number) => {
  const angle = (degrees * Math.PI) / 180;
  return [Math.sin(angle), 0, Math.cos(angle)] as const;
};

/** Paillettes allumées (même critère pour v3 et v4 : reflet ≥ 1 ou lobe de clé ≥ 20 % du pic de v2). */
function litFlakes(glitter: { density: number; sizeMm: number }, degrees: number, model: 'v3' | 'v4') {
  const { density, sizeMm } = glitter;
  const cells = MAKEUP_FX_RENDER.glitter.faceMm / sizeMm;
  const peak = (MAKEUP_FX_RENDER.glitter.gain / (Math.PI * MAKEUP_FX_RENDER.glitter.alpha ** 2)) * light[2];
  const v = view(degrees),
    set = new Set<string>();
  for (let y = 1000; y < 1300; y++)
    for (let x = 1000; x < 1300; x++) {
      const u = (x + cellHash(x, y, 22)) / cells,
        w = (y + cellHash(x, y, 23)) / cells;
      const response = (model === 'v3' ? glitterResponseV3 : glitterResponseV4)(
        u,
        w,
        density,
        sizeMm,
        light,
        v,
        studio,
      );
      if (response.environment > 1 || response.key > peak * 0.2) set.add(`${x}:${y}`);
    }
  return set;
}
const changed = (a: Set<string>, b: Set<string>) => {
  const union = new Set([...a, ...b]);
  return [...union].filter(key => a.has(key) !== b.has(key)).length / union.size;
};

describe('glitter-brdf-v4', () => {
  it('est un modèle distinct de v3 : paillettes plus à plat, lobe de clé plus large, reflet plus fort', () => {
    expect(GLITTER_BRDF_V4.model).toBe('glitter-brdf-v4');
    expect(GLITTER_BRDF_V4.tilt).toBeLessThan(MAKEUP_FX_RENDER.glitter.tilt);
    expect(GLITTER_BRDF_V4.keyAlpha).toBeGreaterThan(MAKEUP_FX_RENDER.glitter.alpha);
    expect(GLITTER_BRDF_V4.envGain).toBeGreaterThan(1);
    expect(GLITTER_BRDF_V4.iridescence).toBeGreaterThan(GLITTER_BRDF_V3.iridescence);
    expect(glitterResponseV4(0.31, 0.31, 0, 0.35, light, view(0), studio)).toEqual({
      key: 0,
      environment: 0,
      iridescence: [1, 1, 1],
    });
  });

  it('allume plus de paillettes que v3 et scintille encore à 5°, pour les deux paillettes du catalogue créatif', () => {
    for (const id of ['paillettes-galaxie', 'paillettes-holo-argent']) {
      const glitter = creativeEntry(id)!.product.fx!.glitter!;
      const v3 = [litFlakes(glitter, 0, 'v3'), litFlakes(glitter, 5, 'v3')],
        v4 = [litFlakes(glitter, 0, 'v4'), litFlakes(glitter, 5, 'v4')];
      const report = {
        id,
        v3: v3.map(set => set.size),
        v4: v4.map(set => set.size),
        changed: +changed(v4[0]!, v4[1]!).toFixed(3),
      };
      console.info('glitter-brdf-v4, paillettes allumées sur 90 000 cellules :', JSON.stringify(report));
      expect(v4[0]!.size).toBeGreaterThan(1.5 * v3[0]!.size);
      expect(report.changed).toBeGreaterThan(0.15);
    }
  });

  it("donne une irisation de moyenne 1, bornée par l'amplitude de v4", () => {
    let spread = 0;
    for (let x = 0; x < 200; x++) {
      const colour = glitterIridescence(x, 7, 0.8, GLITTER_BRDF_V4);
      expect((colour[0] + colour[1] + colour[2]) / 3).toBeCloseTo(1, 12);
      for (const channel of colour)
        expect(Math.abs(channel - 1)).toBeLessThanOrEqual(GLITTER_BRDF_V4.iridescence + 1e-12);
      spread = Math.max(spread, ...colour.map(channel => Math.abs(channel - 1)));
    }
    expect(spread).toBeGreaterThan(GLITTER_BRDF_V4.iridescence * 0.8);
  });
});

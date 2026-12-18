import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  HAIR_COLOR,
  HAIR_TINTS_V13,
  directColorAbsorption,
  dyeAbsorption,
  hairColorAbsorption,
  hairColorForTint,
  hairColorSettings,
  melaninQuantities,
} from '../apps/web-studio/src/hair-color';
import { HAIR_SHADING, HAIR_TINTS, HAIR_TINTS_V10 } from '../apps/web-studio/src/hair-shading';
import { preferredHairColor, rememberHairColor } from '../apps/web-studio/src/render-preferences';

afterEach(() => vi.unstubAllGlobals());
describe('hair-color-v1', () => {
  it('reprend la conversion de Blender : quantité −ln(1 − m), répartie par la rousseur', () => {
    const { eumelanin, pheomelanin } = melaninQuantities(0.75, 0.25);
    expect(eumelanin + pheomelanin).toBeCloseTo(-Math.log(0.25), 12);
    expect(pheomelanin / (eumelanin + pheomelanin)).toBeCloseTo(0.25, 12);
    expect(melaninQuantities(1, 0).eumelanin).toBeCloseTo(-Math.log(1e-4), 12);
  });
  it('garde les teintes v10 converties pour blond, blond beige et noir', () => {
    for (const id of ['blond', 'beige-blond', 'black'] as const) {
      const sigma = hairColorAbsorption(hairColorSettings(null, id)),
        v10 = HAIR_TINTS_V10[id];
      const total = [0, 1, 2].map(i => sigma.eumelanin[i]! + sigma.pheomelanin[i]!);
      const expected = [0, 1, 2].map(
        i => v10.eumelanin * HAIR_SHADING.eumelaninSigma[i]! + v10.pheomelanin * HAIR_SHADING.pheomelaninSigma[i]!,
      );
      for (let i = 0; i < 3; i++) expect(Math.abs(total[i]! / expected[i]! - 1), `${id} ${i}`).toBeLessThan(0.03);
    }
    // Le brun et le châtain gagnent de la mélanine : moins dorés qu'en v10, châtain plus clair que brun.
    const total = (id: 'brown' | 'chestnut') => {
      const s = hairColorAbsorption(hairColorSettings(null, id));
      return s.eumelanin[0]! + s.pheomelanin[0]!;
    };
    expect(total('brown')).toBeGreaterThan(
      HAIR_TINTS_V10.brown.eumelanin * 0.419 + HAIR_TINTS_V10.brown.pheomelanin * 0.187,
    );
    expect(total('chestnut')).toBeLessThan(total('brown'));
    // Auburn : surtout de la phéomélanine, en quantité suffisante pour un cuivré plutôt qu'un doré.
    const auburn = hairColorAbsorption(hairColorSettings(null, 'auburn'));
    expect(auburn.pheomelanin[1]!).toBeGreaterThan(4 * auburn.eumelanin[1]!);
    expect(auburn.pheomelanin[1]!).toBeGreaterThan(2 * (HAIR_TINTS_V10.auburn.pheomelanin * 0.4));
    expect(Object.keys(HAIR_TINTS_V13).sort()).toEqual(HAIR_TINTS.map(t => t.id).sort());
    // Platine : presque sans mélanine ni rousseur, plus clair que le blond sur chaque canal et presque neutre.
    const sigma = (id: 'blond' | 'platinum') => {
      const s = hairColorAbsorption(hairColorSettings(null, id));
      return [0, 1, 2].map(i => s.eumelanin[i]! + s.pheomelanin[i]!);
    };
    const platinum = sigma('platinum'),
      blondSigma = sigma('blond');
    for (let i = 0; i < 3; i++) expect(platinum[i]!).toBeLessThan(blondSigma[i]! / 5);
    expect(platinum[2]! - platinum[0]!).toBeLessThan(0.05);
  });
  it('inverse la couleur directe de Chiang : blanc sans absorption, couleur retrouvée par exp(−f √σ)', () => {
    expect(directColorAbsorption([1, 1, 1])).toEqual([0, 0, 0]);
    const beta = HAIR_COLOR.radialRoughness,
      f = 5.969 - 0.215 * beta + 2.532 * beta ** 2 - 10.73 * beta ** 3 + 5.574 * beta ** 4 + 0.245 * beta ** 5;
    const sigma = directColorAbsorption([0.4, 0.2, 0.1]);
    expect(sigma.map(s => Math.exp(-f * Math.sqrt(s)))).toEqual([0.4, 0.2, 0.1].map(v => expect.closeTo(v, 10)));
    expect(dyeAbsorption('#7a3cc8', 0)).toEqual([0, 0, 0]);
    const violet = dyeAbsorption('#7a3cc8', 1);
    expect(violet[1]).toBeGreaterThan(violet[0]);
    expect(violet[1]).toBeGreaterThan(violet[2]);
  });
  it('reprend les variations par fibre historiques par défaut et borne les entrées', () => {
    const defaults = hairColorSettings();
    expect(defaults.randomColor).toBe(HAIR_SHADING.fibreVariation);
    expect(defaults.randomRoughness).toBe(HAIR_SHADING.roughnessVariation);
    expect(
      hairColorSettings({ tint: 'brown', melanin: 4, redness: -1, dye: 'rouge', dyeAmount: Number.NaN }, 'brown'),
    ).toEqual({ ...defaults, melanin: 1, redness: 0 });
  });
  it('n’applique un ajustement qu’à sa teinte : un autre réglage de teinte reprend son préréglage', () => {
    const adjusted = { ...hairColorSettings(null, 'brown'), melanin: 0.9, dye: '#aa2266', dyeAmount: 0.4 };
    expect(hairColorSettings(adjusted, 'brown').melanin).toBe(0.9);
    const blond = hairColorSettings(adjusted, 'blond');
    expect(blond.melanin).toBe(HAIR_TINTS_V13.blond.melanin);
    expect(blond.dye).toBe('#aa2266');
    expect(blond.dyeAmount).toBe(0.4);
    expect(hairColorForTint(adjusted, 'auburn')).toMatchObject({
      tint: 'auburn',
      ...HAIR_TINTS_V13.auburn,
      dye: '#aa2266',
    });
  });
  it('mémorise la couleur sous sa propre clé, sans toucher aux autres', () => {
    const values = new Map([
      ['makeup-lab.hair-tint.v1', 'auburn'],
      ['legacy-look', 'kept'],
    ]);
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
    });
    expect(preferredHairColor()).toEqual(hairColorSettings(null, 'auburn'));
    rememberHairColor({ ...hairColorSettings(null, 'auburn'), redness: 0.5 });
    expect(preferredHairColor().redness).toBe(0.5);
    expect(values.get('legacy-look')).toBe('kept');
    values.set('makeup-lab.hair-color.v1', '{corrompu');
    expect(preferredHairColor()).toEqual(hairColorSettings(null, 'auburn'));
  });
});

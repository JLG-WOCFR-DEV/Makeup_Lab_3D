import { describe, expect, it } from 'vitest';
import {
  dragTip,
  hasWing,
  LINER_LIMITS,
  LINER_PRESETS,
  linerEdges,
  linerHandles,
  linerOutline,
  linerStrokes,
  linerTip,
  mirrorSide,
  nearestShape,
  normalizeShape,
  type LinerShape,
  type LinerSkin,
} from '../apps/web-studio/src/liner-guide';

/** Peau plate : 900 mm par UV au-dessus des cils, 390 vers l'aile, comme au bord externe de Neutre. */
const skin: LinerSkin = {
  climb: (from, way, mm) => ({ u: from.u + (way.u * mm) / 900, v: from.v + (way.v * mm) / 900 }),
  at: (out, rise) => ({ u: 0.2801 - out / 390, v: 0.6262 + rise / 900 }),
  from: ({ u, v }) => [(0.2801 - u) * 390, (v - 0.6262) * 900],
};
const presets = Object.entries(LINER_PRESETS) as [string, { shape: LinerShape }][];
const widths = (shape: LinerShape) => {
  const { lower, upper } = linerEdges(shape, skin);
  return lower.map((point, i) => Math.hypot(point.u - upper[i]!.u, point.v - upper[i]!.v));
};
const cross = (a: number[], b: number[]) => a[0]! * b[1]! - a[1]! * b[0]!;
const CORNER = { u: 0.2801, v: 0.6262 };

describe('liner-guide-v1', () => {
  it.each(presets)('%s : trait fin au début, une seule bosse, pointe à zéro', (_, { shape }) => {
    const width = widths(shape),
      top = width.indexOf(Math.max(...width));
    expect(width[0]!).toBeCloseTo((shape.thickness * 0.3) / 900, 6);
    expect(width.at(-1)!).toBeLessThan(1e-9);
    for (let i = 1; i <= top; i++) expect(width[i]!).toBeGreaterThanOrEqual(width[i - 1]! - 2e-4);
    for (let i = top + 1; i < width.length; i++) expect(width[i]!).toBeLessThanOrEqual(width[i - 1]! + 2e-4);
  });

  it('ne se retourne sur aucune forme permise : le haut reste au-dessus du bas', () => {
    const [starts, thicknesses, lengths, lifts] = (['start', 'thickness', 'length', 'lift'] as const).map(key => {
      const [min, max] = LINER_LIMITS[key];
      return [min, (min + max) / 2, max];
    });
    let worst = Infinity;
    for (const start of starts!)
      for (const thickness of thicknesses!)
        for (const length of lengths!)
          for (const lift of lifts!) {
            const { lower, upper } = linerEdges({ start, thickness, length, lift }, skin);
            for (let i = 1; i < lower.length - 1; i++) {
              const along = [lower[i + 1]!.u - lower[i - 1]!.u, lower[i + 1]!.v - lower[i - 1]!.v],
                up = [upper[i]!.u - lower[i]!.u, upper[i]!.v - lower[i]!.v];
              // Œil droit parcouru vers l'extérieur (u décroît) : « au-dessus » est à droite du sens de marche.
              worst = Math.min(worst, -cross(along, up) / Math.max(1e-9, Math.hypot(...along)));
            }
          }
    expect(worst).toBeGreaterThan(-1e-4);
  });

  it('garde les tracés dans la forme et les arrête avant la pointe', () => {
    for (const [, { shape }] of presets) {
      const tip = linerTip(shape, skin),
        strokes = linerStrokes(shape, 'right', skin);
      expect(strokes.length).toBeLessThanOrEqual(24);
      for (const { radius, samples } of strokes) {
        const last = samples.at(-1)!.uv,
          gap = Math.hypot(last.u - tip.u, last.v - tip.v);
        expect(gap).toBeLessThan(radius);
        // Le trait s'arrête avant la pointe ; le dernier passage, large et léger, en approche davantage.
        expect(gap).toBeGreaterThan(radius * 0.2);
        for (const { angleRad } of samples) expect(Math.abs(angleRad)).toBeLessThanOrEqual(Math.PI / 2);
      }
    }
  });

  it('rend deux côtés exactement symétriques pour la même forme', () => {
    const { shape } = LINER_PRESETS.classic,
      right = linerStrokes(shape, 'right', skin),
      left = linerStrokes(shape, 'left', skin);
    expect(left.length).toBe(right.length);
    left.forEach((stroke, s) =>
      stroke.samples.forEach((sample, i) => {
        const twin = right[s]!.samples[i]!;
        expect(sample.uv).toEqual(mirrorSide(twin.uv));
        expect(Math.sin(sample.angleRad + twin.angleRad)).toBeCloseTo(0, 9);
      }),
    );
    expect(linerOutline(shape, 'left', skin)).toEqual(linerOutline(shape, 'right', skin).map(mirrorSide));
  });

  it('retrouve la forme quand on repose chaque point où il est', () => {
    for (const side of ['right', 'left'] as const)
      for (const [, { shape }] of presets) {
        const handles = linerHandles(shape, side, skin),
          tip = dragTip(side, handles.tip, skin);
        // La peau plate du test est anisotrope : c'est l'aller-retour qui compte.
        expect(tip.length).toBeCloseTo(shape.length, 6);
        expect(tip.lift).toBeCloseTo(shape.lift, 6);
        for (const name of ['start', 'thickness'] as const) {
          const goal = handles[name],
            again = nearestShape({ ...shape, [name]: LINER_LIMITS[name][1] }, name, candidate => {
              const at = linerHandles(candidate, side, skin)[name];
              return Math.hypot(at.u - goal.u, at.v - goal.v);
            }),
            [min, max] = LINER_LIMITS[name];
          expect(Math.abs(again[name]! - shape[name])).toBeLessThanOrEqual((max - min) / 80 + 1e-9);
        }
      }
  });

  it('borne la pointe tirée trop loin et retire l’aile au coin', () => {
    const { shape } = LINER_PRESETS.classic,
      far = dragTip('right', { u: 0.05, v: 0.2 }, skin);
    expect(far).toEqual({ length: LINER_LIMITS.length[1], lift: 0 });
    const none = { ...shape, ...dragTip('right', { u: 0.29, v: CORNER.v }, skin) };
    expect(hasWing(none)).toBe(false);
    expect(none.lift).toBe(shape.lift);
    // Sans aile, le trait s'affine jusqu'au coin.
    expect(widths(none).at(-1)!).toBeLessThan((shape.thickness * 0.35) / 900);
  });

  it('ignore une préférence abîmée', () => {
    expect(normalizeShape(null)).toEqual(LINER_PRESETS.classic.shape);
    expect(normalizeShape({ start: 'x', thickness: Number.NaN, length: 90, lift: -4 })).toEqual({
      start: LINER_PRESETS.classic.shape.start,
      thickness: LINER_PRESETS.classic.shape.thickness,
      length: LINER_LIMITS.length[1],
      lift: 0,
    });
  });
});

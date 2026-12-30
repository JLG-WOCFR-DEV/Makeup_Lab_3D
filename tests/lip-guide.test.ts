import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { landmarkUV, parseCanonicalOBJ, regionClassifier } from '../packages/face-canonical/src/model';
import {
  LIP_HANDLES,
  LIP_LIMITS,
  LIP_PRESETS,
  LIP_SIDES,
  LIP_TRACE,
  lipBorder,
  lipEdges,
  lipHandle,
  lipOutline,
  lipSkin,
  lipStrokes,
  nearestLip,
  normalizeLips,
  type LipShape,
} from '../apps/web-studio/src/lip-guide';
import { mirrorSide } from '../apps/web-studio/src/liner-guide';

const face = parseCanonicalOBJ(
  readFileSync('apps/web-studio/public/assets/canonical/canonical_face_model.obj', 'utf8'),
);
const regionOf = regionClassifier(face, 'p1-regions-v9');
/** Peau plate à 250 mm par UV, l'échelle médiane des lèvres sur les neuf visages. */
const MM = 250,
  span = (a: { u: number; v: number }, b: { u: number; v: number }) => Math.hypot(a.u - b.u, a.v - b.v) * MM,
  skin = lipSkin({
    climb: (from, way, mm) => ({ u: from.u + (way.u * mm) / MM, v: from.v + (way.v * mm) / MM }),
    span,
  });
const presets = Object.entries(LIP_PRESETS) as [string, { shape: LipShape }][];
/** Toutes les formes permises, aux bornes et au milieu. */
const extremes = (): LipShape[] => {
  const at = LIP_HANDLES.map(key => [
    LIP_LIMITS[key][0],
    (LIP_LIMITS[key][0] + LIP_LIMITS[key][1]) / 2,
    LIP_LIMITS[key][1],
  ]);
  return at[0]!.flatMap(a =>
    at[1]!.flatMap(b =>
      at[2]!.flatMap(c =>
        at[3]!.map(
          d => Object.fromEntries([a, b, c, d].map((value, i) => [LIP_HANDLES[i]!, value])) as unknown as LipShape,
        ),
      ),
    ),
  );
};

describe('lip-guide-v1', () => {
  it('suit le bord des zones de lèvres du visage canonique', () => {
    const ids = {
      upper: [61, 185, 40, 39, 37, 0, 267, 269, 270, 409, 291],
      lower: [61, 146, 91, 181, 84, 17, 314, 405, 321, 375, 291],
    };
    for (const side of LIP_SIDES)
      lipBorder(side).forEach((point, i) => {
        const real = landmarkUV(face, ids[side][i]!);
        expect(Math.hypot(point.u - real.u, point.v - real.v)).toBeLessThan(4e-4);
      });
  });

  it('garde chaque tracé sur les lèvres, pour toutes les formes permises', () => {
    const out: string[] = [];
    for (const shape of extremes())
      for (const { samples } of lipStrokes(shape, skin))
        for (const { uv } of samples)
          if (!regionOf(uv)?.endsWith('Lip'))
            out.push(`${uv.u.toFixed(4)} ${uv.v.toFixed(4)} ${JSON.stringify(shape)}`);
    expect([...new Set(out)]).toEqual([]);
  });

  it('ne se retourne jamais : le bord intérieur reste du côté de la bouche', () => {
    let worst = Infinity;
    for (const shape of extremes())
      for (const side of LIP_SIDES) {
        const { outer, inner } = lipEdges(shape, side, skin);
        for (let i = 1; i < outer.length - 1; i++) {
          const du = outer[i + 1]!.u - outer[i - 1]!.u,
            dv = outer[i + 1]!.v - outer[i - 1]!.v,
            turn = du * (inner[i]!.v - outer[i]!.v) - dv * (inner[i]!.u - outer[i]!.u);
          worst = Math.min(worst, (side === 'upper' ? -turn : turn) / Math.hypot(du, dv));
          // Le bord intérieur avance comme l'extérieur : aucune boucle à l'arc.
          expect(inner[i + 1]!.u).toBeGreaterThan(inner[i - 1]!.u);
        }
      }
    expect(worst).toBeGreaterThan(0);
  });

  it('donne l’épaisseur demandée au centre et s’affine aux coins', () => {
    for (const [, { shape }] of presets)
      for (const side of LIP_SIDES) {
        const { outer, inner } = lipEdges(shape, side, skin),
          widths = outer.map((point, i) => span(point, inner[i]!));
        expect(widths[24]!).toBeCloseTo(shape.thickness, 3);
        expect(widths[0]!).toBeCloseTo(shape.thickness / 2, 1);
      }
  });

  it('laisse nu le coin de la lèvre du bas', () => {
    const { shape } = LIP_PRESETS.lifted,
      corner = lipBorder('lower')[0]!,
      rail = skin.rails.lower,
      first = lipEdges(shape, 'lower', skin).outer[0]!,
      near = rail.reduce((best, point) => (span(point.uv, first) < span(best.uv, first) ? point : best));
    expect(near.run).toBeGreaterThan(shape.corner - 1);
    expect(span(lipEdges(shape, 'upper', skin).outer[0]!, corner)).toBeCloseTo(shape.corner / 4, 1);
  });

  it('est symétrique', () => {
    for (const [, { shape }] of presets)
      for (const side of LIP_SIDES) {
        const { outer } = lipEdges(shape, side, skin);
        outer.forEach((point, i) => {
          const twin = mirrorSide(outer.at(-1 - i)!);
          expect(Math.hypot(point.u - twin.u, point.v - twin.v)).toBeLessThan(1e-6);
        });
        expect(lipOutline(shape, side, skin)).toHaveLength(outer.length * 2);
      }
  });

  it('part de chaque coin vers le centre, à l’identique des deux côtés', () => {
    for (const [, { shape }] of presets) {
      const strokes = lipStrokes(shape, skin);
      for (let i = 0; i < strokes.length; i += 2) {
        const [right, left] = [strokes[i]!.samples, strokes[i + 1]!.samples];
        expect(left).toHaveLength(right.length);
        expect(right[0]!.uv.u).toBeLessThan(0.45);
        expect(right.at(-1)!.uv.u).toBeCloseTo(0.5, 3);
        left.forEach(({ uv }, k) => {
          const twin = mirrorSide(right[k]!.uv);
          expect(Math.hypot(uv.u - twin.u, uv.v - twin.v)).toBeLessThan(1e-6);
        });
      }
    }
  });

  it('retrouve la forme quand on repose chaque point où il est', () => {
    for (const [, { shape }] of presets)
      for (const name of LIP_HANDLES) {
        const goal = lipHandle(shape, name, skin),
          [min, max] = LIP_LIMITS[name],
          again = nearestLip({ ...shape, [name]: max }, name, candidate =>
            span(lipHandle(candidate, name, skin), goal),
          );
        expect(Math.abs(again[name]! - shape[name])).toBeLessThanOrEqual((max - min) / 100 + 1e-9);
      }
  });

  it('reste loin de la limite de gestes, applicateur dans le sens du trait', () => {
    for (const shape of extremes()) {
      const strokes = lipStrokes(shape, skin);
      expect(strokes.length).toBeLessThanOrEqual(60);
      for (const { radius, samples } of strokes) {
        expect(radius).toBe(LIP_TRACE.radius);
        for (const { angleRad } of samples) expect(Math.abs(angleRad)).toBeLessThanOrEqual(Math.PI / 2);
      }
    }
  });

  it('ignore une préférence abîmée', () => {
    expect(normalizeLips(null)).toEqual(LIP_PRESETS.natural.shape);
    expect(normalizeLips({ thickness: 'x', upper: 99, lower: -4, corner: Number.NaN })).toEqual({
      thickness: LIP_PRESETS.natural.shape.thickness,
      upper: LIP_LIMITS.upper[1],
      lower: 0,
      corner: LIP_PRESETS.natural.shape.corner,
    });
  });
});

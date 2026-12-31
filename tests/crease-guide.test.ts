import { catalogEntry } from '../packages/domain/src/catalog';
import { CARNATIONS, suggestedShade } from '../apps/web-studio/src/carnation-advice';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseCanonicalOBJ, regionClassifier } from '../packages/face-canonical/src/model';
import {
  browAbove,
  BROW_EDGE,
  CREASE_HANDLES,
  CREASE_LIMITS,
  CREASE_PRESETS,
  creaseShades,
  CREASE_TRACE,
  creaseEdges,
  creaseHandle,
  creaseLine,
  creaseOutline,
  creaseSettings,
  creaseSkin,
  creaseStrokes,
  foldOutline,
  foldPoint,
  nearestCrease,
  normalizeCrease,
  type CreaseMeasure,
  type CreaseShape,
} from '../apps/web-studio/src/crease-guide';
import { BEAUTY_ADVICE } from '../apps/web-studio/src/beauty-profile';
import { lash, mirrorSide } from '../apps/web-studio/src/liner-guide';

const face = parseCanonicalOBJ(
  readFileSync('apps/web-studio/public/assets/canonical/canonical_face_model.obj', 'utf8'),
);
const regionOf = regionClassifier(face, 'p1-regions-v9');
type Point = { u: number; v: number };
/** Peau plate à 400 mm par UV : l'échelle médiane entre le repli et le sourcil sur les neuf visages. */
const MM = 400,
  span = (a: Point, b: Point) => Math.hypot(a.u - b.u, a.v - b.v) * MM,
  lashes = Array.from({ length: 101 }, (_, i) => lash(i / 100).point).sort((a, b) => a.u - b.u),
  above = ({ u, v }: Point) => {
    const near = lashes.reduce((best, point) => (Math.abs(point.u - u) < Math.abs(best.u - u) ? point : best));
    return (v - near.v) * MM;
  };
/** Paupière qui monte, puis peau qui pend de `hang` mm et ressort à `fold` mm des cils. */
const lid = (fold: number, hang = 1.5): CreaseMeasure => ({
  climb: (from, way, mm) => ({ u: from.u + (way.u * mm) / MM, v: from.v + (way.v * mm) / MM }),
  span,
  profile: uv => {
    const mm = above(uv),
      top = fold - 2;
    if (mm < top) return [mm, 0];
    return mm < fold ? [top - ((mm - top) / 2) * hang, 1] : [top - hang + (mm - fold), 1.5];
  },
});
const skin = creaseSkin(lid(6))!,
  skins = { right: skin, left: skin };
const presets = Object.entries(CREASE_PRESETS) as [string, { shape: CreaseShape }][];
/** Toutes les formes permises, aux bornes et au milieu. */
const extremes = (): CreaseShape[] => {
  const [a, b, c, d] = CREASE_HANDLES.map(key => {
    const [min, max] = CREASE_LIMITS[key];
    return [min, (min + max) / 2, max].map(value => ({ [key]: value }));
  });
  return a!.flatMap(w =>
    b!.flatMap(x => c!.flatMap(y => d!.map(z => ({ depth: 0.6, ...w, ...x, ...y, ...z }) as CreaseShape))),
  );
};

describe('crease-guide-v1', () => {
  it('connaît le bas du sourcil du visage canonique', () => {
    const first = BROW_EDGE[0]!.u,
      last = BROW_EDGE.at(-1)!.u;
    for (let u = first + 0.002; u < last; u += 0.004) {
      const edge = browAbove(u);
      expect(regionOf({ u, v: edge - 0.004 })).not.toMatch(/Eyebrow/);
      expect(regionOf({ u, v: edge + 0.004 })).toMatch(/Eyebrow/);
    }
  });

  it('trouve la sortie du repli là où la peau cesse de pendre', () => {
    for (const fold of [4, 6, 8]) {
      const heights = creaseSkin(lid(fold))!.fold.map(above);
      for (const mm of heights.slice(4, -4)) expect(Math.abs(mm - fold)).toBeLessThan(0.6);
    }
  });

  it('prend l’angle rentrant quand rien ne pend, et le dit quand il n’y a pas de repli', () => {
    const flat = lid(6),
      bent: CreaseMeasure = {
        ...flat,
        profile: uv => {
          const mm = above(uv);
          return mm < 6 ? [mm * 0.4, mm * -0.9] : [2.4 + (mm - 6) * 0.4, -5.4 + (mm - 6) * 0.9];
        },
      };
    for (const mm of creaseSkin(bent)!.fold.map(above).slice(4, -4)) expect(Math.abs(mm - 6)).toBeLessThan(1);
    expect(creaseSkin({ ...flat, profile: uv => [above(uv), 0] })).toBeNull();
    expect(creaseSkin({ ...flat, profile: () => null })).toBeNull();
  });

  it('garde chaque passage hors du sourcil et de l’œil, pour toutes les formes permises', () => {
    const out = new Set<string>();
    for (const shape of extremes())
      for (const { samples } of creaseStrokes(shape, skins))
        for (const { uv } of samples)
          if (!['faceSkin', 'leftEyelid', 'rightEyelid'].includes(regionOf(uv) ?? ''))
            out.add(`${uv.u.toFixed(3)} ${uv.v.toFixed(3)} ${regionOf(uv)}`);
    expect([...out]).toEqual([]);
  });

  it('laisse de la peau nue sous le sourcil', () => {
    let least = Infinity;
    for (const shape of extremes())
      for (const { u, v } of creaseLine(shape, skin))
        if (u >= BROW_EDGE[0]!.u) least = Math.min(least, (browAbove(u) - v) * MM - shape.width / 2);
    expect(least).toBeGreaterThan(1);
  });

  it('donne la largeur demandée au milieu, et le haut reste au-dessus du bas', () => {
    for (const shape of extremes()) {
      const { lower, upper } = creaseEdges(shape, skin);
      expect(span(lower[20]!, upper[20]!)).toBeCloseTo(shape.width, 1);
      for (let i = 1; i < lower.length - 1; i++) expect(upper[i]!.v).toBeGreaterThan(lower[i]!.v);
    }
  });

  it('pose les mêmes couches sur les deux yeux, plus nombreuses au coin externe', () => {
    const coats = CREASE_TRACE.coats.length;
    for (const [, { shape }] of presets) {
      const strokes = creaseStrokes(shape, skins);
      expect(strokes).toHaveLength(coats * 2);
      for (let i = 0; i < coats; i++) {
        const [right, left] = [strokes[i]!, strokes[i + coats]!];
        expect(left.radius).toBeCloseTo(right.radius, 9);
        expect(left.samples).toHaveLength(right.samples.length);
        left.samples.forEach(({ uv, angleRad }, k) => {
          const twin = mirrorSide(right.samples[k]!.uv);
          expect(Math.hypot(uv.u - twin.u, uv.v - twin.v)).toBeLessThan(1e-9);
          expect(Math.abs(angleRad)).toBeLessThanOrEqual(Math.PI / 2);
        });
      }
      const line = creaseLine(shape, skin),
        near = (share: number) => {
          const { u } = line[Math.round(share * (line.length - 1))]!;
          return strokes
            .slice(0, coats)
            .filter(({ samples }) => samples.some(sample => Math.abs(sample.uv.u - u) < 0.004)).length;
        };
      expect(near(0.75)).toBeGreaterThan(near(0.25));
      expect(near(0.25)).toBeGreaterThan(coats / 2);
    }
  });

  it('va et vient dans l’ordre annoncé, sans dépasser les bouts', () => {
    for (const shape of extremes()) {
      const line = creaseLine(shape, skin),
        strokes = creaseStrokes(shape, skins);
      CREASE_TRACE.coats.forEach(({ back }, i) => {
        const { samples } = strokes[i]!,
          [first, last] = [samples[0]!.uv, samples.at(-1)!.uv];
        expect(back ? last.u < first.u : first.u < last.u).toBe(true);
        for (const { uv } of samples) {
          expect(uv.u).toBeLessThan(line[0]!.u);
          expect(uv.u).toBeGreaterThan(line.at(-1)!.u);
        }
      });
    }
  });

  it('règle la taille de chaque œil sur l’empreinte réelle, sans changer d’ovale sur une peau égale', () => {
    const { shape } = CREASE_PRESETS.classic,
      plain = creaseStrokes(shape, skins, () => (shape.width * CREASE_TRACE.radius) / MM),
      thick = creaseStrokes(shape, skins, () => (shape.width * CREASE_TRACE.radius * 1.25) / MM),
      mean = (list: typeof plain) => list.reduce((sum, stroke) => sum + stroke.radius, 0) / list.length;
    // À 5 % près : la hauteur se compte dans l'atlas, et la ligne n'y est pas tout à fait horizontale.
    expect((mean(plain) * CREASE_TRACE.mmPerUnit) / (shape.width * CREASE_TRACE.radius)).toBeCloseTo(1, 1);
    // Une empreinte plus haute que prévu appelle une estompe plus petite, pas un débordement.
    expect(mean(thick)).toBeLessThan(mean(plain) * 0.85);
  });

  it('retrouve la forme quand on repose chaque point où il est', () => {
    for (const [, { shape }] of presets)
      for (const name of CREASE_HANDLES) {
        const goal = creaseHandle(shape, name, 'right', skin),
          [min, max] = CREASE_LIMITS[name],
          again = nearestCrease({ ...shape, [name]: max }, name, candidate =>
            span(creaseHandle(candidate, name, 'right', skin), goal),
          );
        expect(Math.abs(again[name]! - shape[name])).toBeLessThanOrEqual((max - min) / 40 + 1e-9);
      }
  });

  it('ne règle jamais un point contre le geste, même arrivé sous le sourcil', () => {
    const { shape } = CREASE_PRESETS.classic,
      // Relevé sur Zuri, fondu relevé : le point monte jusqu'à 5,3 mm de large, puis tremble sur place sans avancer.
      place = ({ width }: CreaseShape) => (width < 5.3 ? width : 5.3 - 0.12 * (width - 5.3)),
      pulled = (goal: number, from: CreaseShape) =>
        nearestCrease(from, 'width', form => Math.abs(place(form) - goal), {
          ahead: goal - place(from),
          travel: (a, b) => Math.abs(place(a) - place(b)),
        }).width!;
    // Sans la règle, tirer vers le sourcil rétrécissait le fondu.
    expect(nearestCrease(shape, 'width', form => Math.abs(place(form) - 9)).width).toBeLessThan(shape.width - 1.5);
    expect(pulled(9, shape)).toBe(shape.width);
    // Tirer vers l'œil rétrécit ; sous la limite, le point suit le doigt au pas près dans les deux sens.
    expect(pulled(4.5, shape)).toBeCloseTo(4.5, 0);
    for (const goal of [4, 4.4, 4.8, 5.2]) {
      const width = pulled(goal, { ...shape, width: 4.6 });
      expect(Math.abs(width - goal)).toBeLessThanOrEqual(0.08);
    }
  });

  it('dessine le même contour des deux côtés', () => {
    for (const [, { shape }] of presets) {
      const right = creaseOutline(shape, 'right', skin),
        left = creaseOutline(shape, 'left', skin);
      left.forEach((point, i) => {
        const twin = mirrorSide(right[i]!);
        expect(Math.hypot(point.u - twin.u, point.v - twin.v)).toBeLessThan(1e-9);
      });
    }
  });

  it('dessine les conseils du profil beauté entre le repli et le sourcil', () => {
    for (const { id, bands, blend } of BEAUTY_ADVICE.filter(({ fold }) => fold)) {
      for (const { path, radius } of bands) {
        const right = foldOutline(path, radius * 2, 'right', skin),
          left = foldOutline(path, radius * 2, 'left', skin);
        right.forEach((point, i) => {
          expect(['faceSkin', 'rightEyelid'], id).toContain(regionOf(point));
          const twin = mirrorSide(left[i]!);
          expect(Math.hypot(point.u - twin.u, point.v - twin.v)).toBeLessThan(1e-9);
          // Au-dessus de l'œil seulement : plus loin, la tempe n'a pas de repli.
          if (point.u > skin.fold.at(-1)!.u && point.u < skin.fold[0]!.u)
            expect(above(point), id).toBeGreaterThan(6 - 0.8);
        });
      }
      for (const point of blend ?? [])
        expect(['faceSkin', 'rightEyelid'], id).toContain(regionOf(foldPoint(skin, point)));
    }
  });

  it('ignore une préférence abîmée, et l’intensité ne règle que le débit', () => {
    const { shape } = CREASE_PRESETS.classic;
    expect(normalizeCrease(null)).toEqual(shape);
    expect(normalizeCrease({ start: 'x', height: 99, width: -4, reach: Number.NaN, depth: 0.5 })).toEqual({
      start: shape.start,
      height: CREASE_LIMITS.height[1],
      width: CREASE_LIMITS.width[0],
      reach: shape.reach,
      depth: 0.5,
    });
    const half = creaseSettings({ ...shape, depth: 0.5 });
    expect(half.flow).toBeCloseTo(CREASE_TRACE.flow / 2, 9);
    expect({ ...half, flow: 0 }).toEqual({ ...CREASE_TRACE, flow: 0 });
  });

  it('propose une teinte plus sombre que la peau, et jamais une teinte prévue pour une autre carnation', () => {
    const light = (id: string) => {
      const [r, g, b] = catalogEntry(id)!.product.parameters.opticalTintLinear;
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    for (const carnation of CARNATIONS)
      for (const id of creaseShades(carnation)) {
        expect(catalogEntry(id), id).toBeTruthy();
        expect(suggestedShade(id, carnation), `${id} sur ${carnation}`).toBeNull();
      }
    // Zuri, pommette L* 23 : luminance 0,038. Le chocolat est plus clair, l'espresso nettement plus sombre.
    expect(creaseShades('tres-foncee')[0]).toBe('fard-espresso');
    expect(light('fard-chocolat')).toBeGreaterThan(0.038);
    expect(light('fard-espresso')).toBeLessThan(0.7 * 0.038);
  });
});

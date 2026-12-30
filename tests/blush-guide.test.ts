import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { landmarkUV, parseCanonicalOBJ, regionClassifier } from '../packages/face-canonical/src/model';
import { BEAUTY_QUESTIONS } from '../apps/web-studio/src/beauty-profile';
import {
  ALAR,
  BLUSH_HANDLES,
  BLUSH_LIMITS,
  BLUSH_PRESETS,
  BLUSH_TRACE,
  blushEdges,
  blushHandle,
  blushLine,
  blushOutline,
  blushSettings,
  blushStrokes,
  cheekSkin,
  FACE_BLUSH,
  nearestBlush,
  normalizeBlush,
  type BlushShape,
} from '../apps/web-studio/src/blush-guide';
import { mirrorSide } from '../apps/web-studio/src/liner-guide';

const face = parseCanonicalOBJ(
  readFileSync('apps/web-studio/public/assets/canonical/canonical_face_model.obj', 'utf8'),
);
const regionOf = regionClassifier(face, 'p1-regions-v9');
type Point = { u: number; v: number };
/** Peau plate à 240 mm par UV : l'échelle médiane de la joue sur les neuf visages. */
const MM = 240,
  span = (a: Point, b: Point) => Math.hypot(a.u - b.u, a.v - b.v) * MM,
  cheek = cheekSkin((from, way, mm) => ({ u: from.u + (way.u * mm) / MM, v: from.v + (way.v * mm) / MM })),
  skins = { right: cheek, left: cheek };
const presets = Object.entries(BLUSH_PRESETS) as [string, { shape: BlushShape }][];
/** Toutes les formes permises, aux bornes et au milieu. */
const extremes = (): BlushShape[] =>
  (['start', 'height', 'length', 'lift', 'width'] as const).reduce<BlushShape[]>(
    (list, key) => {
      const [min, max] = BLUSH_LIMITS[key];
      return list.flatMap(shape => [min, (min + max) / 2, max].map(value => ({ ...shape, [key]: value })));
    },
    [BLUSH_PRESETS.classic.shape],
  );

describe('blush-guide-v1', () => {
  it('part de l’aile du nez du visage canonique', () => {
    const { u, v } = landmarkUV(face, 129);
    expect(Math.hypot(u - ALAR.u, v - ALAR.v) * MM).toBeLessThan(1);
  });

  it('garde chaque passage sur la joue et le teint, pour toutes les formes permises', () => {
    const out = new Set<string>();
    for (const shape of extremes())
      for (const { samples } of blushStrokes(shape, skins))
        for (const { uv } of samples)
          if (!['faceSkin', 'leftCheek', 'rightCheek'].includes(regionOf(uv) ?? ''))
            out.add(`${uv.u.toFixed(3)} ${uv.v.toFixed(3)} ${regionOf(uv)}`);
    expect([...out]).toEqual([]);
  });

  it('laisse nus le dessous de l’œil et l’aile du nez, pour toutes les formes permises', () => {
    let over = -Infinity,
      nose = Infinity;
    for (const shape of extremes()) {
      for (const { x, y } of blushEdges(shape, skins).upper) over = Math.max(over, y - cheek.ceiling(x));
      for (const point of Object.values(blushEdges(shape, skins)).flat())
        nose = Math.min(nose, Math.hypot(point.x, point.y));
    }
    expect(over).toBeLessThan(0.5);
    expect(nose).toBeGreaterThan(6);
  });

  it('garde chaque couche dans les pointillés, pinceau compris', () => {
    for (const { shift } of BLUSH_TRACE.coats) expect(Math.abs(shift) + BLUSH_TRACE.radius).toBeLessThanOrEqual(0.5);
    for (const [, { shape }] of presets) {
      const line = blushLine(shape, skins).map(point => cheek.at(point));
      for (const { samples, radius } of blushStrokes(shape, skins).slice(0, BLUSH_TRACE.coats.length)) {
        expect(radius * BLUSH_TRACE.mmPerUnit).toBeCloseTo(shape.width * BLUSH_TRACE.radius, 9);
        for (const { uv } of samples)
          expect(Math.min(...line.map(point => span(point, uv)))).toBeLessThan(shape.width * 0.18 + 1);
      }
    }
  });

  it('pose les mêmes couches sur les deux joues, dans le sens annoncé', () => {
    const { coats } = BLUSH_TRACE;
    for (const [, { shape }] of presets) {
      const strokes = blushStrokes(shape, skins);
      expect(strokes).toHaveLength(coats.length * 2);
      coats.forEach(({ back }, i) => {
        const [right, left] = [strokes[i]!, strokes[i + coats.length]!],
          [first, last] = [right.samples[0]!.uv, right.samples.at(-1)!.uv];
        expect(back ? last.u > first.u : first.u > last.u).toBe(true);
        expect(left.radius).toBe(right.radius);
        left.samples.forEach(({ uv }, k) => {
          const twin = mirrorSide(right.samples[k]!.uv);
          expect(Math.hypot(uv.u - twin.u, uv.v - twin.v)).toBeLessThan(1e-9);
        });
      });
    }
  });

  it('retrouve la forme quand on repose chaque point où il est', () => {
    for (const [, { shape }] of presets)
      for (const name of BLUSH_HANDLES) {
        const goal = blushHandle(shape, name, 'right', skins),
          keys = name === 'end' ? (['length', 'lift'] as const) : [name],
          moved = Object.fromEntries(keys.map(key => [key, BLUSH_LIMITS[key][1]])),
          again = nearestBlush({ ...shape, ...moved }, name, candidate =>
            span(blushHandle(candidate, name, 'right', skins), goal),
          );
        // Le point revient à un pas de curseur près, en millimètres sur la peau.
        expect(span(blushHandle(again, name, 'right', skins), goal), name).toBeLessThan(1.2);
        for (const key of Object.keys(BLUSH_LIMITS) as (keyof BlushShape)[])
          if (!(keys as readonly string[]).includes(key)) expect(again[key]).toBe(shape[key]);
      }
  });

  it('dessine le même contour fermé des deux côtés', () => {
    for (const [, { shape }] of presets) {
      const right = blushOutline(shape, 'right', skins);
      blushOutline(shape, 'left', skins).forEach((point, i) => {
        const twin = mirrorSide(right[i]!);
        expect(Math.hypot(point.u - twin.u, point.v - twin.v)).toBeLessThan(1e-9);
      });
    }
  });

  it('conseille une forme à chaque visage de Mon profil beauté', () => {
    const { choices } = BEAUTY_QUESTIONS.find(({ id }) => id === 'face')!;
    expect(Object.keys(FACE_BLUSH).sort()).toEqual(choices.map(({ id }) => id).sort());
    expect(FACE_BLUSH.round).toBe('lifted');
    expect(FACE_BLUSH.long).toBe('straight');
  });

  it('ignore une préférence abîmée, et l’intensité ne règle que le débit', () => {
    const { shape } = BLUSH_PRESETS.classic;
    expect(normalizeBlush(null)).toEqual(shape);
    expect(normalizeBlush({ start: 'x', height: 99, width: -4, lift: Number.NaN, depth: 0.7 })).toEqual({
      ...shape,
      height: BLUSH_LIMITS.height[1],
      width: BLUSH_LIMITS.width[0],
      depth: 0.7,
    });
    for (const [, preset] of presets) expect(normalizeBlush(preset.shape)).toEqual(preset.shape);
    const half = blushSettings({ ...shape, depth: 0.5 }, true);
    expect(half.flow).toBeCloseTo(BLUSH_TRACE.flow / 2, 9);
    expect(half.brush).toBe('powder');
    expect(blushSettings(shape, false).brush).toBe('kabuki');
  });
});

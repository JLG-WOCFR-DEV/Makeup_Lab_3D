import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { HEAD_CENTRE } from '../apps/web-studio/src/hair-scalp-geometry';
import { parseEpicStrands, type StrandSet } from '../apps/web-studio/src/hair-strands';
import {
  HAIR_SALON,
  SALON_CURL_PRESETS,
  SALON_DEFAULTS,
  SALON_PRESETS,
  SalonGroom,
  type SalonSettings,
  type SalonTouch,
} from '../apps/web-studio/src/hair-salon';
import { SkinField, measureSkin } from '../apps/web-studio/src/hair-salon-skin';
import { encodeStrands } from '../apps/web-studio/src/hair-salon-store';
import { sameBits } from './same-bits';

const C = HEAD_CENTRE,
  RADIUS = 0.09;
/** Tête ronde de 9 cm de rayon : assez pour juger les gestes sans lire les visages Epic. */
const ball = new THREE.SphereGeometry(RADIUS, 48, 32).translate(C.x, C.y, C.z),
  skin = new SkinField(measureSkin(ball.getAttribute('position').array, ball.getIndex()!.array));
/** Cheveux raides qui tombent sur cette tête : racines régulières, longueur donnée. */
function head(length = 0.2, count = 600, points = 12): StrandSet {
  const values: number[] = [];
  for (let s = 0; s < count; s++) {
    const polar = 0.15 + 1.35 * Math.sqrt((s + 0.5) / count),
      azimuth = s * 2.399963,
      d = new THREE.Vector3(Math.sin(polar) * Math.sin(azimuth), Math.cos(polar), Math.sin(polar) * Math.cos(azimuth));
    // Couché le long du méridien, à 4 mm de la peau, puis à la verticale.
    let angle = polar,
      p = new THREE.Vector3().copy(C).addScaledVector(d, RADIUS);
    for (let i = 0; i < points; i++) {
      values.push(...p.toArray());
      const step = length / (points - 1);
      angle = Math.min(Math.PI / 2, angle + step / RADIUS);
      const out = new THREE.Vector3(
          Math.sin(angle) * Math.sin(azimuth),
          Math.cos(angle),
          Math.sin(angle) * Math.cos(azimuth),
        ),
        next = new THREE.Vector3().copy(C).addScaledVector(out, RADIUS + 0.004);
      if (angle >= Math.PI / 2) next.y = Math.min(next.y, p.y - step);
      p = p.clone().addScaledVector(next.sub(p).normalize(), step);
    }
  }
  return {
    count,
    starts: Uint32Array.from({ length: count + 1 }, (_, s) => s * points),
    points: Float32Array.from(values),
    width: 0.0001,
  };
}
const settings = (patch: Partial<SalonSettings>): SalonSettings => ({ ...SALON_DEFAULTS, mirror: false, ...patch }),
  touch = (patch: Partial<SalonTouch> = {}): SalonTouch => ({
    at: [C.x + 0.09, C.y - 0.03, C.z],
    radius: 0.03,
    view: [-1, 0, 0],
    move: [0, 0, 0.01],
    seconds: 0.016,
    ...patch,
  }),
  lengthOf = (groom: SalonGroom, s: number) => {
    let sum = 0;
    for (let i = groom.starts[s]! + 1; i < groom.starts[s + 1]!; i++)
      sum += Math.hypot(...[0, 1, 2].map(c => groom.points[i * 3 + c]! - groom.points[i * 3 - 3 + c]!));
    return sum;
  },
  roots = (groom: SalonGroom) =>
    Float32Array.from({ length: groom.count * 3 }, (_, i) => groom.points[groom.starts[(i / 3) | 0]! * 3 + (i % 3)]!),
  copy = (groom: SalonGroom) => ({
    points: groom.points.slice(),
    starts: groom.starts.slice(),
    lengths: groom.lengths.slice(),
  }),
  same = (groom: SalonGroom, kept: ReturnType<typeof copy>) =>
    sameBits(groom.points, kept.points) &&
    groom.starts.every((v, i) => v === kept.starts[i]) &&
    sameBits(groom.lengths, kept.lengths);

describe('hair-salon-v1', () => {
  it('mesure la distance à la peau, signe compris', () => {
    // Une grille de 7 mm : l'écart reste sous 2 mm, et le signe est juste.
    for (const r of [0.07, 0.085, 0.095, 0.11])
      expect(Math.abs(skin.distance(C.x + r * 0.6, C.y + r * 0.8, C.z) - (r - RADIUS))).toBeLessThan(0.002);
    expect(skin.distance(C.x + 1, C.y, C.z)).toBe(SkinField.far);
    expect(skin.hit([C.x, C.y, C.z + 0.5], [0, 0, -1])).toBeCloseTo(0.41, 2);
  });

  it('peigne sans allonger les mèches, sans bouger les racines et sans entrer dans la peau', () => {
    const groom = new SalonGroom(head(), skin),
      before = copy(groom),
      fixed = roots(groom);
    groom.begin();
    const moved = new Set<number>();
    for (let i = 0; i < 12; i++)
      for (const s of groom.dab(touch({ at: [C.x + 0.09, C.y - 0.03, C.z + i * 0.004] }), settings({}))) moved.add(s);
    groom.end();
    expect(moved.size).toBeGreaterThan(10);
    expect(sameBits(roots(groom), fixed)).toBe(true);
    let stretch = 0,
      deepest = Infinity,
      others = true;
    for (let s = 0; s < groom.count; s++) {
      stretch = Math.max(stretch, Math.abs(lengthOf(groom, s) - before.lengths[s]!));
      for (let i = groom.starts[s]! * 3; i < groom.starts[s + 1]! * 3; i += 3) {
        if (!moved.has(s)) others &&= groom.points[i] === before.points[i];
        else if (i > groom.starts[s]! * 3)
          deepest = Math.min(deepest, skin.distance(groom.points[i]!, groom.points[i + 1]!, groom.points[i + 2]!));
      }
    }
    expect(stretch).toBeLessThan(0.004);
    expect(deepest).toBeGreaterThan(-0.001);
    expect(others).toBe(true);
    // Un geste, une annulation, au bit près dans les deux sens.
    const after = copy(groom);
    expect(new Set(groom.undo()!)).toEqual(moved);
    expect(same(groom, before)).toBe(true);
    expect(groom.canUndo).toBe(false);
    groom.redo();
    expect(same(groom, after)).toBe(true);
  });

  it('annule dans l’ordre une suite de tous les outils, y compris quand les tampons sont refaits', () => {
    const groom = new SalonGroom(head(0.24), skin),
      steps = [copy(groom)];
    let rebuilt = 0;
    const gesture = (run: () => unknown) => {
      groom.begin();
      run();
      groom.end();
      if (groom.rebuilt) rebuilt++;
      groom.rebuilt = false;
      steps.push(copy(groom));
    };
    gesture(() => groom.cutLine(C.y - 0.08, 0.3, 'all'));
    gesture(() => groom.dab(touch(), settings({ tool: 'cut' })));
    gesture(() => groom.whole(settings({ tool: 'grow', strength: 1 })));
    for (const tool of ['curl', 'volume', 'flatten', 'straighten', 'thin', 'clump', 'clipper'] as const)
      gesture(() => groom.whole(settings({ tool, zone: tool === 'clipper' ? 'nape' : 'all' })));
    for (const id of SALON_PRESETS) gesture(() => groom.preset(id));
    gesture(() => groom.whole(settings({ tool: 'restore' })));
    expect(rebuilt).toBeGreaterThan(1);
    expect(groom.points.every(Number.isFinite)).toBe(true);
    let exact = true;
    for (let i = steps.length - 1; i > 0; i--) {
      // Un geste sans effet n'entre pas dans l'historique.
      if (same(groom, steps[i - 1]!)) continue;
      groom.undo();
      exact &&= same(groom, steps[i - 1]!);
    }
    expect(exact).toBe(true);
    while (groom.canRedo) groom.redo();
    expect(same(groom, steps.at(-1)!)).toBe(true);
  });

  it('coupe au trait, tond à la hauteur du sabot et fait repousser', () => {
    const groom = new SalonGroom(head(0.3), skin),
      line = C.y - 0.1;
    groom.begin();
    groom.cutLine(line, 0, 'all');
    groom.end();
    let low = Infinity;
    for (let i = 1; i < groom.points.length; i += 3) low = Math.min(low, groom.points[i]!);
    expect(low).toBeGreaterThan(line - 0.001);
    expect(low).toBeLessThan(line + 0.004);
    groom.begin();
    groom.whole(settings({ tool: 'clipper', guard: 0.006 }));
    groom.end();
    expect(groom.medianLength()).toBeCloseTo(0.006, 3);
    groom.begin();
    groom.whole(settings({ tool: 'grow', strength: 1 }));
    groom.end();
    expect(groom.medianLength()).toBeGreaterThan(0.03);
  });

  it('travaille des deux côtés, et seulement dans la zone choisie', () => {
    const groom = new SalonGroom(head(), skin);
    groom.begin();
    const one = groom.dab(touch(), settings({}));
    groom.end();
    groom.undo();
    groom.begin();
    const both = groom.dab(touch(), settings({ mirror: true }));
    groom.end();
    const side = (list: number[], sign: number) =>
      list.filter(s => (groom.points[groom.starts[s]! * 3]! - C.x) * sign > 0.01).length;
    expect(side(one, -1)).toBe(0);
    expect(side(both, -1)).toBeGreaterThan(5);
    groom.undo();
    groom.begin();
    const napes = groom.whole(settings({ tool: 'clipper', zone: 'nape' }));
    groom.end();
    expect(napes.length).toBeGreaterThan(20);
    expect(napes.every(s => groom.points[groom.starts[s]! * 3 + 2]! < C.z)).toBe(true);
  });

  it('un fer agit selon la durée du contact, pas selon le nombre d’images', () => {
    const run = (contacts: number) => {
      const groom = new SalonGroom(head(), skin);
      groom.begin();
      for (let i = 0; i < contacts; i++)
        groom.dab(
          touch({ at: [C.x + 0.075, C.y + 0.05, C.z], seconds: 0.4 / contacts, move: [0, 0, 0] }),
          settings({ tool: 'grow' }),
        );
      groom.end();
      return groom.lengths.reduce((sum, v) => sum + v, 0);
    };
    const start = new SalonGroom(head(), skin).lengths.reduce((sum, v) => sum + v, 0),
      [slow, fast] = [run(12) - start, run(48) - start];
    expect(slow).toBeGreaterThan(0.01);
    expect(Math.abs(slow - fast) / fast).toBeLessThan(0.1);
  });

  it('reste sous le budget de points et se relit après enregistrement', () => {
    const groom = new SalonGroom(head(0.3, 400, 40), skin);
    groom.prepare(settings({ tool: 'curl' }));
    expect(groom.starts[groom.count]!).toBeLessThanOrEqual(HAIR_SALON.budget);
    const read = parseEpicStrands(encodeStrands(groom.set));
    expect(read.count).toBe(groom.count);
    let worst = 0;
    for (let i = 0; i < read.points.length; i++) worst = Math.max(worst, Math.abs(read.points[i]! - groom.points[i]!));
    expect(worst).toBeLessThan(0.00002);
  });

  it('règle la longueur par zone avec variation de pointes et annule au bit près (hair-salon-parametric-v1)', () => {
    const groom = new SalonGroom(head(0.2), skin),
      before = copy(groom),
      fixed = roots(groom);
    groom.begin();
    const shortened = groom.setZoneLength('nape', { lengthMm: 90, tipVariation: 0.12 });
    groom.end();
    expect(shortened.length).toBeGreaterThan(20);
    expect(groom.medianLength('nape')).toBeLessThan(0.1);
    expect(groom.medianLength('top')).toBeCloseTo(0.2, 2);
    expect(sameBits(roots(groom), fixed)).toBe(true);
    const afterShort = copy(groom);
    groom.begin();
    const grown = groom.setZoneLength('nape', { lengthMm: 260, tipVariation: 0 });
    groom.end();
    expect(grown.length).toBeGreaterThan(20);
    expect(groom.medianLength('nape')).toBeGreaterThan(0.24);
    groom.undo();
    expect(same(groom, afterShort)).toBe(true);
    groom.undo();
    expect(same(groom, before)).toBe(true);
  });

  it('forme des ondulations ou des anglaises par zone, lisse à zéro et annule au bit près (hair-salon-parametric-v1)', () => {
    const groom = new SalonGroom(head(0.24), skin),
      before = copy(groom),
      fixed = roots(groom),
      bendOf = (g: SalonGroom, list: number[]) => {
        let sum = 0;
        for (const s of list) {
          const a = g.starts[s]!,
            b = g.starts[s + 1]! - 1,
            mid = ((a + b) >> 1) * 3;
          const mx = (g.points[a * 3]! + g.points[b * 3]!) * 0.5,
            mz = (g.points[a * 3 + 2]! + g.points[b * 3 + 2]!) * 0.5;
          sum += Math.hypot(g.points[mid]! - mx, g.points[mid + 2]! - mz);
        }
        return sum / Math.max(1, list.length);
      };
    groom.prepare({ tool: 'curl', zone: 'all' });
    const prepared = copy(groom);
    groom.begin();
    const wavy = groom.shapeZoneCurls('all', SALON_CURL_PRESETS.waves);
    groom.end();
    expect(wavy.length).toBeGreaterThan(100);
    expect(sameBits(roots(groom), fixed)).toBe(true);
    const afterWaves = copy(groom);
    groom.begin();
    const ringlets = groom.shapeZoneCurls('all', SALON_CURL_PRESETS.ringlets);
    groom.end();
    expect(ringlets.length).toBeGreaterThan(100);
    expect(bendOf(groom, ringlets)).toBeGreaterThan(0.01);
    groom.begin();
    groom.shapeZoneCurls('all', SALON_CURL_PRESETS.reset);
    groom.end();
    groom.undo();
    groom.undo();
    expect(same(groom, afterWaves)).toBe(true);
    groom.undo();
    expect(same(groom, prepared)).toBe(true);
    expect(before.lengths.length).toBe(groom.count);
  });
});

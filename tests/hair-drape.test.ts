import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { HAIR_DRAPE, HAIR_DRAPE_WAVES, bustField, drapeStrands, layerOf } from '../apps/web-studio/src/hair-drape';

/** Buste d'essai : un bloc fermé dont le dessus est l'épaule, à la hauteur demandée. */
function bust(top: number) {
  const box = new THREE.BoxGeometry(0.3, 0.3, 0.2, 20, 20, 14).translate(0, top - 0.15, 0);
  return bustField(box.getAttribute('position').array, box.getIndex()!.array);
}
/** Mèche qui descend de 1,60 m au-dessus de l'épaule, puis file à plat vers l'arrière, comme posée à `rest`. */
function laid(rest: number, points = 40, step = 0.008) {
  const path = [[0.08, 1.6, 0.05]];
  while (path.length < points) {
    const [x, y, z] = path.at(-1)!;
    path.push(y! - step > rest ? [x!, y! - step, z!] : [x!, y!, z! - step]);
  }
  return Float32Array.from(path.flat());
}
const single = (points: Float32Array) => ({ count: 1, starts: [0, points.length / 3] });
const steps = (points: Float32Array) =>
  Array.from({ length: points.length / 3 - 1 }, (_, i) =>
    Math.hypot(...[0, 1, 2].map(c => points[i * 3 + 3 + c]! - points[i * 3 + c]!)),
  );

describe('hair-drape-fit-v1', () => {
  it('laisse au bit près une mèche libre', () => {
    // Elle tombe d'aplomb à côté du buste.
    const points = Float32Array.from(Array.from({ length: 30 }, (_, i) => [0.2, 1.6 - i * 0.008, 0]).flat()),
      before = points.slice();
    expect(drapeStrands(single(points), points, bust(1.46))).toBe(0);
    expect(points).toEqual(before);
  });

  it('fait glisser une mèche sur une épaule plus haute, sans y entrer ni changer de longueur', () => {
    const field = bust(1.5),
      points = laid(1.47),
      long = steps(points).reduce((a, b) => a + b);
    expect(drapeStrands(single(points), points, field)).toBeGreaterThan(0.02);
    for (let i = 0; i < points.length; i += 3)
      expect(field.distance(points[i]!, points[i + 1]!, points[i + 2]!)).toBeGreaterThan(HAIR_DRAPE.clearance * 0.5);
    expect(Math.abs(steps(points).reduce((a, b) => a + b) - long)).toBeLessThan(long * 0.05);
    // Posée une seconde fois, elle ne bouge presque plus.
    expect(drapeStrands(single(points), points, field)).toBeLessThan(0.004);
  });

  it('fait retomber une mèche dont l’épaule se dérobe', () => {
    const points = laid(1.47),
      tip = points.at(-2)!;
    drapeStrands(single(points), points, bust(1.38));
    expect(points.at(-2)!).toBeLessThan(tip - 0.05);
  });

  it('ne reprend que les mèches demandées, à un rang fixé par la racine', () => {
    const one = laid(1.47),
      points = Float32Array.from([...one, ...one]),
      starts = [0, one.length / 3, (one.length * 2) / 3];
    drapeStrands({ count: 2, starts }, points, bust(1.5), [1]);
    expect(points.slice(0, one.length)).toEqual(one);
    expect(points.slice(one.length)).not.toEqual(one);
    for (const root of [
      [0.01, 1.7, 0.03],
      [-0.06, 1.66, -0.05],
    ]) {
      expect(layerOf(root)).toBeGreaterThanOrEqual(0);
      expect(layerOf(root)).toBeLessThanOrEqual(1);
    }
  });
});

describe('hair-drape-fit-v2', () => {
  /** Grande ondulation devant le buste, à 40 mm de lui : ses crans filent presque à plat, son axe tombe d'aplomb. */
  const waved = () =>
    Float32Array.from(
      Array.from({ length: 80 }, (_, i) => {
        const y = 1.58 - i * 0.003;
        return [0.05 + 0.02 * Math.sin((y / 0.1) * Math.PI * 2), y, 0.14];
      }).flat(),
    );
  it('garde au bit près des crans que v1 redresse', () => {
    const field = bust(1.46),
      before = waved(),
      kept = waved(),
      flattened = waved();
    expect(drapeStrands(single(kept), kept, field, undefined, HAIR_DRAPE_WAVES)).toBe(0);
    expect(kept).toEqual(before);
    expect(drapeStrands(single(flattened), flattened, field)).toBeGreaterThan(0.01);
  });

  it('fait retomber et glisser comme v1 une mèche vraiment couchée', () => {
    const fallen = laid(1.47),
      tip = fallen.at(-2)!;
    drapeStrands(single(fallen), fallen, bust(1.38), undefined, HAIR_DRAPE_WAVES);
    expect(fallen.at(-2)!).toBeLessThan(tip - 0.05);
    const field = bust(1.5),
      pushed = laid(1.47);
    drapeStrands(single(pushed), pushed, field, undefined, HAIR_DRAPE_WAVES);
    for (let i = 0; i < pushed.length; i += 3)
      expect(field.distance(pushed[i]!, pushed[i + 1]!, pushed[i + 2]!)).toBeGreaterThan(HAIR_DRAPE.clearance * 0.5);
  });
});

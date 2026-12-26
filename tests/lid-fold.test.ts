import { existsSync, readFileSync } from 'node:fs';
import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { FACE_MOTION_CHANNELS, lidClosure, lidClosures } from '../apps/web-studio/src/face-motion';
import { LID_FOLD, applyLidFold, parseLidFold } from '../apps/web-studio/src/lid-fold';
import { METAHUMAN_FACES } from '../apps/web-studio/src/metahuman-faces';

const file = (over = {}) => ({
  model: LID_FOLD.model,
  geometrySha256: 'g',
  colorSha256: 'c',
  scale: 0.75,
  steps: [2, 1, 4],
  gains: [255, 51, 1],
  ...over,
});
const geometry = (count: number) => {
  const result = new THREE.BufferGeometry(),
    values = Float32Array.from({ length: count * 4 }, (_, i) => Math.fround(Math.sin(i * 1.7)));
  result.setAttribute('lidUV', new THREE.BufferAttribute(values, 4));
  return result;
};

describe('paupière dépliée lid-fold-v1', () => {
  it('lit des sommets croissants et refuse un fichier d’un autre visage ou abîmé', () => {
    const fold = parseLidFold(file(), 'g', 'c')!;
    expect([...fold.ids]).toEqual([2, 3, 7]);
    expect(fold.gains[0]).toBeCloseTo(0.75, 6);
    expect(fold.gains[1]).toBeCloseTo(0.15, 6);
    expect(parseLidFold(file(), 'autre', 'c')).toBeNull();
    expect(parseLidFold(file(), 'g', 'autre')).toBeNull();
    for (const over of [
      { model: 'lid-fold-v0' },
      { gains: [1, 2] },
      { gains: [0, 1, 2] },
      { gains: [1, 2, 256] },
      { steps: [2, 0, 4] },
      { scale: 3 },
    ])
      expect(parseLidFold(file(over), 'g', 'c')).toBeNull();
    expect(parseLidFold(null, 'g', 'c')).toBeNull();
  });
  it('ne touche que le masque de paupière et le rend au bit près', () => {
    const shape = geometry(9),
      lid = shape.getAttribute('lidUV') as THREE.BufferAttribute,
      before = Float32Array.from(lid.array),
      fold = parseLidFold(file(), 'g', 'c')!;
    expect(applyLidFold(shape, null)).toBe(false);
    expect(applyLidFold(shape, fold)).toBe(true);
    expect(applyLidFold(shape, fold)).toBe(false);
    for (let i = 0; i < 9; i++) {
      expect([lid.getX(i), lid.getY(i), lid.getZ(i)]).toEqual([...before.subarray(i * 4, i * 4 + 3)]);
      const at = [...fold.ids].indexOf(i);
      expect(lid.getW(i)).toBe(at < 0 ? 0 : fold.gains[at]);
    }
    expect(applyLidFold(shape, null)).toBe(true);
    expect(new Uint32Array((lid.array as Float32Array).buffer)).toEqual(new Uint32Array(before.buffer));
  });
  it('refuse des sommets absents de la géométrie et une peau sans prolongement', () => {
    expect(applyLidFold(geometry(5), parseLidFold(file(), 'g', 'c'))).toBe(false);
    expect(applyLidFold(new THREE.BufferGeometry(), parseLidFold(file(), 'g', 'c'))).toBe(false);
  });
  it('ferme chaque œil séparément, le plus fermé restant la mesure commune', () => {
    const weights = new Float32Array(FACE_MOTION_CHANNELS.length);
    weights[FACE_MOTION_CHANNELS.indexOf('blinkRightOpen')] = 1;
    weights[FACE_MOTION_CHANNELS.indexOf('blinkRightClosed')] = 1;
    expect(lidClosures(weights)).toEqual([0, 1]);
    expect(lidClosure(weights)).toBe(1);
  });
  it('accompagne six visages, accordé à leur géométrie et à leur couleur ; trois gardent leur paupière d’origine', () => {
    for (const { id } of METAHUMAN_FACES) {
      const folder = `apps/web-studio/public/assets/avatars/${id}/`;
      if (!existsSync(folder + 'manifest.json')) continue;
      // Laissés de côté par prepare-lid-fold.py : à l'écran, leur creux ne gagnait rien.
      if (['asha', 'vivian', 'zuri'].includes(id)) {
        expect(existsSync(folder + 'lid-fold.json'), id).toBe(false);
        continue;
      }
      const manifest = JSON.parse(readFileSync(folder + 'manifest.json', 'utf8')),
        fold = parseLidFold(
          JSON.parse(readFileSync(folder + 'lid-fold.json', 'utf8')),
          manifest.sha256,
          manifest.textures.skinColor.sha256,
        );
      expect(fold?.ids.length, id).toBeGreaterThan(500);
    }
  });
});

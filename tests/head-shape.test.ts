import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { AvatarSurface } from '../apps/web-studio/src/avatar-surface';
import { METAHUMAN_FACES } from '../apps/web-studio/src/metahuman-faces';
import { parseCanonicalOBJ } from '../packages/face-canonical/src/model';
import {
  FACE_HEAD_CONTROLS,
  FACE_V2_CONTROLS,
  completeFaceProfile,
  detailedFaceProfile,
  faceParameter,
  neutralFaceProfile,
  parseFaceProfile,
  withFaceParameter,
} from '../packages/domain/src/face-profile';
import {
  FACE_PORTRAITS,
  FACE_PORTRAITS_V1,
  FACE_PORTRAITS_V2,
  FACE_PORTRAITS_V3,
  facePortrait,
  selectedFacePortrait,
} from '../packages/domain/src/face-portraits';
import { sameBits } from './same-bits';

it('valide v3 strictement et ne migre v1/v2 que sur modification explicite', () => {
  const old = detailedFaceProfile(neutralFaceProfile()),
    next = completeFaceProfile(old);
  expect(Object.keys(old.parameters)).toHaveLength(16);
  expect(parseFaceProfile(next)).toEqual(next);
  expect(Object.keys(next.parameters)).toHaveLength(26);
  for (const { id } of FACE_HEAD_CONTROLS) {
    expect(faceParameter(old, id)).toBe(0);
    expect(withFaceParameter(old, id, 0.25).model).toBe('local-face-shape-v3');
    expect(() => parseFaceProfile({ ...next, parameters: { ...next.parameters, [id]: undefined } })).toThrow();
    for (const value of [NaN, Infinity, 1.01, -1.01]) expect(() => withFaceParameter(next, id, value)).toThrow();
  }
  expect(() => parseFaceProfile({ ...old, parameters: next.parameters })).toThrow();
  expect(() => detailedFaceProfile(next)).toThrow();
});
it('reconnaît les portraits par leurs valeurs et autorise les ajustements', () => {
  expect(selectedFacePortrait(neutralFaceProfile())).toBe('neutral');
  for (const { id } of FACE_PORTRAITS) {
    const profile = facePortrait(id);
    expect(selectedFacePortrait(profile)).toBe(id);
    expect(profile.model).toBe('local-face-shape-v3');
    const custom = withFaceParameter(profile, 'headDepth', 0.89);
    expect(selectedFacePortrait(custom)).toBe('custom');
    expect(custom.parameters.mouthWidth).toBe(profile.parameters.mouthWidth);
  }
  expect(() => facePortrait('missing')).toThrow();
});
it('conserve les valeurs des anciennes palettes sans réappliquer les nouveaux portraits', () => {
  for (const preset of [...FACE_PORTRAITS_V1, ...FACE_PORTRAITS_V2]) {
    const profile = completeFaceProfile(neutralFaceProfile());
    Object.assign(profile.parameters, preset.values);
    expect(parseFaceProfile(profile)).toEqual(profile);
    expect(selectedFacePortrait(profile)).toBe('custom');
  }
});

const canonical = parseCanonicalOBJ(
  readFileSync('apps/web-studio/public/assets/canonical/canonical_face_model.obj', 'utf8'),
);
describe.each(METAHUMAN_FACES)('$label — tête entière', ({ id }) => {
  let surface: AvatarSurface, g: THREE.BufferGeometry, box: THREE.Box3;
  let rest: Record<string, Float32Array>;
  beforeAll(async () => {
    const dir = `apps/web-studio/public/assets/avatars/${id}/`,
      manifest = JSON.parse(readFileSync(dir + 'manifest.json', 'utf8'));
    const { scene } = await new GLTFLoader().parseAsync(
      Uint8Array.from(readFileSync(dir + manifest.geometry)).buffer,
      '',
    );
    const meshes: THREE.Mesh[] = [];
    scene.traverse(o => {
      if (o instanceof THREE.Mesh) meshes.push(o);
    });
    const skin = meshes.find(m => (m.material as THREE.Material).userData.makeupSurface === 'skin')!;
    scene.updateMatrixWorld(true);
    surface = new AvatarSurface('metahuman', scene, skin, canonical);
    g = skin.geometry;
    rest = Object.fromEntries(
      ['position', 'normal', 'tangent', 'uv', 'uv1'].map(key => [key, new Float32Array(g.getAttribute(key).array)]),
    );
    g.computeBoundingBox();
    box = g.boundingBox!.clone();
    surface.setFaceProfile(withFaceParameter(neutralFaceProfile(), 'headWidth', 0.1));
    surface.setFaceProfile(neutralFaceProfile());
  });
  afterAll(() => surface?.dispose());
  const displacement = () => {
    const p = g.getAttribute('position'),
      original = rest.position!;
    let rear = 0,
      front = 0,
      base = 0,
      count = 0;
    for (let i = 0; i < p.count; i++) {
      const d = Math.hypot(
        p.getX(i) - original[i * 3]!,
        p.getY(i) - original[i * 3 + 1]!,
        p.getZ(i) - original[i * 3 + 2]!,
      );
      if (original[i * 3 + 1]! < box.min.y + (box.max.y - box.min.y) * 0.02) base = Math.max(base, d);
      if (original[i * 3 + 1]! < (box.min.y + box.max.y) / 2) continue;
      if (original[i * 3 + 2]! < box.min.z + (box.max.z - box.min.z) * 0.3) {
        rear = Math.max(rear, d);
        count++;
      } else front = Math.max(front, d);
    }
    return { rear, front, base, count };
  };
  const validateGeometry = () => {
    const p = g.getAttribute('position'),
      n = g.getAttribute('normal'),
      t = g.getAttribute('tangent'),
      indices = g.index!;
    const a = new THREE.Vector3(),
      b = new THREE.Vector3(),
      c = new THREE.Vector3(),
      before = new THREE.Vector3(),
      after = new THREE.Vector3();
    let flipped = 0,
      invalid = 0;
    for (let i = 0; i < indices.count; i += 3) {
      const ia = indices.getX(i),
        ib = indices.getX(i + 1),
        ic = indices.getX(i + 2);
      a.fromArray(rest.position!, ia * 3);
      b.fromArray(rest.position!, ib * 3);
      c.fromArray(rest.position!, ic * 3);
      before.crossVectors(b.sub(a), c.sub(a));
      if (before.lengthSq() < 1e-22) continue;
      a.fromBufferAttribute(p, ia);
      b.fromBufferAttribute(p, ib);
      c.fromBufferAttribute(p, ic);
      after.crossVectors(b.sub(a), c.sub(a));
      if (before.dot(after) <= 0) flipped++;
    }
    for (let i = 0; i < n.count; i++) {
      a.fromBufferAttribute(n, i);
      b.fromBufferAttribute(t, i);
      if (
        !Number.isFinite(a.lengthSq() + b.lengthSq()) ||
        Math.abs(a.length() - 1) > 5e-6 ||
        Math.abs(b.length() - 1) > 5e-6 ||
        Math.abs(a.dot(b)) > 1e-5 ||
        t.getW(i) !== rest.tangent![i * 4 + 3]
      )
        invalid++;
    }
    expect(flipped).toBe(0);
    expect(invalid).toBe(0);
  };
  it('préserve les anciens profils et leur déformation frontale', () => {
    surface.setFaceProfile(withFaceParameter(neutralFaceProfile(), 'faceWidth', 1));
    const legacy = displacement();
    expect(legacy.rear).toBeLessThan(legacy.front * 0.01);
    const old = detailedFaceProfile(neutralFaceProfile());
    for (const { id: key } of FACE_V2_CONTROLS) old.parameters[key] = 0.25;
    surface.setFaceProfile(old);
    const historical = ['position', 'normal', 'tangent'].map(
      key => [key, new Float32Array(g.getAttribute(key).array)] as const,
    );
    surface.setFaceProfile(completeFaceProfile(old));
    for (const [key, values] of historical) expect(sameBits(values, g.getAttribute(key).array), key).toBe(true);
  });
  it.each(['headWidth', 'headHeight', 'headDepth'] as const)(
    '%s atteint l’arrière et préserve le bas du buste',
    key => {
      surface.setFaceProfile(withFaceParameter(neutralFaceProfile(), key, 1));
      const d = displacement();
      expect(d.count).toBeGreaterThan(100);
      expect(d.front).toBeGreaterThan(0.001);
      expect(d.rear).toBeGreaterThan(d.front * 0.1);
      expect(d.base).toBeLessThan(2e-5);
      validateGeometry();
    },
  );
  it.each(FACE_PORTRAITS)('$label : géométrie distincte et valide', ({ id: portrait }) => {
    surface.setFaceProfile(facePortrait(portrait));
    expect(sameBits(rest.position!, g.getAttribute('position').array)).toBe(false);
    validateGeometry();
  });
  it('réduit les déformations de la palette accentuée et garde quatre formes distinctes', () => {
    const old = FACE_PORTRAITS_V2.map(preset => {
      const profile = completeFaceProfile(neutralFaceProfile());
      Object.assign(profile.parameters, preset.values);
      surface.setFaceProfile(profile);
      return new Float32Array(g.getAttribute('position').array);
    });
    const next = FACE_PORTRAITS_V3.map(preset => {
      surface.setFaceProfile(facePortrait(preset.id));
      return new Float32Array(g.getAttribute('position').array);
    });
    // Même cadrage et mêmes sommets frontaux : une simple modification des IDs ne suffit pas.
    const rms = (a: Float32Array, b: Float32Array) => {
      let sum = 0,
        count = 0;
      for (let i = 0; i < a.length; i += 3) {
        if (
          rest.position![i + 1]! < box.min.y + (box.max.y - box.min.y) * 0.4 ||
          rest.position![i + 2]! < box.min.z + (box.max.z - box.min.z) * 0.68
        )
          continue;
        for (let j = 0; j < 3; j++) sum += (a[i + j]! - b[i + j]!) ** 2;
        count++;
      }
      return Math.sqrt(sum / count);
    };
    // Le nouveau brief remplace l’ancien seuil de contraste 1,8× : borner
    // l’écart au neutre évite de recréer des identités en étirant leurs traits.
    const ratios = next.map((positions, i) => rms(positions, rest.position!) / rms(old[i]!, rest.position!));
    expect(Math.max(...ratios)).toBeLessThan(0.65);
    const distances: number[] = [];
    for (let a = 0; a < next.length; a++)
      for (let b = a + 1; b < next.length; b++) distances.push(rms(next[a]!, next[b]!));
    expect(Math.min(...distances)).toBeGreaterThan((box.max.y - box.min.y) * 0.001);
    // Garder la silhouette proche du maillage neutre, à l’avant comme à l’arrière.
    let maxDisplacement = 0;
    for (const positions of next)
      for (let i = 0; i < positions.length; i += 3) {
        maxDisplacement = Math.max(
          maxDisplacement,
          Math.hypot(
            positions[i]! - rest.position![i]!,
            positions[i + 1]! - rest.position![i + 1]!,
            positions[i + 2]! - rest.position![i + 2]!,
          ),
        );
      }
    expect(maxDisplacement).toBeLessThan((box.max.y - box.min.y) * 0.025);
  });
  it.each([-1, 1])('nouveaux réglages combinés à %s : géométrie valide', sign => {
    const profile = completeFaceProfile(neutralFaceProfile());
    for (const { id: key } of FACE_HEAD_CONTROLS) profile.parameters[key] = sign;
    surface.setFaceProfile(profile);
    validateGeometry();
  });
  it('préserve les UV et retrouve exactement le neutre', () => {
    expect(sameBits(rest.uv!, g.getAttribute('uv').array)).toBe(true);
    expect(sameBits(rest.uv1!, g.getAttribute('uv1').array)).toBe(true);
    surface.setFaceProfile(neutralFaceProfile());
    for (const [key, values] of Object.entries(rest))
      expect(sameBits(values, g.getAttribute(key).array), key).toBe(true);
  });
});

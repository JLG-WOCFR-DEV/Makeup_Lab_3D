import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import {
  FACE_CONTROLS,
  FACE_DETAIL_CONTROLS,
  completeFaceProfile,
  detailedFaceProfile,
  faceParameter,
  neutralFaceProfile,
  parseFaceProfile,
  withFaceParameter,
} from '../packages/domain/src/face-profile';
import {
  FACE_PRESETS,
  FACE_PRESETS_V1,
  applyFacePreset,
  selectedFacePreset,
} from '../packages/domain/src/face-presets';
import { METAHUMAN_FACES } from '../apps/web-studio/src/metahuman-faces';
import { AvatarSurface } from '../apps/web-studio/src/avatar-surface';
import { parseCanonicalOBJ } from '../packages/face-canonical/src/model';
import { sameBits } from './same-bits';

it('lit strictement v1 et v2 sans migration implicite et refuse les paramètres incomplets', () => {
  const old = neutralFaceProfile(),
    next = detailedFaceProfile(old);
  expect(parseFaceProfile(old)).toEqual(old);
  expect(Object.keys(old.parameters)).toHaveLength(11);
  expect(parseFaceProfile(next)).toEqual(next);
  expect(() => parseFaceProfile({ ...next, model: { toString: () => 'local-face-shape-v2' } })).toThrow();
  for (const { id } of FACE_DETAIL_CONTROLS) {
    expect(faceParameter(old, id)).toBe(0);
    expect(() => parseFaceProfile({ ...next, parameters: { ...next.parameters, [id]: undefined } })).toThrow();
    for (const value of [NaN, Infinity, -1.01, 1.01]) expect(() => withFaceParameter(next, id, value)).toThrow();
  }
  expect(() => parseFaceProfile({ ...old, parameters: { ...old.parameters, eyeProjection: 0 } })).toThrow();
  expect(() => applyFacePreset(old, 'missing', 'neutral')).toThrow();
});

it('combine les catégories sans écraser les autres traits ; un réglage fin indique Personnalisé', () => {
  let profile = withFaceParameter(neutralFaceProfile(), 'eyeSpacing', 0.34);
  for (const category of FACE_PRESETS) profile = applyFacePreset(profile, category.id, category.choices[1]!.id);
  expect(profile.parameters.eyeSpacing).toBe(0.34);
  for (const category of FACE_PRESETS) expect(selectedFacePreset(profile, category)).toBe(category.choices[1]!.id);
  const custom = withFaceParameter(profile, 'lipVolume', 0.123);
  expect(
    selectedFacePreset(
      custom,
      FACE_PRESETS.find(category => category.id === 'lip-volume')!,
    ),
  ).toBe('custom');
  expect(faceParameter(profile, 'lipFullness')).toBe(-0.85);
});

it('chaque catégorie remplace tous ses coefficients et laisse les autres formes intactes', () => {
  const owned = new Set<string>();
  for (const category of FACE_PRESETS) {
    const keys = Object.keys(category.choices[0]!.values).sort();
    for (const key of keys) {
      expect(owned.has(key), key).toBe(false);
      owned.add(key);
    }
    for (const choice of category.choices) expect(Object.keys(choice.values).sort()).toEqual(keys);
    let source = withFaceParameter(neutralFaceProfile(), 'chinProjection', 0.37);
    for (const other of FACE_PRESETS) source = applyFacePreset(source, other.id, other.choices.at(-1)!.id);
    const reset = applyFacePreset(source, category.id, 'neutral');
    for (const [key, value] of Object.entries(source.parameters)) {
      expect(reset.parameters[key as keyof typeof reset.parameters], key).toBe(keys.includes(key) ? 0 : value);
    }
    expect(selectedFacePreset(reset, category)).toBe('neutral');
  }
});

it('garde les anciens contours à la lecture ; seule une nouvelle sélection adapte le crâne', () => {
  const current = FACE_PRESETS.find(category => category.id === 'face-outline')!;
  for (const choice of FACE_PRESETS_V1.find(category => category.id === 'face-outline')!.choices.filter(
    c => c.id !== 'neutral',
  )) {
    const old = completeFaceProfile(neutralFaceProfile());
    Object.assign(old.parameters, choice.values);
    const saved = JSON.stringify(old),
      restored = parseFaceProfile(JSON.parse(saved));
    expect(JSON.stringify(restored)).toBe(saved);
    expect(selectedFacePreset(restored, current)).toBe('custom');
    const adapted = applyFacePreset(restored, current.id, choice.id);
    expect(selectedFacePreset(adapted, current)).toBe(choice.id);
    expect(JSON.stringify(old)).toBe(saved);
    for (const key of ['headWidth', 'headHeight', 'headDepth'] as const) {
      expect(faceParameter(restored, key)).toBe(0);
      expect(faceParameter(adapted, key)).not.toBe(0);
      expect(selectedFacePreset(withFaceParameter(adapted, key, 0), current)).toBe('custom');
    }
  }
  expect(FACE_PRESETS.filter(c => c.id !== 'face-outline')).toEqual(
    FACE_PRESETS_V1.filter(c => c.id !== 'face-outline'),
  );
});

const canonical = parseCanonicalOBJ(
  readFileSync('apps/web-studio/public/assets/canonical/canonical_face_model.obj', 'utf8'),
);
const variations = FACE_PRESETS.flatMap(category =>
  category.choices
    .filter(choice => choice.id !== 'neutral')
    .map(choice => ({ category: category.id, choice: choice.id, label: choice.label })),
);
describe.each(METAHUMAN_FACES)('$label', ({ id }) => {
  let surface: AvatarSurface, g: THREE.BufferGeometry;
  let rest: Float32Array, uv: Float32Array, uv1: Float32Array, normal: Float32Array, tangent: Float32Array;
  beforeAll(async () => {
    const dir = `apps/web-studio/public/assets/avatars/${id}/`,
      manifest = JSON.parse(readFileSync(dir + 'manifest.json', 'utf8'));
    const { scene } = await new GLTFLoader().parseAsync(
      Uint8Array.from(readFileSync(dir + manifest.geometry)).buffer,
      '',
    );
    scene.updateMatrixWorld(true);
    const meshes: THREE.Mesh[] = [];
    scene.traverse(o => {
      if (o instanceof THREE.Mesh) meshes.push(o);
    });
    const skin = meshes.find(mesh => (mesh.material as THREE.Material).userData.makeupSurface === 'skin')!;
    surface = new AvatarSurface('metahuman', scene, skin, canonical);
    g = skin.geometry;
    rest = new Float32Array(g.getAttribute('position').array);
    uv = new Float32Array(g.getAttribute('uv').array);
    uv1 = new Float32Array(g.getAttribute('uv1').array);
    normal = new Float32Array(g.getAttribute('normal').array);
    tangent = new Float32Array(g.getAttribute('tangent').array);
    // Prepare the immutable fields once, outside each behavioural check.
    surface.setFaceProfile(withFaceParameter(neutralFaceProfile(), 'eyeSize', 0.1));
    surface.setFaceProfile(neutralFaceProfile());
  });
  afterAll(() => surface?.dispose());
  const orientation = () => {
    const indices = g.index!,
      p = g.getAttribute('position');
    const a = new THREE.Vector3(),
      b = new THREE.Vector3(),
      c = new THREE.Vector3(),
      before = new THREE.Vector3(),
      after = new THREE.Vector3();
    let flipped = 0;
    for (let i = 0; i < indices.count; i += 3) {
      const ia = indices.getX(i),
        ib = indices.getX(i + 1),
        ic = indices.getX(i + 2);
      a.fromArray(rest, ia * 3);
      b.fromArray(rest, ib * 3);
      c.fromArray(rest, ic * 3);
      before.crossVectors(b.sub(a), c.sub(a));
      if (before.lengthSq() < 1e-22) continue;
      a.fromBufferAttribute(p, ia);
      b.fromBufferAttribute(p, ib);
      c.fromBufferAttribute(p, ic);
      after.crossVectors(b.sub(a), c.sub(a));
      if (before.dot(after) <= 0) flipped++;
    }
    return flipped;
  };
  it('retrouve les bits v1 lorsque les nouveaux champs sont nuls', () => {
    const old = neutralFaceProfile();
    for (const { id: key } of FACE_CONTROLS) old.parameters[key] = 0.25;
    surface.setFaceProfile(old);
    const historical = ['position', 'normal', 'tangent'].map(
      key => [key, new Float32Array(g.getAttribute(key).array)] as const,
    );
    surface.setFaceProfile(detailedFaceProfile(old));
    for (const [key, values] of historical) expect(sameBits(values, g.getAttribute(key).array), key).toBe(true);
  });
  it.each(variations)('$label : géométrie distincte, sans triangle retourné', ({ category, choice }) => {
    surface.setFaceProfile(applyFacePreset(neutralFaceProfile(), category, choice));
    expect(sameBits(rest, g.getAttribute('position').array)).toBe(false);
    expect(orientation()).toBe(0);
  });
  it('les cinq contours déforment aussi le crâne arrière, avec des proportions distinctes', () => {
    surface.setFaceProfile(neutralFaceProfile());
    g.computeBoundingBox();
    const box = g.boundingBox!.clone();
    const indices: number[] = [];
    for (let i = 0; i < rest.length / 3; i++)
      if (
        rest[i * 3 + 1]! > (box.min.y + box.max.y) / 2 &&
        rest[i * 3 + 2]! < box.min.z + (box.max.z - box.min.z) * 0.3
      )
        indices.push(i);
    expect(indices.length).toBeGreaterThan(100);
    const bounds = (values: ArrayLike<number>) => {
      const b = new THREE.Box3(),
        p = new THREE.Vector3();
      for (const i of indices) b.expandByPoint(p.fromArray(values, i * 3));
      return b.getSize(new THREE.Vector3());
    };
    const baseSize = bounds(rest),
      ratios: Record<string, number> = {},
      rearShapes: Float32Array[] = [];
    for (const choice of FACE_PRESETS.find(c => c.id === 'face-outline')!.choices.filter(c => c.id !== 'neutral')) {
      surface.setFaceProfile(applyFacePreset(neutralFaceProfile(), 'face-outline', choice.id));
      const positions = g.getAttribute('position').array,
        size = bounds(positions);
      let rearDisplacement = 0,
        baseDisplacement = 0;
      for (const i of indices)
        rearDisplacement = Math.max(
          rearDisplacement,
          Math.hypot(...[0, 1, 2].map(j => positions[i * 3 + j]! - rest[i * 3 + j]!)),
        );
      for (let i = 0; i < rest.length / 3; i++)
        if (rest[i * 3 + 1]! < box.min.y + (box.max.y - box.min.y) * 0.02)
          baseDisplacement = Math.max(
            baseDisplacement,
            Math.hypot(...[0, 1, 2].map(j => positions[i * 3 + j]! - rest[i * 3 + j]!)),
          );
      expect(rearDisplacement, choice.id).toBeGreaterThan(0.01);
      expect(baseDisplacement, choice.id).toBeLessThan(2e-5);
      // Largeur, hauteur ET profondeur doivent changer sur les vrais sommets arrière.
      for (const axis of ['x', 'y', 'z'] as const)
        expect(Math.abs(size[axis] / baseSize[axis] - 1), choice.id + axis).toBeGreaterThan(0.005);
      ratios[choice.id] = size.x / size.y;
      rearShapes.push(
        Float32Array.from(indices.flatMap(i => [positions[i * 3]!, positions[i * 3 + 1]!, positions[i * 3 + 2]!])),
      );
    }
    expect(ratios.round).toBeGreaterThan(ratios.square!);
    expect(ratios.square).toBeGreaterThan(ratios.heart!);
    expect(ratios.heart).toBeGreaterThan(ratios.oval!);
    expect(ratios.oval).toBeGreaterThan(ratios.long!);
    for (let i = 0; i < rearShapes.length; i++)
      for (let j = i + 1; j < rearShapes.length; j++) expect(sameBits(rearShapes[i]!, rearShapes[j]!)).toBe(false);
  });
  it.each([-1, 1])('détails à %s : orientation et base tangentielle conservées', sign => {
    const extreme = detailedFaceProfile(neutralFaceProfile());
    for (const { id: key } of FACE_DETAIL_CONTROLS) extreme.parameters[key] = sign;
    surface.setFaceProfile(extreme);
    expect(orientation()).toBe(0);
    const n = g.getAttribute('normal'),
      t = g.getAttribute('tangent'),
      a = new THREE.Vector3(),
      b = new THREE.Vector3();
    let invalid = 0;
    for (let i = 0; i < n.count; i++) {
      a.fromBufferAttribute(n, i);
      b.fromBufferAttribute(t, i);
      if (
        !Number.isFinite(a.lengthSq() + b.lengthSq()) ||
        Math.abs(a.length() - 1) > 5e-6 ||
        Math.abs(b.length() - 1) > 5e-6 ||
        Math.abs(a.dot(b)) > 1e-5 ||
        t.getW(i) !== tangent[i * 4 + 3]
      )
        invalid++;
    }
    expect(invalid).toBe(0);
  });
  it('garde les UV et restaure exactement le neutre', () => {
    expect(sameBits(uv, g.getAttribute('uv').array)).toBe(true);
    expect(sameBits(uv1, g.getAttribute('uv1').array)).toBe(true);
    surface.setFaceProfile(neutralFaceProfile());
    expect(sameBits(rest, g.getAttribute('position').array)).toBe(true);
    expect(sameBits(normal, g.getAttribute('normal').array)).toBe(true);
    expect(sameBits(tangent, g.getAttribute('tangent').array)).toBe(true);
  });
});

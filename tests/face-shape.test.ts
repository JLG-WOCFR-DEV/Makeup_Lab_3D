import { readFile } from 'node:fs/promises';
import { beforeAll, afterAll, describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { AvatarSurface } from '../apps/web-studio/src/avatar-surface';
import { FACE_CONTROLS, neutralFaceProfile, parseFaceProfile } from '../packages/domain/src/face-profile';
import { parseCanonicalOBJ, regionAt } from '../packages/face-canonical/src/model';
import { sameBits } from './same-bits';

describe('Morphologie locale sur le vrai MetaHuman', () => {
  let surface: AvatarSurface, eyes: THREE.Mesh;
  let rest: Record<string, Float32Array>, face: ReturnType<typeof parseCanonicalOBJ>;
  const set = (id: (typeof FACE_CONTROLS)[number]['id'], value: number) => {
    const profile = neutralFaceProfile();
    profile.parameters[id] = value;
    surface.setFaceProfile(profile);
  };
  beforeAll(async () => {
    face = parseCanonicalOBJ(
      await readFile('apps/web-studio/public/assets/canonical/canonical_face_model.obj', 'utf8'),
    );
    const directory = 'apps/web-studio/public/assets/avatars/makeup-neutral/';
    const manifest = JSON.parse(await readFile(directory + 'manifest.json', 'utf8'));
    const data = await readFile(directory + manifest.geometry);
    const { scene } = await new GLTFLoader().parseAsync(new Uint8Array(data).buffer, '');
    let skin: THREE.Mesh | undefined;
    scene.traverse(object => {
      const mesh = object as THREE.Mesh;
      if (!mesh.isMesh) return;
      const kind = (mesh.material as THREE.Material).userData.makeupSurface;
      if (kind === 'skin') skin = mesh;
      if (kind === 'eyes') eyes = mesh;
    });
    if (!skin || !eyes) throw new Error('Fixture incomplète.');
    scene.updateMatrixWorld(true);
    surface = new AvatarSurface('metahuman', scene, skin, face);
    rest = Object.fromEntries(
      ['position', 'normal', 'tangent', 'uv', 'uv1'].map(name => [
        name,
        new Float32Array(skin!.geometry.getAttribute(name).array),
      ]),
    );
    // The first non-neutral profile builds the lazy FaceShape (about 1.5 s): set it up here, not inside the first case.
    set('faceWidth', 0.5);
    surface.setFaceProfile(neutralFaceProfile());
  });
  afterAll(() => surface?.dispose());
  it('valide strictement le modèle et les onze bornes', () => {
    expect(parseFaceProfile(neutralFaceProfile())).toEqual(neutralFaceProfile());
    for (const value of [NaN, Infinity, 1.01, -1.01]) {
      const profile = neutralFaceProfile();
      profile.parameters.eyeSize = value;
      expect(() => parseFaceProfile(profile)).toThrow();
    }
    expect(() => parseFaceProfile({ ...neutralFaceProfile(), extra: 1 })).toThrow();
    expect(() => parseFaceProfile({ model: 'other', parameters: neutralFaceProfile().parameters })).toThrow();
  });
  it.each(FACE_CONTROLS)('$label : modification sans dérive et retour exact aux attributs importés', ({ id }) => {
    set(id, 0.75);
    const result = surface.paintMesh.geometry.getAttribute('position').array;
    expect(
      result.some((value, i) => Math.abs(value - rest.position![i]!) > 1e-7),
      id,
    ).toBe(true);
    const first = result.slice();
    set(id, -0.5);
    set(id, 0.75);
    expect(sameBits(result, first), id).toBe(true);
    surface.setFaceProfile(neutralFaceProfile());
    for (const name of ['position', 'normal', 'tangent', 'uv', 'uv1'])
      expect(sameBits(surface.paintMesh.geometry.getAttribute(name).array, rest[name]!), `${id} ${name}`).toBe(true);
  });
  it.each([1, -1])('conserve l’orientation des triangles avec tous les paramètres à %s', sign => {
    const profile = neutralFaceProfile();
    for (const { id } of FACE_CONTROLS) profile.parameters[id] = sign;
    surface.setFaceProfile(profile);
    const positions = surface.paintMesh.geometry.getAttribute('position'),
      indices = surface.paintMesh.geometry.index!;
    const a = new THREE.Vector3(),
      b = new THREE.Vector3(),
      c = new THREE.Vector3();
    const before = new THREE.Vector3(),
      after = new THREE.Vector3();
    let flipped = 0,
      checked = 0;
    for (let i = 0; i < indices.count; i += 3) {
      const ids = [indices.getX(i), indices.getX(i + 1), indices.getX(i + 2)];
      a.fromArray(rest.position!, ids[0]! * 3);
      b.fromArray(rest.position!, ids[1]! * 3);
      c.fromArray(rest.position!, ids[2]! * 3);
      before.crossVectors(b.sub(a), c.sub(a));
      if (before.lengthSq() < 1e-22) continue;
      a.fromBufferAttribute(positions, ids[0]!);
      b.fromBufferAttribute(positions, ids[1]!);
      c.fromBufferAttribute(positions, ids[2]!);
      after.crossVectors(b.sub(a), c.sub(a));
      checked++;
      if (before.dot(after) <= 0) flipped++;
    }
    expect(checked).toBeGreaterThan(10000);
    expect(flipped).toBe(0);
    surface.setFaceProfile(neutralFaceProfile());
  });
  it('déplace les globes avec les paupières et conserve la base tangentielle', () => {
    const initial = eyes.geometry.getAttribute('position').array.slice();
    set('eyeSpacing', 1);
    expect(sameBits(eyes.geometry.getAttribute('position').array, initial)).toBe(false);
    const profile = neutralFaceProfile();
    for (const { id } of FACE_CONTROLS) profile.parameters[id] = 0.8;
    surface.setFaceProfile(profile);
    const geometry = surface.paintMesh.geometry,
      normals = geometry.getAttribute('normal'),
      tangents = geometry.getAttribute('tangent');
    const n = new THREE.Vector3(),
      t = new THREE.Vector3();
    // Worst case over the 25 000 vertices, then one assertion each: per-vertex `expect` took seconds under load.
    let length = 0,
      orthogonality = 0,
      handedness = 0;
    for (let i = 0; i < normals.count; i++) {
      n.fromBufferAttribute(normals, i);
      t.fromBufferAttribute(tangents, i);
      length = Math.max(length, Math.abs(n.length() - 1), Math.abs(t.length() - 1));
      orthogonality = Math.max(orthogonality, Math.abs(n.dot(t)));
      if (!Object.is(tangents.getW(i), rest.tangent![i * 4 + 3])) handedness++;
    }
    // Same bounds as toBeCloseTo(1, 5) and the former per-vertex checks.
    expect(length).toBeLessThan(5e-6);
    expect(orthogonality).toBeLessThan(1e-5);
    expect(handedness).toBe(0);
    surface.setFaceProfile(neutralFaceProfile());
    expect(sameBits(eyes.geometry.getAttribute('position').array, initial)).toBe(true);
  });
  it('garde les régions et le picking attachés aux joues et lèvres déformées', () => {
    const profile = neutralFaceProfile();
    profile.parameters.faceWidth = 0.8;
    profile.parameters.mouthWidth = -0.6;
    profile.parameters.lipVolume = 0.7;
    surface.setFaceProfile(profile);
    for (const [region, u, v] of [
      ['leftCheek', 0.73, 0.48],
      ['rightCheek', 0.27, 0.48],
      ['upperLip', 0.5, 0.335],
      ['lowerLip', 0.5, 0.28],
    ] as const) {
      const point = surface.worldPoint({ u, v })!;
      const hit = new THREE.Raycaster(
        point.clone().add(new THREE.Vector3(0, 0, 1)),
        new THREE.Vector3(0, 0, -1),
      ).intersectObject(surface.root, true)[0]!;
      const mapped = surface.canonicalUV(hit)!;
      expect(regionAt(face, mapped)).toBe(region);
      expect(mapped.u).toBeCloseTo(u, 5);
      expect(mapped.v).toBeCloseTo(v, 5);
    }
    expect(sameBits(surface.paintMesh.geometry.getAttribute('uv').array, rest.uv!), 'uv').toBe(true);
    expect(sameBits(surface.paintMesh.geometry.getAttribute('uv1').array, rest.uv1!), 'uv1').toBe(true);
    surface.setFaceProfile(neutralFaceProfile());
  });
  it('refuse un profil invalide avant de toucher la géométrie', () => {
    const profile = neutralFaceProfile();
    profile.parameters.mouthWidth = 2;
    expect(() => surface.setFaceProfile(profile)).toThrow();
    expect(sameBits(surface.paintMesh.geometry.getAttribute('position').array, rest.position!)).toBe(true);
  });
});

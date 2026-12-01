import { readFileSync } from 'node:fs';
import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildEyelashFibres, EYELASH_FIBRES } from '../apps/web-studio/src/eyelash-fibres';
import { bindLashMakeupUV } from '../apps/web-studio/src/eyelashes';
import { FiberGroom } from '../apps/web-studio/src/fiber-groom';
import { METAHUMAN_FACES } from '../apps/web-studio/src/metahuman-faces';
import { parseCanonicalOBJ } from '../packages/face-canonical/src/model';
import { CATALOG, createStudyLook, groomingLook, kitFrom, setLookFlow } from '../packages/domain/src';
import { neutralFaceProfile } from '../packages/domain/src/face-profile';
import { sameBits } from './same-bits';
import { AvatarSurface } from '../apps/web-studio/src/avatar-surface';
import { FaceShape } from '../apps/web-studio/src/face-shape';

const face = parseCanonicalOBJ(
  readFileSync('apps/web-studio/public/assets/canonical/canonical_face_model.obj', 'utf8'),
);
it.each(METAHUMAN_FACES)(
  '$id : brins séparés, pointes fines, mapping stable et coiffage réversible',
  async ({ id }) => {
    const directory = `apps/web-studio/public/assets/avatars/${id}/`,
      meta = JSON.parse(readFileSync(directory + 'eyelashes.json', 'utf8'));
    const { scene } = await new GLTFLoader().parseAsync(
      Uint8Array.from(readFileSync(directory + meta.geometry.file)).buffer,
      '',
    );
    scene.updateMatrixWorld(true);
    const meshes: THREE.Mesh[] = [];
    scene.traverse(o => {
      if (o instanceof THREE.Mesh) meshes.push(o);
    });
    const mesh = meshes[0]!;
    bindLashMakeupUV(mesh);
    const original = mesh.geometry,
      originalP = Float32Array.from(original.getAttribute('position').array);
    const geometry = buildEyelashFibres(mesh),
      repeat = buildEyelashFibres(mesh);
    expect(sameBits(originalP, original.getAttribute('position').array)).toBe(true);
    expect(sameBits(geometry.getAttribute('position').array, repeat.getAttribute('position').array)).toBe(true);
    repeat.dispose();
    const { count, upper, lower } = geometry.userData.eyelashes;
    expect(count).toBeGreaterThan(250);
    expect(count).toBeLessThanOrEqual(422);
    expect(upper).toBeGreaterThan(lower);
    const p = geometry.getAttribute('position'),
      n = geometry.getAttribute('normal'),
      uv = geometry.getAttribute('makeupUV');
    const scale = new THREE.Vector3().setFromMatrixScale(mesh.matrixWorld).x,
      stride = (EYELASH_FIBRES.sections + 1) * EYELASH_FIBRES.sides;
    let diameter = 0,
      middleDiameter = 0,
      tipDiameter = 0,
      invalid = 0;
    for (let fiber = 0; fiber < count; fiber++)
      for (const end of [0, EYELASH_FIBRES.sections / 2, EYELASH_FIBRES.sections]) {
        const start = fiber * stride + end * EYELASH_FIBRES.sides;
        for (let a = 0; a < EYELASH_FIBRES.sides; a++)
          for (let b = a + 1; b < EYELASH_FIBRES.sides; b++) {
            const d =
              new THREE.Vector3()
                .fromBufferAttribute(p, start + a)
                .distanceTo(new THREE.Vector3().fromBufferAttribute(p, start + b)) * scale;
            if (end === EYELASH_FIBRES.sections) tipDiameter = Math.max(tipDiameter, d);
            else if (end) middleDiameter = Math.max(middleDiameter, d);
            else diameter = Math.max(diameter, d);
          }
      }
    for (let i = 0; i < p.count; i++)
      if (
        ![p.getX(i), p.getY(i), p.getZ(i), n.getX(i), n.getY(i), n.getZ(i)].every(Number.isFinite) ||
        uv.getX(i) < 0.8 ||
        uv.getX(i) > 0.98 ||
        uv.getY(i) < 0.01 ||
        uv.getY(i) > 0.14
      )
        invalid++;
    expect(invalid).toBe(0);
    expect(diameter).toBeLessThan(0.00015);
    expect(middleDiameter / diameter).toBeGreaterThan(0.85);
    expect(tipDiameter / diameter).toBeLessThan(0.04);
    mesh.geometry = geometry;
    original.dispose();
    (mesh.material as THREE.Material).userData.makeupSurface = 'eyelashes';
    const loaded = {
      root: scene,
      surface: {
        dispose() {
          mesh.geometry.dispose();
          (mesh.material as THREE.Material).dispose();
        },
      },
    };
    try {
      const neutral = Float32Array.from(p.array),
        coordinates = Float32Array.from(uv.array);
      const groom = new FiberGroom(loaded.root, [mesh], face),
        study = groomingLook(setLookFlow(createStudyLook(kitFrom(CATALOG, ['mascara-brun'])), false));
      study.strokes.push({
        id: 'lash-groom',
        layerId: study.layers.find(l => l.region === 'rightEyelashes')!.id,
        mode: 'deposit',
        applicator: 'precision-tip',
        radiusUV: 0.04,
        load: 0,
        seed: 1,
        contact: { model: 'brush-contact-v1', brush: 'spoolie', target: 'all' },
        grooming: { model: 'fiber-groom-v1' },
        material: { model: 'surface-film-v1' },
        transfer: { model: 'finite-brush-v1', flow: 1 },
        samples: [
          { uv: { u: 0.82, v: 0.035 }, pressure: 1, angleRad: 0, tMs: 0, simulationTick: 0 },
          { uv: { u: 0.97, v: 0.045 }, pressure: 1, angleRad: 0, tMs: 80, simulationTick: 0 },
        ],
      });
      groom.update(study);
      expect(groom.changedGuides).toBeGreaterThan(25);
      const coiffed = Float32Array.from(p.array);
      let rootError = 0;
      for (let f = 0; f < count; f++)
        for (let j = 0; j < EYELASH_FIBRES.sides * 3; j++)
          rootError = Math.max(rootError, Math.abs(coiffed[f * stride * 3 + j]! - neutral[f * stride * 3 + j]!));
      expect(rootError).toBe(0);
      groom.update(study, true);
      expect(sameBits(p.array, neutral)).toBe(true);
      groom.update(study);
      expect(sameBits(p.array, coiffed)).toBe(true);
      expect(sameBits(uv.array, coordinates)).toBe(true);
      console.info(
        EYELASH_FIBRES.model,
        id,
        JSON.stringify({
          count,
          upper,
          lower,
          diameter,
          middleDiameter,
          tipDiameter,
          guides: groom.guideCount,
          groomed: groom.changedGuides,
        }),
      );
    } finally {
      loaded.surface.dispose();
    }
  },
);

describe.each(METAHUMAN_FACES)('$id : morphologie des brins', ({ id }) => {
  let surface: AvatarSurface,
    shape: FaceShape,
    p: THREE.BufferAttribute | THREE.InterleavedBufferAttribute,
    neutral: Float32Array;
  beforeAll(async () => {
    const directory = `apps/web-studio/public/assets/avatars/${id}/`,
      meta = JSON.parse(readFileSync(directory + 'eyelashes.json', 'utf8'));
    const loader = new GLTFLoader(),
      { scene } = await loader.parseAsync(Uint8Array.from(readFileSync(directory + meta.geometry.file)).buffer, '');
    scene.updateMatrixWorld(true);
    const meshes: THREE.Mesh[] = [];
    scene.traverse(o => {
      if (o instanceof THREE.Mesh) meshes.push(o);
    });
    for (const mesh of meshes) {
      bindLashMakeupUV(mesh);
      const original = mesh.geometry;
      mesh.geometry = buildEyelashFibres(mesh);
      original.dispose();
      (mesh.material as THREE.Material).userData.makeupSurface = 'eyelashes';
    }
    const manifest = JSON.parse(readFileSync(directory + 'manifest.json', 'utf8'));
    const { scene: root } = await loader.parseAsync(
      Uint8Array.from(readFileSync(directory + manifest.geometry)).buffer,
      '',
    );
    let skin!: THREE.Mesh;
    root.traverse(o => {
      if (o instanceof THREE.Mesh && (o.material as THREE.Material).userData.makeupSurface === 'skin') skin = o;
    });
    root.add(...scene.children);
    root.updateMatrixWorld(true);
    surface = new AvatarSurface('metahuman', root, skin, face);
    p = meshes[0]!.geometry.getAttribute('position');
    neutral = Float32Array.from(p.array);
    // Préparer les champs immuables comme les autres tests de morphologie du dépôt.
    shape = new FaceShape(root, meshes, id =>
      (surface as unknown as { neutralAnchor(id: number): THREE.Vector3 }).neutralAnchor(id),
    );
    shape.captureNeutral();
  });
  afterAll(() => surface?.dispose());
  it('déforme les cils et retrouve exactement leur neutre', () => {
    const profile = neutralFaceProfile();
    profile.parameters.eyeSize = 0.2;
    profile.parameters.eyeTilt = 0.2;
    shape.apply(profile);
    expect(sameBits(p.array, neutral)).toBe(false);
    shape.apply(neutralFaceProfile());
    expect(sameBits(p.array, neutral)).toBe(true);
  });
});

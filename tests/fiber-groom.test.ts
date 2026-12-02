import { readFileSync } from 'node:fs';
import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { expect, it } from 'vitest';
import {
  CATALOG,
  createStudyLook,
  groomingLook,
  kitFrom,
  setLookFlow,
  type BrushStroke,
  type MakeupLook,
} from '../packages/domain/src';
import { parseLook } from '../packages/domain/src/parse-look';
import { parseCanonicalOBJ } from '../packages/face-canonical/src/model';
import { FiberGroom, cardComponents } from '../apps/web-studio/src/fiber-groom';
import { bindLashMakeupUV } from '../apps/web-studio/src/eyelashes';
import { BrowMapping } from '../apps/web-studio/src/brow-mapping';
import { METAHUMAN_FACES } from '../apps/web-studio/src/metahuman-faces';
import { sameBits } from './same-bits';
import { browCentre, browPath } from './brow-cosmetics-fixture';
import { boundaryKeys } from '../packages/paint-engine/src/replay-cache';

const face = parseCanonicalOBJ(
  readFileSync('apps/web-studio/public/assets/canonical/canonical_face_model.obj', 'utf8'),
);
const dir = 'apps/web-studio/public/assets/avatars/';
const json = (path: string) => JSON.parse(readFileSync(path, 'utf8'));
const bytes = (path: string) => Uint8Array.from(readFileSync(path)).buffer;
const meshes = (root: THREE.Object3D) => {
  const result: THREE.Mesh[] = [];
  root.traverse(o => {
    if (o instanceof THREE.Mesh) result.push(o);
  });
  return result;
};
const look = () =>
  groomingLook(setLookFlow(createStudyLook(kitFrom(CATALOG, ['gel-sourcils-transparent', 'mascara-brun'])), false));
function gesture(study: Pick<MakeupLook, 'layers'>, region: string, path: { u: number; v: number }[]): BrushStroke {
  return {
    id: `groom-${region}`,
    layerId: study.layers.find(l => l.region === region)!.id,
    mode: 'deposit',
    applicator: 'precision-tip',
    radiusUV: 0.04,
    load: 0,
    seed: 1,
    contact: { model: 'brush-contact-v1', brush: 'spoolie', target: 'all' },
    grooming: { model: 'fiber-groom-v1' },
    material: { model: 'surface-film-v1' },
    transfer: { model: 'finite-brush-v1', flow: 1 },
    samples: path.map((uv, i) => ({ uv, pressure: 1, angleRad: 0, tMs: i * 80, simulationTick: 0 })),
  };
}
it('versionne seulement les nouveaux gestes, conserve masque/densité et refuse les associations invalides', () => {
  const previous = setLookFlow(createStudyLook(kitFrom(CATALOG, ['gel-sourcils-transparent'])), false),
    next = groomingLook(previous);
  expect(next.atlas).toEqual(previous.atlas);
  expect(next.atlasDensity).toEqual('atlasDensity' in previous ? previous.atlasDensity : null);
  next.strokes.push(gesture(next, 'rightEyebrow', browPath(face, 'rightEyebrow')));
  expect(parseLook(JSON.stringify(next)).schemaVersion).toBe('0.11.0');
  for (const change of [{ schemaVersion: '0.9.0' }, { atlasDensity: { model: 'atlas-density-v3' } }])
    expect(() => parseLook(JSON.stringify({ ...next, ...change }))).toThrow();
  for (const change of [
    { mode: 'erase' },
    { contact: { model: 'brush-contact-v1', brush: 'powder', target: 'all' } },
    { grooming: { model: 'unknown' } },
  ]) {
    expect(() => parseLook(JSON.stringify({ ...next, strokes: [{ ...next.strokes[0], ...change }] }))).toThrow();
  }
  const old = structuredClone(next);
  delete old.strokes[0]!.grooming;
  expect(boundaryKeys(next).at(-1)).not.toBe(boundaryKeys(old).at(-1));
});

it('suit le sens du glisser, module la pression et ignore clic immobile, zone exclue et calque masqué', () => {
  const centre = browCentre(face, 'rightEyebrow'),
    root = new THREE.Group(),
    geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    'position',
    new THREE.Float32BufferAttribute([-0.01, 0, 0.1, 0.01, 0, 0.1, -0.01, 0.1, 0.1, 0.01, 0.1, 0.1], 3),
  );
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 1, 1], 2));
  geometry.setAttribute(
    'browCanonicalUV',
    new THREE.Float32BufferAttribute(
      [
        centre.u - 0.001,
        centre.v - 0.001,
        centre.u + 0.001,
        centre.v - 0.001,
        centre.u - 0.001,
        centre.v + 0.001,
        centre.u + 0.001,
        centre.v + 0.001,
      ],
      2,
    ),
  );
  geometry.setIndex([0, 1, 2, 2, 1, 3]);
  const mesh = new THREE.Mesh(geometry);
  root.add(mesh);
  const groom = new FiberGroom(root, [mesh], face),
    rest = Float32Array.from(geometry.getAttribute('position').array);
  const run = (reverse: boolean, pressure: number) => {
    const study = look(),
      path = [-0.015, 0.015].map(u => ({ u: centre.u + u, v: centre.v }));
    if (reverse) path.reverse();
    const stroke = gesture(study, 'rightEyebrow', path);
    stroke.samples.forEach(s => {
      s.pressure = pressure;
    });
    study.strokes.push(stroke);
    groom.update(study);
    return { study, x: (geometry.getAttribute('position').getX(2) + geometry.getAttribute('position').getX(3)) / 2 };
  };
  const right = run(false, 1),
    left = run(true, 1),
    soft = run(false, 0.1);
  expect(right.x).toBeGreaterThan(0.01);
  expect(left.x).toBeLessThan(-0.01);
  expect(soft.x).toBeGreaterThan(0);
  expect(soft.x).toBeLessThan(right.x);
  for (const mode of ['stationary', 'excluded', 'hidden'] as const) {
    const study = structuredClone(right.study),
      stroke = study.strokes[0]!;
    if (mode === 'stationary') stroke.samples[1]!.uv = { ...stroke.samples[0]!.uv };
    if (mode === 'excluded') stroke.contact!.target = 'neck';
    if (mode === 'hidden') study.layers.find(l => l.id === stroke.layerId)!.visible = false;
    groom.update(study);
    expect(sameBits(rest, geometry.getAttribute('position').array)).toBe(true);
  }
  geometry.dispose();
  (mesh.material as THREE.Material).dispose();
});

it.each(METAHUMAN_FACES)(
  '$id : racines fixes, deux familles coiffées, historique et avant/après exacts',
  async ({ id }) => {
    const loader = new GLTFLoader(),
      manifest = json(`${dir}${id}/manifest.json`);
    const head = (await loader.parseAsync(bytes(`${dir}${id}/${manifest.geometry}`), '')).scene;
    const skin = meshes(head).find(m => (m.material as THREE.Material).userData.makeupSurface === 'skin')!;
    const browScene = (await loader.parseAsync(bytes(`${dir}brows/natural.glb`), '')).scene,
      browMeshes = meshes(browScene);
    const fit = json(`${dir}${id}/brows/brows.json`),
      fitted = new Float32Array(bytes(`${dir}${id}/brows/${fit.styles.natural.file}`));
    let offset = 0;
    browScene.updateMatrixWorld(true);
    for (const mesh of browMeshes) {
      mesh.geometry.applyMatrix4(mesh.matrixWorld);
      const p = mesh.geometry.getAttribute('position');
      p.array.set(fitted.subarray(offset, offset + p.count * 3));
      offset += p.count * 3;
      mesh.removeFromParent();
      mesh.position.set(0, 0, 0);
      mesh.quaternion.identity();
      mesh.scale.set(1, 1, 1);
      head.add(mesh);
    }
    new BrowMapping(head, skin, face).bind(browMeshes);
    const lashMeta = json(`${dir}${id}/eyelashes.json`),
      lashScene = (await loader.parseAsync(bytes(`${dir}${id}/${lashMeta.geometry.file}`), '')).scene;
    lashScene.updateMatrixWorld(true);
    const lashMeshes = meshes(lashScene);
    lashMeshes.forEach(bindLashMakeupUV);
    head.add(...lashScene.children);
    head.updateMatrixWorld(true);
    const selected = [...browMeshes, ...lashMeshes],
      saved = selected.map(m => Float32Array.from(m.geometry.getAttribute('position').array));
    const roots = selected.map(m =>
      cardComponents(m.geometry).flatMap(ids => {
        const uv = m.geometry.getAttribute('uv'),
          min = Math.min(...ids.map(i => uv.getY(i)));
        return ids.filter(i => Math.abs(uv.getY(i) - min) < 1e-7);
      }),
    );
    const groom = new FiberGroom(head, selected, face),
      study = look();
    study.strokes.push(gesture(study, 'rightEyebrow', browPath(face, 'rightEyebrow')));
    study.strokes.push(
      gesture(study, 'rightEyelashes', [
        { u: 0.82, v: 0.035 },
        { u: 0.97, v: 0.045 },
      ]),
    );
    groom.update(study);
    expect(groom.changedGuides).toBeGreaterThan(5);
    const groomed = selected.map(m => Float32Array.from(m.geometry.getAttribute('position').array));
    expect(groomed.slice(0, browMeshes.length).some((p, i) => !sameBits(p, saved[i]!))).toBe(true);
    expect(groomed.slice(browMeshes.length).some((p, i) => !sameBits(p, saved[browMeshes.length + i]!))).toBe(true);
    let drift = 0;
    for (const [m, ids] of roots.entries())
      for (const i of ids)
        for (let a = 0; a < 3; a++) drift = Math.max(drift, Math.abs(groomed[m]![i * 3 + a]! - saved[m]![i * 3 + a]!));
    expect(drift).toBe(0);
    groom.update(study, true);
    selected.forEach((m, i) => expect(sameBits(m.geometry.getAttribute('position').array, saved[i]!)).toBe(true));
    groom.update(study);
    selected.forEach((m, i) => expect(sameBits(m.geometry.getAttribute('position').array, groomed[i]!)).toBe(true));
    const historical = structuredClone(study);
    historical.strokes.forEach(s => delete s.grooming);
    groom.update(historical);
    selected.forEach((m, i) => expect(sameBits(m.geometry.getAttribute('position').array, saved[i]!)).toBe(true));
    // Livraison incrémentale et rejeu complet doivent donner exactement les mêmes sommets.
    const incremental = structuredClone(study);
    incremental.strokes = [];
    for (const stroke of study.strokes) {
      const active = { ...stroke, samples: [] as BrushStroke['samples'] };
      incremental.strokes.push(active);
      for (const sample of stroke.samples) {
        active.samples.push(sample);
        groom.update(incremental);
      }
    }
    selected.forEach((m, i) => expect(sameBits(m.geometry.getAttribute('position').array, groomed[i]!)).toBe(true));
    head.traverse(o => {
      if (o instanceof THREE.Mesh) {
        o.geometry.dispose();
        (o.material as THREE.Material).dispose();
      }
    });
  },
);

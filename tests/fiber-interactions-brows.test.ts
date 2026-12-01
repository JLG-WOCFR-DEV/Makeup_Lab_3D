import { readFileSync } from 'node:fs';
import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { expect, it } from 'vitest';
import {
  CATALOG,
  createStudyLook,
  interactiveGroomingLook,
  kitFrom,
  setLookFlow,
  type BrushStroke,
} from '../packages/domain/src';
import { parseCanonicalOBJ } from '../packages/face-canonical/src/model';
import { buildBrowFibres, BROW_FIBRES } from '../apps/web-studio/src/brow-fibres';
import { BrowMapping } from '../apps/web-studio/src/brow-mapping';
import { METAHUMAN_FACES } from '../apps/web-studio/src/metahuman-faces';
import { GroomSystem } from '../apps/web-studio/src/groom-system';
import { browPath } from './brow-cosmetics-fixture';
import { sameBits } from './same-bits';

const dir = 'apps/web-studio/public/assets/avatars/',
  json = (path: string) => JSON.parse(readFileSync(path, 'utf8')),
  bytes = (path: string) => Uint8Array.from(readFileSync(path)).buffer;
const face = parseCanonicalOBJ(
  readFileSync('apps/web-studio/public/assets/canonical/canonical_face_model.obj', 'utf8'),
);
const meshesOf = (root: THREE.Object3D) => {
  const meshes: THREE.Mesh[] = [];
  root.traverse(o => {
    if (o instanceof THREE.Mesh) meshes.push(o);
  });
  return meshes;
};
async function fixture(id: string, style: string) {
  const loader = new GLTFLoader(),
    manifest = json(`${dir}${id}/manifest.json`),
    fit = json(`${dir}${id}/brows/brows.json`);
  const root = (await loader.parseAsync(bytes(`${dir}${id}/${manifest.geometry}`), '')).scene,
    skin = meshesOf(root).find(m => (m.material as THREE.Material).userData.makeupSurface === 'skin')!;
  const cards = (await loader.parseAsync(bytes(`${dir}brows/${style}.glb`), '')).scene;
  cards.updateMatrixWorld(true);
  const fitted = new Float32Array(bytes(`${dir}${id}/brows/${fit.styles[style].file}`)),
    meshes = meshesOf(cards);
  let offset = 0;
  for (const mesh of meshes) {
    mesh.geometry.applyMatrix4(mesh.matrixWorld);
    const p = mesh.geometry.getAttribute('position');
    p.array.set(fitted.subarray(offset, offset + p.count * 3));
    offset += p.count * 3;
    mesh.removeFromParent();
    mesh.position.set(0, 0, 0);
    mesh.quaternion.identity();
    mesh.scale.set(1, 1, 1);
    root.add(mesh);
  }
  new BrowMapping(root, skin, face).bind(meshes);
  root.updateMatrixWorld(true);
  return {
    root,
    meshes,
    dispose() {
      for (const mesh of meshesOf(root)) {
        mesh.geometry.dispose();
        (mesh.material as THREE.Material).dispose();
      }
    },
  };
}

it.each(METAHUMAN_FACES)('$id : collisions des sourcils, racines fixes et UV inchangés', async ({ id }) => {
  const f = await fixture(id, 'natural');
  try {
    let count = 0,
      rootError = 0;
    for (const mesh of f.meshes) {
      const original = Float32Array.from(mesh.geometry.getAttribute('position').array),
        geometry = buildBrowFibres(mesh),
        repeated = buildBrowFibres(mesh);
      expect(sameBits(original, mesh.geometry.getAttribute('position').array)).toBe(true);
      expect(sameBits(geometry.getAttribute('position').array, repeated.getAttribute('position').array)).toBe(true);
      repeated.dispose();
      const fiber = new THREE.Mesh(geometry);
      f.root.add(fiber);
      count += geometry.userData.browFibres.count;
      const p = geometry.getAttribute('position'),
        neutral = Float32Array.from(p.array),
        uv = Float32Array.from(geometry.getAttribute('browCanonicalUV').array);
      const groom = new GroomSystem(f.root, [fiber], face),
        look = interactiveGroomingLook(
          setLookFlow(createStudyLook(kitFrom(CATALOG, ['gel-sourcils-transparent'])), false),
        );
      const stroke: BrushStroke = {
        id: 'individual',
        layerId: look.layers.find(l => l.region === 'rightEyebrow')!.id,
        mode: 'deposit',
        applicator: 'precision-tip',
        radiusUV: 0.04,
        load: 0,
        seed: 1,
        grooming: { model: 'fiber-groom-v3' },
        contact: { model: 'brush-contact-v1', brush: 'spoolie', target: 'all' },
        material: { model: 'surface-film-v1' },
        transfer: { model: 'finite-brush-v1', flow: 1 },
        samples: browPath(face, 'rightEyebrow').map((uv, i) => ({
          uv,
          pressure: 1,
          angleRad: 0,
          tMs: i * 50,
          simulationTick: 0,
        })),
      };
      look.strokes.push(stroke);
      groom.update(look);
      groom.setCoating(() => ({ coverage: 0, dry: 0, kind: 'gel' }));
      expect(groom.contactReport!.maxPenetration).toBe(0);
      expect(groom.contactReport!.remainingContacts).toBe(0);
      expect(groom.contactReport!.contacts).toBeGreaterThan(0);
      expect(groom.changedGuides).toBeGreaterThan(100);
      const stride = (BROW_FIBRES.sections + 1) * BROW_FIBRES.sides * 3;
      for (let from = 0; from < p.array.length; from += stride)
        for (let i = from; i < from + BROW_FIBRES.sides * 3; i++)
          rootError = Math.max(rootError, Math.abs(p.array[i]! - neutral[i]!));
      expect(sameBits(uv, geometry.getAttribute('browCanonicalUV').array)).toBe(true);
      look.simulation.tick = 360;
      groom.update(look);
      groom.setCoating(() => ({ coverage: 0.35, dry: 0.3, kind: 'gel' }));
      groom.setCoating(() => ({ coverage: 0.85, dry: 0.3, kind: 'gel' }));
      expect(groom.contactReport!.maxPenetration).toBe(0);
      expect(groom.contactReport!.remainingContacts).toBe(0);
      const held = Float32Array.from(p.array),
        heldNormal = Float32Array.from(geometry.getAttribute('normal').array);
      groom.update(structuredClone(look));
      expect(sameBits(held, p.array)).toBe(true);
      expect(sameBits(heldNormal, geometry.getAttribute('normal').array)).toBe(true);
      groom.update(look, true);
      expect(sameBits(neutral, p.array)).toBe(true);
    }
    expect(count).toBeGreaterThan(600);
    expect(count).toBeLessThan(2600);
    expect(rootError).toBe(0);
    console.info('brow-fibres-v1', id, count);
  } finally {
    f.dispose();
  }
});

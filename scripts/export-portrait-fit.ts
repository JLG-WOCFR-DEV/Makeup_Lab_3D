/** Outil de préparation local : champs v3 aux repères de la topologie canonique. */
import { readFileSync, writeFileSync } from 'node:fs';
import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { AvatarSurface } from '../apps/web-studio/src/avatar-surface';
import { FaceShape } from '../apps/web-studio/src/face-shape';
import { parseCanonicalOBJ } from '../packages/face-canonical/src/model';
import { ALL_FACE_CONTROLS, type AnyFaceControl } from '../packages/domain/src/face-profile';
import { METAHUMAN_FACES } from '../apps/web-studio/src/metahuman-faces';
const face = parseCanonicalOBJ(
  readFileSync('apps/web-studio/public/assets/canonical/canonical_face_model.obj', 'utf8'),
);
const ids = [
  ...new Set([
    10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150,
    136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109, 33, 7, 163, 144, 145, 153, 154, 155, 133, 173, 157, 158,
    159, 160, 161, 246, 263, 249, 390, 373, 374, 380, 381, 382, 362, 398, 384, 385, 386, 387, 388, 466, 70, 63, 105, 66,
    107, 336, 296, 334, 293, 300, 61, 40, 37, 0, 267, 270, 291, 321, 314, 17, 84, 91, 1, 2, 4, 5, 6, 19, 94, 168, 98,
    327, 64, 294, 129, 358, 123, 352,
  ]),
];
const records = [];
for (const { id } of METAHUMAN_FACES) {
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
  scene.updateMatrixWorld(true);
  const skin = meshes.find(m => (m.material as THREE.Material).userData.makeupSurface === 'skin')!;
  const surface = new AvatarSurface('metahuman', scene, skin, face);
  const anchor = (i: number) => (surface as unknown as { neutralAnchor(id: number): THREE.Vector3 }).neutralAnchor(i);
  const shape = new FaceShape(scene, meshes, anchor);
  const points = ids.map(anchor);
  const delta = (key: AnyFaceControl, p: THREE.Vector3) =>
    (shape as unknown as { displacement(c: AnyFaceControl, x: number, y: number, z: number, k: string): THREE.Vector3 })
      .displacement(key, p.x, p.y, p.z, 'skin')
      .toArray();
  records.push({
    id,
    points: points.map(p => p.toArray()),
    fields: ALL_FACE_CONTROLS.map(({ id }) => points.map(p => delta(id, p))),
  });
  surface.dispose();
  console.log('Base de projection', id);
}
writeFileSync(
  'output/sydney-reference/fit-basis.json',
  JSON.stringify({ ids, controls: ALL_FACE_CONTROLS.map(c => c.id), records }),
);

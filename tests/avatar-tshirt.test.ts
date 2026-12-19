import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { AvatarSurface } from '../apps/web-studio/src/avatar-surface';
import { METAHUMAN_FACES } from '../apps/web-studio/src/metahuman-faces';
import { parseCanonicalOBJ } from '../packages/face-canonical/src/model';
import { neutralFaceProfile, withFaceParameter, type FaceProfile } from '../packages/domain/src/face-profile';
import { sameBits } from './same-bits';

const root = resolve('apps/web-studio/public/assets');
let canonical: ReturnType<typeof parseCanonicalOBJ>;

async function surfaceOf(id: string) {
  const directory = resolve(root, 'avatars', id);
  const manifest = JSON.parse(await readFile(resolve(directory, 'manifest.json'), 'utf8')) as { geometry: string };
  const buffer = await readFile(resolve(directory, manifest.geometry));
  const { scene } = await new GLTFLoader().parseAsync(new Uint8Array(buffer).buffer, '');
  let skin!: THREE.Mesh;
  scene.traverse(object => {
    const mesh = object as THREE.Mesh;
    if (mesh.isMesh && (mesh.material as THREE.Material).userData.makeupSurface === 'skin') skin = mesh;
  });
  scene.updateMatrixWorld(true);
  const surface = new AvatarSurface('metahuman', scene, skin, canonical);
  return { scene, skin, surface };
}
const shirtOf = (scene: THREE.Object3D) =>
  scene.getObjectByName('MakeupNeutral_tshirt') as THREE.Mesh<THREE.BufferGeometry> | undefined;
/** Plus haut point du col, devant et sur l'axe, dans le repère natif. */
function collarFront(shirt: THREE.Mesh) {
  const p = shirt.geometry.getAttribute('position');
  let top = -Infinity;
  for (let i = 0; i < p.count; i++) if (Math.abs(p.getX(i)) < 0.7 && p.getZ(i) > 0) top = Math.max(top, p.getY(i));
  return top;
}
/** Hauteur du menton de la peau neutre : repère anatomique indépendant du vêtement. */
function chinHeight(surface: AvatarSurface) {
  const chin = surface.worldPoint({ u: 0.5, v: 0.06 })!;
  return surface.paintMesh.worldToLocal(chin.clone()).y;
}

describe('avatar-tshirt-v1', () => {
  beforeAll(async () => {
    canonical = parseCanonicalOBJ(await readFile(resolve(root, 'canonical/canonical_face_model.obj'), 'utf8'));
  });

  it('pose le col à la même hauteur anatomique sur les neuf visages', async () => {
    const gaps: Record<string, number> = {};
    for (const { id } of METAHUMAN_FACES) {
      const { scene, surface } = await surfaceOf(id);
      expect(surface.setTshirt('avatar-tshirt-v1')).toBe(true);
      gaps[id] = chinHeight(surface) - collarFront(shirtOf(scene)!);
      surface.dispose();
    }
    const values = Object.values(gaps);
    // Avant recalage, l'écart entre visages atteignait 16 cm (Tuya −8,6, Zuri +7,5).
    expect(Math.max(...values) - Math.min(...values), JSON.stringify(gaps)).toBeLessThan(2.5);
    expect(Math.min(...values)).toBeGreaterThan(2);
  }, 60_000);

  it('option absente : ni objet, ni triangle, et le retrait rend le compte exact', async () => {
    const { scene, surface } = await surfaceOf('makeup-neutral');
    const bare = surface.triangles;
    expect(shirtOf(scene)).toBeUndefined();
    expect(surface.setTshirt('off')).toBe(false);
    expect(shirtOf(scene)).toBeUndefined();
    expect(surface.setTshirt('avatar-tshirt-v1')).toBe(true);
    expect(surface.setTshirt('avatar-tshirt-v1')).toBe(false);
    expect(surface.triangles).toBeGreaterThan(bare);
    expect(surface.setTshirt('off')).toBe(true);
    expect(surface.triangles).toBe(bare);
    surface.dispose();
  });

  it('refuse la peau cachée et garde le cou peignable', async () => {
    const { surface } = await surfaceOf('makeup-neutral');
    const bust = surface.paintMesh.localToWorld(new THREE.Vector3(0, 138, 5)),
      neck = surface.paintMesh.localToWorld(new THREE.Vector3(0, 147, 3));
    expect(surface.underTshirt(bust)).toBe(false);
    surface.setTshirt('avatar-tshirt-v1');
    expect(surface.underTshirt(bust)).toBe(true);
    expect(surface.underTshirt(neck)).toBe(false);
    surface.setTshirt('off');
    expect(surface.underTshirt(bust)).toBe(false);
    surface.dispose();
  });

  it('suit les proportions de la tête, sans peau qui traverse, quel que soit l’ordre', async () => {
    const profile = (['headDepth', 'headHeight', 'headWidth'] as const).reduce<FaceProfile>(
      (current, id) => withFaceParameter(current, id, 1),
      neutralFaceProfile(),
    );
    const { scene, skin, surface } = await surfaceOf('makeup-neutral');
    surface.setTshirt('avatar-tshirt-v1');
    const shirt = shirtOf(scene)!,
      rest = new Float32Array(shirt.geometry.getAttribute('position').array),
      neutralSkin = new Float32Array(skin.geometry.getAttribute('position').array);
    surface.setFaceProfile(profile);
    const worn = new Float32Array(shirt.geometry.getAttribute('position').array),
      moved = skin.geometry.getAttribute('position').array;
    expect(sameBits(worn, rest)).toBe(false);
    // Chaque sommet du tissu garde son épaisseur : il se déplace comme le point de peau le plus proche.
    let worst = 0;
    for (let i = 0; i < rest.length; i += 3) {
      let best = -1,
        distance = Infinity;
      for (let j = 0; j < neutralSkin.length; j += 3) {
        const d =
          (neutralSkin[j]! - rest[i]!) ** 2 +
          (neutralSkin[j + 1]! - rest[i + 1]!) ** 2 +
          (neutralSkin[j + 2]! - rest[i + 2]!) ** 2;
        if (d < distance) {
          distance = d;
          best = j;
        }
      }
      for (let k = 0; k < 3; k++)
        worst = Math.max(worst, Math.abs(worn[i + k]! - rest[i + k]! - (moved[best + k]! - neutralSkin[best + k]!)));
    }
    expect(worst).toBeLessThan(0.3);
    surface.setFaceProfile(neutralFaceProfile());
    expect(sameBits(shirt.geometry.getAttribute('position').array as Float32Array, rest)).toBe(true);
    surface.dispose();
    // Vêtement demandé après la morphologie : même résultat, construit depuis le neutre.
    const late = await surfaceOf('makeup-neutral');
    late.surface.setFaceProfile(profile);
    late.surface.setTshirt('avatar-tshirt-v1');
    expect(sameBits(shirtOf(late.scene)!.geometry.getAttribute('position').array as Float32Array, worn)).toBe(true);
    late.surface.dispose();
  }, 60_000);
});

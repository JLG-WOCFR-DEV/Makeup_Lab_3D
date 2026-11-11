import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { PosedPicker } from '../apps/web-studio/src/posed-picking';
import { FaceMotionRig, type FaceMotionMeta } from '../apps/web-studio/src/face-motion-rig';
import { FACE_MOTION_CHANNELS } from '../apps/web-studio/src/face-motion';
import { METAHUMAN_FACES } from '../apps/web-studio/src/metahuman-faces';
import { neutralFaceProfile } from '../packages/domain/src/face-profile';
import { parseCanonicalOBJ } from '../packages/face-canonical/src/model';
import { loadFace } from './anatomy-metrics';

const canonical = parseCanonicalOBJ(readFileSync('apps/web-studio/public/assets/canonical/canonical_face_model.obj', 'utf8'));
const native = THREE.Mesh.prototype.raycast;
/** Tout ce qu'un appelant lit d'une intersection, à comparer au bit près et dans l'ordre. */
const record = (hits: THREE.Intersection[]) => hits.map(h => [h.faceIndex, h.distance, ...h.point.toArray(), ...(h.uv?.toArray() ?? []), ...(h.uv1?.toArray() ?? []), ...(h.normal?.toArray() ?? []),
  h.face!.a, h.face!.b, h.face!.c, ...h.face!.normal.toArray(), ...((h as { barycoord?: THREE.Vector3 }).barycoord?.toArray() ?? [])]);
const same = (a: unknown[][], b: unknown[][]) => a.length === b.length && a.every((row, i) => row.length === b[i]!.length && row.every((value, j) => Object.is(value, b[i]![j])));
/**
 * Rayons fixes : une grille de face, puis de trois quarts et de profil. La référence native relit toute la peau à chaque
 * rayon (une dizaine de millisecondes) : la grille reste petite, sauf pour la recette complète du visage neutre.
 */
function rays(skin: THREE.Mesh, side = 9, yaws = [0, .7, -1.4]) {
  const box = new THREE.Box3().setFromObject(skin), centre = box.getCenter(new THREE.Vector3()), size = box.getSize(new THREE.Vector3()), list: THREE.Raycaster[] = [];
  for (const yaw of yaws) for (let i = 0; i < side; i++) for (let j = 0; j < side; j++) {
    const target = centre.clone().add(new THREE.Vector3((i / (side - 1) - .5) * size.x * .9, (j / (side - 1) - .5) * size.y * .9, 0));
    const origin = target.clone().add(new THREE.Vector3(Math.sin(yaw), .08, Math.cos(yaw)).multiplyScalar(size.z * 3));
    list.push(new THREE.Raycaster(origin, target.sub(origin).normalize()));
  }
  return list;
}
function rigFor(id: string, skin: THREE.Mesh) {
  const directory = `apps/web-studio/public/assets/avatars/${id}/`, meta = JSON.parse(readFileSync(directory + 'face-motion.json', 'utf8')) as FaceMotionMeta & { file: string };
  const bytes = readFileSync(directory + meta.file), rig = new FaceMotionRig(meta, bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer);
  rig.bind(skin, 'skin'); return rig;
}

describe('posed-picking-v1 : mêmes intersections que le raycast natif', () => {
  it.each(METAHUMAN_FACES.map(face => face.id))('%s : neutre, visage vivant et morphologie extrême', async id => {
    const loaded = await loadFace(id as never, canonical), skin = loaded.skin, rig = rigFor(id, skin), picker = new PosedPicker(skin);
    expect(picker.supported).toBe(true);
    // Recette complète sur le visage neutre ; les huit autres visages rejouent les mêmes poses sur une grille réduite.
    const full = id === 'makeup-neutral', set = full ? rays(skin) : rays(skin, 5, [0, -1.1]), weights = new Float32Array(FACE_MOTION_CHANNELS.length);
    let compared = 0, hitsSeen = 0, mismatch = 0, tested = 0;
    const compare = () => {
      for (const ray of set) {
        const expected: THREE.Intersection[] = [], actual: THREE.Intersection[] = [];
        native.call(skin, ray, expected); picker.raycast(ray, actual);
        if (!same(record(expected), record(actual))) mismatch++;
        compared++; hitsSeen += expected.length; tested += picker.lastTested;
      }
    };
    compare();
    const neutralPoses = picker.poses;
    if (full) compare();
    expect(picker.poses).toBe(neutralPoses);                                  // même pose : aucune relecture
    const fills = full ? [.6, 1, -.4] : [1];
    for (const fill of fills) { weights.fill(fill); rig.apply(weights); compare(); }
    expect(picker.poses).toBe(neutralPoses + fills.length);                   // une relecture par pose
    const profile = neutralFaceProfile();
    for (const key of Object.keys(profile.parameters) as (keyof typeof profile.parameters)[]) profile.parameters[key] = key.length % 2 ? 1 : -1;
    loaded.surface.setFaceProfile(profile); compare();
    loaded.surface.setFaceProfile(neutralFaceProfile()); weights.fill(0); rig.apply(weights);
    if (full) { compare(); skin.geometry.setDrawRange(288, 9000); compare(); skin.geometry.setDrawRange(0, Infinity); }
    expect(skin.geometry.drawRange).toEqual({ start: 0, count: Infinity });
    expect(Object.hasOwn(skin, 'getVertexPosition')).toBe(true);              // la lecture du rig est remise en place
    expect(mismatch).toBe(0); expect(hitsSeen).toBeGreaterThan(compared * .5); // la plupart des rayons touchent la tête
    // L'élagage est réel : moins de 2 % des triangles confiés au raycast natif, en moyenne.
    expect(tested / compared).toBeLessThan(skin.geometry.index!.count / 3 * .02);
  }, 120000);
  it('sans rig, suit les poids de morph natifs et rend la lecture native', () => {
    const geometry = new THREE.PlaneGeometry(2, 2, 24, 24), lift = new Float32Array(geometry.getAttribute('position').count * 3);
    for (let i = 0; i < lift.length; i += 3) lift[i + 2] = Math.sin(i) * .3;
    geometry.morphAttributes.position = [new THREE.BufferAttribute(lift, 3)]; geometry.morphTargetsRelative = true;
    const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })); mesh.updateMorphTargets(); mesh.updateMatrixWorld(true);
    const picker = new PosedPicker(mesh);
    for (const weight of [0, 1, -.5]) {
      mesh.morphTargetInfluences![0] = weight;
      for (let n = 0; n < 40; n++) {
        const ray = new THREE.Raycaster(new THREE.Vector3(Math.sin(n) * .9, Math.cos(n * 1.7) * .9, 3), new THREE.Vector3(Math.sin(n * 3) * .1, 0, -1).normalize());
        const expected: THREE.Intersection[] = [], actual: THREE.Intersection[] = [];
        native.call(mesh, ray, expected); picker.raycast(ray, actual);
        expect(same(record(expected), record(actual))).toBe(true); expect(expected.length).toBeGreaterThan(0);
      }
    }
    expect(Object.hasOwn(mesh, 'getVertexPosition')).toBe(false);
    const groups = new THREE.Mesh(geometry, [new THREE.MeshBasicMaterial()]);
    expect(new PosedPicker(groups).supported).toBe(false);
  });
});

describe('rayon borné à la peau', () => {
  it('rend la première intersection du parcours complet, et les cheveux écartent ce qui dépasse far', async () => {
    const { HairPicker } = await import('../apps/web-studio/src/hair-picking');
    const loaded = await loadFace('makeup-neutral' as never, canonical), surface = loaded.surface, skin = loaded.skin;
    // Écran devant le visage (comme une mèche) et panneau derrière la tête : le premier masque la peau, le second jamais.
    const front = new THREE.Mesh(new THREE.PlaneGeometry(4, 4, 30, 30), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })), back = front.clone();
    const box = new THREE.Box3().setFromObject(skin), centre = box.getCenter(new THREE.Vector3()), size = box.getSize(new THREE.Vector3());
    front.position.set(centre.x + size.x * .2, centre.y, box.max.z + size.z * .2); back.position.set(centre.x, centre.y, box.min.z - size.z * .5);
    for (const [mesh, name] of [[front, 'front'], [back, 'back']] as const) {
      mesh.name = name; mesh.scale.set(size.x * .1, size.y * .3, 1); loaded.root.add(mesh);
      const picker = new HairPicker(mesh.geometry); mesh.raycast = function (raycaster, hits) { picker.raycast(this, raycaster, hits); };
      mesh.userData.picker = picker;
    }
    loaded.root.updateMatrixWorld(true);
    let firstFront = 0, firstSkin = 0, misses = 0, backTested = 0, backPruned = 0;
    for (const ray of rays(skin, 7, [0])) {
      const expected = ray.intersectObject(loaded.root, true), backFull = (back.userData.picker as InstanceType<typeof HairPicker>).lastTested;
      const actual = surface.firstHit(ray), pruned = (back.userData.picker as InstanceType<typeof HairPicker>).lastTested;
      expect(ray.far).toBe(Infinity);
      expect(actual?.object).toBe(expected[0]?.object);
      expect(same(record(actual ? [actual] : []), record(expected.slice(0, 1)))).toBe(true);
      if (!actual) misses++; else if (actual.object === front) firstFront++; else if (actual.object === skin) firstSkin++;
      if (expected.some(hit => hit.object === skin)) { backTested += backFull; backPruned += pruned; }
    }
    expect(firstFront).toBeGreaterThan(0); expect(firstSkin).toBeGreaterThan(0); expect(misses).toBeGreaterThan(0);
    // Derrière la peau, le panneau n'est plus testé du tout.
    expect(backTested).toBeGreaterThan(0); expect(backPruned).toBe(0);
  }, 120000);
});

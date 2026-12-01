import { loadAllJewelry } from '../apps/web-studio/src/jewelry-import';
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { parseCanonicalOBJ, regionClassifier } from '../packages/face-canonical/src/model';
import { jewelrySettings } from '../apps/web-studio/src/jewelry';
import { METAHUMAN_FACES } from '../apps/web-studio/src/metahuman-faces';
import { neutralFaceProfile, withFaceParameter } from '../packages/domain/src/face-profile';
import { loadFace, triangles } from './anatomy-metrics';
// Parcours synchrones : toutes les géométries sont lues d'abord.
await loadAllJewelry();

const face = parseCanonicalOBJ(
  readFileSync('apps/web-studio/public/assets/canonical/canonical_face_model.obj', 'utf8'),
);
const classify = regionClassifier(face, 'p1-regions-v2');
it.each(
  METAHUMAN_FACES.flatMap(({ id }) =>
    ['labret', 'leftLip', 'rightLip'].flatMap(slot => [-1, 0, 1].map(volume => ({ id, slot, volume }))),
  ),
)('$id $slot volume $volume : anneau 150 % hors de la lèvre supérieure', async ({ id, slot, volume }) => {
  const loaded = await loadFace(id as Parameters<typeof loadFace>[0], face);
  try {
    loaded.surface.setJewelry(
      jewelrySettings({
        ...jewelrySettings(),
        slots: { [slot]: 'hoop' },
        individual: { [slot]: { size: 1.5, metal: 'gold' } },
      }),
    );
    const profile = neutralFaceProfile();
    profile.parameters.lipVolume = volume;
    loaded.surface.setFaceProfile(profile);
    loaded.root.updateMatrixWorld(true);
    const ring = loaded.surface.jewelry!.root.getObjectByName('jewelry_' + slot) as THREE.Mesh;
    expect(ring.visible).toBe(true);
    expect(
      ring.position.distanceTo(loaded.surface.jewelry!.anchors.get(slot as 'labret')!.sample().position),
    ).toBeLessThan(1e-12);
    const points = ring.geometry.getAttribute('position'),
      index = ring.geometry.index!;
    const skinPoints = loaded.skin.geometry.getAttribute('position');
    const upper = triangles(loaded, classify)
      .triangles.filter(t => t.region === 'upperLip')
      .map(
        t =>
          new THREE.Triangle(
            ...(t.ids.map(i =>
              new THREE.Vector3().fromBufferAttribute(skinPoints, i).applyMatrix4(loaded.skin.matrixWorld),
            ) as [THREE.Vector3, THREE.Vector3, THREE.Vector3]),
          ),
      );
    let crossings = 0;
    const hit = new THREE.Vector3(),
      direction = new THREE.Vector3(),
      ray = new THREE.Ray();
    for (let k = 0; k < index.count; k += 3) {
      const vertices = [0, 1, 2].map(j =>
        new THREE.Vector3().fromBufferAttribute(points, index.getX(k + j)).applyMatrix4(ring.matrixWorld),
      );
      for (let j = 0; j < 3; j++) {
        const a = vertices[j]!,
          b = vertices[(j + 1) % 3]!,
          length = direction.subVectors(b, a).length();
        ray.set(a, direction.normalize());
        if (upper.some(t => ray.intersectTriangle(t.a, t.b, t.c, false, hit) && hit.distanceTo(a) <= length + 1e-10))
          crossings++;
      }
    }
    expect(crossings, 'arêtes métalliques qui traversent la lèvre supérieure').toBe(0);
  } finally {
    loaded.surface.dispose();
  }
});

it('signale un manque d’espace extrême puis rétablit l’anneau et son picking au retour neutre', async () => {
  const loaded = await loadFace('aoi', face);
  try {
    loaded.surface.setJewelry(
      jewelrySettings({ ...jewelrySettings(), slots: { labret: 'hoop', leftLip: 'hoop', rightLip: 'hoop' } }),
    );
    let blocked = 0;
    for (const sign of [-1, 1]) {
      loaded.surface.setFaceProfile(withFaceParameter(neutralFaceProfile(), 'lipFullness', sign));
      const jewelry = loaded.surface.jewelry!;
      blocked = Math.max(blocked, jewelry.contactStats.blocked);
      for (const mesh of jewelry.root.children as THREE.Mesh[])
        if (!mesh.visible) {
          const centre = mesh.localToWorld(new THREE.Vector3());
          const hits = new THREE.Raycaster(
            centre.clone().add(new THREE.Vector3(0, 0, 0.1)),
            new THREE.Vector3(0, 0, -1),
          ).intersectObject(mesh);
          expect(hits).toHaveLength(0);
        }
      loaded.surface.setFaceProfile(neutralFaceProfile());
      expect(jewelry.error).toBeNull();
      expect(jewelry.contactStats.blocked).toBe(0);
      expect(jewelry.root.children.every(mesh => mesh.visible)).toBe(true);
    }
    expect(blocked).toBeGreaterThan(0);
  } finally {
    loaded.surface.dispose();
  }
});

it('réutilise le cache de pose sans dériver et l’invalide après taille ou morphologie', async () => {
  const loaded = await loadFace('lani', face);
  try {
    const settings = jewelrySettings({
      ...jewelrySettings(),
      slots: { labret: 'hoop' },
      individual: { labret: { size: 1.5, metal: 'gold' } },
    });
    loaded.surface.setJewelry(settings);
    const ring = loaded.surface.jewelry!.root.getObjectByName('jewelry_labret')!;
    const original = ring.quaternion.clone();
    for (let i = 0; i < 10; i++) loaded.surface.setJewelry(settings);
    expect(ring.quaternion.equals(original)).toBe(true);
    loaded.surface.setJewelry(jewelrySettings({ ...settings, individual: { labret: { size: 0.6, metal: 'gold' } } }));
    expect(ring.quaternion.angleTo(original)).toBeGreaterThan(0.01);
    loaded.surface.setFaceProfile(withFaceParameter(neutralFaceProfile(), 'lipVolume', 1));
    loaded.surface.setJewelry(settings);
    loaded.surface.setFaceProfile(neutralFaceProfile());
    expect(ring.quaternion.equals(original)).toBe(true);
  } finally {
    loaded.surface.dispose();
  }
});

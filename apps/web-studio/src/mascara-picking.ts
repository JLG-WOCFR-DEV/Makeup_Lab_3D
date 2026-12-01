import * as THREE from 'three/webgpu';
import { closestSurfaceHit } from './closest-surface-hit';
import type { EyelashBinding } from './eyelash-fibres';

export type MascaraContactModel = 'mascara-contact-v1' | 'mascara-contact-v2';
/**
 * Portée du goupillon autour d'un brin visible. v1 : pointe fine (6 px CSS, 1,2 mm). v2 : goupillon large, qui garde le
 * contact pendant le zigzag à la racine puis le tiré vers les pointes (14 px CSS, 2,5 mm). Le modèle ne change que la
 * recherche du contact : les gestes enregistrés portent leurs UV et ne sont jamais réinterprétés.
 */
export const MASCARA_CONTACT: Record<
  MascaraContactModel,
  { radiusPixels: number; maxPixels: number; worldLimitM: number }
> = {
  'mascara-contact-v1': { radiusPixels: 6, maxPixels: 8, worldLimitM: 0.0012 },
  'mascara-contact-v2': { radiusPixels: 14, maxPixels: 16, worldLimitM: 0.0025 },
};
export interface MascaraPickOptions {
  camera: THREE.Camera;
  viewportHeight: number;
  radiusPixels?: number;
  model?: MascaraContactModel;
}

/** Contact du goupillon : réservé aux cils, sans modifier leur atlas ni le journal. */
export function mascaraSurfaceHit(
  ray: THREE.Raycaster,
  root: THREE.Object3D,
  skin: THREE.Mesh,
  options: MascaraPickOptions,
): THREE.Intersection | undefined {
  const direct = closestSurfaceHit(ray, root, skin);
  if (isLash(direct?.object)) return direct;
  if (!(options.viewportHeight > 0)) return undefined;
  const camera = options.camera,
    cameraDirection = camera.getWorldDirection(new THREE.Vector3()),
    cameraPosition = camera.getWorldPosition(new THREE.Vector3());
  const perspective =
    camera instanceof THREE.PerspectiveCamera
      ? (Math.tan(THREE.MathUtils.degToRad(camera.getEffectiveFOV()) / 2) * 2) / options.viewportHeight
      : 0;
  const orthographic =
    camera instanceof THREE.OrthographicCamera
      ? (camera.top - camera.bottom) / camera.zoom / options.viewportHeight
      : 0;
  const contact = MASCARA_CONTACT[options.model ?? 'mascara-contact-v1'];
  const pixels = Math.min(contact.maxPixels, Math.max(0, options.radiusPixels ?? contact.radiusPixels));
  // Le GLB est en mètres avant la normalisation du groupe avatar par le Studio.
  // Ce plafond empêche de saisir des cils distants en dézoomant.
  const worldLimit = (contact.worldLimitM * root.getWorldScale(new THREE.Vector3()).length()) / Math.sqrt(3);
  const far = Math.min(ray.far, direct?.distance ?? Infinity);
  const from = new THREE.Vector3(),
    to = new THREE.Vector3(),
    vertex = new THREE.Vector3(),
    onRay = new THREE.Vector3(),
    onSegment = new THREE.Vector3();
  const candidates: { mesh: THREE.Mesh; ring: number; sides: number; t: number; gap: number; distance: number }[] = [];
  root.traverse(object => {
    if (
      !(object instanceof THREE.Mesh) ||
      !isLash(object) ||
      !object.userData.paintLashes ||
      !ray.layers.test(object.layers)
    )
      return;
    for (let parent: THREE.Object3D | null = object; parent; parent = parent.parent) if (!parent.visible) return;
    const binding = object.geometry.userData.eyelashBinding as EyelashBinding | undefined;
    const count = object.geometry.userData.eyelashes?.count as number | undefined;
    if (!binding || !count) return;
    const rings = object.geometry.getAttribute('position').count / binding.sides,
      perStrand = rings / count;
    const centre = (ring: number, result: THREE.Vector3) => {
      result.set(0, 0, 0);
      for (let spoke = 0; spoke < binding.sides; spoke++)
        result.add(object.getVertexPosition(ring * binding.sides + spoke, vertex));
      result.multiplyScalar(1 / binding.sides).applyMatrix4(object.matrixWorld);
    };
    for (let ring = 0; ring < rings - 1; ring++) {
      if (ring % perStrand === perStrand - 1) continue;
      if (ring % perStrand === 0) centre(ring, from);
      else from.copy(to);
      centre(ring + 1, to);
      const gap = ray.ray.distanceSqToSegment(from, to, onRay, onSegment);
      const distance = onRay.distanceTo(ray.ray.origin);
      if (distance < ray.near || distance > far + 1e-7) continue;
      const depth = vertex.copy(onRay).sub(cameraPosition).dot(cameraDirection);
      const radius = Math.min(worldLimit, pixels * (perspective ? Math.max(0, depth) * perspective : orthographic));
      if (gap > radius * radius || !radius) continue;
      const length = from.distanceToSquared(to),
        t = length
          ? ((onSegment.x - from.x) * (to.x - from.x) +
              (onSegment.y - from.y) * (to.y - from.y) +
              (onSegment.z - from.z) * (to.z - from.z)) /
            length
          : 0;
      candidates.push({ mesh: object, ring, sides: binding.sides, t, gap, distance });
    }
  });
  // La distance latérale prime : aucune sélection de l'autre rangée par simple proximité en profondeur.
  candidates.sort((a, b) => a.gap - b.gap || a.distance - b.distance);
  for (const candidate of candidates.slice(0, 12)) {
    const { mesh, ring, sides, t } = candidate,
      a = ring * sides,
      b = a + 1,
      c = a + sides;
    const va = mesh.getVertexPosition(a, new THREE.Vector3()),
      vb = mesh.getVertexPosition(b, new THREE.Vector3()),
      vc = mesh.getVertexPosition(c, new THREE.Vector3());
    const point = va.clone().lerp(vc, t).applyMatrix4(mesh.matrixWorld);
    // Recontrôler le vrai rayon vers la fibre décalée, pas seulement la profondeur du pointeur.
    // Cela exclut crâne, paupière, globe et accessoires qui cachent le brin voisin.
    const direction = point.clone().sub(ray.ray.origin),
      distance = direction.length();
    const visibility = new THREE.Raycaster(
      ray.ray.origin,
      direction.normalize(),
      ray.near,
      Math.min(ray.far, distance + 1e-7),
    );
    visibility.layers.mask = ray.layers.mask;
    const obstacle = closestSurfaceHit(visibility, root, skin);
    if (obstacle && !isLash(obstacle.object) && obstacle.distance < distance - 1e-7) continue;
    if (isLash(obstacle?.object)) return obstacle;
    return {
      distance,
      point,
      object: mesh,
      face: { a, b, c, normal: new THREE.Triangle(va, vb, vc).getNormal(new THREE.Vector3()), materialIndex: 0 },
    };
  }
  return undefined;
}

function isLash(object?: THREE.Object3D) {
  return (
    object instanceof THREE.Mesh &&
    !Array.isArray(object.material) &&
    object.material.userData.makeupSurface === 'eyelashes'
  );
}

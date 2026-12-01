import * as THREE from 'three/webgpu';

/** La peau borne la recherche d'obstacles, sans contourner leurs filtres alpha.
 * Le second parcours natif conserve l'ordre des égalités, les layers et les
 * raycasts particuliers (cils, bijoux, fibres). `far` est toujours restauré. */
export function closestSurfaceHit(ray: THREE.Raycaster, root: THREE.Object3D, skin: THREE.Mesh) {
  const far = ray.far;
  try {
    const hit = ray.intersectObject(skin, false)[0];
    if (hit) ray.far = Math.min(far, hit.distance + 1e-7);
    return ray.intersectObject(root, true)[0];
  } finally {
    ray.far = far;
  }
}

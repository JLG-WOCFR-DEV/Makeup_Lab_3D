import * as THREE from 'three/webgpu';
import type { CanonicalUV } from '../../../packages/domain/src';

/** Un triangle entier doit appartenir à un îlot ; aucune interpolation à travers une couture. */
export function paintUVAttribute(hit: THREE.Intersection, canonical: boolean): { name: string; invertV: boolean } | null {
  if (!(hit.object instanceof THREE.Mesh) || !hit.face) return null;
  const geometry = hit.object.geometry, ids = [hit.face.a, hit.face.b, hit.face.c];
  const candidates = (hit.object.material as THREE.Material).userData?.makeupSurface === 'eyelashes' ? [{ name: 'makeupUV', invertV: false }]
    : canonical ? [{ name: 'uv', invertV: false }] : [{ name: geometry.hasAttribute('lidUV') ? 'lidUV' : 'uv1', invertV: true }, { name: 'neckUV', invertV: false }];
  for (const candidate of candidates) {
    const uv = geometry.getAttribute(candidate.name);
    if (!uv || !ids.every(i => uv.getX(i) >= 0 && uv.getX(i) <= 1 && uv.getY(i) >= 0 && uv.getY(i) <= 1)) continue;
    if (candidate.name === 'neckUV' && ids.some(i => geometry.getAttribute('neckPaintValid').getX(i) < 1)) continue;
    // La couture du cylindre arrière ne peut pas relier les deux bords de l’îlot.
    if (candidate.name === 'neckUV' && Math.max(...ids.map(i => uv.getX(i))) - Math.min(...ids.map(i => uv.getX(i))) > .07) continue;
    return candidate;
  }
  return null;
}

export function surfacePaintUV(hit: THREE.Intersection, canonical: boolean): CanonicalUV | null {
  const mapping = paintUVAttribute(hit, canonical);
  if (!mapping || !(hit.object instanceof THREE.Mesh) || !hit.face) return null;
  const mesh = hit.object, geometry = mesh.geometry, uv = geometry.getAttribute(mapping.name);
  const ids = [hit.face.a, hit.face.b, hit.face.c];
  // Sommets déformés par les morphs : le rayon a touché le triangle affiché, pas celui du repos.
  const weights = THREE.Triangle.getBarycoord(mesh.worldToLocal(hit.point.clone()), ...ids.map(i => mesh.getVertexPosition(i, new THREE.Vector3())) as [THREE.Vector3, THREE.Vector3, THREE.Vector3], new THREE.Vector3());
  if (!weights) return null;
  const w = weights.toArray(), u = ids.reduce((sum, id, n) => sum + uv.getX(id) * w[n]!, 0), v = ids.reduce((sum, id, n) => sum + uv.getY(id) * w[n]!, 0);
  return { u, v: mapping.invertV ? 1 - v : v };
}

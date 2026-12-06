import { OUTER_SKIN, isOuterSkinPoint, outerSkinUV } from '../../../packages/domain/src/outer-skin';
import * as THREE from 'three/webgpu';
import type { CanonicalUV } from '../../../packages/domain/src';

/** Un triangle entier doit appartenir à un îlot ; aucune interpolation à travers une couture. */
export function paintUVAttribute(hit: THREE.Intersection, canonical: boolean) {
  if (!(hit.object instanceof THREE.Mesh) || !hit.face) return null;
  const allowOuter = hit.uv ? !!outerSkinUV(hit.uv.x, hit.uv.y) : true;
  return trianglePaintAttribute(hit.object, [hit.face.a, hit.face.b, hit.face.c], canonical, allowOuter);
}
function trianglePaintAttribute(mesh: THREE.Mesh, ids: number[], canonical: boolean, allowOuter = true) {
  const geometry = mesh.geometry;
  const candidates =
    (mesh.material as THREE.Material).userData?.makeupSurface === 'eyelashes'
      ? [{ name: 'makeupUV', invertV: false }]
      : canonical
        ? [{ name: 'uv', invertV: false }]
        : [
            { name: geometry.hasAttribute('lidUV') ? 'lidUV' : 'uv1', invertV: true },
            ...(geometry.userData.boundaryAccess ? [{ name: 'alarUV', invertV: true }] : []),
            { name: 'neckUV', invertV: false },
            ...(geometry.userData.boundaryAccess ? [{ name: 'neckSeamUV', invertV: false }] : []),
            ...(geometry.userData.outerSkinAccess && allowOuter ? [{ name: 'uv', invertV: false, outer: true }] : []),
            ...(geometry.userData.boundaryAccess ? [{ name: 'boundaryUV', invertV: true }] : []),
          ];
  for (const candidate of candidates) {
    const uv = geometry.getAttribute(candidate.name);
    if (!uv || !ids.every(i => uv.getX(i) >= 0 && uv.getX(i) <= 1 && uv.getY(i) >= 0 && uv.getY(i) <= 1)) continue;
    if (candidate.name === 'neckUV' && ids.some(i => geometry.getAttribute('neckPaintValid').getX(i) < 1)) continue;
    // La couture du cylindre arrière ne peut pas relier les deux bords de l’îlot.
    if (
      (candidate.name === 'neckUV' || candidate.name === 'neckSeamUV') &&
      Math.max(...ids.map(i => uv.getX(i))) - Math.min(...ids.map(i => uv.getX(i))) > 0.07
    )
      continue;
    return { ...candidate, outer: 'outer' in candidate && candidate.outer === true };
  }
  return null;
}

/** Inverse du picking : mêmes coordonnées, exclusions et sommets déformés.
 * Repérage ponctuel pour les preuves ; ne pas appeler dans la boucle de rendu. */
/** Triangle de peau affiché qui contient le point de peinture, avec ses poids barycentriques (face-gems-v1). */
export interface PaintAnchor {
  ids: [number, number, number];
  weights: [number, number, number];
}
export function surfacePaintAnchor(mesh: THREE.Mesh, point: CanonicalUV, canonical: boolean): PaintAnchor | null {
  if (![point.u, point.v].every(value => Number.isFinite(value) && value >= 0 && value <= 1)) return null;
  const geometry = mesh.geometry,
    index = geometry.index,
    position = geometry.getAttribute('position');
  if (!position) return null;
  const count = index?.count ?? position.count,
    sample = new THREE.Vector3(),
    weights = new THREE.Vector3();
  const a = new THREE.Vector3(),
    b = new THREE.Vector3(),
    c = new THREE.Vector3();
  for (let offset = 0; offset < count; offset += 3) {
    const ids = [0, 1, 2].map(corner => (index ? index.getX(offset + corner) : offset + corner));
    const mapping = trianglePaintAttribute(mesh, ids, canonical, isOuterSkinPoint(point));
    if (!mapping) continue;
    const coords = geometry.getAttribute(mapping.name);
    a.set(coords.getX(ids[0]!), coords.getY(ids[0]!), 0);
    b.set(coords.getX(ids[1]!), coords.getY(ids[1]!), 0);
    c.set(coords.getX(ids[2]!), coords.getY(ids[2]!), 0);
    if (mapping.outer) {
      const u = (point.u - OUTER_SKIN.u0) / OUTER_SKIN.size,
        v = 1 - (point.v - OUTER_SKIN.v0) / OUTER_SKIN.size;
      if (!outerSkinUV(u, v)) continue;
      sample.set(u, v, 0);
    } else sample.set(point.u, mapping.invertV ? 1 - point.v : point.v, 0);
    if (!THREE.Triangle.getBarycoord(sample, a, b, c, weights) || Math.min(weights.x, weights.y, weights.z) < -1e-6)
      continue;
    return { ids: [ids[0]!, ids[1]!, ids[2]!], weights: [weights.x, weights.y, weights.z] };
  }
  return null;
}
/** Point local du triangle déformé (morphs appliqués) d'une ancre, et sa normale géométrique. */
export function anchorPoint(
  mesh: THREE.Mesh,
  anchor: PaintAnchor,
  target = new THREE.Vector3(),
  normal?: THREE.Vector3,
  scratch: [THREE.Vector3, THREE.Vector3, THREE.Vector3] = [
    new THREE.Vector3(),
    new THREE.Vector3(),
    new THREE.Vector3(),
  ],
) {
  target.set(0, 0, 0);
  for (let corner = 0; corner < 3; corner++)
    target.addScaledVector(mesh.getVertexPosition(anchor.ids[corner]!, scratch[corner]!), anchor.weights[corner]!);
  if (normal) {
    const [a, b, c] = scratch;
    normal.subVectors(c, b).cross(a.sub(b)).normalize();
  }
  return target;
}

export function surfacePaintPoint(mesh: THREE.Mesh, point: CanonicalUV, canonical: boolean): THREE.Vector3 | null {
  const anchor = surfacePaintAnchor(mesh, point, canonical);
  return anchor ? anchorPoint(mesh, anchor).applyMatrix4(mesh.matrixWorld) : null;
}

export function surfacePaintUV(hit: THREE.Intersection, canonical: boolean): CanonicalUV | null {
  const mapping = paintUVAttribute(hit, canonical);
  if (!mapping || !(hit.object instanceof THREE.Mesh) || !hit.face) return null;
  const mesh = hit.object,
    geometry = mesh.geometry,
    uv = geometry.getAttribute(mapping.name);
  const ids = [hit.face.a, hit.face.b, hit.face.c];
  // Sommets déformés par les morphs : le rayon a touché le triangle affiché, pas celui du repos.
  const weights = THREE.Triangle.getBarycoord(
    mesh.worldToLocal(hit.point.clone()),
    ...(ids.map(i => mesh.getVertexPosition(i, new THREE.Vector3())) as [THREE.Vector3, THREE.Vector3, THREE.Vector3]),
    new THREE.Vector3(),
  );
  if (!weights) return null;
  const w = weights.toArray(),
    u = ids.reduce((sum, id, n) => sum + uv.getX(id) * w[n]!, 0),
    v = ids.reduce((sum, id, n) => sum + uv.getY(id) * w[n]!, 0);
  return mapping.outer ? outerSkinUV(u, v) : { u, v: mapping.invertV ? 1 - v : v };
}

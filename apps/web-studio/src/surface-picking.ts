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
/**
 * Triangles de peau d'une petite zone de l'atlas, gardés pour y chercher beaucoup de points (liner-guide-v1). À refaire
 * quand le maillage ou ses coordonnées de peinture changent : `fits()` le dit.
 */
export class PaintAnchorIndex {
  private readonly ids: number[] = [];
  private readonly coords: number[] = [];
  private readonly key: string;
  constructor(
    readonly mesh: THREE.Mesh,
    boxes: readonly { u0: number; u1: number; v0: number; v1: number }[],
  ) {
    const { index } = mesh.geometry,
      count = index?.count ?? mesh.geometry.getAttribute('position').count;
    this.key = PaintAnchorIndex.keyOf(mesh);
    for (let offset = 0; offset < count; offset += 3) {
      const ids = [0, 1, 2].map(corner => (index ? index.getX(offset + corner) : offset + corner)),
        mapping = trianglePaintAttribute(mesh, ids, false, false);
      if (!mapping || mapping.outer) continue;
      const attribute = mesh.geometry.getAttribute(mapping.name),
        u = ids.map(id => attribute.getX(id)),
        v = ids.map(id => (mapping.invertV ? 1 - attribute.getY(id) : attribute.getY(id)));
      if (
        !boxes.some(
          box =>
            Math.min(...u) <= box.u1 &&
            Math.max(...u) >= box.u0 &&
            Math.min(...v) <= box.v1 &&
            Math.max(...v) >= box.v0,
        )
      )
        continue;
      this.ids.push(...ids);
      this.coords.push(u[0]!, v[0]!, u[1]!, v[1]!, u[2]!, v[2]!);
    }
  }
  private static keyOf(mesh: THREE.Mesh) {
    const { geometry } = mesh;
    return ['position', 'uv1', 'lidUV', 'alarUV', 'boundaryUV']
      .map(name => {
        const attribute = geometry.getAttribute(name) as THREE.BufferAttribute | undefined;
        return String(attribute?.version ?? '-');
      })
      .concat(String(!!geometry.userData.boundaryAccess))
      .join();
  }
  fits(mesh: THREE.Mesh) {
    return mesh === this.mesh && PaintAnchorIndex.keyOf(mesh) === this.key;
  }
  get size() {
    return this.ids.length / 3;
  }
  /** Triangles gardés : sommets et coordonnées d'atlas `[u, v]` des trois coins. */
  triangles = () =>
    Array.from({ length: this.size }, (_, t) => ({
      ids: this.ids.slice(t * 3, t * 3 + 3),
      coords: this.coords.slice(t * 6, t * 6 + 6),
    }));
  find({ u, v }: CanonicalUV): PaintAnchor | null {
    const c = this.coords;
    for (let t = 0, o = 0; o < c.length; t += 3, o += 6) {
      const ax = c[o]! - c[o + 4]!,
        ay = c[o + 1]! - c[o + 5]!,
        bx = c[o + 2]! - c[o + 4]!,
        by = c[o + 3]! - c[o + 5]!,
        area = ax * by - ay * bx;
      if (Math.abs(area) < 1e-14) continue;
      const px = u - c[o + 4]!,
        py = v - c[o + 5]!,
        a = (px * by - py * bx) / area,
        b = (ax * py - ay * px) / area;
      if (a < -1e-6 || b < -1e-6 || a + b > 1 + 1e-6) continue;
      return { ids: [this.ids[t]!, this.ids[t + 1]!, this.ids[t + 2]!], weights: [a, b, 1 - a - b] };
    }
    return null;
  }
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

/** Point de peau à l'écran, en coordonnées de fenêtre. */
export interface SkinSpot {
  x: number;
  y: number;
  /** Tourné vers la caméra. */
  front: boolean;
}
const spotPoint = new THREE.Vector3(),
  spotNormal = new THREE.Vector3(),
  spotEye = new THREE.Vector3();
export function skinSpot(
  { mesh, camera, canvas }: { mesh: THREE.Mesh; camera: THREE.Camera; canvas: HTMLCanvasElement },
  anchor: PaintAnchor,
): SkinSpot {
  const rect = canvas.getBoundingClientRect(),
    point = anchorPoint(mesh, anchor, spotPoint, spotNormal).applyMatrix4(mesh.matrixWorld);
  spotNormal.transformDirection(mesh.matrixWorld);
  spotEye.setFromMatrixPosition(camera.matrixWorld).sub(point);
  const front = spotNormal.dot(spotEye) > 0;
  point.project(camera);
  return {
    x: rect.left + ((point.x + 1) / 2) * rect.width,
    y: rect.top + ((1 - point.y) / 2) * rect.height,
    front,
  };
}

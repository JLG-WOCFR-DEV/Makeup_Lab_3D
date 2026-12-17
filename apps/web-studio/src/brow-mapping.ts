import * as THREE from 'three/webgpu';
import type { CanonicalUV } from '../../../packages/domain/src';
import { regionClassifier, regionGrid, type CanonicalFace } from '../../../packages/face-canonical/src/model';

/**
 * brow-mapping-v2 (17 décembre, à la demande de l'utilisateur) : les grands sourcils (Denses, Clairsemés, Droits
 * épais) dépassent la bande des sourcils du masque ; leurs poils hors bande ne lisaient aucun gel. Chaque sommet
 * hors bande reçoit, dans un attribut à part (`browCosmeticUV`), le centre de cellule de la bande le plus proche
 * (grille des sourcils, 2048², cellules classées comme le masque : par leur centre). Seul le gel (GPU et CPU) lit
 * cet attribut ; `browCanonicalUV` reste celui de la v1, que le coiffage, les brins et les interactions rejouent
 * depuis le journal. La bande est celle du masque le plus large (queues de sourcils v8/v9) : une étude plus ancienne
 * garde au moins la couverture de la v1. Au-delà de `reach` en UV, un sommet n'est pas rattaché.
 * Modifier ces constantes exige un nouveau modèle versionné.
 */
export const BROW_MAPPING_V2 = { model: 'brow-mapping-v2', mask: 'p1-regions-v9', cells: 2048, reach: 0.05 } as const;
/** Côté des paniers de recherche, en UV. */
const BUCKET = 0.01;
/** Centres de cellules de la bande par visage canonique : partagés entre avatars et styles. */
const BAND_CELLS = new WeakMap<CanonicalFace, Map<number, number[]>>();

interface Triangle {
  triangle: THREE.Triangle;
  coordinates: THREE.Vector2[];
  bounds: THREE.Box3;
  centre: THREE.Vector3;
}
interface Branch {
  bounds: THREE.Box3;
  triangles?: Triangle[];
  left?: Branch;
  right?: Branch;
}

const boxDistance = (box: THREE.Box3, point: THREE.Vector3) => {
  const dx = Math.max(box.min.x - point.x, 0, point.x - box.max.x),
    dy = Math.max(box.min.y - point.y, 0, point.y - box.max.y),
    dz = Math.max(box.min.z - point.z, 0, point.z - box.max.z);
  return dx * dx + dy * dy + dz * dz;
};
function build(triangles: Triangle[]): Branch {
  const bounds = new THREE.Box3();
  for (const triangle of triangles) bounds.union(triangle.bounds);
  if (triangles.length <= 16) return { bounds, triangles };
  const extent = bounds.getSize(new THREE.Vector3()),
    axis = extent.x > extent.y ? (extent.x > extent.z ? 'x' : 'z') : extent.y > extent.z ? 'y' : 'z';
  triangles.sort((a, b) => a.centre[axis] - b.centre[axis]);
  const half = Math.floor(triangles.length / 2);
  return { bounds, left: build(triangles.slice(0, half)), right: build(triangles.slice(half)) };
}

/**
 * Correspondance locale immuable dans la peau NEUTRE. Les cartes et leurs UV0 Epic ne bougent pas.
 * Une projection au triangle le plus proche interpole UV1, puis inverse V une seule fois vers le look.
 * Le BVH ne couvre que les bandes des sourcils ; il n'est jamais consulté par frame ou au pinceau.
 */
export class BrowMapping {
  private tree: Branch;
  private inBand: (uv: CanonicalUV) => boolean;
  private face: CanonicalFace;
  constructor(root: THREE.Object3D, skin: THREE.Mesh, face: CanonicalFace) {
    const classify = regionClassifier(face, BROW_MAPPING_V2.mask);
    this.inBand = uv => !!classify(uv)?.endsWith('Eyebrow');
    this.face = face;
    root.updateMatrixWorld(true);
    const transform = root.matrixWorld.clone().invert().multiply(skin.matrixWorld);
    const geometry = skin.geometry,
      positions = geometry.getAttribute('position'),
      coords = geometry.getAttribute('uv1'),
      index = geometry.index;
    if (!coords || !index) throw new Error('Peau sans correspondance canonique pour les sourcils.');
    const bands = [
      [70, 63, 105, 66, 107, 55, 65, 52, 53, 46],
      [300, 293, 334, 296, 336, 285, 295, 282, 283, 276],
    ].map(ids => {
      const box = new THREE.Box2();
      for (const id of ids) box.expandByPoint(new THREE.Vector2(face.uv[id * 2]!, face.uv[id * 2 + 1]!));
      return box.expandByScalar(0.035);
    });
    const triangles: Triangle[] = [];
    for (let i = 0; i < index.count; i += 3) {
      const ids = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
      const coordinates = ids.map(id => new THREE.Vector2(coords.getX(id), 1 - coords.getY(id)));
      if (coordinates.some(p => !Number.isFinite(p.x + p.y) || p.x < 0 || p.x > 1 || p.y < 0 || p.y > 1)) continue;
      const uvBounds = new THREE.Box2().setFromPoints(coordinates);
      if (!bands.some(band => band.intersectsBox(uvBounds))) continue;
      const vertices = ids.map(id => new THREE.Vector3().fromBufferAttribute(positions, id).applyMatrix4(transform));
      const triangle = new THREE.Triangle(vertices[0]!, vertices[1]!, vertices[2]!);
      if (triangle.getArea() < 1e-14) continue;
      triangles.push({
        triangle,
        coordinates,
        bounds: new THREE.Box3().setFromPoints(vertices),
        centre: triangle.getMidpoint(new THREE.Vector3()),
      });
    }
    if (!triangles.length) throw new Error('Bandes canoniques des sourcils absentes.');
    this.tree = build(triangles);
  }
  project(point: THREE.Vector3) {
    let distance = Infinity,
      winner: Triangle | undefined;
    const nearest = new THREE.Vector3(),
      scratch = new THREE.Vector3();
    const visit = (branch: Branch) => {
      if (boxDistance(branch.bounds, point) > distance) return;
      if (branch.triangles) {
        for (const candidate of branch.triangles) {
          if (boxDistance(candidate.bounds, point) > distance) continue;
          candidate.triangle.closestPointToPoint(point, scratch);
          const d = scratch.distanceToSquared(point);
          if (d < distance) {
            distance = d;
            nearest.copy(scratch);
            winner = candidate;
          }
        }
      } else {
        const left = branch.left!,
          right = branch.right!;
        if (boxDistance(left.bounds, point) <= boxDistance(right.bounds, point)) {
          visit(left);
          visit(right);
        } else {
          visit(right);
          visit(left);
        }
      }
    };
    visit(this.tree);
    // Les fits locaux sont à 0,25–2,5 mm de la peau ; une marge de 15 mm borne tout échec anatomique.
    if (!winner || distance > 0.015 ** 2) throw new Error('Cartes de sourcils trop éloignées de la peau canonique.');
    const weights = winner.triangle.getBarycoord(nearest, scratch);
    if (!weights) throw new Error('Triangle de sourcil dégénéré.');
    const [a, b, c] = winner.coordinates as [THREE.Vector2, THREE.Vector2, THREE.Vector2];
    return {
      u: a.x * weights.x + b.x * weights.y + c.x * weights.z,
      v: a.y * weights.x + b.y * weights.y + c.y * weights.z,
      distance: Math.sqrt(distance),
    };
  }
  /** Centres des cellules de la bande (grilles de région du masque), rangés par panier ; construits au premier rattachement d'un visage. */
  private bandCells() {
    const cached = BAND_CELLS.get(this.face);
    if (cached) return cached;
    const buckets = new Map<number, number[]>(),
      n = BROW_MAPPING_V2.cells;
    for (const region of ['rightEyebrow', 'leftEyebrow'] as const) {
      const grid = regionGrid(this.face, BROW_MAPPING_V2.mask, region, n);
      for (let y = 0; y < grid.height; y++)
        for (let x = 0; x < grid.width; x++) {
          if (!grid.mask[y * grid.width + x]) continue;
          const u = (grid.x0 + x + 0.5) / n,
            v = 1 - (grid.y0 + y + 0.5) / n,
            key = Math.floor(u / BUCKET) * 4096 + Math.floor(v / BUCKET);
          const bucket = buckets.get(key);
          if (bucket) bucket.push(u, v);
          else buckets.set(key, [u, v]);
        }
    }
    BAND_CELLS.set(this.face, buckets);
    return buckets;
  }
  /** brow-mapping-v2 : le centre de cellule de la bande le plus proche, ou `null` au-delà de `reach`. */
  snap(uv: CanonicalUV): CanonicalUV | null {
    if (this.inBand(uv)) return uv;
    const buckets = this.bandCells(),
      bu = Math.floor(uv.u / BUCKET),
      bv = Math.floor(uv.v / BUCKET);
    let best: CanonicalUV | null = null,
      distance = BROW_MAPPING_V2.reach ** 2;
    // Anneaux de paniers : on s'arrête dès qu'aucun panier plus lointain ne peut battre le meilleur point.
    for (let ring = 0; ring * BUCKET <= BROW_MAPPING_V2.reach + BUCKET; ring++) {
      if (best && ((ring - 1) * BUCKET) ** 2 > distance) break;
      for (let du = -ring; du <= ring; du++)
        for (let dv = -ring; dv <= ring; dv++) {
          if (Math.max(Math.abs(du), Math.abs(dv)) !== ring) continue;
          const bucket = buckets.get((bu + du) * 4096 + bv + dv);
          if (!bucket) continue;
          for (let k = 0; k < bucket.length; k += 2) {
            const d = (bucket[k]! - uv.u) ** 2 + (bucket[k + 1]! - uv.v) ** 2;
            if (d < distance) {
              distance = d;
              best = { u: bucket[k]!, v: bucket[k + 1]! };
            }
          }
        }
    }
    return best;
  }
  bind(meshes: THREE.Mesh[]) {
    let maxDistance = 0;
    for (const mesh of meshes) {
      const positions = mesh.geometry.getAttribute('position'),
        coordinates = new Float32Array(positions.count * 2),
        cosmetic = new Float32Array(positions.count * 2),
        point = new THREE.Vector3();
      let snapped = 0,
        unreached = 0;
      for (let i = 0; i < positions.count; i++) {
        const mapped = this.project(point.fromBufferAttribute(positions, i));
        coordinates[i * 2] = mapped.u;
        coordinates[i * 2 + 1] = mapped.v;
        maxDistance = Math.max(maxDistance, mapped.distance);
        // Classer le point tel qu'il est stocké (Float32), comme le lisent le gel et les tests.
        const stored = { u: coordinates[i * 2]!, v: coordinates[i * 2 + 1]! },
          reach = this.snap(stored);
        if (reach !== stored) {
          if (reach) snapped++;
          else unreached++;
        }
        cosmetic[i * 2] = reach?.u ?? stored.u;
        cosmetic[i * 2 + 1] = reach?.v ?? stored.v;
      }
      mesh.geometry.setAttribute('browCanonicalUV', new THREE.BufferAttribute(coordinates, 2));
      mesh.geometry.setAttribute('browCosmeticUV', new THREE.BufferAttribute(cosmetic, 2));
      mesh.geometry.userData.browMapping = { model: BROW_MAPPING_V2.model, snapped, unreached };
    }
    return maxDistance;
  }
}

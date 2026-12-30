import * as THREE from 'three/webgpu';
import type { CanonicalUV } from '../../../packages/domain/src';
import type { PaintAnchorIndex } from './surface-picking';

export interface SkinBox {
  u0: number;
  u1: number;
  v0: number;
  v1: number;
}
export interface SkinGrid {
  /** Peau au point demandé, en mm ; près d'un bord, les seuls voisins connus. `null` hors de la peau. */
  read(uv: CanonicalUV, target?: THREE.Vector3): THREE.Vector3 | null;
  /** Point atteint en parcourant `mm` sur la peau depuis `from`, dans la direction UV `way`. */
  climb(from: CanonicalUV, way: CanonicalUV, mm: number): CanonicalUV;
}
export const SKIN_GRID_STEP = 0.0005;
const STEP = SKIN_GRID_STEP;

/** Millimètres par unité du maillage : la scène compte 100 unités par mètre. */
export const skinUnit = ({ mesh }: PaintAnchorIndex) => new THREE.Vector3().setFromMatrixScale(mesh.matrixWorld).x * 10;

/**
 * Peau d'une petite zone dépliée sur une grille : position au repos (sans expression, forme du visage comprise) en mm.
 * Les guides y lisent leurs longueurs sans parcourir le maillage à chaque image. `flip` lit le côté gauche dans le repère
 * du droit.
 */
export function skinGrid(index: PaintAnchorIndex, box: SkinBox, unit: number, flip = false): SkinGrid {
  const columns = Math.round((box.u1 - box.u0) / STEP) + 1,
    rows = Math.round((box.v1 - box.v0) / STEP) + 1,
    grid = new Float32Array(columns * rows * 3).fill(Number.NaN),
    position = index.mesh.geometry.getAttribute('position'),
    corners = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()] as const;
  for (const { ids, coords } of index.triangles()) {
    const u = [0, 2, 4].map(i => (flip ? 1 - coords[i]! : coords[i]!)),
      v = [1, 3, 5].map(i => coords[i]!),
      area = (u[0]! - u[2]!) * (v[1]! - v[2]!) - (v[0]! - v[2]!) * (u[1]! - u[2]!);
    if (Math.abs(area) < 1e-14) continue;
    const x0 = Math.max(0, Math.ceil((Math.min(...u) - box.u0) / STEP)),
      x1 = Math.min(columns - 1, Math.floor((Math.max(...u) - box.u0) / STEP)),
      y0 = Math.max(0, Math.ceil((Math.min(...v) - box.v0) / STEP)),
      y1 = Math.min(rows - 1, Math.floor((Math.max(...v) - box.v0) / STEP));
    if (x0 > x1 || y0 > y1) continue;
    corners.forEach((corner, i) => corner.fromBufferAttribute(position, ids[i]!).multiplyScalar(unit));
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const px = box.u0 + x * STEP - u[2]!,
          py = box.v0 + y * STEP - v[2]!,
          a = (px * (v[1]! - v[2]!) - py * (u[1]! - u[2]!)) / area,
          b = ((u[0]! - u[2]!) * py - (v[0]! - v[2]!) * px) / area,
          c = 1 - a - b;
        if (a < -1e-6 || b < -1e-6 || c < -1e-6) continue;
        const at = (y * columns + x) * 3;
        grid[at] = corners[0].x * a + corners[1].x * b + corners[2].x * c;
        grid[at + 1] = corners[0].y * a + corners[1].y * b + corners[2].y * c;
        grid[at + 2] = corners[0].z * a + corners[1].z * b + corners[2].z * c;
      }
  }
  const read = ({ u, v }: CanonicalUV, target = new THREE.Vector3()) => {
      const x = Math.min(columns - 1.001, Math.max(0, (u - box.u0) / STEP)),
        y = Math.min(rows - 1.001, Math.max(0, (v - box.v0) / STEP)),
        i = Math.floor(x),
        j = Math.floor(y);
      let total = 0;
      target.set(0, 0, 0);
      for (let corner = 0; corner < 4; corner++) {
        const right = corner & 1,
          top = corner >> 1,
          at = ((j + top) * columns + i + right) * 3,
          weight = (right ? x - i : 1 - x + i) * (top ? y - j : 1 - y + j);
        if (!weight || Number.isNaN(grid[at]!)) continue;
        total += weight;
        target.set(target.x + grid[at]! * weight, target.y + grid[at + 1]! * weight, target.z + grid[at + 2]! * weight);
      }
      return total ? target.multiplyScalar(1 / total) : null;
    },
    a = new THREE.Vector3(),
    b = new THREE.Vector3();
  return {
    read,
    climb(from, way, mm) {
      let done = 0,
        last = read(from, a) && a.clone();
      for (let h = STEP; h <= 0.05; h += STEP) {
        const uv = { u: from.u + way.u * h, v: from.v + way.v * h },
          next = read(uv, b),
          d = next && last ? next.distanceTo(last) : 0;
        if (done + d >= mm) {
          const back = h - STEP + (STEP * (mm - done)) / d;
          return { u: from.u + way.u * back, v: from.v + way.v * back };
        }
        done += d;
        if (next) last = next.clone();
      }
      return { u: from.u + way.u * 0.05, v: from.v + way.v * 0.05 };
    },
  };
}

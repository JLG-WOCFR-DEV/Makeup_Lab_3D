import * as THREE from 'three/webgpu';
import type { CanonicalUV } from '../../../packages/domain/src';
import { LINER_CORNER, type LinerSide, type LinerSkin, type LinerSkins } from './liner-guide';
import type { PaintAnchorIndex } from './surface-picking';

/** Zone de l'atlas couverte par le guide autour de chaque œil. */
const BOX = { u0: 0.2, u1: 0.43, v0: 0.6, v1: 0.72 };
export const LINER_BOXES = [BOX, { ...BOX, u0: 1 - BOX.u1, u1: 1 - BOX.u0 }];
const STEP = 0.0005,
  COLUMNS = Math.round((BOX.u1 - BOX.u0) / STEP) + 1,
  ROWS = Math.round((BOX.v1 - BOX.v0) / STEP) + 1;

/**
 * Peau d'un œil dépliée sur une grille : position au repos (yeux ouverts, sans expression, forme du visage comprise) en
 * mm, dans le repère de l'œil droit. Le guide y lit ses longueurs sans parcourir le maillage à chaque image.
 */
function restGrid({ mesh, triangles }: PaintAnchorIndex, side: LinerSide, unit: number) {
  const grid = new Float32Array(COLUMNS * ROWS * 3).fill(Number.NaN),
    position = mesh.geometry.getAttribute('position'),
    corners = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()] as const;
  for (const { ids, coords } of triangles()) {
    const u = [0, 2, 4].map(i => (side === 'right' ? coords[i]! : 1 - coords[i]!)),
      v = [1, 3, 5].map(i => coords[i]!),
      area = (u[0]! - u[2]!) * (v[1]! - v[2]!) - (v[0]! - v[2]!) * (u[1]! - u[2]!);
    if (Math.abs(area) < 1e-14) continue;
    const x0 = Math.max(0, Math.ceil((Math.min(...u) - BOX.u0) / STEP)),
      x1 = Math.min(COLUMNS - 1, Math.floor((Math.max(...u) - BOX.u0) / STEP)),
      y0 = Math.max(0, Math.ceil((Math.min(...v) - BOX.v0) / STEP)),
      y1 = Math.min(ROWS - 1, Math.floor((Math.max(...v) - BOX.v0) / STEP));
    if (x0 > x1 || y0 > y1) continue;
    corners.forEach((corner, i) => corner.fromBufferAttribute(position, ids[i]!).multiplyScalar(unit));
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const px = BOX.u0 + x * STEP - u[2]!,
          py = BOX.v0 + y * STEP - v[2]!,
          a = (px * (v[1]! - v[2]!) - py * (u[1]! - u[2]!)) / area,
          b = ((u[0]! - u[2]!) * py - (v[0]! - v[2]!) * px) / area,
          c = 1 - a - b;
        if (a < -1e-6 || b < -1e-6 || c < -1e-6) continue;
        const at = (y * COLUMNS + x) * 3;
        grid[at] = corners[0].x * a + corners[1].x * b + corners[2].x * c;
        grid[at + 1] = corners[0].y * a + corners[1].y * b + corners[2].y * c;
        grid[at + 2] = corners[0].z * a + corners[1].z * b + corners[2].z * c;
      }
  }
  return grid;
}

/** Place, en mm depuis le coin externe, de points réguliers de la tempe. */
function wingNodes(place: (uv: CanonicalUV) => readonly [number, number]) {
  const nodes: { uv: CanonicalUV; x: number; y: number }[] = [];
  for (let u = BOX.u0; u <= LINER_CORNER.u; u += 0.001)
    for (let v = BOX.v0; v <= BOX.v1; v += 0.001) {
      const [x, y] = place({ u, v });
      if (Number.isFinite(x)) nodes.push({ uv: { u, v }, x, y });
    }
  return nodes;
}

function sideSkin(grid: Float32Array): LinerSkin | null {
  /** Peau au point demandé ; près d'un bord, les seuls voisins connus. */
  const read = ({ u, v }: CanonicalUV, target = new THREE.Vector3()) => {
    const x = Math.min(COLUMNS - 1.001, Math.max(0, (u - BOX.u0) / STEP)),
      y = Math.min(ROWS - 1.001, Math.max(0, (v - BOX.v0) / STEP)),
      i = Math.floor(x),
      j = Math.floor(y);
    let total = 0;
    target.set(0, 0, 0);
    for (let corner = 0; corner < 4; corner++) {
      const right = corner & 1,
        top = corner >> 1,
        at = ((j + top) * COLUMNS + i + right) * 3,
        weight = (right ? x - i : 1 - x + i) * (top ? y - j : 1 - y + j);
      if (!weight || Number.isNaN(grid[at]!)) continue;
      total += weight;
      target.set(target.x + grid[at]! * weight, target.y + grid[at + 1]! * weight, target.z + grid[at + 2]! * weight);
    }
    return total ? target.multiplyScalar(1 / total) : null;
  };
  const corner = read(LINER_CORNER);
  if (!corner) return null;
  const a = new THREE.Vector3(),
    b = new THREE.Vector3(),
    place = (uv: CanonicalUV): readonly [number, number] => {
      const point = read(uv, a);
      if (!point) return [Number.NaN, Number.NaN];
      const rise = point.y - corner.y,
        out = Math.sqrt(Math.max(0, point.distanceToSquared(corner) - rise * rise));
      return [uv.u <= LINER_CORNER.u ? out : -out, rise];
    };
  let nodes: ReturnType<typeof wingNodes> | null = null;
  const solve = (out: number, rise: number, from: CanonicalUV) => {
    const d = 0.001;
    let best = LINER_CORNER,
      error = Infinity,
      uv = from;
    for (let i = 0; i < 30; i++) {
      const [x, y] = place(uv),
        ex = out - x,
        ey = rise - y,
        e = Math.hypot(ex, ey);
      if (e < error) [best, error] = [uv, e];
      if (!(e > 0.01)) break;
      const [xu, yu] = place({ u: uv.u - d, v: uv.v }),
        [xv, yv] = place({ u: uv.u, v: uv.v + d }),
        area = ((xu - x) * (yv - y) - (xv - x) * (yu - y)) / d;
      if (!(Math.abs(area) > 1e-6)) break;
      // Pas amorti : la grille n'est que linéaire par morceaux.
      uv = {
        u: Math.min(LINER_CORNER.u, Math.max(BOX.u0, uv.u - (0.8 * (ex * (yv - y) - ey * (xv - x))) / area)),
        v: Math.min(BOX.v1, Math.max(BOX.v0, uv.v + (0.8 * ((xu - x) * ey - (yu - y) * ex)) / area)),
      };
    }
    return best;
  };
  return {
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
    at(out, rise) {
      const miss = (uv: CanonicalUV) => {
          const [x, y] = place(uv);
          return Math.hypot(out - x, rise - y);
        },
        near = solve(out, rise, { u: LINER_CORNER.u - out / 400, v: LINER_CORNER.v + rise / 700 });
      if (miss(near) < 0.1) return near;
      // Peau repliée au coin de l'œil : repartir du nœud le plus proche de la cible, pas d'une pente moyenne.
      nodes ??= wingNodes(place);
      let best = near,
        error = miss(near);
      for (const { uv, x, y } of nodes) {
        const e = Math.hypot(out - x, rise - y);
        if (e < error) [best, error] = [uv, e];
      }
      const fine = solve(out, rise, best);
      return miss(fine) < error ? fine : best;
    },
    from: place,
  };
}

/** Repères en millimètres des deux yeux du visage affiché ; `null` si la peau n'y a pas de coordonnées. */
export function linerSkins(index: PaintAnchorIndex): LinerSkins | null {
  // La scène compte 100 unités par mètre.
  const unit = new THREE.Vector3().setFromMatrixScale(index.mesh.matrixWorld).x * 10,
    right = sideSkin(restGrid(index, 'right', unit)),
    left = sideSkin(restGrid(index, 'left', unit));
  return right && left ? { right, left } : null;
}

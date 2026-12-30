import * as THREE from 'three/webgpu';
import type { CanonicalUV } from '../../../packages/domain/src';
import { LINER_CORNER, type LinerSkin, type LinerSkins } from './liner-guide';
import { skinGrid, skinUnit, type SkinGrid } from './skin-grid';
import type { PaintAnchorIndex } from './surface-picking';

/** Zone de l'atlas couverte par le guide autour de chaque œil. */
const BOX = { u0: 0.2, u1: 0.43, v0: 0.6, v1: 0.72 };
export const LINER_BOXES = [BOX, { ...BOX, u0: 1 - BOX.u1, u1: 1 - BOX.u0 }];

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

function sideSkin({ read, climb }: SkinGrid): LinerSkin | null {
  const corner = read(LINER_CORNER);
  if (!corner) return null;
  const a = new THREE.Vector3(),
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
    climb,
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
  const unit = skinUnit(index),
    right = sideSkin(skinGrid(index, BOX, unit)),
    left = sideSkin(skinGrid(index, BOX, unit, true));
  return right && left ? { right, left } : null;
}

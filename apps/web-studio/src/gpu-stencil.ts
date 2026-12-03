import type * as THREE from 'three/webgpu';
import { If, abs, clamp, float, max, min, sign, sqrt, vec2 } from 'three/tsl';
import {
  CONSTELLATION_DOTS,
  CRESCENT,
  DROP,
  HEART_SCALE,
  STAR,
  WING_TRIANGLE,
} from '../../../packages/domain/src/brush-stencil';

type F = THREE.Node<'float'>;

/**
 * brush-stencil-v1 sur GPU : mêmes distances signées que `stencilDistance()` (packages/domain/src/brush-stencil.ts),
 * dans le même ordre d'opérations. `code` vaut 1 à 6 dans l'ordre de `BRUSH_STENCIL.shapes`.
 */
export function stencilDistanceNode(code: THREE.Node<'float'>, x: F, y: F): F {
  const distance = float(1e3).toVar();
  If(code.equal(1), () => distance.assign(star(x, y)));
  If(code.equal(2), () => distance.assign(heart(x, y)));
  If(code.equal(3), () => distance.assign(crescent(x, y)));
  If(code.equal(4), () => distance.assign(constellation(x, y)));
  If(code.equal(5), () => distance.assign(wing(x, y)));
  If(code.equal(6), () => distance.assign(drop(x, y)));
  return distance;
}

function star(x: F, y: F): F {
  const k1 = vec2(0.809016994375, -0.587785252292),
    k2 = vec2(-0.809016994375, -0.587785252292);
  const p = vec2(abs(x), y).toVar();
  p.subAssign(k1.mul(max(k1.dot(p), 0).mul(2)));
  p.subAssign(k2.mul(max(k2.dot(p), 0).mul(2)));
  p.x.assign(abs(p.x));
  p.y.subAssign(STAR.radius);
  const ba = vec2(STAR.inner * 0.587785252292, STAR.inner * 0.809016994375 - 1);
  const h = clamp(p.dot(ba).div(ba.dot(ba)), 0, STAR.radius);
  return p
    .sub(ba.mul(h))
    .length()
    .mul(sign(p.y.mul(ba.x).sub(p.x.mul(ba.y))));
}
function heart(x: F, y: F): F {
  const p = vec2(abs(x).div(HEART_SCALE), y.div(HEART_SCALE).add(0.552)).toVar();
  const result = float(0).toVar();
  If(p.y.add(p.x).greaterThan(1), () => {
    result.assign(
      p
        .sub(vec2(0.25, 0.75))
        .length()
        .sub(Math.SQRT2 / 4)
        .mul(HEART_SCALE),
    );
  }).Else(() => {
    const m = max(p.x.add(p.y), 0).mul(0.5);
    const a = p.sub(vec2(0, 1)),
      b = p.sub(vec2(m, m));
    result.assign(
      sqrt(min(a.dot(a), b.dot(b)))
        .mul(sign(p.x.sub(p.y)))
        .mul(HEART_SCALE),
    );
  });
  return result;
}
function crescent(x: F, y: F): F {
  const p = vec2(x, y);
  return max(
    p.length().sub(CRESCENT.outer),
    float(CRESCENT.cut).sub(p.sub(vec2(CRESCENT.offset[0], CRESCENT.offset[1])).length()),
  );
}
function constellation(x: F, y: F): F {
  const p = vec2(x, y).toVar();
  let d: F = float(1e3);
  for (const [cx, cy, r] of CONSTELLATION_DOTS) d = min(d, p.sub(vec2(cx, cy)).length().sub(r));
  return d;
}
function wing(x: F, y: F): F {
  const [[ax, ay], [bx, by], [cx, cy]] = WING_TRIANGLE;
  const s = Math.sign((bx - ax) * (ay - cy) - (by - ay) * (ax - cx));
  const p = vec2(x, y).toVar();
  const edge = (ox: number, oy: number, ex: number, ey: number) => {
    const v = p.sub(vec2(ox, oy)).toVar(),
      e = vec2(ex, ey);
    const q = v.sub(e.mul(clamp(v.dot(e).div(ex * ex + ey * ey), 0, 1)));
    return { distance: q.dot(q), side: v.x.mul(ey).sub(v.y.mul(ex)).mul(s) };
  };
  const e0 = edge(ax, ay, bx - ax, by - ay),
    e1 = edge(bx, by, cx - bx, cy - by),
    e2 = edge(cx, cy, ax - cx, ay - cy);
  const distance = min(min(e0.distance, e1.distance), e2.distance),
    side = min(min(e0.side, e1.side), e2.side);
  return sqrt(distance).mul(sign(side)).negate();
}
function drop(x: F, y: F): F {
  const b = (DROP.r1 - DROP.r2) / DROP.h,
    a = Math.sqrt(1 - b * b);
  const p = vec2(abs(x), y.add(DROP.y)).toVar();
  const k = p.dot(vec2(-b, a)).toVar();
  const result = p.dot(vec2(a, b)).sub(DROP.r1).toVar();
  If(k.lessThan(0), () => result.assign(p.length().sub(DROP.r1)));
  If(k.greaterThan(a * DROP.h), () => result.assign(p.sub(vec2(0, DROP.h)).length().sub(DROP.r2)));
  return result;
}

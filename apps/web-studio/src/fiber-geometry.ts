import * as THREE from 'three/webgpu';

/** Ajustement affine UV → plan frontal local, sans hypothèse d’orientation des UV natifs. */
export function fiberJacobian(points: THREE.Vector3[], coordinates: { u: number; v: number }[]) {
  const count = points.length,
    mean = points.reduce((s, p) => s.add(p), new THREE.Vector3()).divideScalar(count);
  const u0 = coordinates.reduce((s, p) => s + p.u, 0) / count,
    v0 = coordinates.reduce((s, p) => s + p.v, 0) / count;
  let uu = 0,
    vv = 0,
    uv = 0,
    ux = 0,
    vx = 0,
    uy = 0,
    vy = 0;
  for (let i = 0; i < count; i++) {
    const u = coordinates[i]!.u - u0,
      v = coordinates[i]!.v - v0,
      p = points[i]!;
    uu += u * u;
    vv += v * v;
    uv += u * v;
    ux += u * (p.x - mean.x);
    vx += v * (p.x - mean.x);
    uy += u * (p.y - mean.y);
    vy += v * (p.y - mean.y);
  }
  const det = uu * vv - uv * uv;
  if (Math.abs(det) < 1e-25) return null;
  return {
    ux: (ux * vv - vx * uv) / det,
    uy: (uy * vv - vy * uv) / det,
    vx: (vx * uu - ux * uv) / det,
    vy: (vy * uu - uy * uv) / det,
  };
}

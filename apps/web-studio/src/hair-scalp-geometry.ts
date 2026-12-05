import * as THREE from 'three/webgpu';

/**
 * Géométrie du crâne neutre partagée par le studio et le worker des fibres. Les rayons (`SCALP_RADII`,
 * 13 Ko gzip) ne sont pas importés ici : `hair-scalp-radii.ts` les fournit sur le fil principal, et le
 * constructeur de fibres les transmet au worker par message (mêmes doubles), pour ne pas les embarquer deux fois.
 */
export const HAIR_PROFILE_GRID = { columns: 64, rows: 32, maxPolar: 2.4 } as const;
const profile = HAIR_PROFILE_GRID;
let scalpRadii: readonly number[] | undefined;
export function provideScalpRadii(values: readonly number[]) {
  scalpRadii = values;
}
/** Head centre of MakeupNeutral in the fitted hair space (scripts/prepare-hair-cards.py). */
export const HEAD_CENTRE = new THREE.Vector3(0, 1.632, 0.021);
export function headRadius(point: THREE.Vector3) {
  return Math.hypot(point.x - HEAD_CENTRE.x, point.y - HEAD_CENTRE.y, point.z - HEAD_CENTRE.z);
}
/** Polar angle from the head centre: the profile describes the skull above SCALP_POLAR. */
export function headPolar(point: THREE.Vector3) {
  return Math.acos(THREE.MathUtils.clamp((point.y - HEAD_CENTRE.y) / headRadius(point), -1, 1));
}
export const SCALP_POLAR = 1.85;
/** Bilinear value of a grid laid out like hair-profile.json, in the direction of `point`. */
export function profileSample(values: ArrayLike<number>, point: THREE.Vector3) {
  const dx = point.x - HEAD_CENTRE.x,
    dz = point.z - HEAD_CENTRE.z;
  const u = (((Math.atan2(dx, dz) + Math.PI) / (2 * Math.PI)) % 1) * profile.columns;
  const v = Math.min((headPolar(point) / profile.maxPolar) * profile.rows, profile.rows - 1e-5);
  const x = Math.floor(u),
    y = Math.floor(v),
    fx = u - x,
    fy = v - y,
    x1 = Math.min(x + 1, profile.columns),
    row = profile.columns + 1;
  const r = (column: number, line: number) => values[line * row + column]!;
  return (r(x, y) * (1 - fx) + r(x1, y) * fx) * (1 - fy) + (r(x, y + 1) * (1 - fx) + r(x1, y + 1) * fx) * fy;
}
/** Radial distance in metres above the fitted scalp profile; Infinity below the skull. */
export function scalpGap(point: THREE.Vector3) {
  if (headPolar(point) > SCALP_POLAR) return Infinity;
  if (!scalpRadii) throw new Error('Rayons du crâne indisponibles.');
  return headRadius(point) - profileSample(scalpRadii, point);
}

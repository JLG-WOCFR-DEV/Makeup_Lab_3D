import * as THREE from 'three/webgpu';

/** Deux bords presque au même V forment une seule section, même de part et d'autre d'un arrondi. */
export function fiberGuideRows(geometry: THREE.BufferGeometry, ids: number[], legacy = false) {
  const uv = geometry.getAttribute('uv');
  if (legacy) {
    const rows = new Map<number, number[]>();
    for (const id of ids) { const key = Math.round(uv.getY(id) * 1e5), row = rows.get(key) ?? []; row.push(id); rows.set(key, row); }
    return [...rows.entries()].sort((a, b) => a[0] - b[0]).map(([, row]) => row.sort((a, b) => uv.getX(a) - uv.getX(b)));
  }
  const rows: number[][] = [];
  for (const id of [...ids].sort((a, b) => uv.getY(a) - uv.getY(b))) {
    const row = rows.at(-1);
    if (row && uv.getY(id) - uv.getY(row[0]!) <= 1e-5) row.push(id);
    else rows.push([id]);
  }
  return rows.map(row => row.sort((a, b) => uv.getX(a) - uv.getX(b)));
}

/** Multiplie la flexion par rapport à la première direction, sans déplacer la racine ni allonger les segments. */
export function curlFiberGuide(points: THREE.Vector3[], amount: number) {
  if (amount === 1 || points.length < 3) return points;
  const first = points[1]!.clone().sub(points[0]!).normalize(), rotation = new THREE.Quaternion();
  const result = [points[0]!.clone()], axis = new THREE.Vector3();
  for (let i = 1; i < points.length; i++) {
    const step = points[i]!.clone().sub(points[i - 1]!), length = step.length();
    if (length < 1e-12) { result.push(result.at(-1)!.clone()); continue; }
    rotation.setFromUnitVectors(first, step.clone().divideScalar(length));
    axis.set(rotation.x, rotation.y, rotation.z);
    const sine = axis.length(), angle = 2 * Math.atan2(sine, rotation.w) * amount;
    const direction = first.clone();
    if (sine > 1e-12) direction.applyAxisAngle(axis.divideScalar(sine), angle);
    result.push(result.at(-1)!.clone().addScaledVector(direction, length));
  }
  return result;
}

import * as THREE from 'three/webgpu';
import { closestSegments, type ContactFiber } from '../apps/web-studio/src/fiber-contact';

/** Mesure indépendante du solveur, sur toutes les paires de capsules voisines. */
export function contactMetrics(fibers: ContactFiber[], firstSection = 1) {
  let maxPenetration = 0,
    count = 0,
    pinned = 0,
    maxPinned = 0;
  const boxes = fibers.map(f => {
    const r = Math.max(...f.radii),
      xs = f.points.map(p => p.x),
      ys = f.points.map(p => p.y),
      zs = f.points.map(p => p.z);
    return [
      Math.min(...xs) - r,
      Math.max(...xs) + r,
      Math.min(...ys) - r,
      Math.max(...ys) + r,
      Math.min(...zs) - r,
      Math.max(...zs) + r,
    ];
  });
  for (let i = 0; i < fibers.length; i++)
    for (let k = i + 1; k < fibers.length; k++) {
      const a = fibers[i]!,
        b = fibers[k]!,
        x = boxes[i]!,
        y = boxes[k]!;
      if (x[0]! > y[1]! || y[0]! > x[1]! || x[2]! > y[3]! || y[2]! > x[3]! || x[4]! > y[5]! || y[4]! > x[5]!) continue;
      for (let j = firstSection; j < a.points.length - 1; j++)
        for (let l = firstSection; l < b.points.length - 1; l++) {
          const hit = closestSegments(a.points[j]!, a.points[j + 1]!, b.points[l]!, b.points[l + 1]!);
          const overlap =
            Math.max(a.radii[j]!, a.radii[j + 1]!) + Math.max(b.radii[l]!, b.radii[l + 1]!) - hit.distance;
          if (overlap <= 1e-7) continue;
          if (j === 0 && l === 0 && a.points[0]!.distanceTo(b.points[0]!) < a.radii[0]! + b.radii[0]!) {
            pinned++;
            maxPinned = Math.max(maxPinned, overlap);
          } else {
            count++;
            maxPenetration = Math.max(maxPenetration, overlap);
          }
        }
    }
  return { maxPenetration, count, pinned, maxPinned };
}

/** Relire les tubes effectivement rendus, indépendamment de la réponse du worker. */
export function renderedContacts(
  root: THREE.Object3D,
  mesh: THREE.Mesh,
  rest: ContactFiber[],
  sections: number,
  sides: number,
) {
  const p = mesh.geometry.getAttribute('position'),
    toRoot = root.matrixWorld.clone().invert().multiply(mesh.matrixWorld);
  const fibers: ContactFiber[] = [];
  for (let from = 0; from < p.count; from += (sections + 1) * sides) {
    const points: THREE.Vector3[] = [],
      radii: number[] = [];
    for (let j = 0; j <= sections; j++) {
      const vertices = Array.from({ length: sides }, (_, k) =>
        new THREE.Vector3().fromBufferAttribute(p, from + j * sides + k).applyMatrix4(toRoot),
      );
      const centre = vertices.reduce((sum, v) => sum.add(v), new THREE.Vector3()).divideScalar(sides);
      points.push(centre);
      radii.push(Math.max(...vertices.map(v => v.distanceTo(centre))));
    }
    if (rest.some(f => f.points[0]!.distanceToSquared(points[0]!) < 1e-20))
      fibers.push({ points, radii, group: '', mascara: [], dry: [] });
  }
  return fibers;
}

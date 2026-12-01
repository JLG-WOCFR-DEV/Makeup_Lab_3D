import { expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { closestSegments, solveFiberContacts, type ContactFiber } from '../apps/web-studio/src/fiber-contact';

function dense(count: number, coverage = 0.95): ContactFiber[] {
  const sections = 18;
  return Array.from({ length: count }, (_, i) => {
    const angle = (i * Math.PI * 2) / count;
    return {
      points: Array.from({ length: sections + 1 }, (_, j) => {
        const t = j / sections,
          radius = 0.0004 * (1 - 0.92 * t);
        const twist = (i % 2 ? -1 : 1) * t * t * 2.4;
        return new THREE.Vector3(Math.cos(angle + twist) * radius, t * 0.01, Math.sin(angle + twist) * radius);
      }),
      radii: Array(sections + 1).fill(0.00004),
      mascara: Array(sections + 1).fill(coverage),
      dry: Array(sections + 1).fill(0.8),
      group: 'rightEyelashes:upper',
    };
  });
}
function penetration(fibers: ContactFiber[]) {
  let max = 0,
    count = 0;
  for (let i = 0; i < fibers.length; i++)
    for (let k = i + 1; k < fibers.length; k++) {
      const a = fibers[i]!,
        b = fibers[k]!;
      for (let j = 1; j < a.points.length - 1; j++)
        for (let l = 1; l < b.points.length - 1; l++) {
          const distance = closestSegments(a.points[j]!, a.points[j + 1]!, b.points[l]!, b.points[l + 1]!).distance;
          const overlap = Math.max(a.radii[j]!, a.radii[j + 1]!) + Math.max(b.radii[l]!, b.radii[l + 1]!) - distance;
          max = Math.max(max, overlap);
          if (overlap > 1e-7) count++;
        }
    }
  return { max, count };
}
it.each([4, 8, 16])('%i cils chargés : aucun chevauchement libre après résolution', count => {
  const fibers = dense(count),
    rest = fibers.map(f => f.points.map(p => p.clone()));
  solveFiberContacts(fibers);
  const remaining = penetration(fibers);
  let rootError = 0,
    stretch = 0;
  for (const [i, f] of fibers.entries())
    for (let j = 0; j < f.points.length; j++) {
      if (j < 2) rootError = Math.max(rootError, f.points[j]!.distanceTo(rest[i]![j]!));
      if (j)
        stretch = Math.max(
          stretch,
          Math.abs(f.points[j]!.distanceTo(f.points[j - 1]!) / rest[i]![j]!.distanceTo(rest[i]![j - 1]!) - 1),
        );
    }
  console.info('contacts denses', { count, remaining, rootError, stretch });
  expect(rootError).toBe(0);
  expect(remaining.max).toBeLessThanOrEqual(1e-7);
  expect(stretch).toBeLessThan(0.002);
});
it('les paquets voisins croisés restent séparés après conservation des longueurs', () => {
  const fibers = dense(16).filter((_, i) => i !== 6 && i !== 13);
  solveFiberContacts(fibers);
  expect(penetration(fibers).max).toBeLessThanOrEqual(1e-7);
});
it('la première section libre peut se desserrer sans déplacer les racines', () => {
  const fibers: ContactFiber[] = [-1, 1].map(side => ({
    points: Array.from({ length: 8 }, (_, j) => new THREE.Vector3(side * (j ? 0.00002 : 0.0004), j * 0.001, 0)),
    radii: Array(8).fill(0.00008),
    mascara: Array(8).fill(0.95),
    dry: Array(8).fill(0.8),
    group: 'rightEyelashes:upper',
  }));
  const roots = fibers.map(f => f.points[0]!.clone()),
    first = fibers[0]!.points[1]!.clone();
  const report = solveFiberContacts(fibers);
  expect(report.converged).toBe(true);
  expect(penetration(fibers).max).toBeLessThanOrEqual(1e-7);
  expect(fibers[0]!.points[1]!.distanceTo(first)).toBeGreaterThan(0.00001);
  expect(fibers.every((f, i) => f.points[0]!.equals(roots[i]!))).toBe(true);
});

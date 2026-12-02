import { expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import {
  CATALOG,
  createStudyLook,
  interactiveGroomingLook,
  individualGroomingLook,
  kitFrom,
  type BrushStroke,
} from '../packages/domain/src';
import { parseLook } from '../packages/domain/src/parse-look';
import { boundaryKeys } from '../packages/paint-engine/src/replay-cache';
import {
  clumpGroups,
  closestSegments,
  solveFiberContacts,
  type ContactFiber,
} from '../apps/web-studio/src/fiber-contact';

function fiber(x: number, end = x, coverage = 0, group = 'rightEyelashes:upper'): ContactFiber {
  const n = 18;
  return {
    points: Array.from(
      { length: n + 1 },
      (_, i) => new THREE.Vector3(THREE.MathUtils.lerp(x, end, i / n), (i / n) * 0.01, 0),
    ),
    radii: Array(n + 1).fill(0.00004),
    group,
    mascara: Array(n + 1).fill(coverage),
    dry: Array(n + 1).fill(0.5),
  };
}
const spread = (fibers: ContactFiber[]) => {
  const mean = fibers.reduce((sum, f) => sum.add(f.points.at(-1)!), new THREE.Vector3()).divideScalar(fibers.length);
  return fibers.reduce((sum, f) => sum + f.points.at(-1)!.distanceTo(mean), 0) / fibers.length;
};
function clearance(a: ContactFiber, b: ContactFiber) {
  let min = Infinity;
  for (let i = 2; i < a.points.length - 1; i++)
    for (let j = 2; j < b.points.length - 1; j++)
      min = Math.min(
        min,
        closestSegments(a.points[i]!, a.points[i + 1]!, b.points[j]!, b.points[j + 1]!).distance -
          a.radii[i]! -
          b.radii[j]!,
      );
  return min;
}
it('segments : croisement, parallèles et segment ponctuel', () => {
  const p = (x: number, y: number, z = 0) => new THREE.Vector3(x, y, z);
  expect(closestSegments(p(-1, 0), p(1, 0), p(0, -1), p(0, 1)).distance).toBe(0);
  expect(closestSegments(p(0, 0), p(1, 0), p(0, 0, 2), p(1, 0, 2)).distance).toBe(2);
  expect(closestSegments(p(0, 0), p(0, 0), p(1, -1), p(1, 1)).distance).toBe(1);
});
it('deux brins qui se croisent se séparent, racines et longueurs conservées', () => {
  const a = fiber(-0.0005, 0.0005),
    b = fiber(0.0005, -0.0005),
    original = [a, b].map(f => f.points.map(p => p.clone()));
  const before = clearance(a, b),
    report = solveFiberContacts([a, b]);
  let rootError = 0,
    lengthError = 0;
  for (const [i, f] of [a, b].entries()) {
    for (let j = 0; j < 2; j++) rootError = Math.max(rootError, f.points[j]!.distanceTo(original[i]![j]!));
    for (let j = 1; j < f.points.length; j++)
      lengthError = Math.max(
        lengthError,
        Math.abs(f.points[j]!.distanceTo(f.points[j - 1]!) - original[i]![j]!.distanceTo(original[i]![j - 1]!)),
      );
  }
  console.log('crossing', { before, after: clearance(a, b), report });
  expect(report.contacts).toBeGreaterThan(0);
  expect(clearance(a, b)).toBeGreaterThan(-0.000002);
  expect(rootError).toBe(0);
  expect(lengthError).toBeLessThan(1e-12);
});
it('mascara : paquets progressifs limités à quatre voisins, sans traverser les diamètres', () => {
  const run = (coverage: number) => {
    const fibers = [0, 0.0003, 0.0006, 0.0009].map(x => fiber(x, x, coverage));
    return { fibers, report: solveFiberContacts(fibers) };
  };
  const bare = run(0),
    light = run(0.25),
    full = run(0.95);
  console.log('clumps', {
    bare: spread(bare.fibers),
    light: spread(light.fibers),
    full: spread(full.fibers),
    report: full.report,
  });
  expect(bare.report.groups).toBe(0);
  expect(full.report.maxGroup).toBe(4);
  expect(spread(light.fibers)).toBeLessThan(spread(bare.fibers));
  expect(spread(full.fibers)).toBeLessThan(spread(light.fibers) * 0.7);
  let gap = Infinity;
  for (let i = 0; i < full.fibers.length; i++)
    for (let j = i + 1; j < full.fibers.length; j++) gap = Math.min(gap, clearance(full.fibers[i]!, full.fibers[j]!));
  expect(gap).toBeGreaterThan(-0.000002);
});
it('groupes locaux : pas de lien entre yeux ou rangées, pas de grande touffe transitive', () => {
  const fibers = Array.from({ length: 15 }, (_, i) => fiber(i * 0.0003, i * 0.0003, 0.9));
  fibers.push(fiber(0.0002, 0.0002, 0.9, 'rightEyelashes:lower'), fiber(0.0002, 0.0002, 0.9, 'leftEyelashes:upper'));
  const groups = clumpGroups(fibers);
  expect(Math.max(...groups.map(g => g.length))).toBeLessThanOrEqual(4);
  expect(groups.flat().some(i => i >= 15)).toBe(false);
  const distant = fiber(0.1, 0.1, 0),
    saved = distant.points.map(p => p.clone());
  solveFiberContacts([...fibers.slice(0, 4), distant]);
  expect(Math.max(...distant.points.map((p, i) => p.distanceTo(saved[i]!)))).toBeLessThan(1e-12);
});
it('la même pose et la même matière redonnent exactement les mêmes contacts', () => {
  const run = () => {
    const fibers = [0, 0.0003, 0.0006, 0.0009].map(x => fiber(x, x, 0.9));
    solveFiberContacts(fibers);
    return fibers.flatMap(f => f.points.flatMap(p => p.toArray()));
  };
  expect(run()).toEqual(run());
});
it('v0.13 conserve les champs et le préfixe historique, sans autoriser de retour vers v2', () => {
  const old = individualGroomingLook(createStudyLook(kitFrom(CATALOG, ['mascara-brun']))),
    look = interactiveGroomingLook(old);
  const stroke: BrushStroke = {
    id: 'contacts',
    layerId: look.layers[0]!.id,
    mode: 'deposit',
    applicator: 'precision-tip',
    radiusUV: 0.03,
    load: 0,
    seed: 1,
    grooming: { model: 'fiber-groom-v3' },
    contact: { model: 'brush-contact-v1', brush: 'spoolie', target: 'all' },
    material: { model: 'surface-film-v1' },
    transfer: { model: 'finite-brush-v1', flow: 1 },
    samples: [{ uv: { u: 0.9, v: 0.035 }, pressure: 1, angleRad: 0, tMs: 0, simulationTick: 0 }],
  };
  look.strokes.push(stroke);
  expect(parseLook(JSON.stringify(look)).schemaVersion).toBe('0.13.0');
  expect(look.atlas).toEqual(old.atlas);
  expect(individualGroomingLook(look).schemaVersion).toBe('0.13.0');
  expect(() => parseLook(JSON.stringify({ ...look, schemaVersion: '0.12.0' }))).toThrow();
  const v2 = structuredClone(look);
  v2.strokes[0]!.grooming!.model = 'fiber-groom-v2';
  expect(boundaryKeys(look).at(-1)).not.toBe(boundaryKeys(v2).at(-1));
  look.strokes.push({ ...v2.strokes[0]!, id: 'late-v2' });
  expect(() => parseLook(JSON.stringify(look))).toThrow('historiques');
});

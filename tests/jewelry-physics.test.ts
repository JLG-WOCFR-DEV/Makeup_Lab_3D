import { loadAllJewelry } from '../apps/web-studio/src/jewelry-import';
import { expect, it } from 'vitest';
import { Quaternion, Vector3 } from 'three/webgpu';
import { PendantPendulum, JEWELRY_SWING_LIMIT, pendulumLength } from '../apps/web-studio/src/jewelry-physics';
import { importedPendant } from '../apps/web-studio/src/jewelry-import';
// Parcours synchrones : toutes les géométries sont lues d'abord.
await loadAllJewelry();

it('revient au repos par amortissement, sans oscillation périodique entretenue', () => {
  const pendulum = new PendantPendulum('leftLobe1', 0.02),
    pose = new Quaternion(),
    identity = new Quaternion();
  let first = 0,
    last = 0;
  for (let i = 0; i < 2400; i++) {
    pendulum.advance(1 / 240, 1, pose);
    if (i < 240) first = Math.max(first, pose.angleTo(identity));
    if (i > 2160) last = Math.max(last, pose.angleTo(identity));
  }
  expect(first).toBeGreaterThan(0.01);
  expect(last).toBeLessThan(first / 1000);
});
it('intègre les mêmes forces à 30, 60 et 144 Hz et conserve une pause exacte', () => {
  const poses = [30, 60, 144].map(hz => {
    const solver = new PendantPendulum('leftLobe1', 0.02),
      q = new Quaternion();
    for (let i = 0; i < hz * 2; i++) solver.advance(1 / hz, 1.5, q);
    const saved = q.clone();
    solver.advance(0, 0.6, q);
    solver.advance(Infinity, 1, q);
    expect(q.equals(saved)).toBe(true);
    return q;
  });
  expect(poses[0]!.angleTo(poses[1]!)).toBeLessThan(1e-7);
  expect(poses[1]!.angleTo(poses[2]!)).toBeLessThan(1e-7);
});
it('réagit au déplacement de l’attache et tient la butée sous une accélération extrême', () => {
  const solver = new PendantPendulum('leftLobe1', 0.02),
    q = new Quaternion(),
    id = new Quaternion();
  const forces = { gravity: new Vector3(0, -9.81, 0), pivot: new Vector3(), basis: new Quaternion() };
  for (let i = 0; i < 1200; i++) solver.advance(1 / 120, 1, q, forces);
  const resting = q.clone();
  forces.pivot.x += 0.003;
  solver.advance(1 / 120, 1, q, forces);
  expect(q.angleTo(resting)).toBeGreaterThan(0.001);
  let maximum = 0;
  for (let i = 0; i < 3000; i++) {
    forces.pivot.set(Math.sin(i) * 0.1, Math.cos(i) * 0.1, Math.sin(i * 0.7) * 0.1);
    forces.gravity.set(8, -1, 5);
    solver.advance(1 / 120, i % 2 ? 0.6 : 1.5, q, forces);
    maximum = Math.max(maximum, q.angleTo(id));
  }
  expect(maximum).toBeGreaterThan(0.04);
  expect(maximum).toBeLessThanOrEqual(JEWELRY_SWING_LIMIT + 1e-7);
});
it('ralentit avec la taille et tient compte de la longueur des modèles Blender', () => {
  const peakTime = (size: number) => {
    const solver = new PendantPendulum('leftLobe1', 0.02),
      q = new Quaternion();
    let max = 0,
      at = 0;
    for (let i = 0; i < 50; i++) {
      solver.advance(1 / 240, size, q);
      if (q.z > max) {
        max = q.z;
        at = i / 240;
      }
    }
    return at;
  };
  expect(peakTime(1.5)).toBeGreaterThan(peakTime(0.6) * 1.4);
  const hoop = importedPendant('atelier-twist')!,
    chain = importedPendant('atelier-pearl-chain')!;
  expect(pendulumLength(chain.pendant)).toBeGreaterThan(pendulumLength(hoop.pendant));
  for (const model of [hoop, chain]) {
    model.attachment.dispose();
    model.pendant.dispose();
  }
});

it('dissipe davantage d’énergie au contact sans décaler l’attache', () => {
  const amplitudes = [1, 3].map(damping => {
    const solver = new PendantPendulum('leftLobe1', 0.02),
      q = new Quaternion();
    const forces = {
      gravity: new Vector3(0, -9.81, 0),
      pivot: new Vector3(0.1, 0.2, 0.3),
      basis: new Quaternion(),
      damping,
    };
    let amplitude = 0;
    for (let i = 0; i < 360; i++) {
      solver.advance(1 / 240, 1, q, forces);
      if (i > 240) amplitude = Math.max(amplitude, q.angleTo(new Quaternion()));
    }
    expect(forces.pivot.toArray()).toEqual([0.1, 0.2, 0.3]);
    return amplitude;
  });
  expect(amplitudes[1]!).toBeLessThan(amplitudes[0]! / 10);
});

it('projette les forces sur le passage libre et absorbe la vitesse vers sa butée', () => {
  const solver = new PendantPendulum('leftLobe1', 0.02),
    q = new Quaternion();
  const swing = { axis: [0.6, 0.8] as const, min: -0.004, max: 0.02 };
  const forces = { gravity: new Vector3(8, -1, 5), pivot: new Vector3(), basis: new Quaternion(), swing };
  let minimum = Infinity,
    maximum = -Infinity,
    offAxis = 0;
  for (let i = 0; i < 1200; i++) {
    forces.pivot.set(Math.sin(i) * 0.03, 0, Math.cos(i) * 0.03);
    solver.advance(1 / 240, 1, q, forces);
    const angle = 2 * Math.atan2(q.x * 0.6 + q.z * 0.8, q.w);
    minimum = Math.min(minimum, angle);
    maximum = Math.max(maximum, angle);
    offAxis = Math.max(offAxis, Math.abs(q.x * 0.8 - q.z * 0.6), Math.abs(q.y));
  }
  expect(minimum).toBeGreaterThanOrEqual(swing.min - 1e-12);
  expect(maximum).toBeLessThanOrEqual(swing.max + 1e-12);
  expect(maximum - minimum).toBeGreaterThan(0.01);
  expect(offAxis).toBeLessThan(1e-12);
  const original = q.clone();
  const narrow = { axis: [0, 1] as const, min: 0, max: 0.001 };
  solver.restrict(narrow, q);
  expect(q.x).toBe(0);
  expect(q.z).toBeGreaterThanOrEqual(0);
  expect(q.angleTo(new Quaternion())).toBeLessThanOrEqual(0.0010001);
  const paused = q.clone();
  solver.advance(0, 1, q, { ...forces, swing: narrow });
  expect(q.equals(paused)).toBe(true);
  solver.restrict(swing, q);
  expect(q.equals(original)).toBe(true);
});

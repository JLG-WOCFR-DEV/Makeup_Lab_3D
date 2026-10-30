import * as THREE from 'three';
import { expect, it } from 'vitest';
import { LIGHTING_PRESETS, normalize } from '../apps/web-studio/src/lighting';
import { LOOKDEV, LookdevMotion, lightRotation } from '../apps/web-studio/src/lookdev';

const still = { orbit: false, turntable: false };

it('garde les huit ambiances studio-light-v1 et ajoute quatre ambiances lookdev en pièce sombre', () => {
  expect(LIGHTING_PRESETS.slice(0, 8).map(preset => preset.id)).toEqual(['softbox', 'raking', 'neutral', 'daylight', 'office', 'vanity', 'ringlight', 'evening']);
  const lookdev = LIGHTING_PRESETS.filter(preset => preset.id.startsWith('lookdev-'));
  expect(lookdev.map(preset => preset.id)).toEqual(['lookdev-softbox', 'lookdev-hard', 'lookdev-three', 'lookdev-backlight']);
  for (const preset of lookdev) {
    expect(preset.room.walls).toBeLessThanOrEqual(.03);
    // The shadowed key sits on a panel of the environment: highlight and shadow agree.
    const key = normalize(preset.key.direction);
    expect(preset.panels.some(panel => normalize(panel.direction).every((v, i) => Math.abs(v - key[i]!) < 1e-12))).toBe(true);
  }
  // The backlight comes from behind the head (+z faces the subject).
  expect(lookdev.at(-1)!.key.direction[2]).toBeLessThan(0);
});

it('tourne la clé avec l’environnement : la clé reste devant son panneau', () => {
  const direction = new THREE.Vector3(...normalize([-.6, .4, .7]));
  for (const angle of [0, .7, Math.PI / 2, 2.5, -1.2]) {
    const rotation = new THREE.Euler(0, angle, 0);
    const key = direction.clone().applyEuler(rotation);
    // three samples the rotated environment along Rᵀ·v (MaterialProperties.materialEnvRotation).
    const sampled = key.clone().applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(rotation).transpose());
    expect(sampled.distanceTo(direction)).toBeLessThan(1e-12);
    expect(key.y).toBeCloseTo(direction.y, 12);
  }
  expect(lightRotation(undefined, 0)).toBe(0);
  expect(lightRotation(90, .5)).toBeCloseTo(Math.PI / 2 + .5, 12);
});

it('fait un tour de lumière par période, revient à l’orientation choisie à l’arrêt, et ignore les pages masquées', () => {
  const motion = new LookdevMotion(), orbit = { orbit: true, turntable: false };
  motion.step(0, orbit, false, false);
  for (let t = 50; t <= LOOKDEV.lightPeriodS * 1000 / 4; t += 50) motion.step(t, orbit, false, false);
  expect(motion.lightPhase).toBeCloseTo(Math.PI / 2, 9);
  // A long pause (hidden page, slow frame) advances by at most maxStepS.
  const before = motion.lightPhase;
  motion.step(60_000, orbit, false, false);
  expect(motion.lightPhase - before).toBeCloseTo(LOOKDEV.maxStepS * 2 * Math.PI / LOOKDEV.lightPeriodS, 9);
  const hidden = motion.lightPhase;
  motion.step(61_000, orbit, false, true); motion.step(62_000, orbit, false, false);
  expect(motion.lightPhase).toBe(hidden);
  motion.step(62_050, still, false, false);
  expect(motion.lightPhase).toBe(0);
});

it('balaie la platine dans les limites du studio, attend pendant un geste et reprend sans saut', () => {
  const motion = new LookdevMotion(), turn = { orbit: false, turntable: true };
  let max = 0, azimuth = 0;
  motion.step(0, turn, false, false);
  for (let t = 20; t <= LOOKDEV.turntablePeriodS * 1000; t += 20) { azimuth = motion.step(t, turn, false, false)!; max = Math.max(max, Math.abs(azimuth)); }
  expect(max).toBeCloseTo(LOOKDEV.turntableAmplitude, 4);
  expect(max).toBeLessThan(.49 * Math.PI);
  expect(motion.step(20_020, turn, true, false)).toBeNull();
  // The user left the camera at 0.3 rad while it was moving forward: the sweep resumes from there.
  motion.resumeFrom(.3);
  const next = motion.step(20_040, turn, false, false)!;
  expect(next).toBeGreaterThan(.3); expect(next - .3).toBeLessThan(.01);
  // Beyond the amplitude, it starts from the edge.
  motion.resumeFrom(2);
  expect(Math.abs(motion.step(20_060, turn, false, false)!)).toBeLessThanOrEqual(LOOKDEV.turntableAmplitude);
});

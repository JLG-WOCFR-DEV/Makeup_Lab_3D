import { afterEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three/webgpu';
import { HAIR_PHYSICS, HairPhysics } from '../apps/web-studio/src/hair-physics';
import { HairProbeDeform } from '../apps/web-studio/src/hair-probe-deform';
import {
  HAIR_STYLES,
  aiHairEnabled,
  isAIHairStyle,
  preferredHair,
  rememberAIHair,
  rememberHair,
} from '../apps/web-studio/src/avatar-hair';
import { sameBits } from './same-bits';

describe('hair-probe-v1', () => {
  it('écarte la mèche guide traversée, puis la laisse revenir au repos', () => {
    const physics = new HairPhysics('long-straight', { breeze: 0 });
    const still = 1 / 60;
    for (let i = 0; i < 60; i++) physics.step(still);
    const before = physics.guidePosition(0);
    const probe = { x: before[0], y: before[1], z: before[2], radius: 0.03 };
    physics.setProbe(probe);
    expect(physics.hasProbe).toBe(true);
    for (let i = 0; i < 60; i++) physics.step(still);
    const parted = physics.guidePosition(0);
    expect(Math.hypot(...parted.map((value, i) => value - before[i]!))).toBeGreaterThan(0.002);
    expect(parted.every(Number.isFinite)).toBe(true);
    physics.setProbe(null);
    expect(physics.hasProbe).toBe(false);
    for (let i = 0; i < 1200; i++) physics.step(still);
    const after = physics.guidePosition(0);
    expect(Math.hypot(...after.map((value, i) => value - before[i]!))).toBeLessThan(0.0005);
  });

  it('ignore une sphère invalide et n’altère rien sans sphère', () => {
    const physics = new HairPhysics('bob', { breeze: 0 }),
      witness = new HairPhysics('bob', { breeze: 0 });
    physics.setProbe({ x: Number.NaN, y: 0, z: 0, radius: 0.03 });
    expect(physics.hasProbe).toBe(false);
    const head = { angularVelocityY: 2, linearAccelerationX: 1 };
    for (let i = 0; i < 120; i++) {
      physics.step(1 / 60, head);
      witness.step(1 / 60, head);
    }
    expect([...physics.weights]).toEqual([...witness.weights]);
    expect(HAIR_PHYSICS.model).toBe('hair-physics-v1');
  });

  it('hair-probe-deform-v1 : racines fixes, sommets mobiles repoussés, repos rendu au bit près', () => {
    const geometry = new THREE.BufferGeometry(),
      positions: number[] = [],
      bends: number[] = [];
    for (let i = 0; i <= 20; i++) {
      positions.push(0, -i * 0.01, 0);
      bends.push((i / 20) * 0.003, 0, 0);
    }
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.morphTargetsRelative = true;
    geometry.morphAttributes.position = [new THREE.Float32BufferAttribute(bends, 3)];
    const mesh = new THREE.Mesh(geometry);
    mesh.morphTargetInfluences = [0];
    const rest = new Float32Array(geometry.getAttribute('position').array),
      deform = new HairProbeDeform(),
      center = new THREE.Vector3(0.005, -0.15, 0),
      radius = 0.03;
    expect(deform.apply([mesh], center, radius)).toBe(true);
    const moved = geometry.getAttribute('position');
    expect(moved.getX(0)).toBe(0);
    for (let i = 13; i <= 17; i++)
      expect(new THREE.Vector3().fromBufferAttribute(moved, i).distanceTo(center)).toBeGreaterThanOrEqual(radius);
    // La sphère s'éloigne : chaque sommet revient, sans cumul.
    deform.apply([mesh], new THREE.Vector3(1, 1, 1), radius);
    expect(sameBits(geometry.getAttribute('position').array as Float32Array, rest)).toBe(true);
    deform.apply([mesh], center, radius);
    expect(deform.restore()).toBe(true);
    expect(sameBits(geometry.getAttribute('position').array as Float32Array, rest)).toBe(true);
  });
});

describe('option « Coupes IA »', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('reste désactivée par défaut et garde le choix enregistré pour sa réactivation', () => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => void store.set(key, value),
      removeItem: (key: string) => void store.delete(key),
    });
    const ai = HAIR_STYLES.find(entry => isAIHairStyle(entry.id))!.id;
    expect(aiHairEnabled()).toBe(false);
    rememberHair(ai);
    expect(preferredHair()).toBe('bob');
    rememberAIHair(true);
    expect(preferredHair()).toBe(ai);
    rememberAIHair(false);
    expect(preferredHair()).toBe('bob');
    rememberHair('waves');
    expect(preferredHair()).toBe('waves');
  });
});

import { loadAllJewelry } from '../apps/web-studio/src/jewelry-import';
import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three/webgpu';
import {
  JewelryMotionClock,
  PendantSway,
  jewelryMotionEnabled,
  preferredJewelryMotion,
  rememberJewelryMotion,
} from '../apps/web-studio/src/jewelry-motion';
import { earringGeometry, pendantGeometry } from '../apps/web-studio/src/jewelry-earrings';
import { AvatarJewelry } from '../apps/web-studio/src/avatar-jewelry';
import { jewelrySettings } from '../apps/web-studio/src/jewelry';
// Parcours synchrones : toutes les géométries sont lues d'abord.
await loadAllJewelry();

it('respecte la réduction de mouvement par défaut et mémorise uniquement le choix explicite', () => {
  const store = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => store.get(key),
    setItem: (key: string, value: string) => store.set(key, value),
  });
  try {
    expect(preferredJewelryMotion()).toBeUndefined();
    expect(jewelryMotionEnabled(undefined, true)).toBe(false);
    expect(jewelryMotionEnabled(undefined, false)).toBe(true);
    rememberJewelryMotion(true);
    expect(preferredJewelryMotion()).toBe(true);
    expect(jewelryMotionEnabled(preferredJewelryMotion(), true)).toBe(true);
    rememberJewelryMotion(false);
    expect(preferredJewelryMotion()).toBe(false);
    expect(jewelryMotionEnabled(preferredJewelryMotion(), false)).toBe(false);
    expect([...store.keys()]).toEqual(['makeup-lab.jewelry-motion.v1']);
  } finally {
    vi.unstubAllGlobals();
  }
});

it('gèle exactement la pose, reprend sans saut, ignore les longues interruptions et les temps invalides', () => {
  const clock = new JewelryMotionClock();
  expect(clock.step(0, true)).toBe(0);
  expect(clock.step(20, true)).toBe(0.02);
  expect(clock.step(500, true)).toBe(0.02);
  expect(clock.step(520, true)).toBe(0.04);
  expect(clock.step(540, false)).toBe(0.04);
  expect(clock.step(10000, true)).toBe(0.04);
  expect(clock.step(10020, true)).toBe(0.06);
  clock.suspend();
  expect(clock.step(20000, true)).toBe(0.06);
  expect(clock.step(NaN, true)).toBe(0.06);
  expect(clock.step(Infinity, true)).toBe(0.06);
  expect(clock.step(20020, true)).toBe(0.06);
  expect(clock.step(20010, true)).toBe(0.06);
});

it('conserve la durée et la pose à 30, 60 et 144 Hz', () => {
  const poses = [30, 60, 144].map(hz => {
    const clock = new JewelryMotionClock(),
      sway = new PendantSway('leftLobe1', false),
      rotation = new THREE.Quaternion();
    let previous = 0;
    for (let i = 0; i <= hz * 10; i++) {
      const t = clock.step((i * 1000) / hz, true);
      sway.advance(t - previous, 1, rotation);
      previous = t;
    }
    expect(clock.seconds).toBeCloseTo(10, 10);
    return rotation;
  });
  expect(poses[0]!.angleTo(poses[1]!)).toBeLessThan(1e-7);
  expect(poses[1]!.angleTo(poses[2]!)).toBeLessThan(1e-7);
});

it('reste léger et non synchronisé pendant dix minutes, sans saut lors du réglage de taille', () => {
  const a = new PendantSway('leftLobe1', false),
    b = new PendantSway('rightLobe1', false);
  const qa = new THREE.Quaternion(),
    qb = new THREE.Quaternion(),
    identity = qa.clone();
  let maximum = 0,
    difference = 0;
  for (let i = 0; i < 36000; i++) {
    a.advance(1 / 60, 0.6, qa);
    b.advance(1 / 60, 1.5, qb);
    maximum = Math.max(maximum, qa.angleTo(identity), qb.angleTo(identity));
    difference = Math.max(difference, qa.angleTo(qb));
  }
  expect(maximum).toBeGreaterThan(0.03);
  expect(maximum).toBeLessThan(THREE.MathUtils.degToRad(2.6));
  expect(difference).toBeGreaterThan(0.02);
  const frozen = qa.clone();
  a.advance(0, 1.5, qa);
  expect(qa.equals(frozen)).toBe(true);
});

describe.each(['drop', 'bar-drop'] as const)('%s articulée', style => {
  it('préserve la géométrie v1 au repos et son nombre de triangles', () => {
    const old = earringGeometry('leftLobe1', style)!;
    const split = pendantGeometry('leftLobe1', style)!;
    const expected = old.getAttribute('position'),
      fixed = split.attachment.getAttribute('position'),
      moving = split.pendant.getAttribute('position');
    let maximum = 0;
    for (let i = 0; i < expected.count; i++) {
      const p =
        i < fixed.count
          ? new THREE.Vector3().fromBufferAttribute(fixed, i)
          : new THREE.Vector3().fromBufferAttribute(moving, i - fixed.count).add(split.pivot);
      maximum = Math.max(maximum, p.distanceTo(new THREE.Vector3().fromBufferAttribute(expected, i)));
    }
    expect(maximum).toBeLessThan(1e-9);
    expect(split.attachment.index!.count + split.pendant.index!.count).toBe(old.index!.count);
    old.dispose();
    split.attachment.dispose();
    split.pendant.dispose();
  });

  it('libère aussi la partie suspendue au remplacement et à la destruction, sans double libération', () => {
    const root = new THREE.Group(),
      skin = new THREE.Mesh(new THREE.BoxGeometry());
    root.add(skin);
    const jewelry = new AvatarJewelry(root, skin);
    let created = 0,
      disposed = 0;
    for (const current of [style, style === 'drop' ? 'bar-drop' : 'drop'] as const) {
      jewelry.set(jewelrySettings({ ...jewelrySettings(), slots: { leftLobe1: current } }));
      expect(jewelry.pendantCount).toBe(1);
      jewelry.root.traverse(object => {
        if (object instanceof THREE.Mesh) {
          created++;
          object.geometry.addEventListener('dispose', () => disposed++);
        }
      });
      jewelry.animate(2);
      jewelry.animate(3);
    }
    jewelry.dispose();
    jewelry.dispose();
    jewelry.animate(9);
    expect(created).toBe(4);
    expect(disposed).toBe(created);
    skin.geometry.dispose();
    (skin.material as THREE.Material).dispose();
  });
});

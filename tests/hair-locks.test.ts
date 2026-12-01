import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { prepareHairCoverage } from '../apps/web-studio/src/hair-antialias';
import { HAIR_LOCKS, inheritHairLocks, lockField, prepareHairLocks } from '../apps/web-studio/src/hair-locks';
import { sameBits } from './same-bits';

/** Deux cartes connexes disjointes, à quelques centimètres l'une de l'autre. */
function cards() {
  const g = new THREE.BufferGeometry();
  g.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(
      [0, 0, 0, 0.01, 0, 0, 0, 0.1, 0, 0.01, 0.1, 0, 0.2, 0, 0, 0.21, 0, 0, 0.2, 0.1, 0, 0.21, 0.1, 0],
      3,
    ),
  );
  g.setIndex([0, 1, 2, 1, 3, 2, 4, 5, 6, 5, 7, 6]);
  prepareHairCoverage(g);
  const mesh = new THREE.Mesh(g);
  mesh.updateMatrixWorld(true);
  prepareHairLocks(mesh);
  return mesh;
}

describe('hair-locks-v1', () => {
  it('donne une seule valeur par carte, signée et stockée sur quatre octets', () => {
    const lock = cards().geometry.getAttribute('hairLock') as THREE.BufferAttribute;
    expect(lock.array).toBeInstanceOf(Int8Array);
    expect(lock.itemSize).toBe(4);
    expect(lock.normalized).toBe(true);
    const a = lock.array as Int8Array;
    for (let i = 1; i < 4; i++)
      for (let c = 0; c < 4; c++) {
        expect(a[i * 4 + c]).toBe(a[c]);
        expect(a[(4 + i) * 4 + c]).toBe(a[16 + c]);
      }
    expect(a[0]).not.toBe(a[16]);
  });
  it('reste déterministe et ne recalcule pas un attribut déjà préparé', () => {
    const first = cards(),
      second = cards(),
      attribute = first.geometry.getAttribute('hairLock');
    expect(sameBits(attribute.array as Int8Array, second.geometry.getAttribute('hairLock').array as Int8Array)).toBe(
      true,
    );
    prepareHairLocks(first);
    expect(first.geometry.getAttribute('hairLock')).toBe(attribute);
  });
  it("fait varier les champs lentement, sans sauter d'une carte voisine à l'autre", () => {
    let largest = 0,
      low = 1,
      high = -1;
    for (let i = 0; i < 2000; i++) {
      const x = i * 0.07,
        value = lockField(x, x * 0.3, -x * 0.6, 0x51ed),
        next = lockField(x + 0.02, (x + 0.02) * 0.3, -(x + 0.02) * 0.6, 0x51ed);
      largest = Math.max(largest, Math.abs(next - value));
      low = Math.min(low, value);
      high = Math.max(high, value);
    }
    expect(largest).toBeLessThan(0.12);
    expect(low).toBeGreaterThanOrEqual(-1);
    expect(high).toBeLessThanOrEqual(1);
    expect(high - low).toBeGreaterThan(1);
  });
  it("transmet à chaque section d'une fibre la mèche de sa carte", () => {
    const card = cards().geometry,
      fibres = new THREE.BufferGeometry(),
      sides = 3;
    fibres.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(6 * 3), 3));
    inheritHairLocks(fibres, card, new Uint32Array([0, 1, 2, 4, 5, 6]), sides);
    const lock = fibres.getAttribute('hairLock').array as Int8Array,
      source = card.getAttribute('hairLock').array as Int8Array;
    for (let v = 0; v < 3; v++) {
      expect(lock[v * 4]).toBe(source[0]);
      expect(lock[(3 + v) * 4 + 1]).toBe(source[17]);
    }
  });
  it("garde des amplitudes de l'ordre des lobes de fibre, sans effacer la teinte", () => {
    const { tilt, melanin, tips } = HAIR_LOCKS;
    expect(tilt.lock + tilt.area + tilt.wave + tilt.strand).toBeLessThan(0.2);
    expect(melanin.lock + melanin.area + tips.lighten).toBeLessThan(0.5);
  });
});

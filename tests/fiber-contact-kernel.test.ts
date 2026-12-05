import * as THREE from 'three/webgpu';
import { afterEach, beforeAll, expect, it, vi } from 'vitest';
import { solveFiberContacts, type ContactFiber } from '../apps/web-studio/src/fiber-contact';
import { contactPositions, packContacts, unpackContacts } from '../apps/web-studio/src/fiber-contact-data';
import { sameBits } from './same-bits';
import { loadContactKernel } from '../apps/web-studio/src/fiber-contact-kernel';

// Le noyau est chargé à la demande hors des workers : l'attendre avant de comparer les backends.
beforeAll(() => loadContactKernel());
function fixture(seed: number, mascara: number): ContactFiber[] {
  let value = seed;
  const random = () => {
    value = (Math.imul(value, 1664525) + 1013904223) >>> 0;
    return value / 4294967296;
  };
  return Array.from({ length: 40 }, (_, i) => {
    const x = (i % 8) * 0.00022,
      z = Math.floor(i / 8) * 0.00019,
      bend = (random() - 0.5) * 0.001;
    return {
      points: Array.from(
        { length: 13 },
        (_, j) =>
          new THREE.Vector3(x + Math.sin((j / 12) * 2) * bend, j * 0.0004, z + ((random() - 0.5) * 0.00005 * j) / 12),
      ),
      radii: Array(13).fill(0.00004),
      mascara: Array(13).fill(mascara),
      dry: Array(13).fill(0.7),
      group: mascara ? 'rightEyelashes:upper' : 'rightEyebrow',
    };
  });
}
afterEach(() => vi.unstubAllGlobals());
it.each([1, 17, 231, 654])('noyau f64 : même résultat bit à bit pour la pose %i, avec et sans mascara', seed => {
  for (const coverage of [0, 0.95]) {
    const reference = fixture(seed, coverage),
      fast = unpackContacts(packContacts(reference, []));
    const a = solveFiberContacts(reference, undefined, 'reference'),
      b = solveFiberContacts(fast);
    expect(b.backend).toBe('wasm');
    expect(sameBits(contactPositions(reference), contactPositions(fast))).toBe(true);
    expect({ ...b, backend: a.backend }).toEqual(a);
  }
});
it('segments dégénérés et branches sans capsules conservent les diagnostics de la référence', () => {
  for (const count of [1, 2, 4]) {
    const reference = fixture(6, 0)
      .slice(0, 3)
      .map(f => ({
        ...f,
        points: Array.from({ length: count }, () => new THREE.Vector3()),
        radii: Array(count).fill(0.00003),
        mascara: Array(count).fill(0),
        dry: Array(count).fill(0),
      }));
    const fast = unpackContacts(packContacts(reference, []));
    const a = solveFiberContacts(reference, [], 'reference'),
      b = solveFiberContacts(fast, []);
    expect(b.backend).toBe('wasm');
    expect(sameBits(contactPositions(reference), contactPositions(fast))).toBe(true);
    expect({ ...b, backend: a.backend }).toEqual(a);
  }
});
it('le refus de WebAssembly utilise le même solveur JavaScript sans modifier la pose', async () => {
  const reference = fixture(8, 0.95),
    fast = unpackContacts(packContacts(reference, []));
  solveFiberContacts(reference, undefined, 'reference');
  vi.resetModules();
  vi.stubGlobal('WebAssembly', undefined);
  const fallback = await import('../apps/web-studio/src/fiber-contact');
  expect(fallback.solveFiberContacts(fast).backend).toBe('js');
  expect(sameBits(contactPositions(reference), contactPositions(fast))).toBe(true);
});

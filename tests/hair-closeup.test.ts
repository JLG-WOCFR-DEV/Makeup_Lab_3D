import { readFile } from 'node:fs/promises';
import { expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { AvatarHair } from '../apps/web-studio/src/avatar-hair';
import { progressiveFibreBudget } from '../apps/web-studio/src/hair-fibres-detail';
import { HEAD_CENTRE } from '../apps/web-studio/src/hair-motion';

it('répartit les changements de budget au zoom sans saut de 1 800 fibres ni dépassement', () => {
  const values = Array.from({ length: 801 }, (_, px) => progressiveFibreBudget(px));
  let jump = 0,
    monotone = true;
  for (let i = 1; i < values.length; i++) {
    jump = Math.max(jump, values[i]! - values[i - 1]!);
    monotone &&= values[i]! >= values[i - 1]!;
  }
  expect(monotone).toBe(true);
  expect(jump).toBeLessThanOrEqual(63);
  expect([values[0], values[440], values[800]]).toEqual([1200, 3000, 4800]);
  expect(values.slice().reverse()).toEqual(Array.from({ length: 801 }, (_, i) => progressiveFibreBudget(800 - i)));
});

it.each([
  'hair-shading-v5',
  'hair-shading-v6',
  'hair-shading-v7',
  'hair-shading-v8',
  'hair-shading-v9',
  'hair-shading-v10',
  'hair-shading-v11',
] as const)(
  '%s : les longueurs gardent les mêmes buffers, la même pause et le même picking pendant les transitions',
  async model => {
    const bytes = await readFile('apps/web-studio/public/assets/avatars/makeup-neutral/hair/long-straight.glb');
    const root = (await new GLTFLoader().parseAsync(new Uint8Array(bytes).buffer, '')).scene;
    const hair = new AvatarHair('long-straight', root, new THREE.Texture(), new THREE.Texture(), {
      width: 1,
      height: 1,
      red: new Uint8Array([255]),
    });
    await hair.prepareDenseFibres();
    hair.setShading(model);
    const meshes = hair.fibreMeshes,
      positions = meshes.map(m => m.geometry.getAttribute('position').array);
    const camera = new THREE.PerspectiveCamera(35, 1, 0.01, 10),
      counts: number[] = [];
    const at = (pixels: number) => {
      camera.position
        .copy(HEAD_CENTRE)
        .add(new THREE.Vector3(0, 0, (0.1 * 800) / (pixels * Math.tan((35 * Math.PI) / 360))));
      hair.updateDetail(camera, 800);
      return hair.fibreCount;
    };
    const beforeZoom = hair.shadowRevision;
    for (let pixels = 334; pixels <= 556; pixels++) counts.push(at(pixels));
    let maxJump = 0;
    for (let i = 1; i < counts.length; i++) maxJump = Math.max(maxJump, Math.abs(counts[i]! - counts[i - 1]!));
    expect(maxJump).toBeLessThanOrEqual(64);
    expect(counts.at(-1)).toBe(hair.denseCapacity);
    expect(hair.shadowRevision).toBe(beforeZoom);
    expect(at(360)).toBeGreaterThan(1200);
    const count = hair.fibreCount,
      revision = hair.shadowRevision;
    at(360);
    expect(hair.fibreCount).toBe(count);
    expect(hair.shadowRevision).toBe(revision);
    expect(meshes.every((m, i) => m.geometry.getAttribute('position').array === positions[i])).toBe(true);
    const sampled = hair.beginShadow(),
      shadowCount = hair.fibreCount;
    const budget = model === 'hair-shading-v5' ? 1500 : 512;
    expect(shadowCount).toBeLessThanOrEqual(budget);
    expect(shadowCount).toBeGreaterThanOrEqual(budget - 10);
    expect(sampled.weight * shadowCount).toBeCloseTo(hair.denseCapacity, 10);
    sampled.restore();
    expect(hair.fibreCount).toBe(count);
    hair.setFibres(0);
    expect(hair.fibreCount).toBe(0);
    const hidden = meshes.find(m => m.name.endsWith('v2'))!;
    expect(
      new THREE.Raycaster(new THREE.Vector3(0, 1.65, 0.3), new THREE.Vector3(0, 0, -1)).intersectObject(hidden),
    ).toHaveLength(0);
    hair.dispose();
  },
);

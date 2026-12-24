import { readFile } from 'node:fs/promises';
import { expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import {
  animateHairMotion,
  HairMotionClock,
  hairMotionEnabled,
  prepareHairMotion,
  scalpGap,
} from '../apps/web-studio/src/hair-motion';
import { HAIR_STYLES, type CardStyle } from '../apps/web-studio/src/avatar-hair';
const CARD_STYLES = HAIR_STYLES.map(style => style.id).filter((style): style is CardStyle => style !== 'none');
const hairManifest = JSON.parse(
  await readFile('apps/web-studio/public/assets/avatars/makeup-neutral/hair/manifest.json', 'utf8'),
) as { styles: Record<CardStyle, { geometry: string }> };

it('suspend le temps des cheveux sans rattrapage, indépendamment du framerate et du maquillage', () => {
  const a = new HairMotionClock(),
    b = new HairMotionClock();
  for (let i = 0; i <= 120; i++) a.step((i * 1000) / 60, true);
  for (let i = 0; i <= 60; i++) b.step((i * 1000) / 30, true);
  expect(a.seconds).toBeCloseTo(2, 8);
  expect(b.seconds).toBeCloseTo(a.seconds, 8);
  a.step(2017, false);
  a.step(100000, false);
  expect(a.seconds).toBeCloseTo(2, 8);
  a.suspend();
  a.step(200000, true);
  expect(a.seconds).toBeCloseTo(2, 8);
  a.step(200017, true);
  expect(a.seconds).toBeCloseTo(2.017, 8);
  a.step(500000, true);
  expect(a.seconds).toBeCloseTo(2.017, 8);
  expect(hairMotionEnabled(undefined, true)).toBe(false);
  expect(hairMotionEnabled(undefined, false)).toBe(true);
  expect(hairMotionEnabled(false, false)).toBe(false);
  expect(hairMotionEnabled(true, true)).toBe(true);
});

it.each(CARD_STYLES)(
  '%s : racines fixes, pointes mobiles, enveloppe bornée et UV intacts sur le vrai GLB',
  async style => {
    const data = await readFile(
      `apps/web-studio/public/assets/avatars/makeup-neutral/hair/${hairManifest.styles[style].geometry}`,
    );
    const { scene } = await new GLTFLoader().parseAsync(new Uint8Array(data).buffer, '');
    scene.updateMatrixWorld(true);
    const meshes: THREE.Mesh[] = [];
    scene.traverse(object => {
      if ((object as THREE.Mesh).isMesh) meshes.push(object as THREE.Mesh);
    });
    let moved = 0,
      pinned = 0,
      maxMetres = 0,
      scalpMetres = 0,
      scalpVertices = 0;
    for (const mesh of meshes) {
      const geometry = mesh.geometry,
        position = geometry.getAttribute('position');
      const rest = position.array.slice(),
        uv = geometry.getAttribute('uv').array.slice();
      const stats = prepareHairMotion(mesh, style);
      expect(stats.cards).toBeGreaterThan(100);
      expect(stats.pinnedVertices).toBeGreaterThan(100);
      const gaps = Array.from({ length: position.count }, (_, i) => {
        const rest = new THREE.Vector3().fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld);
        return rest.y > 1.6 ? scalpGap(rest) : Infinity;
      });
      // Fitted offline with a 1.5 mm clearance: no root crosses the skull profile at rest.
      expect(Math.min(...gaps)).toBeGreaterThan(0);
      const atScalp = gaps.map(gap => gap < 0.003);
      const base = new THREE.Vector3(),
        animated = new THREE.Vector3();
      let outsideBounds = 0,
        movedAnchors = 0,
        changedRest = 0;
      const anchors = Array.from({ length: position.count }, (_, i) =>
        geometry.morphAttributes.position!.every(
          target => target.getX(i) === 0 && target.getY(i) === 0 && target.getZ(i) === 0,
        ),
      );
      // Both signs and simultaneous modes: validate culling bounds as well as displacement.
      for (const time of [0, 1.5, 3, 5, 7, 10]) {
        animateHairMotion([mesh], time);
        for (let i = 0; i < position.count; i++) {
          base.fromBufferAttribute(position, i);
          mesh.getVertexPosition(i, animated);
          if (!geometry.boundingBox!.containsPoint(animated)) outsideBounds++;
          const metres = base.applyMatrix4(mesh.matrixWorld).distanceTo(animated.applyMatrix4(mesh.matrixWorld));
          maxMetres = Math.max(maxMetres, metres);
          if (atScalp[i]) {
            scalpMetres = Math.max(scalpMetres, metres);
            if (time === 0) scalpVertices++;
          }
          if (time === 3) {
            if (metres > 0.00001) moved++;
            else if (metres === 0) pinned++;
          }
          if (time === 0 && metres !== 0) changedRest++;
          // Explicit zero deltas anchor these vertices at every phase.
          if (anchors[i] && metres !== 0) movedAnchors++;
        }
      }
      expect(outsideBounds).toBe(0);
      expect(movedAnchors).toBe(0);
      expect(changedRest).toBe(0);
      expect(
        Buffer.from(position.array.buffer, position.array.byteOffset, position.array.byteLength).equals(
          Buffer.from(rest.buffer),
        ),
      ).toBe(true);
      const finalUV = geometry.getAttribute('uv').array;
      expect(Buffer.from(finalUV.buffer, finalUV.byteOffset, finalUV.byteLength).equals(Buffer.from(uv.buffer))).toBe(
        true,
      );
      geometry.dispose();
      for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) material.dispose();
    }
    expect(moved).toBeGreaterThan(500);
    expect(pinned).toBeGreaterThan(500);
    // Cornrows, the low bun and the French twist are firm masses with no free group: only a faint motion.
    const firm = ['cornrows', 'atelier-low-bun', 'atelier-french-twist'].includes(style);
    expect(maxMetres).toBeGreaterThan(firm ? 0.00005 : 0.0004);
    expect(maxMetres).toBeLessThan(0.003);
    // Later grooms keep every vertex lying on the scalp still; the first three keep their qualified motion.
    expect(scalpVertices).toBeGreaterThan(500);
    if (!['bob', 'waves', 'bun'].includes(style)) expect(scalpMetres).toBe(0);
  },
);

it('le rayon suit une pointe déformée, y compris les poids négatifs', () => {
  const geometry = new THREE.PlaneGeometry(0.02, 0.08, 1, 8);
  geometry.translate(0, 1.6, 0);
  const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
  mesh.updateMatrixWorld(true);
  prepareHairMotion(mesh, 'waves');
  animateHairMotion([mesh], 5);
  const triangle = 1,
    index = geometry.index!,
    centre = new THREE.Vector3();
  for (let j = 0; j < 3; j++) centre.add(mesh.getVertexPosition(index.getX(triangle * 3 + j), new THREE.Vector3()));
  centre.multiplyScalar(1 / 3);
  const ray = new THREE.Raycaster(centre.clone().add(new THREE.Vector3(0, 0, 1)), new THREE.Vector3(0, 0, -1));
  const hit = ray.intersectObject(mesh)[0]!;
  expect(hit.point.distanceTo(centre)).toBeLessThan(1e-7);
  expect(Math.abs(hit.point.z)).toBeGreaterThan(1e-6);
  geometry.dispose();
  mesh.material.dispose();
});

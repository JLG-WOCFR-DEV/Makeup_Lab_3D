import { expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { AvatarHair, hairCoverageAt } from '../apps/web-studio/src/avatar-hair';

it('laisse passer le pinceau entre les fibres, avec la même origine glTF que le shader', () => {
  const mask = { width: 2, height: 2, red: new Uint8Array([0, 255, 255, 0]) };
  expect(hairCoverageAt(mask, new THREE.Vector2(0.25, 0.25))).toBe(0);
  expect(hairCoverageAt(mask, new THREE.Vector2(0.75, 0.25))).toBe(1);
  expect(hairCoverageAt(mask, new THREE.Vector2(0.5, 0.5))).toBe(0.5);
  const geometry = new THREE.PlaneGeometry(2, 2);
  geometry.computeTangents();
  const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial());
  const hair = new AvatarHair('bob', mesh, new THREE.Texture(), new THREE.Texture(), mask);
  hair.root.position.set(0, 0, 0);
  hair.root.updateMatrixWorld(true);
  const ray = (x: number, y: number) =>
    new THREE.Raycaster(new THREE.Vector3(x, y, 1), new THREE.Vector3(0, 0, -1)).intersectObject(hair.root, true);
  expect(ray(-0.5, -0.5)).toHaveLength(0);
  expect(ray(0.5, -0.5).length).toBeGreaterThan(0);
  hair.dispose();
});

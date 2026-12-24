import { expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { KEY_SHADOW_EXTENT, StudioShadowCache, fitKeyShadow } from '../apps/web-studio/src/studio-shadow-cache';

it('garde l’ombre de tête pendant la flexion des cheveux, et invalide les véritables projecteurs', () => {
  const scene = new THREE.Scene(),
    light = new THREE.DirectionalLight(),
    cache = new StudioShadowCache();
  const head = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardNodeMaterial());
  head.castShadow = true;
  const hair = new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.MeshStandardNodeMaterial());
  hair.castShadow = false;
  scene.add(light, head, hair);
  expect(cache.update(scene, light)).toBe(true);
  light.shadow.needsUpdate = false;
  hair.position.x = 0.1;
  hair.morphTargetInfluences = [0.2, 0.1];
  expect(cache.update(scene, light)).toBe(false);
  expect(light.shadow.needsUpdate).toBe(false);
  head.geometry.getAttribute('position').needsUpdate = true;
  expect(cache.update(scene, light)).toBe(true);
  expect(cache.update(scene, light)).toBe(false);
  head.morphTargetInfluences = [0.1];
  expect(cache.update(scene, light)).toBe(true);
  head.position.y = 0.1;
  expect(cache.update(scene, light)).toBe(true);
  light.position.x = 2;
  expect(cache.update(scene, light)).toBe(true);
  head.visible = false;
  expect(cache.update(scene, light)).toBe(true);
  head.visible = true;
  expect(cache.update(scene, light)).toBe(true);
  hair.castShadow = true;
  expect(cache.update(scene, light)).toBe(true);
  hair.morphTargetInfluences[0] = 0.3;
  expect(cache.update(scene, light)).toBe(true);
  expect(cache.update(scene, light)).toBe(false);
  head.geometry.dispose();
  hair.geometry.dispose();
  head.material.dispose();
  hair.material.dispose();
});

it('conserve la mise à jour des projecteurs animés dans un shader', () => {
  const scene = new THREE.Scene(),
    light = new THREE.DirectionalLight(),
    cache = new StudioShadowCache();
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardNodeMaterial());
  mesh.castShadow = true;
  mesh.material.displacementMap = new THREE.Texture();
  scene.add(mesh, light);
  expect(cache.update(scene, light)).toBe(true);
  expect(cache.update(scene, light)).toBe(true);
  mesh.material.displacementMap.dispose();
  mesh.geometry.dispose();
  mesh.material.dispose();
});

it('garde la carte d’ombre quand la tête tourne avec la lumière, roulis compris', () => {
  const scene = new THREE.Scene(),
    head = new THREE.Group(),
    light = new THREE.DirectionalLight(),
    cache = new StudioShadowCache();
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardNodeMaterial());
  mesh.castShadow = true;
  light.position.set(8, 20, 20);
  head.add(light, light.target, mesh);
  scene.add(head);
  expect(cache.update(scene, light)).toBe(true);
  light.shadow.updateMatrices(light);
  const point = new THREE.Vector3(0.4, 0.3, 0.2),
    seen = () => point.clone().applyMatrix4(mesh.matrixWorld).applyMatrix4(light.shadow.matrix),
    before = seen();
  for (const yaw of [0.01, 0.03, 0.06]) {
    head.rotation.set(0, yaw, -yaw * 0.55);
    head.position.set(yaw, -yaw, 0);
    expect(cache.update(scene, light)).toBe(false);
    expect(seen().distanceTo(before)).toBeLessThan(1e-9);
  }
  // Une pendante ne refait l'ombre qu'au-delà de sa tolérance ; tout autre objet, dès qu'il bouge.
  mesh.userData.shadowSlack = 0.02;
  mesh.position.x = 0.01;
  expect(cache.update(scene, light)).toBe(false);
  mesh.position.x = 0.03;
  expect(cache.update(scene, light)).toBe(true);
  mesh.geometry.dispose();
  mesh.material.dispose();
});

it("agrandit le cadre d'ombre pour une longue chevelure, puis rend le cadre d'origine", () => {
  const light = new THREE.DirectionalLight(),
    { camera } = light.shadow,
    root = new THREE.Object3D(),
    sides = () => [camera.left, camera.right, camera.bottom, camera.top];
  light.position.set(0, 0, 30);
  light.updateMatrixWorld();
  Object.assign(camera, { near: 0.1, far: 80 });
  expect(fitKeyShadow(light)).toBe(true);
  const e = KEY_SHADOW_EXTENT,
    usual = [-e, e, -e, e],
    projection = camera.projectionMatrix.clone();
  expect(sides()).toEqual(usual);
  // Une coupe contenue dans le cadre ne change rien : ni carte refaite, ni pixel.
  const short = new THREE.Box3(new THREE.Vector3(-8, -10, -8), new THREE.Vector3(8, 12, 8));
  expect(fitKeyShadow(light, root, short)).toBe(false);
  const long = new THREE.Box3(new THREE.Vector3(-8, -30, -12), new THREE.Vector3(8, 12, 8));
  expect(fitKeyShadow(light, root, long)).toBe(true);
  expect(sides()).toEqual([-e, e, -31, e]);
  const tip = new THREE.Vector3(0, -30, 0).applyMatrix4(light.shadow.matrix);
  expect(tip.y).toBeGreaterThan(0);
  expect(fitKeyShadow(light, root, long)).toBe(false);
  expect(fitKeyShadow(light)).toBe(true);
  expect(camera.projectionMatrix.equals(projection)).toBe(true);
});

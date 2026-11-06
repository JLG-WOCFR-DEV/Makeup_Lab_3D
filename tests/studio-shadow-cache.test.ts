import { expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { StudioShadowCache } from '../apps/web-studio/src/studio-shadow-cache';

it('garde l’ombre de tête pendant la flexion des cheveux, et invalide les véritables projecteurs', () => {
  const scene = new THREE.Scene(), light = new THREE.DirectionalLight(), cache = new StudioShadowCache();
  const head = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardNodeMaterial()); head.castShadow = true;
  const hair = new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.MeshStandardNodeMaterial()); hair.castShadow = false;
  scene.add(light, head, hair);
  expect(cache.update(scene, light)).toBe(true); light.shadow.needsUpdate = false;
  hair.position.x = .1; hair.morphTargetInfluences = [.2, .1];
  expect(cache.update(scene, light)).toBe(false); expect(light.shadow.needsUpdate).toBe(false);
  head.geometry.getAttribute('position').needsUpdate = true;
  expect(cache.update(scene, light)).toBe(true); expect(cache.update(scene, light)).toBe(false);
  head.morphTargetInfluences = [.1]; expect(cache.update(scene, light)).toBe(true);
  head.position.y = .1; expect(cache.update(scene, light)).toBe(true);
  light.position.x = 2; expect(cache.update(scene, light)).toBe(true);
  head.visible = false; expect(cache.update(scene, light)).toBe(true);
  head.visible = true; expect(cache.update(scene, light)).toBe(true);
  hair.castShadow = true; expect(cache.update(scene, light)).toBe(true);
  hair.morphTargetInfluences[0] = .3; expect(cache.update(scene, light)).toBe(true);
  expect(cache.update(scene, light)).toBe(false);
  head.geometry.dispose(); hair.geometry.dispose(); head.material.dispose(); hair.material.dispose();
});

it('conserve la mise à jour des projecteurs animés dans un shader', () => {
  const scene = new THREE.Scene(), light = new THREE.DirectionalLight(), cache = new StudioShadowCache();
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardNodeMaterial()); mesh.castShadow = true;
  mesh.material.displacementMap = new THREE.Texture(); scene.add(mesh, light);
  expect(cache.update(scene, light)).toBe(true); expect(cache.update(scene, light)).toBe(true);
  mesh.material.displacementMap.dispose(); mesh.geometry.dispose(); mesh.material.dispose();
});

import { expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { HairCameraState } from '../apps/web-studio/src/hair-camera-temporal';

function camera() {
  const c = new THREE.PerspectiveCamera(35, 1.2, 0.1, 1000);
  c.position.set(20, 15, 35);
  c.lookAt(0, 12, 0);
  c.updateMatrixWorld();
  return c;
}

it('reprojette un point au même endroit que la caméra précédente pendant rotation, dolly et zoom optique', () => {
  const c = camera(),
    state = new HairCameraState(),
    point = new THREE.Vector3(2, 14, 3);
  for (const move of ['orbit', 'dolly', 'projection']) {
    state.reset();
    state.step('long', 2, c, undefined, 10);
    const previous = point.clone().project(c);
    if (move === 'orbit') c.position.applyAxisAngle(new THREE.Vector3(0, 1, 0), 0.01);
    if (move === 'dolly') c.position.multiplyScalar(0.99);
    if (move === 'projection') {
      c.zoom *= 1.01;
      c.updateProjectionMatrix();
    }
    c.lookAt(0, 12, 0);
    c.updateMatrixWorld();
    expect(state.step('long', 2 + 1 / 60, c, undefined, 10 + 1 / 60)).toBeGreaterThan(0.8);
    const local = point.clone().applyMatrix4(c.matrixWorldInverse);
    const projected = point.clone().project(c);
    const ray = new THREE.Vector3(projected.x, projected.y, 1).applyMatrix4(state.inverseProjection);
    ray
      .multiplyScalar(local.z / ray.z)
      .applyMatrix4(state.toPreviousView)
      .applyMatrix4(state.previousProjection);
    expect(ray.distanceTo(previous)).toBeLessThan(1e-12);
  }
});

it('stabilise une caméra mobile même avec cheveux en pause, puis rend la pause exacte', () => {
  const c = camera(),
    state = new HairCameraState();
  expect(state.step('long', 0, c, undefined, 1)).toBe(0);
  expect(state.moving).toBe(false);
  c.position.x += 0.01;
  c.lookAt(0, 12, 0);
  expect(state.step('long', 0, c, undefined, 1 + 1 / 60)).toBeGreaterThan(0.8);
  expect(state.moving).toBe(true);
  expect(state.step('long', 0, c, undefined, 1 + 2 / 60)).toBe(0);
  expect(state.moving).toBe(false);
});

it('rejette les coupes de caméra, la reprise en arrière-plan, les formes et styles remplacés', () => {
  for (const change of ['rotation', 'dolly', 'projection', 'resume', 'shape', 'style', 'backwards']) {
    const c = camera(),
      state = new HairCameraState(),
      shape = new THREE.Matrix4();
    state.step('long', 2, c, shape, 10);
    if (change === 'rotation') c.rotateY(Math.PI / 2);
    if (change === 'dolly') c.position.x += 12;
    if (change === 'projection') {
      c.zoom *= 2;
      c.updateProjectionMatrix();
    }
    if (change === 'shape') shape.makeScale(1.01, 1, 1);
    const weight = state.step(
      change === 'style' ? 'afro' : 'long',
      change === 'backwards' ? 1 : 2 + 1 / 60,
      c,
      shape,
      change === 'resume' ? 11 : 10 + 1 / 60,
    );
    expect(weight, change).toBe(0);
  }
});

it('reprojette une chevelure entraînée par la tête, même caméra fixe et mèches en pause', () => {
  const c = camera(),
    state = new HairCameraState(),
    pose = new THREE.Matrix4(),
    point = new THREE.Vector3(2, 14, 3);
  state.step('long', 0, c, pose, 10);
  const previous = point.clone().project(c);
  const turned = new THREE.Matrix4()
    .makeRotationFromEuler(new THREE.Euler(0, 0.004, -0.002))
    .setPosition(0.01, 0, 0.02);
  expect(state.step('long', 0, c, turned, 10 + 1 / 60)).toBeGreaterThan(0.8);
  expect(state.moving).toBe(true);
  const moved = point.clone().applyMatrix4(turned),
    local = moved.clone().applyMatrix4(c.matrixWorldInverse),
    projected = moved.clone().project(c);
  const ray = new THREE.Vector3(projected.x, projected.y, 1).applyMatrix4(state.inverseProjection);
  ray
    .multiplyScalar(local.z / ray.z)
    .applyMatrix4(state.toPreviousView)
    .applyMatrix4(state.previousProjection);
  expect(ray.distanceTo(previous)).toBeLessThan(1e-9);
  // Tête immobile de nouveau : pause exacte. Un saut de pose repart de l'image courante.
  expect(state.step('long', 0, c, turned, 10 + 2 / 60)).toBe(0);
  expect(state.step('long', 0, c, new THREE.Matrix4().makeRotationY(0.5), 10 + 3 / 60)).toBe(0);
});

import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { EYE_SHADING, EYE_SHADING_V1, dielectricF0, eyeFrame } from '../apps/web-studio/src/eye-shading';

/** Eyeball whose UV is a frontal projection, like the MetaHuman eye: pupil at UV (0.5, 0.5). */
function eyeball(vDown: boolean, yaw = 0) {
  const geometry = new THREE.SphereGeometry(1.4, 48, 32),
    positions = geometry.getAttribute('position'),
    coords = geometry.getAttribute('uv');
  for (let i = 0; i < positions.count; i++) {
    const x = positions.getX(i),
      y = positions.getY(i);
    coords.setXY(i, 0.5 + x / 2.8, 0.5 + (vDown ? -y : y) / 2.8);
  }
  // Pupil side: keep only the front hemisphere in the projection by pushing back vertices away from the centre.
  for (let i = 0; i < positions.count; i++)
    if (positions.getZ(i) < 0) coords.setXY(i, coords.getX(i) < 0.5 ? 0 : 1, coords.getY(i));
  const mesh = new THREE.Mesh(geometry);
  mesh.rotation.y = yaw;
  mesh.position.set(3, 2, 1);
  return mesh;
}

describe('eye-shading-v1 : repère de l’œil', () => {
  it('trouve l’axe optique et le sens haut des UV', () => {
    const down = eyeFrame(eyeball(true)),
      up = eyeFrame(eyeball(false));
    expect(down.frontAxis.z).toBeGreaterThan(0.99);
    expect(up.frontAxis.z).toBeGreaterThan(0.99);
    expect(down.upV).toBe(-1);
    expect(up.upV).toBe(1);
  });
  it('garde l’axe en espace objet, indépendant de la position et de l’orientation dans la scène', () => {
    const turned = eyeFrame(eyeball(true, 0.4));
    expect(turned.frontAxis.z).toBeGreaterThan(0.99);
    expect(turned.upV).toBe(-1);
  });
  it('fige des constantes plausibles', () => {
    expect(EYE_SHADING.corneaIndex).toBeCloseTo(1.376, 3);
    expect(EYE_SHADING.corneaRadiusUV).toBeGreaterThan(0.15);
    expect(EYE_SHADING.limbus.inner).toBeLessThan(EYE_SHADING.limbus.peak);
    expect(EYE_SHADING.limbus.peak).toBeLessThan(EYE_SHADING.limbus.outer);
  });
});

it('versionne une interface humide unique, sans réinterpréter les constantes v1', () => {
  expect(EYE_SHADING.model).toBe('eye-shading-v2');
  expect(EYE_SHADING_V1.model).toBe('eye-shading-v1');
  expect(EYE_SHADING.irisDepth).toBe(EYE_SHADING_V1.irisDepth);
  expect(dielectricF0(EYE_SHADING.corneaIndex)).toBeCloseTo(0.02504, 4);
  expect(dielectricF0(EYE_SHADING.tearIndex)).toBeCloseTo(0.02069, 4);
  expect(dielectricF0(1)).toBe(0);
});

import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { skinCurvature, skinCurvatureTexture } from '../apps/web-studio/src/skin-translucency';
import { SkinNodeMaterial } from '../apps/web-studio/src/skin-shading';
import { sameBits } from './same-bits';

describe('Translucidité continue de la peau', () => {
  it('ne transmet pas à travers un plan et ne modifie aucun attribut', () => {
    const geometry = new THREE.PlaneGeometry(4, 4, 6, 6);
    const attributes = Object.fromEntries(
      Object.entries(geometry.attributes).map(([key, a]) => [key, a.array.slice()]),
    );
    const curvature = skinCurvature(geometry, new THREE.Matrix4());
    expect(Math.max(...curvature)).toBe(0);
    expect(Object.keys(geometry.attributes)).toEqual(Object.keys(attributes));
    for (const [key, value] of Object.entries(attributes))
      expect(sameBits(geometry.getAttribute(key).array, value)).toBe(true);
  });
  it('garde la courbure constante de la sphère, y compris aux coutures UV', () => {
    const sphere = new THREE.SphereGeometry(2, 32, 24);
    const values = skinCurvature(sphere, new THREE.Matrix4());
    let deviation = 0;
    for (const value of values) deviation = Math.max(deviation, Math.abs(value - 0.5));
    expect(deviation).toBeLessThan(1e-5);
  });
  it('mesure dans les unités du monde, indépendamment de la tessellation', () => {
    for (const segments of [8, 16, 32]) {
      const sphere = new THREE.SphereGeometry(1, segments, segments);
      const values = skinCurvature(sphere, new THREE.Matrix4().makeScale(4, 4, 4));
      let deviation = 0;
      for (const value of values) deviation = Math.max(deviation, Math.abs(value - 0.25));
      expect(deviation).toBeLessThan(1e-5);
    }
  });
  it('stocke la courbure sans attribut GPU supplémentaire et libère la texture avec le matériau', () => {
    const geometry = new THREE.SphereGeometry(1, 16, 16),
      material = new SkinNodeMaterial(),
      mesh = new THREE.Mesh(geometry, material);
    const names = Object.keys(geometry.attributes);
    material.prepareTranslucency(mesh);
    const first = material.skinCurvatureNode;
    material.prepareTranslucency(mesh);
    expect(material.skinCurvatureNode).toBe(first);
    expect(Object.keys(geometry.attributes)).toEqual(names);
    const internal = material as unknown as { curvatureTexture: THREE.DataTexture | null };
    let disposed = 0;
    internal.curvatureTexture!.addEventListener('dispose', () => disposed++);
    material.dispose();
    material.dispose();
    expect(disposed).toBe(1);
    const { map } = skinCurvatureTexture(geometry, new THREE.Matrix4());
    expect(map.image.data!.length).toBeGreaterThanOrEqual(geometry.getAttribute('position').count);
    map.dispose();
  });
});

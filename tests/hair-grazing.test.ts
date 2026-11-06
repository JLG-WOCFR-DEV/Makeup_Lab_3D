import { expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { AvatarHair } from '../apps/web-studio/src/avatar-hair';
import { grazingCoverage, grazingWeight, localHairCoverage } from '../apps/web-studio/src/hair-grazing';

it('soutient progressivement les mèches rasantes sans changer les fibres opaques ni les trous isolés', () => {
  let previous = 1;
  for (let i = 0; i <= 100; i++) {
    const cosine = i / 100, coverage = grazingCoverage(.2, .4, cosine);
    expect(coverage).toBeLessThanOrEqual(previous);
    expect(coverage).toBe(grazingCoverage(.2, .4, -cosine));
    previous = coverage;
  }
  expect(grazingWeight(.85)).toBe(0);
  expect(grazingCoverage(.2, .4, 1)).toBe(.2);
  expect(grazingCoverage(1, .4, 0)).toBe(1);
  expect(grazingCoverage(0, 0, 0)).toBe(0);
});

it('filtre le voisinage local à la demande, sans combler les régions éloignées', () => {
  const red = new Uint8Array(128 * 128);
  for (let y = 0; y < 32; y++) for (let x = 0; x < 16; x++) red[y * 128 + x] = 255;
  const mask = { width: 128, height: 128, red };
  expect(localHairCoverage(mask, .125, .125)).toBe(.5);
  expect(localHairCoverage(mask, .25, .125)).toBe(.25);
  expect(localHairCoverage(mask, .875, .875)).toBe(0);
  expect(localHairCoverage({ width: 2, height: 2, red: new Uint8Array([0, 255, 255, 0]) }, 0, 0)).toBe(.5);
});

it.each(['hair-shading-v8','hair-shading-v9','hair-shading-v10','hair-shading-v11'] as const)('%s : le pinceau suit les deux côtés et la normale transformée', model => {
  const red = new Uint8Array(128 * 128);
  for (let y = 0; y < 32; y++) for (let x = 0; x < 16; x++) red[y * 128 + x] = 255;
  const geometry = new THREE.PlaneGeometry(2, 2); geometry.computeTangents();
  const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial());
  const hair = new AvatarHair('bob', mesh, new THREE.Texture(), new THREE.Texture(), {width:128,height:128,red});
  hair.root.position.set(0,0,0); hair.root.scale.set(1.2,.9,1.6); hair.root.rotation.y = .4;
  hair.root.updateMatrixWorld(true);
  geometry.getAttribute('hairCoverageSeed').array.fill(.5);
  const ray = (u: number, v: number, cosine: number, side = 1) => {
    const point = new THREE.Vector3(2*u-1,2*v-1,0).applyMatrix4(mesh.matrixWorld);
    const direction = new THREE.Vector3(Math.sqrt(1-cosine*cosine),0,-cosine*side).transformDirection(mesh.matrixWorld);
    return new THREE.Raycaster(point.clone().addScaledVector(direction,-10),direction).intersectObject(hair.root,true);
  };
  hair.setShading('hair-shading-v7'); expect(ray(.2,.125,.1)).toHaveLength(0);
  hair.setShading(model);
  expect(ray(.2,.125,1)).toHaveLength(0);
  expect(ray(.2,.125,.1).length).toBeGreaterThan(0);
  expect(ray(.2,.125,.1,-1).length).toBeGreaterThan(0);
  expect(ray(.875,.875,.1)).toHaveLength(0);
  hair.dispose();
});

it('v9 renforce la couverture sans élargir le voisinage ni modifier les faces frontales', () => {
  expect(grazingCoverage(.2,.4,.3,5)).toBeGreaterThan(grazingCoverage(.2,.4,.3,3));
  expect(grazingCoverage(0,0,.1,5)).toBe(0);
  expect(grazingCoverage(.2,.4,1,5)).toBe(.2);
});

import * as THREE from 'three/webgpu';
import { describe, expect, it, vi } from 'vitest';
import { AvatarHair, hairCoverageAt } from '../apps/web-studio/src/avatar-hair';
import { densityCoverage, hairAppearance } from '../apps/web-studio/src/hair-appearance';
import { preferredHairAppearance, rememberHairAppearance } from '../apps/web-studio/src/render-preferences';
import { sameBits } from './same-bits';

describe('hair-appearance-v1 : densité optique', () => {
  it('conserve les trous, les fibres opaques et la transmittance de couches indépendantes', () => {
    let monotonic = true,
      maxIdentityError = 0;
    for (let i = 0; i <= 255; i++) {
      const c = i / 255,
        low = densityCoverage(c, 0.65),
        reference = densityCoverage(c, 1),
        high = densityCoverage(c, 2);
      monotonic &&= low <= reference && reference <= high;
      maxIdentityError = Math.max(maxIdentityError, Math.abs(reference - c), Math.abs(1 - high - (1 - c) ** 2));
    }
    expect(monotonic).toBe(true);
    expect(maxIdentityError).toBeLessThan(1e-15);
    expect(densityCoverage(0, 2)).toBe(0);
    expect(densityCoverage(1, 0.65)).toBe(1);
  });
  it('borne les préférences et tolère un stockage absent ou corrompu', () => {
    const data = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => data.set(key, value),
    });
    try {
      expect(hairAppearance(NaN, Infinity)).toEqual(hairAppearance());
      rememberHairAppearance(90, -10);
      expect(preferredHairAppearance()).toEqual({ hairDensity: 2, hairRoughness: 0.22 });
      data.set('makeup-lab.hair-appearance.v1', '{bad');
      expect(preferredHairAppearance()).toEqual({ hairDensity: 1.35, hairRoughness: 0.36 });
      data.set('makeup-lab.hair-appearance.v1', '{"density":"2","roughness":null}');
      expect(preferredHairAppearance()).toEqual({ hairDensity: 1.35, hairRoughness: 0.36 });
    } finally {
      vi.unstubAllGlobals();
    }
  });
  it('fait suivre le picking à la couverture sans toucher au maillage ni aux modes historiques', () => {
    const geometry = new THREE.PlaneGeometry(2, 2);
    geometry.computeTangents();
    const positions = Float32Array.from(geometry.attributes.position!.array);
    const mask = { width: 2, height: 2, red: new Uint8Array([0, 13, 255, 255]) };
    const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial());
    const hair = new AvatarHair('bob', mesh, new THREE.Texture(), new THREE.Texture(), mask);
    hair.setShading('hair-shading-v3'); // Contrat historique de densité, avant la couverture stable par carte.
    hair.root.updateMatrixWorld(true);
    const ray = (u: number, v: number) =>
      new THREE.Raycaster(new THREE.Vector3(u * 2 - 1, v * 2 - 1, 1), new THREE.Vector3(0, 0, -1)).intersectObject(
        hair.root,
        true,
      ).length;
    expect(hairCoverageAt(mask, new THREE.Vector2(0.75, 0.25))).toBeCloseTo(13 / 255);
    hair.setDensity(0.65);
    expect(ray(0.75, 0.25)).toBe(0);
    hair.setDensity(2);
    expect(ray(0.75, 0.25)).toBeGreaterThan(0);
    expect(ray(0.25, 0.25)).toBe(0);
    hair.setShading('hair-shading-v1');
    expect(ray(0.75, 0.25)).toBe(0);
    expect(sameBits(positions, geometry.attributes.position!.array as Float32Array)).toBe(true);
    hair.dispose();
  });
});

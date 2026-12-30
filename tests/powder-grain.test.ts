import * as THREE from 'three/webgpu';
import { float, uniform, vec3 } from 'three/tsl';
import { describe, expect, it, vi } from 'vitest';
import { isAdvancedDial } from '../apps/web-studio/src/render-detail';
import { preferredPowderGrain, rememberPowderGrain } from '../apps/web-studio/src/render-preferences';
import {
  POWDER_GRAIN,
  SKIN_SHADING,
  SkinNodeMaterial,
  applySkinShading,
  powderPresence,
  powderVeilAt,
} from '../apps/web-studio/src/skin-shading';
import { STORAGE_KEYS } from '../apps/web-studio/src/storage-keys';

describe('OP-33 · powder-grain-v1', () => {
  it('constantes figées : toute retouche exige un nouveau modèle', () => {
    expect(POWDER_GRAIN).toEqual({
      model: 'powder-grain-v1',
      reach: 40,
      level: 0.13,
      bare: 1,
      relief: 0.4,
      veil: 0.84,
    });
  });

  it('nul sans poudre, relief et creux de signe opposé, une poudre transparente compte', () => {
    for (const pore of [0, 0.5, 1]) expect(powderVeilAt(0, pore)).toBe(1);
    expect(powderPresence(0.05)).toBeGreaterThan(0.8);
    expect(powderVeilAt(0.05, 0)).toBeGreaterThan(1.05);
    expect(powderVeilAt(0.05, 1)).toBeLessThan(0.5);
    // Le voile ne devient jamais négatif au fond d'un pore, grain fin compris ; le creux ne dépasse pas la peau nue.
    expect(powderVeilAt(1, 1 + SKIN_SHADING.pores.grain)).toBeGreaterThanOrEqual(0);
    expect(POWDER_GRAIN.bare).toBeLessThanOrEqual(1);
  });

  it('level est bien la part moyenne des pores : la clarté de la joue est gardée', () => {
    // Mêmes cellules que mx_worley_noise_float : un point au hasard par case, distance au plus proche.
    const side = 64,
      points = new Map<number, [number, number]>();
    let seed = 7;
    const next = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < side * side; i++) points.set(i, [next(), next()]);
    let sum = 0;
    const tries = 60_000;
    for (let t = 0; t < tries; t++) {
      const x = 1 + next() * (side - 2),
        y = 1 + next() * (side - 2);
      let near = Infinity;
      for (let j = Math.floor(y) - 1; j <= Math.floor(y) + 1; j++)
        for (let i = Math.floor(x) - 1; i <= Math.floor(x) + 1; i++) {
          const [px, py] = points.get(j * side + i)!;
          near = Math.min(near, Math.hypot(i + px - x, j + py - y));
        }
      const q = Math.min(1, near / SKIN_SHADING.pores.radius);
      sum += 1 - q * q * (3 - 2 * q);
    }
    expect(sum / tries).toBeCloseTo(POWDER_GRAIN.level, 1);
    expect(Math.abs(sum / tries - POWDER_GRAIN.level)).toBeLessThan(0.02);
  });

  it('éteint par défaut : nœuds d’origine intacts, mêmes nœuds au retour, préférence inscrite et réglage Avancé', () => {
    const material = new SkinNodeMaterial(),
      map = new THREE.DataTexture(new Uint8Array(4), 1, 1),
      roughness = float(0.6),
      wire = () =>
        applySkinShading(material, map, map, uniform(new THREE.Vector2(1, -1)), float(1), float(1), {
          poreFill: float(0),
          powder: float(0.5),
          cover: float(0),
          roughness,
          bare: { color: vec3(0.4), roughness: float(0.4) },
        });
    material.colorNode = vec3(0.6);
    material.roughnessNode = roughness;
    wire();
    const { sheenNode } = material;
    expect(material.roughnessNode).toBe(roughness);
    expect(material.setPowderGrain('off')).toBe(false);
    expect(material.setPowderGrain(POWDER_GRAIN.model)).toBe(true);
    expect(material.roughnessNode).not.toBe(roughness);
    expect(material.sheenNode).not.toBe(sheenNode);
    expect(material.setPowderGrain('off')).toBe(true);
    expect(material.roughnessNode).toBe(roughness);
    expect(material.sheenNode).toBe(sheenNode);
    // Un produit ajouté recâble la peau : le réglage allumé est gardé.
    material.setPowderGrain(POWDER_GRAIN.model);
    material.roughnessNode = roughness;
    wire();
    expect(material.roughnessNode).not.toBe(roughness);
    material.dispose();
    map.dispose();

    expect(STORAGE_KEYS['makeup-lab.powder-grain.v1']).toEqual({ owner: 'render-preferences.ts', kind: 'preference' });
    expect(isAdvancedDial('Peau.Poudre sur le grain de peau')).toBe(true);
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => store.set(key, value),
    });
    try {
      expect(preferredPowderGrain()).toBe('off');
      rememberPowderGrain(POWDER_GRAIN.model);
      expect(preferredPowderGrain()).toBe(POWDER_GRAIN.model);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

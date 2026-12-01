import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { CATALOG } from '../packages/domain/src';
import {
  BRUSH_PRESETS,
  brushCompatible,
  recommendedBrush,
  productBrushOptions,
  validBrushSettings,
} from '../apps/web-studio/src/brush-presets';
import { createBrushModel, disposeBrushModel } from '../apps/web-studio/src/brush-model';

describe('palette de pinceaux : préréglages et modèles de présentation', () => {
  it('propose un applicateur compatible pour chaque produit et réserve crayon et goupillon à leurs produits', () => {
    for (const { product } of CATALOG.entries) {
      const before = JSON.stringify(product),
        brush = recommendedBrush(product);
      expect(brushCompatible(brush, product), product.id).toBe(true);
      expect(validBrushSettings(brush.settings), brush.id).toBe(true);
      expect(JSON.stringify(product)).toBe(before);
    }
    expect(BRUSH_PRESETS.filter(preset => !preset.pending)).toHaveLength(12);
    const spoolie = BRUSH_PRESETS.find(preset => preset.id === 'spoolie')!;
    const pencil = BRUSH_PRESETS.find(preset => preset.id === 'brow-pencil')!;
    for (const { product } of CATALOG.entries) {
      expect(brushCompatible(spoolie, product)).toBe(
        product.browCosmetic?.kind === 'gel' || product.surfaceCosmetic?.kind === 'mascara',
      );
      expect(brushCompatible(pencil, product)).toBe(product.browCosmetic?.kind === 'pencil');
      expect(productBrushOptions(product).brush).toBe(recommendedBrush(product).id);
      expect(productBrushOptions(product).faceTarget).toBe('all');
    }
  });

  it('refuse les préférences incomplètes ou hors des limites du studio', () => {
    const good = { radius: 0.018, pressure: 0.6, flow: 1, brushLoad: 0.65 };
    expect(validBrushSettings(good)).toBe(true);
    for (const value of [
      null,
      {},
      { ...good, radius: 0.001 },
      { ...good, pressure: 0 },
      { ...good, flow: NaN },
      { ...good, flow: Infinity },
      { ...good, brushLoad: 2 },
      { ...good, radius: '0.018' },
      { ...good, hairStyle: 'none' },
    ])
      expect(validBrushSettings(value)).toBe(false);
  });

  it('construit des formes finies et libère toutes leurs ressources', () => {
    for (const preset of BRUSH_PRESETS) {
      const model = createBrushModel(preset),
        bounds = new THREE.Box3().setFromObject(model);
      expect([...bounds.min, ...bounds.max].every(Number.isFinite), preset.id).toBe(true);
      expect(bounds.getSize(new THREE.Vector3()).length()).toBeLessThan(5);
      let instanceCount = 0,
        geometries = 0,
        freedGeometries = 0;
      const materials = new Set<THREE.Material>(),
        freedMaterials = new Set<THREE.Material>();
      model.traverse(object => {
        if (!(object instanceof THREE.Mesh)) return;
        geometries++;
        object.geometry.addEventListener('dispose', () => freedGeometries++);
        for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
          materials.add(material);
          material.addEventListener('dispose', () => freedMaterials.add(material));
        }
        if (object instanceof THREE.InstancedMesh) instanceCount += object.count;
      });
      if (preset.shape !== 'sponge' && preset.shape !== 'pencil') expect(instanceCount).toBeGreaterThanOrEqual(1600);
      disposeBrushModel(model);
      expect(freedGeometries).toBe(geometries);
      expect(freedMaterials.size).toBe(materials.size);
    }
  });
});

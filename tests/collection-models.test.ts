import { expect, it } from 'vitest';
import * as THREE from 'three';
import { PRODUCT_COLLECTIONS } from '../apps/web-studio/src/product-collections';
import { createProductModel } from '../apps/web-studio/src/product-model';
import { disposeBrushModel } from '../apps/web-studio/src/brush-model';
import { LiveBrush } from '../apps/web-studio/src/live-brush';
import { BRUSH_PRESETS } from '../apps/web-studio/src/brush-presets';

it('construit des produits identifiables, finis et libérables pour chaque collection', () => {
  for (const group of PRODUCT_COLLECTIONS) {
    const item = group.items[0]!,
      model = createProductModel(item),
      bounds = new THREE.Box3().setFromObject(model);
    expect([...bounds.min, ...bounds.max].every(Number.isFinite)).toBe(true);
    expect(model.userData.productId).toBe(item.id);
    const materials = new Set<THREE.Material>(),
      freed = new Set<THREE.Material>();
    model.traverse(object => {
      if (object instanceof THREE.Mesh)
        for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
          materials.add(material);
          material.addEventListener('dispose', () => freed.add(material));
        }
    });
    disposeBrushModel(model);
    expect(freed.size).toBe(materials.size);
  }
});
it('affiche chaque applicateur transparent au contact, sans interception ni ombre', () => {
  const brush = new LiveBrush(),
    cursor = new THREE.Mesh(),
    camera = new THREE.PerspectiveCamera();
  cursor.matrix.makeScale(0.4, 0.4, 1);
  cursor.matrix.setPosition(1, 2, 3);
  cursor.visible = true;
  for (const preset of BRUSH_PRESETS) {
    brush.setBrush(preset.id);
    brush.place(cursor, camera);
    expect(brush.root.visible).toBe(true);
    expect(brush.root.position.toArray()).toEqual([1, 2, 3]);
    brush.root.traverse(object => {
      if (object instanceof THREE.Mesh) {
        expect(object.castShadow).toBe(false);
        for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
          expect(material.transparent).toBe(true);
          expect(material.opacity).toBeLessThan(0.5);
          expect(material.depthWrite).toBe(false);
        }
      }
    });
  }
  cursor.visible = false;
  brush.place(cursor, camera);
  expect(brush.root.visible).toBe(false);
  brush.dispose();
});

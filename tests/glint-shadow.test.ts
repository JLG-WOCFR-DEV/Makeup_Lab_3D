import * as THREE from 'three/webgpu';
import { float, vec2, vec3 } from 'three/tsl';
import { expect, it } from 'vitest';
import { GLINT_SHADOW, faceShadow } from '../apps/web-studio/src/face-shadow';
import { type FxInputs, MakeupFxOverlay } from '../apps/web-studio/src/makeup-fx-overlay';
import { SparkleLight } from '../apps/web-studio/src/makeup-sparkle';

const inputs = (): FxInputs => ({
  shift: vec3(1, 0, 0),
  strength: float(0.5),
  power: float(2),
  density: float(0.4),
  sizeMm: float(0.6),
  tint: vec3(1),
  fluorescence: vec3(0),
});
const attach = (overlay: MakeupFxOverlay, skin: THREE.Mesh, light: SparkleLight) =>
  overlay.attach(skin, vec2(0.5, 0.5), inputs, float(1), light, [light.shadow]);

it("n'atténue rien par défaut : la lampe des paillettes n'a pas d'ombre", () => {
  expect(GLINT_SHADOW.model).toBe('glint-shadow-v1');
  expect(new SparkleLight().shadow).toBeNull();
});

it("reconstruit la surimpression quand l'ombre arrive ou part, et la garde sinon", () => {
  const overlay = new MakeupFxOverlay(),
    skin = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshPhysicalNodeMaterial()),
    light = new SparkleLight();
  const plain = attach(overlay, skin, light);
  expect(attach(overlay, skin, light)).toBe(plain);
  light.shadow = faceShadow.glints(new THREE.DirectionalLight());
  const shaded = attach(overlay, skin, light);
  expect(shaded).not.toBe(plain);
  expect(attach(overlay, skin, light)).toBe(shaded);
  light.shadow = null;
  expect(attach(overlay, skin, light)).not.toBe(shaded);
  overlay.dispose();
});

it('laisse le filtre et la lampe de la peau intacts', () => {
  const key = new THREE.DirectionalLight(),
    filter = (key.shadow as unknown as { filterNode: unknown }).filterNode,
    { mask } = key.shadow.camera.layers;
  faceShadow.glints(key);
  expect((key.shadow as unknown as { filterNode: unknown }).filterNode).toBe(filter);
  expect(key.shadow.camera.layers.mask).toBe(mask);
});

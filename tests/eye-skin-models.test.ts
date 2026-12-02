import { expect, it, vi } from 'vitest';
import * as THREE from 'three/webgpu';
import { float } from 'three/tsl';
import {
  TEAR_MENISCUS,
  applyEyeSurround,
  disposeTearLine,
  meniscusWeights,
  setTearModel,
} from '../apps/web-studio/src/eye-surround';
import { SKIN_SSS_V2, SkinNodeMaterial } from '../apps/web-studio/src/skin-shading';

/** Bande humide schématique : deux bords (haut, bas) de 5 sommets par œil, le second œil en miroir. */
function strip() {
  const positions: number[] = [];
  for (const side of [1, -1])
    for (const y of [0, 0.01]) for (let x = 0; x < 5; x++) positions.push(side * (0.03 + x * 0.006), 1.6 + y, 0);
  return new Float32Array(positions);
}
const weightAt = (weights: Float32Array, positions: Float32Array, x: number, y: number) => {
  for (let i = 0; i < weights.length; i++)
    if (Math.abs(positions[i * 3]! - x) < 1e-7 && Math.abs(positions[i * 3 + 1]! - y) < 1e-7) return weights[i]!;
  throw new Error('sommet absent');
};

it('tear-meniscus-v1 : ménisque plus fort en bas qu’en haut, et au coin interne', () => {
  const positions = strip(),
    weights = meniscusWeights(positions, new THREE.Matrix4());
  for (const side of [1, -1]) {
    const lowOuter = weightAt(weights, positions, side * 0.054, 1.6),
      highOuter = weightAt(weights, positions, side * 0.054, 1.61);
    const lowInner = weightAt(weights, positions, side * 0.03, 1.6);
    expect(lowOuter).toBeCloseTo(TEAR_MENISCUS.lower, 5);
    expect(highOuter).toBeCloseTo(TEAR_MENISCUS.upper, 5);
    expect(lowInner).toBeCloseTo(TEAR_MENISCUS.lower * (1 + TEAR_MENISCUS.innerCorner), 5);
  }
});

it('tear-meniscus-v1 : matériau distinct, le retour rend l’objet eye-surround-v1 d’origine', () => {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(strip(), 3));
  const mesh = new THREE.Mesh(geometry, new THREE.MeshPhysicalNodeMaterial()),
    root = new THREE.Group();
  root.add(mesh);
  applyEyeSurround(mesh, 'tearLine', float(1), root);
  const historical = mesh.material;
  expect(setTearModel(mesh, 'tear-line-v1')).toBe(false);
  expect(setTearModel(mesh, TEAR_MENISCUS.model)).toBe(true);
  expect(mesh.material).not.toBe(historical);
  expect(geometry.hasAttribute('tearMeniscus')).toBe(true);
  expect(setTearModel(mesh, 'tear-line-v1')).toBe(true);
  expect(mesh.material).toBe(historical);
  disposeTearLine(mesh);
});

it('skin-sss-v2 : nœud de courbure seulement à la demande, retiré au retour', () => {
  const material = new SkinNodeMaterial();
  expect(SKIN_SSS_V2.model).toBe('skin-sss-v2');
  expect(material.skinSubsurfaceNode).toBeNull();
  expect(material.setSubsurface('skin-sss-v1')).toBe(false);
  expect(material.setSubsurface('skin-sss-v2')).toBe(true);
  expect(material.skinSubsurfaceNode).not.toBeNull();
  expect(material.setSubsurface('skin-sss-v2')).toBe(false);
  expect(material.setSubsurface('skin-sss-v1')).toBe(true);
  expect(material.skinSubsurfaceNode).toBeNull();
  material.dispose();
});

it('active seulement le ménisque à la première ouverture et respecte la préférence enregistrée', async () => {
  const values = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
  });
  try {
    const prefs = await import('../apps/web-studio/src/render-preferences');
    expect([prefs.preferredTearModel(), prefs.preferredSkinSubsurface(), prefs.preferredSparkle()]).toEqual([
      TEAR_MENISCUS.model,
      'skin-sss-v1',
      'off',
    ]);
    prefs.rememberTearModel('tear-line-v1');
    expect(prefs.preferredTearModel()).toBe('tear-line-v1');
    prefs.rememberTearModel(TEAR_MENISCUS.model);
    expect(prefs.preferredTearModel()).toBe(TEAR_MENISCUS.model);
  } finally {
    vi.unstubAllGlobals();
  }
});

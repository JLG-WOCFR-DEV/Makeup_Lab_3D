import * as THREE from 'three/webgpu';
import { attribute, float, vec3 } from 'three/tsl';

/**
 * eye-surround-v1 : Epic's eyeshell and eyeEdge sections (scripts/prepare-eye-details.py), display only.
 * - Occlusion shell: the lids and lashes darken the eye near the lid margins, more under the upper lid.
 *   The falloff is measured on the shell itself, from its border, so it follows every face.
 *   It replaces the fixed upper-lid shade of eye-shading-v1.
 * - Tear line: a thin water film along the lid margins and over the inner corner (caruncle), seen
 *   through its reflections only.
 * Unreal's materials for these sections are not exported; constants are chosen by eye.
 */
export const EYE_SURROUND = {
  model: 'eye-surround-v1',
  /** Width of the darkening from the shell border (metres), its strength, and its weight under the lower lid. */
  occlusion: { width: 0.0028, strength: 0.6, lower: 0.45 },
  /** Water film: only its reflection is added (black diffuse, additive), scaled by `reflection`. */
  tearLine: { reflection: 0.45, roughness: 0.08, clearcoatRoughness: 0.05, ior: 1.336 },
} as const;
/**
 * tear-meniscus-v1 (28 novembre 2026) : le film lacrymal n'est pas uniforme. Il forme un ménisque concave sur le bord de
 * la paupière inférieure (environ 0,2 à 0,3 mm de haut) et un petit lac au coin interne ; il est beaucoup plus fin sous
 * la paupière supérieure. Le reflet de la bande humide suit donc un poids par sommet : bas > haut, renforcé près du coin
 * interne, avec un film plus lisse. Matériau distinct : sans l'option, le matériau eye-surround-v1 reste celui affiché.
 * Constantes choisies à l'œil, non mesurées.
 */
export const TEAR_MENISCUS = {
  model: 'tear-meniscus-v1',
  /** Poids du reflet sous la paupière inférieure, sous la supérieure, et gain au coin interne. */
  lower: 1.55,
  upper: 0.45,
  innerCorner: 0.5,
  /** Part de la largeur de l'œil (depuis le coin interne) sur laquelle le lac lacrymal décroît. */
  innerWidth: 0.22,
  roughness: 0.035,
  clearcoatRoughness: 0.02,
} as const;
export type TearModel = 'tear-line-v1' | typeof TEAR_MENISCUS.model;

/** Poids du ménisque par sommet de la bande humide, dans le repère de l'avatar (mètres, x signé par œil). */
export function meniscusWeights(positions: ArrayLike<number>, matrix: THREE.Matrix4) {
  const count = positions.length / 3,
    point = new THREE.Vector3();
  const world = Array.from({ length: count }, (_, i) =>
    point
      .set(positions[i * 3]!, positions[i * 3 + 1]!, positions[i * 3 + 2]!)
      .applyMatrix4(matrix)
      .clone(),
  );
  const side = (p: THREE.Vector3) => (p.x >= 0 ? 1 : 0);
  const bounds = [
    [Infinity, -Infinity, Infinity, -Infinity],
    [Infinity, -Infinity, Infinity, -Infinity],
  ];
  for (const p of world) {
    const b = bounds[side(p)]!;
    b[0] = Math.min(b[0]!, p.y);
    b[1] = Math.max(b[1]!, p.y);
    b[2] = Math.min(b[2]!, Math.abs(p.x));
    b[3] = Math.max(b[3]!, Math.abs(p.x));
  }
  const { lower, upper, innerCorner, innerWidth } = TEAR_MENISCUS;
  return Float32Array.from(world, p => {
    const [low, high, near, far] = bounds[side(p)]!;
    const up = THREE.MathUtils.smoothstep(p.y, low!, high!);
    // Le coin interne est le bord le plus proche du plan médian.
    const inner = 1 - THREE.MathUtils.smoothstep((Math.abs(p.x) - near!) / Math.max(far! - near!, 1e-6), 0, innerWidth);
    return THREE.MathUtils.lerp(lower, upper, up) * (1 + innerCorner * inner);
  });
}

export type EyeSurroundSurface = 'eyeShell' | 'tearLine';
export const EYE_SURROUND_SURFACES: readonly EyeSurroundSurface[] = ['eyeShell', 'tearLine'];

/**
 * Per-vertex occlusion of the shell: falloff from its border, weighted toward the upper lid. glTF splits
 * vertices along UV seams, so the border is found on positions welded to 1 µm, per eye (sign of x).
 */
export function shellOcclusion(positions: ArrayLike<number>, index: ArrayLike<number>, matrix: THREE.Matrix4) {
  const count = positions.length / 3,
    point = new THREE.Vector3();
  const world = Array.from({ length: count }, (_, i) =>
    point
      .set(positions[i * 3]!, positions[i * 3 + 1]!, positions[i * 3 + 2]!)
      .applyMatrix4(matrix)
      .clone(),
  );
  const keys = new Map<string, number>(),
    weld = world.map(p => {
      const key = `${Math.round(p.x * 1e6)},${Math.round(p.y * 1e6)},${Math.round(p.z * 1e6)}`;
      if (!keys.has(key)) keys.set(key, keys.size);
      return keys.get(key)!;
    });
  const edges = new Map<string, number>();
  for (let t = 0; t < index.length; t += 3)
    for (let k = 0; k < 3; k++) {
      const a = weld[index[t + k]!]!,
        b = weld[index[t + ((k + 1) % 3)]!]!;
      const key = a < b ? `${a},${b}` : `${b},${a}`;
      edges.set(key, (edges.get(key) ?? 0) + 1);
    }
  const border = new Set<number>();
  for (const [key, uses] of edges) if (uses === 1) for (const id of key.split(',')) border.add(Number(id));
  const borderPoints = world.filter((_, i) => border.has(weld[i]!));
  // Vertical extent of each eye, for the upper/lower weight.
  const side = (p: THREE.Vector3) => (p.x >= 0 ? 1 : 0),
    bounds = [
      [Infinity, -Infinity],
      [Infinity, -Infinity],
    ];
  for (const p of world) {
    const b = bounds[side(p)]!;
    b[0] = Math.min(b[0]!, p.y);
    b[1] = Math.max(b[1]!, p.y);
  }
  const { width, strength, lower } = EYE_SURROUND.occlusion;
  return Float32Array.from(world, p => {
    let distance = Infinity;
    for (const q of borderPoints) if (side(q) === side(p)) distance = Math.min(distance, p.distanceTo(q));
    const [low, high] = bounds[side(p)]!,
      up = THREE.MathUtils.smoothstep(p.y, low!, high!);
    return (1 - THREE.MathUtils.smoothstep(distance, 0, width)) * THREE.MathUtils.lerp(lower, 1, up) * strength;
  });
}

/**
 * Shades one eye-surround mesh; `enabled` (the eye-shading switch) fades both sections. `space` is the
 * avatar root: the occlusion width is measured in its local unit (metres), before studio normalization.
 */
export function applyEyeSurround(
  mesh: THREE.Mesh,
  surface: EyeSurroundSurface,
  enabled: THREE.Node<'float'>,
  space: THREE.Object3D,
) {
  const previous = mesh.material as THREE.Material;
  if (surface === 'eyeShell') {
    const geometry = mesh.geometry,
      positions = geometry.getAttribute('position');
    const index = geometry.index?.array ?? Uint32Array.from({ length: positions.count }, (_, i) => i);
    mesh.updateWorldMatrix(true, false);
    const local = new THREE.Matrix4().copy(space.matrixWorld).invert().multiply(mesh.matrixWorld);
    geometry.setAttribute('eyeOcclusion', new THREE.BufferAttribute(shellOcclusion(positions.array, index, local), 1));
    const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
    material.colorNode = vec3(0);
    material.opacityNode = attribute<'float'>('eyeOcclusion').mul(enabled);
    mesh.material = material;
    mesh.renderOrder = 2;
  } else {
    const { reflection, roughness, clearcoatRoughness, ior } = EYE_SURROUND.tearLine;
    // A thin water film is seen through its highlights only: no diffuse colour, reflections added on top.
    const material = new THREE.MeshPhysicalNodeMaterial({
      color: 0x000000,
      roughness,
      metalness: 0,
      ior,
      specularIntensity: 1,
      clearcoat: 1,
      clearcoatRoughness,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });
    material.opacityNode = float(reflection).mul(enabled);
    mesh.material = material;
    mesh.renderOrder = 3;
    mesh.updateWorldMatrix(true, false);
    const local = new THREE.Matrix4().copy(space.matrixWorld).invert().multiply(mesh.matrixWorld);
    mesh.userData.tearLine = { historical: material, meniscus: null, local, enabled } satisfies TearLineState;
  }
  (mesh.material as THREE.Material).userData.makeupSurface = surface;
  previous.dispose();
  mesh.castShadow = false;
  mesh.receiveShadow = surface === 'tearLine';
  // Thin shells over the eye and the lid margin: never intercept the brush.
  mesh.raycast = () => {};
}

interface TearLineState {
  historical: THREE.Material;
  meniscus: THREE.Material | null;
  local: THREE.Matrix4;
  enabled: THREE.Node<'float'>;
}

/**
 * Choisit le modèle de la bande humide. Le matériau du ménisque est construit au premier usage ; l'attribut
 * `tearMeniscus` n'appartient qu'à cette bande, jamais à la peau. Les deux matériaux sont libérés par `disposeTearLine`.
 */
export function setTearModel(mesh: THREE.Mesh, model: TearModel) {
  const state = mesh.userData.tearLine as TearLineState | undefined;
  if (!state) return false;
  let next = state.historical;
  if (model === TEAR_MENISCUS.model) {
    if (!state.meniscus) {
      const geometry = mesh.geometry;
      if (!geometry.hasAttribute('tearMeniscus'))
        geometry.setAttribute(
          'tearMeniscus',
          new THREE.BufferAttribute(meniscusWeights(geometry.getAttribute('position').array, state.local), 1),
        );
      const material = new THREE.MeshPhysicalNodeMaterial({
        color: 0x000000,
        roughness: TEAR_MENISCUS.roughness,
        metalness: 0,
        ior: EYE_SURROUND.tearLine.ior,
        specularIntensity: 1,
        clearcoat: 1,
        clearcoatRoughness: TEAR_MENISCUS.clearcoatRoughness,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      });
      material.opacityNode = attribute<'float'>('tearMeniscus')
        .mul(EYE_SURROUND.tearLine.reflection)
        .clamp(0, 1)
        .mul(state.enabled);
      material.userData.makeupSurface = 'tearLine';
      state.meniscus = material;
    }
    next = state.meniscus;
  }
  if (mesh.material === next) return false;
  mesh.material = next;
  return true;
}
export function disposeTearLine(mesh: THREE.Mesh) {
  const state = mesh.userData.tearLine as TearLineState | undefined;
  if (!state) return;
  for (const material of [state.historical, state.meniscus])
    if (material && material !== mesh.material) material.dispose();
}

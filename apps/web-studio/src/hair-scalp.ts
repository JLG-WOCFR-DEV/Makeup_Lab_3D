import * as THREE from 'three/webgpu';
import { float, fwidth, mix, mx_cell_noise_float, smoothstep, texture, uniform, uv, vec2, vec3 } from 'three/tsl';
import {
  HAIR_SCALP,
  HAIR_SCALP_V2,
  computeScalpMap,
  type ScalpCards,
  type ScalpCoverage,
  type ScalpMap,
  type ScalpSkin,
} from './hair-scalp-map';
import { hairDensityCoverage, hairFibreFilter, hairScalpUnderlayerGate } from './hair-shading';

export { HAIR_SCALP, HAIR_SCALP_V2, computeScalpMap, type ScalpMap } from './hair-scalp-map';

/**
 * hair-scalp-v1 on the MetaHuman skin (model in `hair-scalp-map.ts`): the map is measured in a worker when a style is
 * first shown, then the skin nodes below read it. Display only.
 */
export function measureScalp(skin: ScalpSkin, cards: ScalpCards[], coverage: ScalpCoverage): Promise<ScalpMap> {
  if (typeof Worker === 'undefined') return Promise.resolve(computeScalpMap(skin, cards, coverage));
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./hair-scalp-worker.ts', import.meta.url), { type: 'module' });
    const timer = setTimeout(() => {
      worker.terminate();
      reject(new Error('Le calcul du cuir chevelu a dépassé dix secondes.'));
    }, 10000);
    const finish = () => {
      clearTimeout(timer);
      worker.terminate();
    };
    worker.onmessage = (event: MessageEvent<{ map?: ScalpMap; error?: string }>) => {
      finish();
      if (event.data.map) resolve(event.data.map);
      else reject(new Error(event.data.error ?? 'Calcul du cuir chevelu impossible.'));
    };
    worker.onerror = () => {
      finish();
      reject(new Error('Le calcul du cuir chevelu est indisponible.'));
    };
    // The skin and card arrays are fresh copies (scalpInputs): transferred. The coverage stays with picking: copied.
    worker.postMessage({ skin, cards, coverage }, [
      skin.positions.buffer,
      skin.normals.buffer,
      ...cards.map(part => part.positions.buffer),
    ]);
  });
}

/** hair-scalp-v1 mesuré sur les vraies mèches (hair-strands-v1), en bandes opaques dans le repère de leur coupe. */
export function measureStrandScalp(
  skinMesh: THREE.Mesh,
  { ribbons, hanging }: { ribbons: Float32Array; hanging: Uint8Array },
  root: THREE.Object3D,
) {
  return measureScalp(scalpInputs(skinMesh, [])[0], [{ ...worldRibbons(ribbons, root), hanging }], OPAQUE_COVERAGE);
}
/** Bandes passées du repère de la coupe au monde, sur place. */
export function worldRibbons(ribbons: Float32Array, root: THREE.Object3D): ScalpCards {
  root.updateWorldMatrix(true, false);
  const point = new THREE.Vector3();
  for (let i = 0; i < ribbons.length; i += 3)
    point.fromArray(ribbons, i).applyMatrix4(root.matrixWorld).toArray(ribbons, i);
  return { positions: ribbons, uv: new Float32Array((ribbons.length / 3) * 2), index: null };
}
export const OPAQUE_COVERAGE: ScalpCoverage = { width: 8, height: 8, red: new Uint8Array(64).fill(255) };

/** Linear RGBA8 texture of a scalp map: R roots, G occlusion, B underlayer (v2), in glTF image coordinates like the Epic skin textures. */
export function scalpTexture(map: ScalpMap) {
  const data = new Uint8Array(map.size * map.size * 4);
  for (let i = 0; i < map.size * map.size; i++) {
    data[i * 4] = Math.round(map.roots[i]! * 255);
    data[i * 4 + 1] = Math.round(map.occlusion[i]! * 255);
    data[i * 4 + 2] = Math.round((map.underlayer?.[i] ?? 0) * 255);
    data[i * 4 + 3] = 255;
  }
  const tex = new THREE.DataTexture(data, map.size, map.size, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.colorSpace = THREE.NoColorSpace;
  tex.flipY = false;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

/** World-space skin and cards of the visible style, after the face fit; the motion bends are left at rest. */
export function scalpInputs(skinMesh: THREE.Mesh, cardMeshes: readonly THREE.Mesh[]): [ScalpSkin, ScalpCards[]] {
  const world = (mesh: THREE.Mesh) => {
    mesh.updateWorldMatrix(true, false);
    const source = mesh.geometry.getAttribute('position'),
      positions = new Float32Array(source.count * 3),
      point = new THREE.Vector3();
    for (let i = 0; i < source.count; i++)
      point
        .fromBufferAttribute(source, i)
        .applyMatrix4(mesh.matrixWorld)
        .toArray(positions, i * 3);
    return positions;
  };
  const normalMatrix = new THREE.Matrix3().getNormalMatrix(skinMesh.matrixWorld),
    normal = new THREE.Vector3();
  const sourceNormals = skinMesh.geometry.getAttribute('normal'),
    normals = new Float32Array(sourceNormals.count * 3);
  for (let i = 0; i < sourceNormals.count; i++)
    normal
      .fromBufferAttribute(sourceNormals, i)
      .applyMatrix3(normalMatrix)
      .normalize()
      .toArray(normals, i * 3);
  const skin: ScalpSkin = {
    positions: world(skinMesh),
    normals,
    uv: skinMesh.geometry.getAttribute('uv').array,
    index: skinMesh.geometry.index!.array,
  };
  return [
    skin,
    cardMeshes.map(mesh => ({
      positions: world(mesh),
      uv: mesh.geometry.getAttribute('uv').array,
      index: mesh.geometry.index?.array ?? null,
    })),
  ];
}

// ── Skin nodes ──────────────────────────────────────────────────────────────────────────────────────
// Shared like the deep opacity map: one studio renders at a time, and the visible style sets the map.
// Même filtrage que `scalpTexture()` : Three choisit textureSample ou textureLoad selon le filtre vu à la compilation,
// et une peau compilée avant l'arrivée d'une coiffure (démarrage progressif, style « aucun ») garderait sinon une
// lecture au plus proche. Sans carte, le résultat est multiplié par `enabled = 0`.
const placeholder = new THREE.DataTexture(new Uint8Array(4), 1, 1);
placeholder.magFilter = THREE.LinearFilter;
placeholder.minFilter = THREE.LinearFilter;
placeholder.generateMipmaps = false;
placeholder.needsUpdate = true;
const map = texture(placeholder),
  enabled = uniform(0);
/** Shows `scalp` under the skin (null: none); `on` is false outside hair-shading-v2. */
export function setScalp(scalp: THREE.Texture | null, on: boolean) {
  map.value = scalp ?? placeholder;
  enabled.value = scalp && on ? 1 : 0;
}
/** A released style stops being shown, unless another surface already shows its own map. */
export function releaseScalp(scalp: THREE.Texture) {
  if (map.value === scalp) setScalp(null, false);
}

const scalpSample = () => map.sample(uv());
/** Root density, 0 without a scalp. */
const rootDensity = () => hairDensityCoverage(scalpSample().r).mul(enabled);
/**
 * Follicles on UV0: one jittered dot per cell, kept with a probability that follows the root density (so the hairline
 * thins out gradually), never crossing its cell. Faded to its mean cover once a cell is smaller than a couple of pixels.
 */
const follicles = () => {
  const { frequency, radius, presence, fade } = HAIR_SCALP.shading.follicles;
  const cells = uv().mul(frequency),
    cell = cells.floor(),
    density = rootDensity();
  const jitter = vec2(mx_cell_noise_float(cell.add(vec2(17.3, 0))), mx_cell_noise_float(cell.add(vec2(0, 41.7))))
    .sub(0.5)
    .mul(0.5);
  const dot = float(1).sub(smoothstep(radius * 0.5, radius, cells.fract().sub(0.5).sub(jitter).length()));
  const odds = density.mul(presence).clamp();
  const kept = mx_cell_noise_float(cell).lessThan(odds).select(float(1), float(0));
  const visible = float(1).sub(smoothstep(fade[0], fade[1], fwidth(cells).length()));
  return mix(odds.mul(Math.PI * (0.75 * radius) ** 2), dot.mul(kept), visible);
};
/** Skin colour under the hair: light through the fibres where roots are dense, then the follicles. */
export function scalpColor(skin: THREE.Node<'vec3'>): THREE.Node<'vec3'> {
  const {
      tint,
      follicles: { opacity },
    } = HAIR_SCALP.shading,
    density = rootDensity();
  const filter = hairFibreFilter(),
    through = skin.mul(mix(vec3(1), filter, density.mul(tint)));
  const rooted = mix(through, skin.mul(filter).mul(filter), follicles().mul(opacity));
  // hair-scalp-v2 : sous la masse du dessus, d'autres cheveux plutôt que la peau (deux épaisseurs de fibres).
  return mix(rooted, skin.mul(filter).mul(filter), underlayer()) as THREE.Node<'vec3'>;
}
/** hair-scalp-v2 : poids de la sous-couche (0 avant hair-shading-v17 ou sans carte). */
const underlayer = () =>
  hairDensityCoverage(scalpSample().b)
    .mul(enabled)
    .mul(hairScalpUnderlayerGate())
    .mul(HAIR_SCALP_V2.shading.underlayer);
/** Roots break the skin's sheen; so does the v2 underlayer (hair, not skin, under the volume). */
export function scalpRoughness(skin: THREE.Node<'float'>): THREE.Node<'float'> {
  return mix(
    skin,
    float(HAIR_SCALP.shading.roughness).max(skin),
    rootDensity().mul(HAIR_SCALP.shading.roughen).max(underlayer()),
  ) as THREE.Node<'float'>;
}
/** Ambient light left under the hair volume (multiplies the skin's indirect light). */
export function scalpOcclusion(): THREE.Node<'float'> {
  return float(1).sub(hairDensityCoverage(scalpSample().g).mul(enabled).mul(HAIR_SCALP.shading.occlusion));
}

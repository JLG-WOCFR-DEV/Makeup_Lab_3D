import * as THREE from 'three/webgpu';
import { cameraViewMatrix, float, mix, positionWorld, step, texture3D, uniform, vec3, vec4 } from 'three/tsl';
import { HAIR_VOLUME, type HairVolume } from './hair-volume-map';

export { HAIR_VOLUME } from './hair-volume-map';

/** Grilles d'une coupe, libérées avec elle ; `matrix` va du monde à la mesure vers les coordonnées de texture. */
export interface HairVolumeTextures {
  positive: THREE.Data3DTexture;
  negative: THREE.Data3DTexture;
  matrix: THREE.Matrix4;
  world: THREE.Matrix4;
  dispose(): void;
  /** hair-flow-v1 sur la même grille (hair-shading-v13), absent si l'atlas Tangent n'a pas pu être lu. */
  flow?: THREE.Data3DTexture | null;
}

const grid = (data: Uint8Array<ArrayBuffer>, [nx, ny, nz]: readonly number[]) => {
  const tex = new THREE.Data3DTexture(data, nx, ny, nz);
  tex.format = THREE.RGBAFormat;
  tex.type = THREE.UnsignedByteType;
  tex.colorSpace = THREE.NoColorSpace;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.unpackAlignment = 1;
  tex.wrapS = tex.wrapT = tex.wrapR = THREE.ClampToEdgeWrapping;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
};
export function hairVolumeTextures(
  volume: HairVolume,
  world: THREE.Matrix4,
  flowData: Uint8Array | null = null,
): HairVolumeTextures {
  const [nx, ny, nz] = volume.size,
    {
      origin: [ox, oy, oz],
      cell,
    } = volume;
  const positive = grid(volume.positive as Uint8Array<ArrayBuffer>, volume.size),
    negative = grid(volume.negative as Uint8Array<ArrayBuffer>, volume.size);
  const flow =
    flowData && flowData.length === nx * ny * nz * 4 ? grid(flowData as Uint8Array<ArrayBuffer>, volume.size) : null;
  const matrix = new THREE.Matrix4()
    .makeScale(1 / (nx * cell), 1 / (ny * cell), 1 / (nz * cell))
    .multiply(new THREE.Matrix4().makeTranslation(-ox, -oy, -oz));
  return {
    positive,
    negative,
    flow,
    matrix,
    world,
    dispose() {
      positive.dispose();
      negative.dispose();
      flow?.dispose();
    },
  };
}

// Partagé comme la carte d'opacité profonde : un studio rend à la fois, et la coupe visible choisit la grille.
// Three déduplique les liaisons par UUID à la compilation. Chaque grille a
// besoin de sa propre texture même si le worker n’a pas encore livré le volume.
const noPositive = grid(new Uint8Array(4), [1, 1, 1]);
const noNegative = grid(new Uint8Array(4), [1, 1, 1]);
// Sans champ de flux : alpha nul, la carte garde sa propre direction.
const noFlow = grid(new Uint8Array([128, 128, 128, 0]), [1, 1, 1]);
const positive = texture3D(noPositive),
  negative = texture3D(noNegative),
  flow = texture3D(noFlow),
  matrix = uniform(new THREE.Matrix4());
/** Du monde de la mesure au monde courant : la coupe suit sa matrice de repos (proportions de la tête). */
const flowMatrix = uniform(new THREE.Matrix4());
const inverse = new THREE.Matrix4();
/** Lie la grille visible ; suit la matrice de repos de la coupe (proportions de la tête). Sans grille : ciel ouvert. */
export function bindHairVolume(hair: { volume: HairVolumeTextures | null; root: THREE.Object3D } | null) {
  const volume = hair?.volume ?? null;
  positive.value = volume?.positive ?? noPositive;
  negative.value = volume?.negative ?? noNegative;
  flow.value = volume?.flow ?? noFlow;
  if (volume) {
    matrix.value.multiplyMatrices(volume.matrix, volume.world).multiply(inverse.copy(hair!.root.matrixWorld).invert());
    flowMatrix.value.copy(hair!.root.matrixWorld).multiply(inverse.copy(volume.world).invert());
  }
}

type Vec3Node = THREE.Node<'vec3'>;
const decode = (encoded: Vec3Node) =>
  encoded.div(encoded.oneMinus().max(1 / 255)).mul(HAIR_VOLUME.encoding) as Vec3Node;
/** Couches traversées vers ±x ±y ±z depuis le fragment : deux lectures trilinéaires, une fois par fragment. */
export function hairVolumeLayers() {
  const at = matrix.mul(vec4(positionWorld, 1)).xyz;
  return {
    positive: decode(positive.sample(at).level(float(0)).rgb as Vec3Node).toVar() as Vec3Node,
    negative: decode(negative.sample(at).level(float(0)).rgb as Vec3Node).toVar() as Vec3Node,
  };
}
/** Couches vers `direction` (unitaire, monde) : pondération en cube ambiant. */
export const layersToward = (layers: ReturnType<typeof hairVolumeLayers>, direction: Vec3Node) =>
  mix(layers.negative, layers.positive, step(vec3(0), direction)).dot(direction.mul(direction));

/**
 * hair-flow-v1 au fragment : axe de pousse lissé en espace vue (signe arbitraire) et sa confiance 0–1.
 * Une interpolation entre axes opposés raccourcit le vecteur décodé : la confiance baisse avec lui.
 */
export function hairFlowView() {
  const sample = flow
    .sample(matrix.mul(vec4(positionWorld, 1)).xyz)
    .level(float(0))
    .toVar();
  const axis = sample.rgb.mul(2).sub(1) as Vec3Node,
    length = axis.length();
  const world = flowMatrix.mul(vec4(axis, 0)).xyz;
  return {
    axis: cameraViewMatrix.mul(vec4(world, 0)).xyz.normalize() as Vec3Node,
    confidence: sample.a.mul(length.smoothstep(0.35, 0.85)) as THREE.Node<'float'>,
  };
}

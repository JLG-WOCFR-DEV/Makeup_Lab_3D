import * as THREE from 'three/webgpu';
import { float, mix, positionWorld, step, texture3D, uniform, vec3, vec4 } from 'three/tsl';
import { HAIR_VOLUME, type HairVolume } from './hair-volume-map';

export { HAIR_VOLUME } from './hair-volume-map';

/** Grilles d'une coupe, libérées avec elle ; `matrix` va du monde à la mesure vers les coordonnées de texture. */
export interface HairVolumeTextures { positive: THREE.Data3DTexture; negative: THREE.Data3DTexture; matrix: THREE.Matrix4; world: THREE.Matrix4; dispose(): void }

const grid = (data: Uint8Array<ArrayBuffer>, [nx, ny, nz]: readonly number[]) => {
  const tex = new THREE.Data3DTexture(data, nx, ny, nz);
  tex.format = THREE.RGBAFormat; tex.type = THREE.UnsignedByteType; tex.colorSpace = THREE.NoColorSpace;
  tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearFilter; tex.unpackAlignment = 1;
  tex.wrapS = tex.wrapT = tex.wrapR = THREE.ClampToEdgeWrapping; tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
};
export function hairVolumeTextures(volume: HairVolume, world: THREE.Matrix4): HairVolumeTextures {
  const [nx, ny, nz] = volume.size, { origin: [ox, oy, oz], cell } = volume;
  const positive = grid(volume.positive as Uint8Array<ArrayBuffer>, volume.size), negative = grid(volume.negative as Uint8Array<ArrayBuffer>, volume.size);
  const matrix = new THREE.Matrix4().makeScale(1 / (nx * cell), 1 / (ny * cell), 1 / (nz * cell))
    .multiply(new THREE.Matrix4().makeTranslation(-ox, -oy, -oz));
  return { positive, negative, matrix, world, dispose() { positive.dispose(); negative.dispose(); } };
}

// Partagé comme la carte d'opacité profonde : un studio rend à la fois, et la coupe visible choisit la grille.
const placeholder = grid(new Uint8Array(4), [1, 1, 1]);
const positive = texture3D(placeholder), negative = texture3D(placeholder), matrix = uniform(new THREE.Matrix4());
const inverse = new THREE.Matrix4();
/** Lie la grille visible ; suit la matrice de repos de la coupe (proportions de la tête). Sans grille : ciel ouvert. */
export function bindHairVolume(hair: { volume: HairVolumeTextures | null; root: THREE.Object3D } | null) {
  const volume = hair?.volume ?? null;
  positive.value = volume?.positive ?? placeholder; negative.value = volume?.negative ?? placeholder;
  if (volume) matrix.value.multiplyMatrices(volume.matrix, volume.world).multiply(inverse.copy(hair!.root.matrixWorld).invert());
}

type Vec3Node = THREE.Node<'vec3'>;
const decode = (encoded: Vec3Node) => encoded.div(encoded.oneMinus().max(1 / 255)).mul(HAIR_VOLUME.encoding) as Vec3Node;
/** Couches traversées vers ±x ±y ±z depuis le fragment : deux lectures trilinéaires, une fois par fragment. */
export function hairVolumeLayers() {
  const at = matrix.mul(vec4(positionWorld, 1)).xyz;
  return { positive: decode(positive.sample(at).level(float(0)).rgb as Vec3Node).toVar() as Vec3Node, negative: decode(negative.sample(at).level(float(0)).rgb as Vec3Node).toVar() as Vec3Node };
}
/** Couches vers `direction` (unitaire, monde) : pondération en cube ambiant. */
export const layersToward = (layers: ReturnType<typeof hairVolumeLayers>, direction: Vec3Node) =>
  mix(layers.negative, layers.positive, step(vec3(0), direction)).dot(direction.mul(direction));

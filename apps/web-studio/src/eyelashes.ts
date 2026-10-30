import * as THREE from 'three/webgpu';
import { float, max, texture, uv, vec2 } from 'three/tsl';

/**
 * epic-eyelash-cards-v1 : Epic's eyelash cards (section 6 of the head, scripts/prepare-eyelashes.py)
 * with Eyelashes_Color.png, whose alpha is the coverage of the lashes. Display only: outside the look,
 * the fields and the project. Cut out with alpha-to-coverage like the hair cards; they follow the face
 * shape, never intercept the brush and cast no shadow (finer than a shadow-map texel).
 * Unreal's eyelash material is not exported; constants are chosen by eye.
 */
export const EYELASHES = {
  model: 'epic-eyelash-cards-v1',
  /** Coverage below which a fragment is discarded; alpha-to-coverage smooths the rest. */
  alphaTest: .1,
  /**
   * The lashes are strands a few texels wide in a 2048² atlas: mipmaps average them away. Coverage is
   * raised by this much per mip level (Golus, anti-aliased alpha test), as a lash still covers its pixel.
   */
  mipScale: .35,
  roughness: .45,
  specularIntensity: .4,
} as const;

export interface EyelashMetadata {
  model: string; geometrySha256: string; uvSet: number; coverage: string; colorSpace: string; uvConvention: string;
  geometry: { file: string; sha256: string; bytes: number }; texture: { file: string; sha256: string; bytes: number };
}

/** Checks the metadata against the head GLB of the face; throws on any mismatch. */
export function parseEyelashes(value: unknown, geometrySha256: string): EyelashMetadata {
  const meta = value as Partial<EyelashMetadata> | null;
  if (!meta || meta.model !== EYELASHES.model || meta.uvSet !== 0 || meta.coverage !== 'texture alpha' || meta.colorSpace !== 'srgb'
    || meta.uvConvention !== 'gltf-flipY-false' || !/^eyelashes\.[0-9a-f]{12}\.glb$/.test(meta.geometry?.file ?? '')
    || !/^eyelashes\.[0-9a-f]{12}\.png$/.test(meta.texture?.file ?? '')) throw new Error('Cils incompatibles.');
  if (meta.geometrySha256 !== geometrySha256) throw new Error('Cils préparés pour un autre GLB.');
  return meta as EyelashMetadata;
}

/** The lash cards of a face and their texture, or null when the face has none. */
export async function loadEyelashes(directory: string, geometrySha256: string) {
  const response = await fetch(directory + 'eyelashes.json');
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`Cils indisponibles (${response.status}).`);
  const meta = parseEyelashes(await response.json(), geometrySha256);
  const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
  const [gltf, map] = await Promise.all([new GLTFLoader().loadAsync(directory + meta.geometry.file), new THREE.TextureLoader().loadAsync(directory + meta.texture.file)]);
  map.flipY = false; map.colorSpace = THREE.SRGBColorSpace; map.needsUpdate = true;
  const meshes: THREE.Mesh[] = [];
  gltf.scene.traverse(object => { if ((object as THREE.Mesh).isMesh) meshes.push(object as THREE.Mesh); });
  if (meshes.length !== 1 || (meshes[0]!.material as THREE.Material).userData.makeupSurface !== 'eyelashes') {
    for (const mesh of meshes) { mesh.geometry.dispose(); (mesh.material as THREE.Material).dispose(); }
    map.dispose();
    throw new Error('Cils incomplets.');
  }
  return { nodes: [...gltf.scene.children], map, bytes: meta.geometry.bytes + meta.texture.bytes };
}

/** Shades the lash cards with their atlas; the surface shows or hides them with `visible`. */
export function shadeEyelashes(mesh: THREE.Mesh, map: THREE.Texture) {
  const previous = mesh.material as THREE.Material;
  const material = new THREE.MeshPhysicalNodeMaterial({ map, side: THREE.DoubleSide, alphaTest: EYELASHES.alphaTest, alphaToCoverage: true,
    roughness: EYELASHES.roughness, metalness: 0, specularIntensity: EYELASHES.specularIntensity });
  const image = map.image as { width?: number; height?: number } | undefined;
  const size = vec2(image?.width ?? 2048, image?.height ?? 2048), texel = uv().mul(size);
  const level = max(texel.dFdx().length(), texel.dFdy().length()).max(1).log2();
  material.opacityNode = texture(map, uv()).a.mul(float(1).add(level.mul(EYELASHES.mipScale))).clamp(0, 1);
  material.userData.makeupSurface = 'eyelashes';
  mesh.material = material; previous.dispose();
  mesh.castShadow = false; mesh.receiveShadow = true;
  // Fine cards over the lid margin: never intercept the brush.
  mesh.raycast = () => {};
}

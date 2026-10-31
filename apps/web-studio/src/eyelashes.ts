import * as THREE from 'three/webgpu';
import { float, max, mix, texture, uniform, uv, vec2 } from 'three/tsl';
import type { FaceProfile } from '../../../packages/domain/src/face-profile';
import { DEFAULT_LASHES, LASH_COLORS, analyseLashCards, falseLashes, lashBand, lashGeometry, naturalLashes, sameLashes, type LashSettings, type LashSource } from './lash-styling';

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
  /** lash-styling-v1: synthetic false lashes and their band are a little glossier. */
  falseRoughness: .35,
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

/** Lash colour (lash-styling-v1): `amount` 0 keeps the Epic texture; false lashes and their band use `falseColor`. */
export interface LashTint { color: THREE.UniformNode<'color', THREE.Color>; amount: THREE.UniformNode<'float', number>; falseColor: THREE.UniformNode<'color', THREE.Color> }
export const lashTint = (): LashTint => ({ color: uniform(new THREE.Color()), amount: uniform(0), falseColor: uniform(new THREE.Color()) });

/** Lash card material: the atlas alpha is the coverage, kept across mip levels. */
function lashMaterial(map: THREE.Texture, tint: LashTint, kind: 'natural' | 'false') {
  const material = new THREE.MeshPhysicalNodeMaterial({ map, side: THREE.DoubleSide, alphaTest: EYELASHES.alphaTest, alphaToCoverage: true,
    roughness: kind === 'natural' ? EYELASHES.roughness : EYELASHES.falseRoughness, metalness: 0, specularIntensity: EYELASHES.specularIntensity });
  const image = map.image as { width?: number; height?: number } | undefined;
  const size = vec2(image?.width ?? 2048, image?.height ?? 2048), texel = uv().mul(size);
  const level = max(texel.dFdx().length(), texel.dFdy().length()).max(1).log2();
  const atlas = texture(map, uv());
  material.opacityNode = atlas.a.mul(float(1).add(level.mul(EYELASHES.mipScale))).clamp(0, 1);
  material.colorNode = kind === 'natural' ? mix(atlas.rgb, tint.color, tint.amount) : tint.falseColor;
  material.userData.makeupSurface = kind === 'natural' ? 'eyelashes' : 'falseLashes';
  return material;
}
/** Shades the lash cards with their atlas; the surface shows or hides them with `visible`. */
export function shadeEyelashes(mesh: THREE.Mesh, map: THREE.Texture, tint = lashTint()) {
  const previous = mesh.material as THREE.Material;
  mesh.material = lashMaterial(map, tint, 'natural'); previous.dispose();
  mesh.castShadow = false; mesh.receiveShadow = true;
  // Fine cards over the lid margin: never intercept the brush.
  mesh.raycast = () => {};
}

interface Shape { apply(profile: FaceProfile): void }
const shaped = (profile: FaceProfile) => Object.values(profile.parameters).some(value => value !== 0);
/**
 * lash-styling-v1 on the Epic lash mesh of a face: natural cards restyled in place, false lashes and their
 * band as sibling meshes with the same transform. Every rebuild gets its own copy of the face shape (like the
 * brows), built from the neutral styled geometry, then given the current profile.
 */
export class LashRig {
  private source: LashSource;
  private settings: LashSettings = { ...DEFAULT_LASHES };
  private visible = true;
  private profile: FaceProfile | null = null;
  private shape: Shape | null = null;
  private extra: THREE.Mesh[] = [];
  private falseMaterial: THREE.MeshPhysicalNodeMaterial;
  private bandMaterial: THREE.MeshPhysicalNodeMaterial;
  /** Lash geometry unit per millimetre (the mesh is in centimetres under a 0.01 node scale for Epic heads). */
  readonly unitsPerMm: number;
  constructor(private natural: THREE.Mesh, map: THREE.Texture, private tint: LashTint, space: THREE.Object3D, private makeShape: (meshes: THREE.Mesh[]) => Shape) {
    const geometry = natural.geometry, index = geometry.index;
    if (!index) throw new Error('Cils sans indices.');
    this.source = analyseLashCards(new Float32Array(geometry.getAttribute('position').array), new Float32Array(geometry.getAttribute('normal').array),
      new Float32Array(geometry.getAttribute('uv').array), index.array);
    space.updateMatrixWorld(true);
    const scale = new THREE.Matrix4().copy(space.matrixWorld).invert().multiply(natural.matrixWorld).getMaxScaleOnAxis();
    this.unitsPerMm = .001 / scale;
    this.falseMaterial = lashMaterial(map, tint, 'false');
    this.bandMaterial = new THREE.MeshPhysicalNodeMaterial({ roughness: EYELASHES.falseRoughness, metalness: 0, specularIntensity: EYELASHES.specularIntensity });
    this.bandMaterial.colorNode = tint.falseColor; this.bandMaterial.userData.makeupSurface = 'lashBand';
    this.setColor(DEFAULT_LASHES.color);
    this.rebuild();
  }
  get meshes() { return [this.natural, ...this.extra]; }
  get triangles() { return this.visible ? this.meshes.reduce((sum, mesh) => sum + mesh.geometry.index!.count / 3, 0) : 0; }
  get cards() { return this.source.cards; }
  get shown() { return this.visible; }
  get style() { return { ...this.settings }; }
  setVisible(visible: boolean) { this.visible = visible; for (const mesh of this.meshes) mesh.visible = visible; }
  set(settings: LashSettings) {
    if (sameLashes(settings, this.settings)) return;
    const geometryChanged = settings.length !== this.settings.length || settings.curl !== this.settings.curl
      || settings.density !== this.settings.density || settings.falseLashes !== this.settings.falseLashes;
    this.settings = { ...settings };
    this.setColor(settings.color);
    if (geometryChanged) this.rebuild();
  }
  applyProfile(profile: FaceProfile) {
    this.profile = profile;
    if (!this.shape && !shaped(profile)) return;
    this.shape ??= this.makeShape(this.meshes);
    this.shape.apply(profile);
  }
  private setColor(id: LashSettings['color']) {
    const entry = LASH_COLORS.find(color => color.id === id)!;
    this.tint.amount.value = entry.hex ? 1 : 0;
    // sRGB hex; Color.set converts to the linear working space. Natural lashes keep black false lashes.
    this.tint.color.value.set(entry.hex || '#000000'); this.tint.falseColor.value.set(entry.hex || '#0c0a0a');
  }
  private rebuild() {
    const parent = this.natural.parent;
    this.natural.geometry.dispose();
    this.natural.geometry = lashGeometry(naturalLashes(this.source, this.settings, this.unitsPerMm));
    for (const mesh of this.extra) { mesh.removeFromParent(); mesh.geometry.dispose(); }
    this.extra = [];
    const cards = falseLashes(this.source, this.settings.falseLashes, this.unitsPerMm), band = lashBand(this.source, this.settings.falseLashes, this.unitsPerMm);
    for (const [built, material] of [[cards, this.falseMaterial], [band, this.bandMaterial]] as const) {
      if (!built) continue;
      const mesh = new THREE.Mesh(lashGeometry(built), material);
      mesh.position.copy(this.natural.position); mesh.quaternion.copy(this.natural.quaternion); mesh.scale.copy(this.natural.scale);
      mesh.castShadow = false; mesh.receiveShadow = true; mesh.visible = this.visible; mesh.raycast = () => {};
      parent?.add(mesh); this.extra.push(mesh);
    }
    // A fresh shape: FaceShape keeps the geometry it first saw as its neutral. None while the face is neutral.
    this.shape = null;
    if (this.profile) this.applyProfile(this.profile);
  }
  dispose() {
    for (const mesh of this.extra) { mesh.removeFromParent(); mesh.geometry.dispose(); }
    this.extra = []; this.falseMaterial.dispose(); this.bandMaterial.dispose();
  }
}

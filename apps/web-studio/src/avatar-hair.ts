import * as THREE from 'three/webgpu';
import { color, mix, texture, uv, vec2 } from 'three/tsl';
import { animateHairMotion, prepareHairMotion } from './hair-motion';
import { HAIR_LAYER, createHairMaterial, isFibreModel, type HairNodeMaterial, type HairShadingModel } from './hair-shading';
import { applyFaceHairFit, type FaceHairFit } from './face-hair-fit';

export const HAIR_GROUPS = [
  { id: 'short', label: 'Courts' },
  { id: 'medium', label: 'Mi-longs' },
  { id: 'long', label: 'Longs' },
  { id: 'tied', label: 'Attachés' },
] as const;
export type HairGroupId = typeof HAIR_GROUPS[number]['id'];
/** Gallery order. The first three ids and 'none' predate the gallery: saved preferences stay valid. */
export const HAIR_STYLES = [
  { id: 'none', label: 'Sans cheveux', group: 'short' },
  { id: 'pixie', label: 'Pixie', group: 'short' },
  { id: 'bob', label: 'Carré court', group: 'short' },
  { id: 'coils', label: 'Boucles serrées', group: 'short' },
  { id: 'cornrows', label: 'Tresses plaquées', group: 'short' },
  { id: 'bob-bangs', label: 'Carré à frange', group: 'medium' },
  { id: 'bob-curly', label: 'Carré bouclé', group: 'medium' },
  { id: 'waves', label: 'Mi-long souple', group: 'medium' },
  { id: 'side-fringe', label: 'Frange de côté', group: 'medium' },
  { id: 'long-straight', label: 'Long lisse', group: 'long' },
  { id: 'long-bangs', label: 'Long à frange', group: 'long' },
  { id: 'long-messy', label: 'Long flou relevé', group: 'long' },
  { id: 'long-afro', label: 'Afro', group: 'long' },
  { id: 'bun', label: 'Chignon', group: 'tied' },
  { id: 'ponytail', label: 'Queue de cheval', group: 'tied' },
  { id: 'updo-braids', label: 'Chignons tressés', group: 'tied' },
] as const satisfies readonly { id: string; label: string; group: HairGroupId }[];
export type HairStyleId = typeof HAIR_STYLES[number]['id'];
export type CardStyle = Exclude<HairStyleId, 'none'>;
const PREFERENCE_KEY = 'makeup-lab-hair-v1';
export const HAIR_ALPHA_TEST = .06;
export const HAIR_DIRECTORY = '/assets/avatars/makeup-neutral/hair/';
/** Decoded styles kept at once: the visible one and the two most recently shown. */
export const HAIR_CACHE_STYLES = 3;
export function isHairStyle(value: unknown): value is HairStyleId {
  return HAIR_STYLES.some(style => style.id === value);
}
export function hairStyleLabel(style: HairStyleId) { return HAIR_STYLES.find(entry => entry.id === style)!.label; }
export function preferredHair(): HairStyleId {
  try { const saved = localStorage.getItem(PREFERENCE_KEY); return isHairStyle(saved) ? saved : 'bob'; }
  catch { return 'bob'; }
}
export function rememberHair(style: HairStyleId) {
  try { localStorage.setItem(PREFERENCE_KEY, style); } catch { /* Session preference still works. */ }
}

export interface HairCoverage { width: number; height: number; red: Uint8Array }

/** Bilinear level-zero coverage, same image origin as glTF. Transparent card
 * rectangles must not intercept the makeup brush in the gaps between strands. */
export function hairCoverageAt(mask: HairCoverage, point: THREE.Vector2): number {
  const x = THREE.MathUtils.clamp(point.x * mask.width - .5, 0, mask.width - 1);
  const y = THREE.MathUtils.clamp(point.y * mask.height - .5, 0, mask.height - 1);
  const x0 = Math.floor(x), y0 = Math.floor(y), dx = x - x0, dy = y - y0;
  const read = (a: number, b: number) => mask.red[Math.min(b, mask.height - 1) * mask.width + Math.min(a, mask.width - 1)]! / 255;
  return THREE.MathUtils.lerp(THREE.MathUtils.lerp(read(x0, y0), read(x0 + 1, y0), dx),
    THREE.MathUtils.lerp(read(x0, y0 + 1), read(x0 + 1, y0 + 1), dx), dy);
}

/** Actual Epic LOD0 cards, owned by this instance. This web material approximates
 * fibres; it is not Unreal's strand renderer. */
export class AvatarHair {
  readonly root = new THREE.Group();
  readonly triangles: number;
  private material: THREE.MeshPhysicalNodeMaterial;
  /** hair-shading-v1 and v2 (a shared uniform switches them); `material` stays as the historical comparison (epic-hair-cards-v1). */
  private fibreMaterial: HairNodeMaterial;
  private shading: HairShadingModel = 'hair-shading-v2';
  private meshes: THREE.Mesh[] = [];
  private movingMeshes: THREE.Mesh[] = [];
  /** hair-scalp-v1 map of this style on its face, measured once when first shown (hair-scalp.ts); released with the style. */
  scalp: THREE.Texture | null = null;
  /** Measurement of `scalp` in progress or done; set by the avatar surface. */
  scalpJob: Promise<void> | null = null;
  /** True once disposed: a late scalp measurement is dropped. */
  released = false;
  constructor(readonly style: CardStyle, scene: THREE.Object3D,
    private attribute: THREE.Texture, private tangent: THREE.Texture, readonly coverageMask: HairCoverage, readonly bytes = 0) {
    this.root.name = `MakeupNeutral_hair_${style}`;
    this.root.add(scene);
    this.root.updateMatrixWorld(true);
    // Fitted offline to MakeupNeutral, in metres. Parent normalizes the avatar.
    for (const tex of [attribute, tangent]) {
      tex.flipY = false; tex.colorSpace = THREE.NoColorSpace;
      tex.anisotropy = 8; tex.needsUpdate = true;
    }
    const attrs = texture(attribute, uv()), fibre = texture(tangent, uv());
    this.material = new THREE.MeshPhysicalNodeMaterial({
      side: THREE.DoubleSide, roughness: .58, metalness: 0, ior: 1.55,
      specularIntensity: .35, alphaTest: HAIR_ALPHA_TEST, alphaToCoverage: true,
    });
    // Compact Epic atlas: R coverage, G depth, B strand seed; tangent A is U.
    const tone = attrs.b.mul(.28).add(.72).mul(mix(.7, 1, fibre.a.smoothstep(0, .32)));
    this.material.colorNode = color('#493025').mul(tone).mul(attrs.g.mul(.22).add(.78));
    this.material.opacityNode = attrs.r;
    // Shadow pass does not inherit opacityNode: cut out its rectangles too.
    this.material.maskShadowNode = attrs.r.greaterThan(.25);
    // glTF flips V; negate the tangent-space bitangent coordinate once.
    this.material.anisotropyNode = vec2(fibre.r.mul(2).sub(1), fibre.g.mul(2).sub(1).negate()).normalize().mul(.72);
    this.fibreMaterial = createHairMaterial(attribute, tangent);
    let triangles = 0;
    scene.traverse(object => {
      const mesh = object as THREE.Mesh;
      if (!mesh.isMesh) return;
      if (!mesh.geometry.getAttribute('uv') || !mesh.geometry.getAttribute('tangent')) throw new Error('Coiffure sans UV ou tangentes.');
      for (const mat of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) mat.dispose();
      mesh.material = this.fibreMaterial; mesh.layers.enable(HAIR_LAYER); this.meshes.push(mesh);
      mesh.castShadow = false; mesh.receiveShadow = true;
      prepareHairMotion(mesh, style); this.movingMeshes.push(mesh);
      triangles += (mesh.geometry.index?.count ?? mesh.geometry.getAttribute('position').count) / 3;
      mesh.raycast = function(raycaster, hits) {
        const candidates: THREE.Intersection[] = [];
        THREE.Mesh.prototype.raycast.call(this, raycaster, candidates);
        for (const hit of candidates) if (hit.uv && hairCoverageAt(coverageMask, hit.uv) > HAIR_ALPHA_TEST) hits.push(hit);
      };
    });
    this.triangles = triangles;
  }
  animate(seconds: number) { animateHairMotion(this.movingMeshes, seconds); }
  /** Places the neutral-fitted cards on a preset face (face-hair-fit-v1), once, after the bend targets. */
  fitToFace(fit: FaceHairFit) { return applyFaceHairFit(this.root, this.meshes, fit); }
  /** Card meshes, at rest positions (after the face fit). */
  get cards(): readonly THREE.Mesh[] { return this.meshes; }
  /** Coverage atlas (Attribute R) for the deep opacity map. */
  get coverage() { return this.attribute; }
  /** Fibre cards shadow through the deep opacity map; the historical cards cast a binary mask into the shadow map. */
  setShading(model: HairShadingModel) {
    if (model === this.shading) return;
    this.shading = model;
    for (const mesh of this.meshes) { mesh.material = isFibreModel(model) ? this.fibreMaterial : this.material; mesh.castShadow = !isFibreModel(model); }
  }
  dispose() {
    this.released = true;
    this.root.removeFromParent();
    this.root.traverse(object => { if (object instanceof THREE.Mesh) object.geometry.dispose(); });
    this.attribute.dispose(); this.tangent.dispose(); this.material.dispose(); this.fibreMaterial.dispose(); this.scalp?.dispose();
  }
}

export interface HairManifestEntry { sourceName: string; geometry: string; attribute: string; tangent: string; triangles: number; files: Record<string, { bytes: number }> }
export interface HairManifest {
  version: number; model: string; atlasLayout: string; textureColorSpace: string; uvConvention: string;
  styles: Partial<Record<CardStyle, HairManifestEntry>>;
  thumbnails?: Partial<Record<HairStyleId, { file: string }>>;
}
export async function loadHairManifest(directory = HAIR_DIRECTORY): Promise<HairManifest> {
  const response = await fetch(directory + 'manifest.json');
  if (!response.ok) throw new Error('Les coiffures MetaHuman sont indisponibles.');
  const manifest = await response.json() as HairManifest;
  if (manifest.version !== 1 || manifest.model !== 'epic-hair-cards-v1' || manifest.atlasLayout !== 'compact' ||
    manifest.textureColorSpace !== 'linear' || manifest.uvConvention !== 'gltf-flipY-false') throw new Error('Convention de coiffure incompatible.');
  return manifest;
}

/** One fitted style: GLB, linear atlases and the CPU coverage mask used by picking. */
export async function loadAvatarHair(style: CardStyle, entry: HairManifestEntry, directory = HAIR_DIRECTORY): Promise<AvatarHair> {
  if (!/^[\w.-]+\.glb$/.test(entry.geometry) ||
    ![entry.attribute, entry.tangent].every(file => /^[\w.-]+\.png$/.test(file))) throw new Error('Asset de coiffure incompatible.');
  const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
  const textures: THREE.Texture[] = [];
  let scene: THREE.Object3D | undefined;
  try {
    scene = (await new GLTFLoader().loadAsync(directory + entry.geometry)).scene;
    const loader = new THREE.TextureLoader();
    for (const file of [entry.attribute, entry.tangent]) textures.push(await loader.loadAsync(directory + file));
    const [attribute, tangent] = textures as [THREE.Texture, THREE.Texture];
    const img = attribute.image as HTMLImageElement;
    const canvas = document.createElement('canvas'); canvas.width = img.width; canvas.height = img.height;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) throw new Error('Lecture du masque de mèches indisponible.');
    context.drawImage(img, 0, 0);
    const pixels = context.getImageData(0, 0, img.width, img.height).data;
    const red = new Uint8Array(img.width * img.height);
    for (let i = 0; i < red.length; i++) red[i] = pixels[i * 4]!;
    const bytes = [entry.geometry, entry.attribute, entry.tangent].reduce((sum, file) => sum + entry.files[file]!.bytes, 0);
    return new AvatarHair(style, scene, attribute, tangent, { width: img.width, height: img.height, red }, bytes);
  } catch (error) {
    textures.forEach(tex => tex.dispose());
    scene?.traverse(object => {
      const mesh = object as THREE.Mesh;
      if (mesh.isMesh) { mesh.geometry.dispose(); for (const mat of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) mat.dispose(); }
    });
    throw error;
  }
}

/**
 * Styles are loaded on demand and kept in a small LRU cache owned by the avatar.
 * A style resolved after dispose() is released immediately.
 */
export class HairLibrary {
  private cache = new Map<CardStyle, AvatarHair>();
  private loading = new Map<CardStyle, Promise<AvatarHair>>();
  private disposed = false;
  constructor(readonly manifest: HairManifest, readonly capacity = HAIR_CACHE_STYLES,
    private loadStyle: (style: CardStyle, entry: HairManifestEntry) => Promise<AvatarHair> = loadAvatarHair,
    /** Preset face the cards are moved onto; null for MakeupNeutral. */
    private fit: FaceHairFit | null = null) {}
  has(style: HairStyleId) { return style === 'none' || !!this.manifest.styles[style]; }
  /** Cached style, marked as most recently used. */
  get(style: CardStyle) {
    const hair = this.cache.get(style);
    if (hair) { this.cache.delete(style); this.cache.set(style, hair); }
    return hair;
  }
  get cached(): CardStyle[] { return [...this.cache.keys()]; }
  get bytes() { return [...this.cache.values()].reduce((sum, hair) => sum + hair.bytes, 0); }
  load(style: CardStyle): Promise<AvatarHair> {
    const cached = this.get(style);
    if (cached) return Promise.resolve(cached);
    const pending = this.loading.get(style);
    if (pending) return pending;
    const entry = this.manifest.styles[style];
    if (!entry) return Promise.reject(new Error('Coiffure absente du manifeste.'));
    const job = this.loadStyle(style, entry).then(hair => {
      this.loading.delete(style);
      if (this.disposed) { hair.dispose(); throw new Error('Avatar libéré pendant le chargement de la coiffure.'); }
      if (this.fit) hair.fitToFace(this.fit);
      this.cache.set(style, hair);
      return hair;
    }, (error: unknown) => { this.loading.delete(style); throw error; });
    this.loading.set(style, job);
    return job;
  }
  /** Releases the least recently used styles beyond the capacity, never `keep`. */
  trim(keep: CardStyle | null) {
    for (const [style, hair] of this.cache) {
      if (this.cache.size <= this.capacity) break;
      if (style !== keep) { this.cache.delete(style); hair.dispose(); }
    }
  }
  dispose() {
    this.disposed = true;
    this.cache.forEach(hair => hair.dispose()); this.cache.clear();
  }
}

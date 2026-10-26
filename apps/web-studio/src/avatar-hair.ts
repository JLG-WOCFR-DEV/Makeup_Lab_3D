import * as THREE from 'three/webgpu';
import { color, mix, texture, uv, vec2 } from 'three/tsl';
import { animateHairMotion, prepareHairMotion } from './hair-motion';
import { HAIR_LAYER, createHairMaterial, type HairNodeMaterial, type HairShadingModel } from './hair-shading';

export const HAIR_STYLES = [
  { id: 'bob', label: 'Carré court' },
  { id: 'waves', label: 'Mi-long souple' },
  { id: 'bun', label: 'Chignon' },
  { id: 'none', label: 'Sans cheveux' },
] as const;
export type HairStyleId = typeof HAIR_STYLES[number]['id'];
type CardStyle = Exclude<HairStyleId, 'none'>;
const PREFERENCE_KEY = 'makeup-lab-hair-v1';
export const HAIR_ALPHA_TEST = .06;
export function isHairStyle(value: unknown): value is HairStyleId {
  return HAIR_STYLES.some(style => style.id === value);
}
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
  /** hair-shading-v1; `material` stays as the historical comparison (epic-hair-cards-v1). */
  private fibreMaterial: HairNodeMaterial;
  private shading: HairShadingModel = 'hair-shading-v1';
  private meshes: THREE.Mesh[] = [];
  private movingMeshes: THREE.Mesh[] = [];
  constructor(readonly style: CardStyle, scene: THREE.Object3D,
    private attribute: THREE.Texture, private tangent: THREE.Texture, coverage: HairCoverage, readonly bytes = 0) {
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
        for (const hit of candidates) if (hit.uv && hairCoverageAt(coverage, hit.uv) > HAIR_ALPHA_TEST) hits.push(hit);
      };
    });
    this.triangles = triangles;
  }
  animate(seconds: number) { animateHairMotion(this.movingMeshes, seconds); }
  /** Coverage atlas (Attribute R) for the deep opacity map. */
  get coverage() { return this.attribute; }
  /** Fibre cards shadow through the deep opacity map; the historical cards cast a binary mask into the shadow map. */
  setShading(model: HairShadingModel) {
    if (model === this.shading) return;
    this.shading = model;
    for (const mesh of this.meshes) { mesh.material = model === 'hair-shading-v1' ? this.fibreMaterial : this.material; mesh.castShadow = model !== 'hair-shading-v1'; }
  }
  dispose() {
    this.root.removeFromParent();
    this.root.traverse(object => { if (object instanceof THREE.Mesh) object.geometry.dispose(); });
    this.attribute.dispose(); this.tangent.dispose(); this.material.dispose(); this.fibreMaterial.dispose();
  }
}

export type HairLibrary = Map<CardStyle, AvatarHair>;
export async function loadHairLibrary(): Promise<HairLibrary> {
  const directory = '/assets/avatars/makeup-neutral/hair/';
  const response = await fetch(directory + 'manifest.json');
  if (!response.ok) throw new Error('Les coiffures MetaHuman sont indisponibles.');
  const manifest = await response.json() as { version: number; model: string; atlasLayout: string; textureColorSpace: string;
    uvConvention: string; styles: Record<CardStyle, { geometry: string; attribute: string; tangent: string; files: Record<string, { bytes: number }> }> };
  if (manifest.version !== 1 || manifest.model !== 'epic-hair-cards-v1' || manifest.atlasLayout !== 'compact' ||
    manifest.textureColorSpace !== 'linear' || manifest.uvConvention !== 'gltf-flipY-false') throw new Error('Convention de coiffure incompatible.');
  const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
  const library: HairLibrary = new Map();
  // Sequential styles bound decoding memory; switches reuse the loaded resources.
  try {
    for (const style of ['bob', 'waves', 'bun'] as const) {
      const entry = manifest.styles[style];
      if (!entry || !/^[\w.-]+\.glb$/.test(entry.geometry) ||
        ![entry.attribute, entry.tangent].every(file => /^[\w.-]+\.png$/.test(file))) throw new Error('Asset de coiffure incompatible.');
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
        library.set(style, new AvatarHair(style, scene, attribute, tangent, { width: img.width, height: img.height, red }, bytes));
      } catch (error) {
        textures.forEach(tex => tex.dispose());
        scene?.traverse(object => {
          const mesh = object as THREE.Mesh;
          if (mesh.isMesh) { mesh.geometry.dispose(); for (const mat of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) mat.dispose(); }
        });
        throw error;
      }
    }
    return library;
  } catch (error) { library.forEach(hair => hair.dispose()); throw error; }
}

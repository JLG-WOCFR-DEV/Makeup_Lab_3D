import * as THREE from 'three/webgpu';
import { float, mix, texture, uniform, uv, vec2, vec3 } from 'three/tsl';
import { type CanonicalFace } from '../../../packages/face-canonical/src/model';
import type { CanonicalUV } from '../../../packages/domain/src';
import { HairLibrary, loadHairManifest, type AvatarHair, type HairStyleId } from './avatar-hair';
import { FaceShape } from './face-shape';
import { neutralFaceProfile, parseFaceProfile, type FaceProfile } from '../../../packages/domain/src/face-profile';
import { SkinNodeMaterial, applySkinShading, type MakeupSkinInfluence } from './skin-shading';
import { SkinTypeControls, type SkinType } from './skin-type';
import { LashRig, lashTint, loadEyelashes, shadeEyelashes } from './eyelashes';
import type { LashSettings } from './lash-styling';
import { loadBrows, type AvatarBrows, type BrowStyleId } from './brows';
import { THICKNESS_ATTRIBUTE, loadSkinThickness, slabTransmittance, thicknessTransmission } from './skin-thickness';
import { EyeColorControls, applyEyeShading, eyeFrame, type EyeColorId } from './eye-shading';
import { EYE_SURROUND_SURFACES, applyEyeSurround, type EyeSurroundSurface } from './eye-surround';
import type { HairShadingModel } from './hair-shading';
import { faceDirectory, type MetaHumanFaceId } from './metahuman-faces';
import { parseFaceHairFit } from './face-hair-fit';

export type AvatarId = 'canonical' | 'metahuman';

/** One canonical atlas addresses both surfaces; native skin UV0 never changes. */
export class AvatarSurface {
  readonly coordinates: THREE.Node<'vec2'>;
  private baseTriangles: number;
  private hair: AvatarHair | null = null;
  private wantedHair: HairStyleId = 'none';
  private hairJob: Promise<void> | null = null;
  private disposed = false;
  private hairShading: HairShadingModel = 'hair-shading-v1';
  /** MetaHuman face shown by this surface; MakeupNeutral for the canonical one too. */
  metahumanFace: MetaHumanFaceId = 'makeup-neutral';
  /** Last failed style load, cleared by the next request. */
  hairError: string | null = null;
  /** Called when an asynchronous hair load ends, shown or failed. */
  onHairChange: (() => void) | null = null;
  private shape: FaceShape | null = null;
  private profile = neutralFaceProfile();
  get faceProfile() { return structuredClone(this.profile); }
  get shapeBytes() { return this.shape?.bytes ?? 0; }
  get triangles() { return this.baseTriangles + this.hairTriangles + (this.lashes?.triangles ?? 0); }
  get hairTriangles() { return this.hair?.triangles ?? 0; }
  /** Style on screen: the previous one stays visible while the requested one loads. */
  get hairStyle(): HairStyleId { return this.hair?.style ?? 'none'; }
  get hairLoading() { return this.hairJob !== null; }
  get bytes() { return this.baseBytes + (this.hairLibrary?.bytes ?? 0) + (this.brows?.cards.bytes ?? 0); }
  private baseBytes: number;
  private details = uniform(1);
  private normalScale = uniform(new THREE.Vector2(1, -1));
  private skinShading = uniform(1);
  private skinTransmission = uniform(1);
  private eyeShading = uniform(1);
  /** eye-shading-v1 on the MetaHuman eyes (refractive cornea, limbus, tear film). */
  readonly eyeShadingAvailable: boolean;
  /** eye-surround-v1: Epic's occlusion shell and tear line, loaded beside the head. */
  readonly eyeSurroundAvailable: boolean = false;
  /** epic-eyelash-cards-v1 restyled by lash-styling-v1, with false lashes; its own copy of the face shape. */
  private lashes: LashRig | null = null;
  /** eye-color-v1 uniforms of both eyes. */
  private eyeColor = new EyeColorControls();
  /** Eyeballs: every copy of the face shape centres the eye fields on them. */
  private globes: THREE.Mesh[] = [];
  /** Landmarks of the neutral skin, read once: later copies of the shape must not see a deformed skin. */
  private anchors = new Map<number, THREE.Vector3>();
  /** epic-brow-cards-v1: the shown style, its own face-shape copy, and the latest request. */
  private brows: { cards: AvatarBrows; shape: FaceShape } | null = null;
  private wantedBrows: BrowStyleId = 'none';
  private browJob: Promise<void> | null = null;
  browError: string | null = null;
  /** SHA-256 of the head GLB, for the files fitted to it (eyebrows). */
  geometrySha256 = '';
  readonly skinDetailsAvailable: boolean;
  /** skin-shading-v1 needs the Epic normal and SRMF textures (fuzz in alpha). */
  readonly skinShadingAvailable: boolean;
  /** skin-type-v1 factors over the native skin; null when skin-shading-v1 is unavailable. */
  private skinType: SkinTypeControls | null = null;
  constructor(readonly id: AvatarId, readonly root: THREE.Object3D, readonly paintMesh: THREE.Mesh,
    private face: CanonicalFace, bytes = 0, private textures: THREE.Texture[] = [], private hairLibrary: HairLibrary | null = null) {
    this.coordinates = id === 'canonical' ? uv() : vec2(uv(1).x, uv(1).y.oneMinus());
    this.baseBytes = bytes;
    const skinMaterial = paintMesh.material as THREE.MeshPhysicalNodeMaterial;
    this.skinDetailsAvailable = id === 'metahuman' && !!skinMaterial.normalMap && !!skinMaterial.roughnessMap;
    this.skinShadingAvailable = this.skinDetailsAvailable && skinMaterial instanceof SkinNodeMaterial;
    if (this.skinShadingAvailable) this.skinType = new SkinTypeControls(face, this.coordinates);
    if (this.skinDetailsAvailable) {
      // Unreal Specular: F0=0.08*S. IOR 1.5 in Three gives F0=0.04.
      // Scaling F0 color retains specularIntensity=1 and the correct grazing limit.
      skinMaterial.ior = 1.5; skinMaterial.specularIntensity = 1;
      const specular = mix(float(1), texture(skinMaterial.roughnessMap!, uv()).r.mul(2), this.details);
      skinMaterial.specularColorNode = vec3(this.skinType ? specular.mul(this.skinType.factor('specular')) : specular);
      this.setSkinDetails(true);
    }
    let eyes = 0;
    const surround: [THREE.Mesh, EyeSurroundSurface][] = [];
    if (id === 'metahuman') root.traverse(object => {
      const mesh = object as THREE.Mesh, kind = mesh.isMesh ? (mesh.material as THREE.Material).userData.makeupSurface : null;
      if (EYE_SURROUND_SURFACES.includes(kind)) surround.push([mesh, kind]);
    });
    // eye-surround-v1 replaces the static upper-lid shade of eye-shading-v1 with the occlusion shell.
    this.eyeSurroundAvailable = surround.length === EYE_SURROUND_SURFACES.length;
    for (const [mesh, kind] of surround) applyEyeSurround(mesh, kind, this.eyeShading, root);
    if (id === 'metahuman') root.traverse(object => {
      const mesh = object as THREE.Mesh;
      if (mesh.isMesh && (mesh.material as THREE.Material).userData.makeupSurface === 'eyes') this.globes.push(mesh);
    });
    let natural: THREE.Mesh | null = null;
    if (id === 'metahuman') root.traverse(object => {
      const mesh = object as THREE.Mesh;
      if (mesh.isMesh && (mesh.material as THREE.Material).userData.makeupSurface === 'eyelashes') natural = mesh;
    });
    const lashMap = natural ? ((natural as THREE.Mesh).material as THREE.MeshPhysicalNodeMaterial).map : null;
    if (natural && lashMap) {
      const tint = lashTint();
      shadeEyelashes(natural, lashMap, tint);
      this.lashes = new LashRig(natural, lashMap, tint, root, meshes => new FaceShape(root, meshes, this.shapeAnchor, this.globes));
    }
    for (const mesh of this.globes) {
      if (!(mesh.material as THREE.MeshPhysicalNodeMaterial).map) continue;
      applyEyeShading(mesh.material as THREE.MeshPhysicalNodeMaterial, eyeFrame(mesh), this.eyeShading, !this.eyeSurroundAvailable, this.eyeColor); eyes++;
    }
    this.eyeShadingAvailable = eyes > 0;
    this.setMakeupInfluence(null);
    let triangles = 0;
    root.traverse(object => {
      const mesh = object as THREE.Mesh;
      if (mesh.isMesh && !this.lashes?.meshes.includes(mesh)) triangles += (mesh.geometry.index?.count ?? mesh.geometry.getAttribute('position').count) / 3;
    });
    this.baseTriangles = triangles;
  }
  /**
   * A cached style is shown at once; otherwise it loads in the background and replaces
   * the visible one when ready. Only the latest request is loaded after a pending one.
   * The promise settles when no load is pending; failures are reported in hairError.
   */
  setHair(style: HairStyleId): Promise<void> {
    if (this.id !== 'metahuman' || !this.hairLibrary || this.disposed) return Promise.resolve();
    this.wantedHair = style; this.hairError = null;
    const cached = style === 'none' ? null : this.hairLibrary.get(style);
    if (cached !== undefined) this.showHair(cached);
    else this.hairJob ??= this.loadWantedHair();
    return this.hairJob ?? Promise.resolve();
  }
  private async loadWantedHair() {
    try {
      for (let style = this.wantedHair; style !== 'none' && !this.disposed; style = this.wantedHair) {
        try {
          const hair = await this.hairLibrary!.load(style);
          if (this.disposed) return;
          if (this.wantedHair === style) { this.showHair(hair); return; }
        } catch (error) {
          if (this.disposed) return;
          if (this.wantedHair === style) { this.hairError = error instanceof Error ? error.message : String(error); return; }
        }
      }
    } finally {
      this.hairJob = null;
      if (!this.disposed) this.onHairChange?.();
    }
  }
  private showHair(hair: AvatarHair | null) {
    if (this.hair !== hair) {
      this.hair?.root.removeFromParent(); this.hair = hair; hair?.setShading(this.hairShading);
      if (hair) { this.root.add(hair.root); this.root.updateMatrixWorld(true); }
    }
    this.hairLibrary!.trim(hair?.style ?? null);
  }
  setFaceProfile(source: FaceProfile) {
    const profile = parseFaceProfile(source);
    if (JSON.stringify(profile) === JSON.stringify(this.profile)) return;
    if (!this.shape) {
      const meshes: THREE.Mesh[] = [];
      this.root.updateMatrixWorld(true);
      this.root.traverse(object => {
        const mesh = object as THREE.Mesh;
        if (!mesh.isMesh || mesh !== this.paintMesh && !['eyes', 'teeth', ...EYE_SURROUND_SURFACES].includes((mesh.material as THREE.Material).userData.makeupSurface)) return;
        meshes.push(mesh);
      });
      this.shape = new FaceShape(this.root, meshes, this.shapeAnchor, this.globes);
    }
    this.shape.apply(profile); this.brows?.shape.apply(profile); this.lashes?.applyProfile(profile); this.profile = profile;
  }
  /** Canonical landmark in root space, for local-face-shape-v2, read on the neutral skin and kept. */
  private shapeAnchor = (id: number) => {
    let anchor = this.anchors.get(id);
    if (!anchor) { anchor = this.neutralAnchor(id); this.anchors.set(id, anchor); }
    return anchor.clone();
  };
  private neutralAnchor(id: number) {
    if (this.shape && Object.values(this.profile.parameters).some(value => value !== 0)) throw new Error('Repère lu sur un visage déformé.');
    const uv = { u: this.face.uv[id * 2]!, v: this.face.uv[id * 2 + 1]! };
    const world = this.worldPoint(uv);
    if (world) return this.root.worldToLocal(world);
    // The canonical contour can lie just beyond the fitted high-resolution
    // UV boundary. Its nearest mapped vertex supplies only a shape anchor.
    const coords = this.paintMesh.geometry.getAttribute(this.id === 'canonical' ? 'uv' : 'uv1');
    const positions = this.paintMesh.geometry.getAttribute('position');
    let nearest = -1, distance = Infinity;
    for (let i = 0; i < coords.count; i++) {
      const u = coords.getX(i), v = this.id === 'canonical' ? coords.getY(i) : 1 - coords.getY(i);
      if (u < 0 || u > 1 || v < 0 || v > 1) continue;
      const d = (u - uv.u) ** 2 + (v - uv.v) ** 2;
      if (d < distance) { nearest = i; distance = d; }
    }
    if (nearest < 0 || distance > .01) throw new Error('Repère du visage indisponible.');
    return this.root.worldToLocal(new THREE.Vector3().fromBufferAttribute(positions, nearest).applyMatrix4(this.paintMesh.matrixWorld));
  }
  /**
   * Shows an eyebrow style fitted to this face (the latest request wins). A failure leaves the avatar
   * usable, without brows; the error is reported in browError.
   */
  setBrows(style: BrowStyleId): Promise<void> {
    if (this.id !== 'metahuman' || this.disposed) return Promise.resolve();
    this.wantedBrows = style;
    if (style === (this.brows?.cards.style ?? 'none')) return this.browJob ?? Promise.resolve();
    this.browJob ??= this.loadWantedBrows();
    return this.browJob;
  }
  private async loadWantedBrows() {
    try {
      while (this.wantedBrows !== (this.brows?.cards.style ?? 'none') && !this.disposed) {
        const style = this.wantedBrows;
        let cards: AvatarBrows | null = null;
        this.browError = null;
        if (style !== 'none') {
          try { cards = await loadBrows(faceDirectory(this.metahumanFace), this.geometrySha256, style); }
          catch (error) { this.browError = error instanceof Error ? error.message : String(error); this.wantedBrows = this.brows?.cards.style ?? 'none'; break; }
        }
        if (this.disposed) { cards?.dispose(); break; }
        this.brows?.cards.dispose(); this.brows = null;
        if (cards) {
          this.root.add(cards.root); this.root.updateMatrixWorld(true);
          const shape = new FaceShape(this.root, cards.meshes, this.shapeAnchor, this.globes);
          shape.apply(this.profile);
          this.brows = { cards, shape };
        }
      }
    } finally { this.browJob = null; }
  }
  get browStyle(): BrowStyleId { return this.brows?.cards.style ?? 'none'; }
  get browTriangles() { return this.brows?.cards.triangles ?? 0; }
  setSkinDetails(enabled: boolean) {
    if (!this.skinDetailsAvailable) return;
    const material = this.paintMesh.material as THREE.MeshPhysicalNodeMaterial;
    material.normalScale.set(enabled ? 1 : 0, enabled ? -1 : 0); this.normalScale.value.copy(material.normalScale); this.details.value = enabled ? 1 : 0;
  }
  setSkinShading(enabled: boolean) { this.skinShading.value = enabled && this.skinShadingAvailable ? 1 : 0; }
  get skinShadingEnabled() { return this.skinShading.value === 1; }
  /** skin-type-v1: changes uniforms only. */
  setSkinType(type: SkinType) { this.skinType?.set(type); }
  get skinTypeAvailable() { return this.skinType !== null; }
  setEyeShading(enabled: boolean) { this.eyeShading.value = enabled && this.eyeShadingAvailable ? 1 : 0; }
  get eyelashesAvailable() { return this.lashes !== null; }
  setEyelashes(visible: boolean) { this.lashes?.setVisible(visible); }
  get eyelashesShown() { return this.lashes?.shown ?? false; }
  /** lash-styling-v1: rebuilds the lash geometry only when length, curl, density or false lashes change. */
  setLashStyle(settings: LashSettings) { this.lashes?.set(settings); }
  get lashStyle() { return this.lashes?.style ?? null; }
  /** eye-color-v1: uniforms only. */
  setEyeColor(id: EyeColorId) { this.eyeColor.set(id); }
  /** Makeup fields seen by the skin; rebuilds the skin nodes (call before the material recompiles). */
  setMakeupInfluence(makeup: MakeupSkinInfluence | null) {
    if (!this.skinShadingAvailable) return;
    const material = this.paintMesh.material as SkinNodeMaterial;
    applySkinShading(material, material.normalMap!, material.roughnessMap!, this.normalScale, this.details, this.skinShading, makeup, this.skinType,
      this.skinThicknessAvailable ? thicknessTransmission() : null, this.skinThicknessAvailable ? slabTransmittance().mul(this.skinTransmission) : null);
  }
  /** skin-transmission-v1 over the thickness data: uniform only, off gives skin-thickness-v1 alone. */
  setSkinTransmission(enabled: boolean) { this.skinTransmission.value = enabled ? 1 : 0; }
  get skinTransmissionEnabled() { return this.skinThicknessAvailable && this.skinTransmission.value === 1; }
  /** skin-thickness-v1 data of this face: back light crosses ears and alae, not eyelids or lips. */
  get skinThicknessAvailable() { return !!this.paintMesh.geometry.getAttribute(THICKNESS_ATTRIBUTE); }
  animateHair(seconds: number) { this.hair?.animate(seconds); }
  /** Visible hair, for the deep opacity map. */
  get visibleHair() { return this.hair; }
  /** Applied to the visible hair now and to each newly shown style. */
  setHairShading(model: HairShadingModel) { this.hairShading = model; this.hair?.setShading(model); }
  get nativeColor() {
    const material = this.paintMesh.material as THREE.MeshPhysicalNodeMaterial;
    return material.map ? texture(material.map, uv()).rgb : vec3(.32);
  }
  get nativeRoughness() {
    const material = this.paintMesh.material as THREE.MeshPhysicalNodeMaterial;
    if (!material.roughnessMap) return float(.65);
    const native = texture(material.roughnessMap, uv()).g;
    return this.skinType ? native.mul(this.skinType.factor('roughness')) : native;
  }
  canonicalUV(hit: THREE.Intersection): CanonicalUV | null {
    if (hit.object !== this.paintMesh) return null;
    const point = this.id === 'canonical' ? hit.uv : hit.uv1;
    if (!point) return null;
    const mapped = { u: point.x, v: this.id === 'canonical' ? point.y : 1 - point.y };
    return [mapped.u, mapped.v].every(n => Number.isFinite(n) && n >= 0 && n <= 1) ? mapped : null;
  }
  worldPoint(point: CanonicalUV): THREE.Vector3 | null {
    const geometry = this.paintMesh.geometry, coords = geometry.getAttribute(this.id === 'canonical' ? 'uv' : 'uv1'), positions = geometry.getAttribute('position');
    const index = geometry.index;
    if (!coords || !index) return null;
    // Used for framing/diagnostics, never once per pointer or frame.
    for (let i = 0; i < index.count; i += 3) {
      const ids = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
      const points = ids.map(id => ({ u: coords.getX(id), v: this.id === 'canonical' ? coords.getY(id) : 1 - coords.getY(id) }));
      if (points.some(p => p.u < 0 || p.u > 1 || p.v < 0 || p.v > 1)) continue;
      const [a, b, c] = points as [CanonicalUV, CanonicalUV, CanonicalUV];
      const den = (b.v - c.v) * (a.u - c.u) + (c.u - b.u) * (a.v - c.v);
      if (Math.abs(den) < 1e-12) continue;
      const w0 = ((b.v - c.v) * (point.u - c.u) + (c.u - b.u) * (point.v - c.v)) / den;
      const w1 = ((c.v - a.v) * (point.u - c.u) + (a.u - c.u) * (point.v - c.v)) / den;
      const weights = [w0, w1, 1 - w0 - w1];
      if (Math.min(...weights) < -1e-6) continue;
      const result = new THREE.Vector3();
      ids.forEach((id, corner) => result.addScaledVector(new THREE.Vector3().fromBufferAttribute(positions, id), weights[corner]!));
      return result.applyMatrix4(this.paintMesh.matrixWorld);
    }
    return null;
  }
  dispose() {
    this.disposed = true; this.onHairChange = null;
    this.hairLibrary?.dispose(); this.hair = null;
    this.brows?.cards.dispose(); this.brows = null;
    this.lashes?.dispose(); this.lashes = null;
    for (const tex of this.textures) tex.dispose();
    this.skinType?.dispose();
    this.root.traverse(object => {
      const mesh = object as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.geometry.dispose();
      for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) material.dispose();
    });
  }
}

/** `hairStyle` is preloaded with the MetaHuman avatar (the remembered choice); other styles load on demand. */
export async function loadAvatarSurface(id: AvatarId, face: CanonicalFace, hairStyle: HairStyleId = 'none', metahumanFace: MetaHumanFaceId = 'makeup-neutral',
  browStyle: BrowStyleId = 'none') {
  if (id === 'canonical') {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(face.positions.slice(), 3));
    geometry.setAttribute('uv', new THREE.BufferAttribute(face.uv, 2));
    geometry.setIndex(new THREE.BufferAttribute(face.indices, 1)); geometry.computeVertexNormals();
    const mesh = new THREE.Mesh(geometry, new THREE.MeshPhysicalNodeMaterial({ side: THREE.DoubleSide }));
    return new AvatarSurface(id, mesh, mesh, face);
  }
  const directory = faceDirectory(metahumanFace);
  const response = await fetch(directory + 'manifest.json');
  if (!response.ok) throw new Error(`Avatar MetaHuman indisponible (${response.status}).`);
  const manifest: { schemaVersion: number; geometry: string; sha256: string; bytes: number; canonicalUvSet: number; canonicalV: string; canonicalAtlas: string;
    skinTextures?: boolean; textureBytes?: number; textures?: Record<string, { file: string; colorSpace: string; uvSet: number }>;
    skinDetail?: { model: string; normalScale: number[]; uvSet: number; specularChannel: string; specularF0Scale: number };
    eyeDetails?: { file: string; bytes: number; model: string } } = await response.json();
  if (manifest.schemaVersion !== 1 || !/^[\w.-]+\.glb$/.test(manifest.geometry) || manifest.canonicalUvSet !== 1 ||
      manifest.canonicalV !== 'one-minus-gltf-v' || manifest.canonicalAtlas !== 'mediapipe-canonical-468') throw new Error('Manifest MetaHuman incompatible.');
  if (manifest.skinDetail && (manifest.skinDetail.model !== 'epic-skin-detail-v1' || manifest.skinDetail.uvSet !== 0 ||
      JSON.stringify(manifest.skinDetail.normalScale) !== '[1,-1]' || manifest.skinDetail.specularChannel !== 'r' || manifest.skinDetail.specularF0Scale !== .08)) throw new Error('Convention de peau MetaHuman incompatible.');
  const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
  const { scene } = await new GLTFLoader().loadAsync(directory + manifest.geometry);
  const textures = new Map<string, THREE.Texture>();
  let skin: THREE.Mesh | null = null;
  try {
    if (manifest.skinTextures) {
      const loader = new THREE.TextureLoader();
      const jobs = await Promise.allSettled(['skinColor', 'skinSurface', 'eyeColor', 'teethColor', ...(manifest.skinDetail ? ['skinNormal'] : [])].map(async role => {
        const entry = manifest.textures?.[role];
        const linear = role === 'skinSurface' || role === 'skinNormal';
        if (!entry || !/^[\w.-]+\.png$/.test(entry.file) || entry.uvSet !== 0 || entry.colorSpace !== (linear ? 'linear' : 'srgb')) {
          throw new Error('Texture MetaHuman incompatible.');
        }
        const tex = await loader.loadAsync(directory + entry.file);
        textures.set(role, tex);
        // GLB UV0 uses glTF image coordinates; these external PNGs follow the same convention.
        tex.flipY = false; tex.colorSpace = linear ? THREE.NoColorSpace : THREE.SRGBColorSpace;
        tex.needsUpdate = true;
      }));
      const failure = jobs.find(job => job.status === 'rejected');
      if (failure?.status === 'rejected') throw failure.reason;
    }
    scene.traverse(object => {
      const mesh = object as THREE.Mesh;
      if (!mesh.isMesh) return;
      if (Array.isArray(mesh.material) || 'isSkinnedMesh' in mesh && mesh.isSkinnedMesh) throw new Error('Export statique MetaHuman attendu.');
      const kind = mesh.material.userData.makeupSurface;
      if (!['skin', 'teeth', 'eyes'].includes(kind)) throw new Error('Surface MetaHuman non identifiée.');
      if (kind === 'skin') {
        if (skin || !mesh.geometry.getAttribute('uv1') || !mesh.geometry.getAttribute('uv')) throw new Error('Surface de peau ou UV ambigus.');
        if (manifest.skinDetail && !mesh.geometry.getAttribute('tangent')) throw new Error('La peau détaillée exige les tangentes qualifiées du GLB.');
        skin = mesh;
      }
      mesh.material.dispose();
      const map = textures.get(kind === 'skin' ? 'skinColor' : kind === 'teeth' ? 'teethColor' : 'eyeColor');
      const Material = kind === 'skin' && manifest.skinDetail ? SkinNodeMaterial : THREE.MeshPhysicalNodeMaterial;
      mesh.material = new Material({ map, color: map ? 0xffffff : new THREE.Color().setRGB(.32, .32, .32),
        roughnessMap: kind === 'skin' ? textures.get('skinSurface') : null,
        normalMap: kind === 'skin' ? textures.get('skinNormal') : null,
        roughness: kind === 'skin' ? 1 : kind === 'eyes' ? .15 : .4, metalness: 0 });
      mesh.material.userData.makeupSurface = kind;
    });
    if (!skin) throw new Error('Le GLB ne contient pas la peau attendue.');
    const paintMesh: THREE.Mesh = skin;
    if (manifest.skinDetail) {
      const thickness = await loadSkinThickness(directory, manifest.sha256, paintMesh.geometry.getAttribute('position').count);
      if (thickness) paintMesh.geometry.setAttribute(THICKNESS_ATTRIBUTE, new THREE.BufferAttribute(thickness, 1));
    }
    // eye-surround-v1: Epic's eyeshell and eyeEdge, exported with the head transform beside the skin GLB.
    let eyeDetailBytes = 0;
    if (manifest.eyeDetails) {
      if (manifest.eyeDetails.model !== 'eye-surround-v1' || !/^[\w.-]+\.glb$/.test(manifest.eyeDetails.file)) throw new Error('Détails des yeux incompatibles.');
      const details = (await new GLTFLoader().loadAsync(directory + manifest.eyeDetails.file)).scene;
      const parts: THREE.Mesh[] = [];
      details.traverse(object => { if ((object as THREE.Mesh).isMesh) parts.push(object as THREE.Mesh); });
      const kinds = parts.map(mesh => (mesh.material as THREE.Material).userData.makeupSurface).sort().join();
      if (kinds !== [...EYE_SURROUND_SURFACES].sort().join()) {
        details.traverse(object => { const mesh = object as THREE.Mesh; if (mesh.isMesh) { mesh.geometry.dispose(); (mesh.material as THREE.Material).dispose(); } });
        throw new Error('Détails des yeux incomplets.');
      }
      scene.add(...details.children);
      eyeDetailBytes = manifest.eyeDetails.bytes;
    }
    // epic-eyelash-cards-v1: section 6 of the head with its coverage atlas, beside the skin GLB.
    if (manifest.skinTextures) {
      const lashes = await loadEyelashes(directory, manifest.sha256);
      if (lashes) {
        textures.set('eyelashes', lashes.map);
        scene.add(...lashes.nodes);
        scene.traverse(object => { const mesh = object as THREE.Mesh; if (mesh.isMesh && (mesh.material as THREE.Material).userData.makeupSurface === 'eyelashes') shadeEyelashes(mesh, lashes.map); });
        eyeDetailBytes += lashes.bytes;
      }
    }
    // Normalize the visible face to the existing studio scale, independent of bust size.
    scene.updateMatrixWorld(true);
    const bounds = new THREE.Box3();
    const positions = paintMesh.geometry.getAttribute('position'), coords = paintMesh.geometry.getAttribute('uv1');
    for (let i = 0; i < positions.count; i++) {
      if (coords.getX(i) < 0 || coords.getX(i) > 1 || coords.getY(i) < 0 || coords.getY(i) > 1) continue;
      bounds.expandByPoint(new THREE.Vector3().fromBufferAttribute(positions, i).applyMatrix4(paintMesh.matrixWorld));
    }
    const height = bounds.getSize(new THREE.Vector3()).y;
    if (!Number.isFinite(height) || height < .1 || height > .4) throw new Error('Échelle de tête MetaHuman inattendue.');
    const centre = bounds.getCenter(new THREE.Vector3()), scale = 18 / height;
    scene.scale.setScalar(scale); scene.position.copy(centre).multiplyScalar(-scale).add(new THREE.Vector3(0, -.6, 2));
    scene.updateMatrixWorld(true);
    // Preset faces reuse the cards fitted to MakeupNeutral, moved by their own face-hair-fit-v1.
    let fit = null;
    if (metahumanFace !== 'makeup-neutral') {
      const response = await fetch(directory + 'hair-fit.json');
      if (!response.ok) throw new Error(`Ajustement des coiffures indisponible (${response.status}).`);
      fit = parseFaceHairFit(await response.json(), manifest.sha256);
    }
    const hairLibrary = new HairLibrary(await loadHairManifest(), undefined, undefined, fit);
    const surface = new AvatarSurface(id, scene, paintMesh, face, manifest.bytes + (manifest.textureBytes ?? 0) + eyeDetailBytes, [...textures.values()], hairLibrary);
    surface.metahumanFace = metahumanFace; surface.geometrySha256 = manifest.sha256;
    // Like the hair, a failed eyebrow load leaves the avatar usable (browError).
    await surface.setBrows(browStyle);
    // A failed preload leaves the avatar usable; the error is shown by the hair selector.
    await surface.setHair(hairLibrary.has(hairStyle) ? hairStyle : 'none');
    return surface;
  } catch (error) {
    for (const tex of textures.values()) tex.dispose();
    scene.traverse(object => {
      const mesh = object as THREE.Mesh;
      if (mesh.isMesh) { mesh.geometry.dispose(); for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) material.dispose(); }
    });
    throw error;
  }
}

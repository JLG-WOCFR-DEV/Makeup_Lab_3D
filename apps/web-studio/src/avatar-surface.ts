import * as THREE from 'three/webgpu';
import { float, mix, texture, uniform, uv, vec2, vec3 } from 'three/tsl';
import { type CanonicalFace } from '../../../packages/face-canonical/src/model';
import type { CanonicalUV } from '../../../packages/domain/src';
import { HairLibrary, loadHairManifest, type AvatarHair, type HairStyleId } from './avatar-hair';
import { FaceShape } from './face-shape';
import { neutralFaceProfile, parseFaceProfile, type FaceProfile } from '../../../packages/domain/src/face-profile';
import { SkinNodeMaterial, applySkinShading, type MakeupSkinInfluence } from './skin-shading';
import { applyEyeShading, eyeFrame } from './eye-shading';
import { EYE_SURROUND_SURFACES, applyEyeSurround, type EyeSurroundSurface } from './eye-surround';
import type { HairShadingModel } from './hair-shading';
import { measureScalp, releaseScalp, scalpColor, scalpInputs, scalpOcclusion, scalpRoughness, scalpTexture, setScalp } from './hair-scalp';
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
  private hairShading: HairShadingModel = 'hair-shading-v2';
  /** hair-scalp-v1 of the last measured style: wall time until the map was shown (ms), stages in the worker, failure. */
  lastScalp: { ms: number; stages?: Record<string, number>; error?: string } | null = null;
  /** MetaHuman face shown by this surface; MakeupNeutral for the canonical one too. */
  metahumanFace: MetaHumanFaceId = 'makeup-neutral';
  /** Last failed style load, cleared by the next request. */
  hairError: string | null = null;
  /** Called when an asynchronous hair load ends, shown or failed. */
  onHairChange: (() => void) | null = null;
  /** Called when the visible style's hair-scalp-v1 map is shown (the frame must be redrawn). */
  onScalpChange: (() => void) | null = null;
  private shape: FaceShape | null = null;
  private profile = neutralFaceProfile();
  get faceProfile() { return structuredClone(this.profile); }
  get shapeBytes() { return this.shape?.bytes ?? 0; }
  get triangles() { return this.baseTriangles + this.hairTriangles; }
  get hairTriangles() { return this.hair?.triangles ?? 0; }
  /** Style on screen: the previous one stays visible while the requested one loads. */
  get hairStyle(): HairStyleId { return this.hair?.style ?? 'none'; }
  get hairLoading() { return this.hairJob !== null; }
  get bytes() { return this.baseBytes + (this.hairLibrary?.bytes ?? 0); }
  private baseBytes: number;
  private details = uniform(1);
  private normalScale = uniform(new THREE.Vector2(1, -1));
  private skinShading = uniform(1);
  private eyeShading = uniform(1);
  /** eye-shading-v1 on the MetaHuman eyes (refractive cornea, limbus, tear film). */
  readonly eyeShadingAvailable: boolean;
  /** eye-surround-v1: Epic's occlusion shell and tear line, loaded beside the head. */
  readonly eyeSurroundAvailable: boolean = false;
  readonly skinDetailsAvailable: boolean;
  /** skin-shading-v1 needs the Epic normal and SRMF textures (fuzz in alpha). */
  readonly skinShadingAvailable: boolean;
  constructor(readonly id: AvatarId, readonly root: THREE.Object3D, readonly paintMesh: THREE.Mesh,
    private face: CanonicalFace, bytes = 0, private textures: THREE.Texture[] = [], private hairLibrary: HairLibrary | null = null) {
    this.coordinates = id === 'canonical' ? uv() : vec2(uv(1).x, uv(1).y.oneMinus());
    this.baseBytes = bytes;
    const skinMaterial = paintMesh.material as THREE.MeshPhysicalNodeMaterial;
    this.skinDetailsAvailable = id === 'metahuman' && !!skinMaterial.normalMap && !!skinMaterial.roughnessMap;
    if (this.skinDetailsAvailable) {
      // Unreal Specular: F0=0.08*S. IOR 1.5 in Three gives F0=0.04.
      // Scaling F0 color retains specularIntensity=1 and the correct grazing limit.
      skinMaterial.ior = 1.5; skinMaterial.specularIntensity = 1;
      skinMaterial.specularColorNode = vec3(mix(float(1), texture(skinMaterial.roughnessMap!, uv()).r.mul(2), this.details));
      // hair-scalp-v1: less ambient light under the hair volume (1 without a scalp map).
      skinMaterial.aoNode = scalpOcclusion();
      this.setSkinDetails(true);
    }
    this.skinShadingAvailable = this.skinDetailsAvailable && skinMaterial instanceof SkinNodeMaterial;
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
      if (!mesh.isMesh || (mesh.material as THREE.Material).userData.makeupSurface !== 'eyes' || !(mesh.material as THREE.MeshPhysicalNodeMaterial).map) return;
      applyEyeShading(mesh.material as THREE.MeshPhysicalNodeMaterial, eyeFrame(mesh), this.eyeShading, !this.eyeSurroundAvailable); eyes++;
    });
    this.eyeShadingAvailable = eyes > 0;
    this.setMakeupInfluence(null);
    let triangles = 0;
    root.traverse(object => {
      const mesh = object as THREE.Mesh;
      if (mesh.isMesh) triangles += (mesh.geometry.index?.count ?? mesh.geometry.getAttribute('position').count) / 3;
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
      if (hair && !hair.scalp) hair.scalpJob ??= this.measureScalp(hair);
      this.showScalp();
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
      this.shape = new FaceShape(this.root, meshes, id => {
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
      });
    }
    this.shape.apply(profile); this.profile = profile;
  }
  setSkinDetails(enabled: boolean) {
    if (!this.skinDetailsAvailable) return;
    const material = this.paintMesh.material as THREE.MeshPhysicalNodeMaterial;
    material.normalScale.set(enabled ? 1 : 0, enabled ? -1 : 0); this.normalScale.value.copy(material.normalScale); this.details.value = enabled ? 1 : 0;
  }
  setSkinShading(enabled: boolean) { this.skinShading.value = enabled && this.skinShadingAvailable ? 1 : 0; }
  get skinShadingEnabled() { return this.skinShading.value === 1; }
  setEyeShading(enabled: boolean) { this.eyeShading.value = enabled && this.eyeShadingAvailable ? 1 : 0; }
  /** Makeup fields seen by the skin; rebuilds the skin nodes (call before the material recompiles). */
  setMakeupInfluence(makeup: MakeupSkinInfluence | null) {
    if (!this.skinShadingAvailable) return;
    const material = this.paintMesh.material as SkinNodeMaterial;
    applySkinShading(material, material.normalMap!, material.roughnessMap!, this.normalScale, this.details, this.skinShading, makeup);
  }
  animateHair(seconds: number) { this.hair?.animate(seconds); }
  /** Visible hair, for the deep opacity map. */
  get visibleHair() { return this.hair; }
  /** Applied to the visible hair now and to each newly shown style. */
  /** Measured off the main thread; the style shows at once and its scalp when ready (then onScalpChange). */
  private async measureScalp(hair: AvatarHair) {
    const started = performance.now();
    try {
      const map = await measureScalp(...scalpInputs(this.paintMesh, hair.cards), hair.coverageMask);
      if (this.disposed || hair.released) return;
      hair.scalp = scalpTexture(map); this.lastScalp = { ms: performance.now() - started, stages: map.ms };
      this.showScalp();
    } catch (error) {
      // The style stays usable without its scalp.
      this.lastScalp = { ms: performance.now() - started, error: error instanceof Error ? error.message : String(error) };
    }
    if (!this.disposed) this.onScalpChange?.();
  }
  /** Pending hair-scalp-v1 measurement of the visible style, for harnesses. */
  get scalpPending() { return this.hair?.scalpJob ?? Promise.resolve(); }
  setHairShading(model: HairShadingModel) { this.hairShading = model; this.hair?.setShading(model); this.showScalp(); }
  /** hair-scalp-v1 belongs to hair-shading-v2: the skin under v1 and the historical cards stays unchanged. */
  private showScalp() { if (this.id === 'metahuman') setScalp(this.hair?.scalp ?? null, this.hairShading === 'hair-shading-v2'); }
  get nativeColor() {
    const material = this.paintMesh.material as THREE.MeshPhysicalNodeMaterial;
    return material.map ? scalpColor(texture(material.map, uv()).rgb) : vec3(.32);
  }
  get nativeRoughness() {
    const material = this.paintMesh.material as THREE.MeshPhysicalNodeMaterial;
    return material.roughnessMap ? scalpRoughness(texture(material.roughnessMap, uv()).g) : float(.65);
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
    this.disposed = true; this.onHairChange = null; this.onScalpChange = null;
    if (this.hair?.scalp) releaseScalp(this.hair.scalp);
    this.hairLibrary?.dispose(); this.hair = null;
    for (const tex of this.textures) tex.dispose();
    this.root.traverse(object => {
      const mesh = object as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.geometry.dispose();
      for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) material.dispose();
    });
  }
}

/** `hairStyle` is preloaded with the MetaHuman avatar (the remembered choice); other styles load on demand. */
export async function loadAvatarSurface(id: AvatarId, face: CanonicalFace, hairStyle: HairStyleId = 'none', metahumanFace: MetaHumanFaceId = 'makeup-neutral') {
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
    surface.metahumanFace = metahumanFace;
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

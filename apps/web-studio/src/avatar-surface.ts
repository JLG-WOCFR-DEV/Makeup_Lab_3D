import { dropAhead, losslessBytes, losslessTexture, previewTexture } from './lossless-assets';
import { SkinPreview, type PreviewedMap } from './skin-preview';
import { LID_FOLD, applyLidFold, loadLidFold, type LidFold, type LidFoldModel } from './lid-fold';
import { createTshirt, tshirtCovers, type TshirtFit, type TshirtModel } from './avatar-tshirt';
import { OUTER_SKIN } from '../../../packages/domain/src/outer-skin';
import { prepareAlarMapping, setAlarMapping } from './alar-mapping';
import { prepareNeckSeam, prepareSkinBoundary, setBoundaryAccess, setNeckSeam, setSkinBoundary } from './skin-boundary';
import { FACE_CHANNELS, FACE_MOTION, lidClosures } from './face-motion';
import { HairPicker } from './hair-picking';
import type { AppearanceArrival } from './appearance-arrival';
import { loadFaceMotion, type FaceMotionRig } from './face-motion-rig';
import { GroomSystem } from './groom-system';
import { EyelashController } from './eyelash-controller';
import type { EyelashSettings } from './eyelash-styles';
import type { GroomCoating } from './groom-coating';
import { loadNeckMapping } from './neck-mapping';
import { loadPaintUVRepair, paintUVRepairOf, setPaintUVRepair } from './paint-uv-repair';
import { loadEyelashes } from './eyelashes';
import { surfacePaintUV, surfacePaintPoint } from './surface-picking';
import * as THREE from 'three/webgpu';
import { HairSkullSurface } from './hair-skull-fit';
import { HEAD_CENTRE } from './hair-motion';
import type { HairCameraImpulse, HairHeadMotion } from './hair-physics';
import { attribute, select, float, mix, texture, uniform, uv, varying, vec2, vec3 } from 'three/tsl';
import { type CanonicalFace } from '../../../packages/face-canonical/src/model';
import type { CanonicalUV, MakeupLook } from '../../../packages/domain/src';
import {
  HairLibrary,
  isDrawnHair,
  loadAvatarHair,
  loadHairManifest,
  type AvatarHair,
  type HairRender,
  type HairStyleId,
} from './avatar-hair';
import type { AvatarKtx2 } from './avatar-ktx2';
import { BrowController } from './brow-controller';
import { loadBrows, type BrowStyleId } from './brows';
import { BrowMapping } from './brow-mapping';
import type { BrowGelSource } from './brow-material';
import { FaceShape } from './face-shape';
import {
  faceParameter,
  neutralFaceProfile,
  parseFaceProfile,
  type FaceProfile,
} from '../../../packages/domain/src/face-profile';
import {
  SkinNodeMaterial,
  applySkinShading,
  type LashShadowModel,
  type PowderGrainModel,
  type LipMicrofoldModel,
  type MakeupSkinInfluence,
  type SkinSebumModel,
  type SkinSubsurfaceModel,
  type SkinThrough,
} from './skin-shading';
import type { ToothEnamel } from './tooth-enamel';
import { EyeNodeMaterial, applyEyeShading, eyeFrame, eyeMeshSide, type EyeWarp } from './eye-shading';
import {
  EYE_SURROUND_SURFACES,
  applyEyeSurround,
  disposeTearLine,
  setTearModel,
  type EyeSurroundSurface,
  type TearModel,
} from './eye-surround';
import { hasHairAppearance, hasVolumetricHair, type HairShadingModel } from './hair-shading';
import { measureHairVolume, measureStrandVolume } from './hair-volume-measure';
import {
  measureScalp,
  measureStrandScalp,
  releaseScalp,
  scalpColor,
  scalpInputs,
  scalpOcclusion,
  scalpRoughness,
  scalpTexture,
  setScalp,
} from './hair-scalp';
import { faceDirectory, type MetaHumanFaceId } from './metahuman-faces';
import { parseFaceHairFit } from './face-hair-fit';
import { FreckleSurface } from './freckle-surface';
import type { FreckleSettings } from './freckles';
import type { VitiligoSettings } from './vitiligo';
import { AvatarJewelry } from './avatar-jewelry';
import type { JewelrySettings } from './jewelry';

export type AvatarId = 'canonical' | 'metahuman';

/** One canonical atlas addresses both surfaces; native skin UV0 never changes. */
export class AvatarSurface {
  readonly coordinates: THREE.Node<'vec2'>;
  readonly paintCoordinates: THREE.Node<'vec2'>;
  private baseTriangles: number;
  private hair: AvatarHair | null = null;
  private wantedHair: HairStyleId = 'none';
  /** Cartes ou vraies mèches ; lu au prochain `setHair()`. */
  hairRender: HairRender = 'cards';
  private hairJob: Promise<void> | null = null;
  private disposed = false;
  private hairShading: HairShadingModel = 'hair-shading-v12';
  lastScalp: { ms: number; stages?: Record<string, number>; error?: string } | null = null;
  lastHairVolume: { ms: number; error?: string } | null = null;
  onHairMapsChange: (() => void) | null = null;
  /** hair-depth-v1 demandée par les réglages. */
  private hairDepth = false;
  lastHairDepth: { ms: number; error?: string } | null = null;
  /** MetaHuman face shown by this surface; MakeupNeutral for the canonical one too. */
  metahumanFace: MetaHumanFaceId = 'makeup-neutral';
  /** Last failed style load, cleared by the next request. */
  hairError: string | null = null;
  /** skin-preview-v1 : textures réduites en attente de leur version définitive. */
  skinPreview: SkinPreview | null = null;
  /** Called when an asynchronous hair load ends, shown or failed. */
  /** `staged` : la coupe était déjà compilée, elle paraît sans préparation. */
  onHairChange: ((staged?: boolean) => void) | null = null;
  onBeforeHairChange: (() => void) | null = null;
  private arrival: AppearanceArrival | null = null;
  private shape: FaceShape | null = null;
  private hairRest = new WeakMap<AvatarHair, { matrix: THREE.Matrix4; auto: boolean }>();
  private lashes: EyelashController;
  private groomLook: MakeupLook | null = null;
  private groomBefore = false;
  private brows: BrowController;
  /** avatar-tshirt-v1, créé à la première demande ; sa morphologie reprend les repères de la peau. */
  private tshirt: { mesh: THREE.Mesh; shape: FaceShape | null } | null = null;
  private browMapping: BrowMapping | null = null;
  /** Hash of the neutral head used to fit the eyebrow cards. */
  geometrySha256 = '';
  private anchors = new Map<number, THREE.Vector3>();
  private lidMask: THREE.Node<'float'> | null = null;
  /** Fermeture par œil (gauche, droite) et gain appliqué au masque : `lidLift` d'origine, ou 1 + `lidUV.w` (lid-fold-v1). */
  private lidClosure = { left: uniform(0), right: uniform(0) };
  private lidRelief = uniform(0);
  private lidGain = uniform(FACE_MOTION.lidLift.gain as number);
  private lidFold: { wanted: boolean; shown: boolean; data: Promise<LidFold | null> | null } = {
    wanted: false,
    shown: false,
    data: null,
  };
  /** Dossier et empreintes des cartes de peau du visage chargé, pour les données mesurées sur eux. */
  skinSource: { directory: string; colorSha256: string; normalSha256: string } | null = null;
  /** skin-wrinkles-v1 : nœuds uniques de couleur/normale, commutables sans texture ajoutée ni recompilation. */
  private skinColorNode: THREE.TextureNode | null = null;
  private skinNormalNode: THREE.TextureNode | null = null;
  private faceWeights = new Float32Array(FACE_CHANNELS.length);
  private zones: { outer: THREE.Vector3[]; inner: THREE.Vector3[]; corners: THREE.Vector3[] } | null = null;
  private profile: FaceProfile = neutralFaceProfile();
  private skull: HairSkullSurface | null = null;
  readonly jewelry: AvatarJewelry | null;
  get faceProfile() {
    return structuredClone(this.profile);
  }
  get shapeBytes() {
    return (this.shape?.bytes ?? 0) + this.brows.shapeBytes + this.lashes.shapeBytes + (this.tshirt?.shape?.bytes ?? 0);
  }
  get triangles() {
    return (
      this.baseTriangles +
      this.lashes.triangles -
      this.lashes.initialTriangles +
      this.hairTriangles +
      (this.tshirt?.mesh.visible ? this.tshirt.mesh.geometry.index!.count / 3 : 0) +
      this.brows.triangles +
      (this.jewelry?.triangles ?? 0)
    );
  }
  get hairTriangles() {
    return this.hair?.triangles ?? 0;
  }
  /** Style on screen: the previous one stays visible while the requested one loads. */
  get hairStyle(): HairStyleId {
    return this.hair?.style ?? 'none';
  }
  get skinLoading() {
    return this.skinPreview?.loading ?? false;
  }
  get hairLoading() {
    return this.hairJob !== null;
  }
  get bytes() {
    return this.baseBytes + (this.hairLibrary?.bytes ?? 0) + this.brows.bytes + (this.jewelry?.bytes ?? 0);
  }
  private baseBytes: number;
  private details = uniform(1);
  private boundaryEnabled = uniform(0);
  private outerSkinEnabled = uniform(0);
  private neckFragment: THREE.Node<'bool'> | null = null;
  private outerSkinFragment: THREE.Node<'bool'> | null = null;
  private normalScale = uniform(new THREE.Vector2(1, -1));
  private skinShading = uniform(1);
  private eyeShading = uniform(1);
  private freckles: FreckleSurface;
  /** eye-shading-v2 on the MetaHuman eyes (refractive cornea, single wet reflection). */
  readonly eyeShadingAvailable: boolean;
  /** eye-surround-v1: Epic's occlusion shell and tear line, loaded beside the head. */
  readonly eyeSurroundAvailable: boolean = false;
  readonly skinDetailsAvailable: boolean;
  /** skin-shading-v1 needs the Epic normal and SRMF textures (fuzz in alpha). */
  readonly skinShadingAvailable: boolean;
  constructor(
    readonly id: AvatarId,
    readonly root: THREE.Object3D,
    readonly paintMesh: THREE.Mesh,
    private face: CanonicalFace,
    bytes = 0,
    private textures: THREE.Texture[] = [],
    private hairLibrary: HairLibrary | null = null,
    readonly faceRig: FaceMotionRig | null = null,
  ) {
    this.brows = new BrowController(
      root,
      async style => {
        const mapping = this.prepareBrowMapping();
        const cards = await loadBrows(faceDirectory(this.metahumanFace), this.geometrySha256, style);
        try {
          mapping.bind(cards.meshes);
          cards.prepareFibres();
          return cards;
        } catch (error) {
          cards.dispose();
          throw error;
        }
      },
      meshes => {
        this.prepareShape();
        return this.shape!.forMeshes(meshes);
      },
      (meshes, fibers) => new GroomSystem(root, meshes, face, fibers),
    );
    this.lashes = new EyelashController(root, face, meshes => {
      this.prepareShape();
      return this.shape!.forMeshes(meshes);
    });
    if (faceRig) {
      this.lashes.onGeometry = mesh => faceRig.bindEyelashes(mesh);
      this.lashes.surfaces.forEach(mesh => faceRig.bindEyelashes(mesh));
      this.brows.onCards = meshes => faceRig.bindFollowers(meshes);
      this.brows.onRelease = meshes => faceRig.release(meshes);
    }
    if (id === 'metahuman') {
      prepareAlarMapping(paintMesh.geometry);
      prepareSkinBoundary(paintMesh.geometry);
      prepareNeckSeam(paintMesh.geometry);
    }
    const skinPicker = new HairPicker(paintMesh.geometry, 1.5);
    paintMesh.raycast = (ray, hits) => skinPicker.raycast(paintMesh, ray, hits);
    this.coordinates = id === 'canonical' ? uv() : vec2(uv(1).x, uv(1).y.oneMinus());
    // face-motion-v1 prolonge l'UV de maquillage sur les plis de paupière, cachés tant que l'œil est ouvert.
    const lidUV = paintMesh.geometry.hasAttribute('lidUV') ? attribute('lidUV', 'vec4') : null;
    this.lidMask = lidUV?.w ?? null;
    const faceCoordinates = lidUV ? vec2(lidUV.x, lidUV.y.oneMinus()) : this.coordinates;
    const validFace = faceCoordinates.x
      .greaterThanEqual(0)
      .and(faceCoordinates.x.lessThanEqual(1))
      .and(faceCoordinates.y.greaterThanEqual(0))
      .and(faceCoordinates.y.lessThanEqual(1));
    if (id === 'metahuman' && paintMesh.geometry.hasAttribute('neckUV')) {
      const onFace = validFace.and(
        (lidUV
          ? varying(select(lidUV.z.greaterThan(0.99999), float(1), float(0)))
          : attribute('facePaintValid', 'float')
        ).greaterThan(0.99999),
      );
      const onNeck = attribute('neckPaintValid', 'float').greaterThan(0.99999);
      this.neckFragment = onFace.not().and(onNeck);
      // Le fragment réemploie UV0 déjà lu par la peau. Aucun attribut ni varying supplémentaire.
      const native = uv(),
        { sideU, sideMinV, sideMaxV, jawV, lowerV, lowerWidth, u0, v0, size } = OUTER_SKIN;
      const side = native.x
        .lessThan(sideU)
        .or(native.x.greaterThan(1 - sideU))
        .and(native.y.greaterThan(sideMinV))
        .and(native.y.lessThan(sideMaxV));
      const lower = native.y
        .greaterThanEqual(jawV)
        .and(native.y.lessThan(lowerV).or(native.x.sub(0.5).abs().lessThan(lowerWidth)));
      this.outerSkinFragment = onFace
        .not()
        .and(onNeck.not())
        .and(this.outerSkinEnabled.greaterThan(0))
        .and(side.or(lower))
        .and(native.x.greaterThanEqual(0))
        .and(native.x.lessThanEqual(1))
        .and(native.y.lessThanEqual(1));
      const fallback = select(
        this.outerSkinFragment,
        vec2(native.x.mul(size).add(u0), native.y.oneMinus().mul(size).add(v0)),
        vec2(-2),
      );
      this.paintCoordinates = select(onFace, faceCoordinates, select(onNeck, attribute('neckUV', 'vec2'), fallback));
    } else this.paintCoordinates = faceCoordinates;
    this.freckles = new FreckleSurface(face);
    this.baseBytes = bytes;
    const skinMaterial = paintMesh.material as THREE.MeshPhysicalNodeMaterial;
    this.skinColorNode = skinMaterial.map ? texture(skinMaterial.map, uv()) : null;
    this.skinNormalNode = skinMaterial.normalMap ? texture(skinMaterial.normalMap) : null;
    this.skinDetailsAvailable = id === 'metahuman' && !!skinMaterial.normalMap && !!skinMaterial.roughnessMap;
    if (this.skinDetailsAvailable) {
      // Unreal Specular: F0=0.08*S. IOR 1.5 in Three gives F0=0.04.
      // Scaling F0 color retains specularIntensity=1 and the correct grazing limit.
      skinMaterial.ior = 1.5;
      skinMaterial.specularIntensity = 1;
      skinMaterial.specularColorNode = vec3(
        mix(float(1), texture(skinMaterial.roughnessMap!, uv()).r.mul(2), this.details),
      );
      const baseAo = scalpOcclusion();
      skinMaterial.aoNode = baseAo;
      if (skinMaterial instanceof SkinNodeMaterial) skinMaterial.skinBaseAoNode = baseAo;
      this.setSkinDetails(true);
    }
    this.skinShadingAvailable = this.skinDetailsAvailable && skinMaterial instanceof SkinNodeMaterial;
    if (skinMaterial instanceof SkinNodeMaterial) skinMaterial.prepareTranslucency(paintMesh);
    let eyes = 0;
    const surround: [THREE.Mesh, EyeSurroundSurface][] = [];
    if (id === 'metahuman')
      root.traverse(object => {
        const mesh = object as THREE.Mesh,
          kind = mesh.isMesh ? (mesh.material as THREE.Material).userData?.makeupSurface : null;
        if (EYE_SURROUND_SURFACES.includes(kind)) surround.push([mesh, kind]);
      });
    // eye-surround-v1 replaces the static upper-lid shade of eye-shading-v1 with the occlusion shell.
    this.eyeSurroundAvailable = surround.length === EYE_SURROUND_SURFACES.length;
    for (const [mesh, kind] of surround) applyEyeSurround(mesh, kind, this.eyeShading, root);
    if (id === 'metahuman')
      root.traverse(object => {
        const mesh = object as THREE.Mesh;
        if (
          !mesh.isMesh ||
          (mesh.material as THREE.Material).userData?.makeupSurface !== 'eyes' ||
          !(mesh.material as THREE.MeshPhysicalNodeMaterial).map
        )
          return;
        applyEyeShading(
          mesh.material as EyeNodeMaterial,
          eyeFrame(mesh),
          this.eyeShading,
          !this.eyeSurroundAvailable,
          eyeMeshSide(mesh),
        );
        mesh.receiveShadow = true;
        eyes++;
      });
    this.eyeShadingAvailable = eyes > 0;
    this.setMakeupInfluence(null);
    let triangles = 0;
    root.traverse(object => {
      const mesh = object as THREE.Mesh;
      if (mesh.isMesh) triangles += (mesh.geometry.index?.count ?? mesh.geometry.getAttribute('position').count) / 3;
    });
    this.baseTriangles = triangles;
    this.jewelry = id === 'metahuman' ? new AvatarJewelry(root, paintMesh, face) : null;
  }
  /**
   * A cached style is shown at once; otherwise it loads in the background and replaces
   * the visible one when ready. Only the latest request is loaded after a pending one.
   * The promise settles when no load is pending; failures are reported in hairError.
   */
  setHair(style: HairStyleId): Promise<void> {
    if (this.id !== 'metahuman' || !this.hairLibrary || this.disposed) return Promise.resolve();
    this.wantedHair = style;
    this.hairError = null;
    const cached = style === 'none' ? null : this.hairLibrary.get(style);
    if (cached !== undefined && !cached?.needsStrands(this.hairRender)) this.showHair(cached);
    else this.hairJob ??= this.loadWantedHair();
    return this.hairJob ?? Promise.resolve();
  }
  private async loadWantedHair() {
    let staged = false;
    try {
      for (let style = this.wantedHair; style !== 'none' && !this.disposed; style = this.wantedHair) {
        try {
          const { arrival } = this;
          staged = !!arrival;
          const hair = await this.hairLibrary!.load(style, arrival?.pace);
          if (this.wantedHair === style && hair.needsStrands(this.hairRender)) await hair.loadStrands();
          if (arrival && !this.disposed && this.wantedHair === style) await this.stageHair(hair, arrival);
          if (this.disposed) return;
          if (this.wantedHair === style) {
            this.showHair(hair, staged);
            return;
          }
          // Une autre coupe a été choisie pendant la préparation : celle-ci reste en cache, hors de la scène.
          if (hair !== this.hair) hair.root.removeFromParent();
        } catch (error) {
          if (this.disposed) return;
          if (this.wantedHair === style) {
            this.hairError = error instanceof Error ? error.message : String(error);
            return;
          }
        }
      }
    } finally {
      this.hairJob = null;
      if (!this.disposed) this.onHairChange?.(staged && this.hairStyle === this.wantedHair);
    }
  }
  /**
   * Pose une coupe sur le visage sans la montrer, une étape à la fois : crâne, visée, cuir chevelu, volume, shaders.
   * `showHair()` n'a plus qu'à la faire paraître, avec la même image que si tout s'était fait d'un bloc.
   */
  private async stageHair(hair: AvatarHair, arrival: AppearanceArrival) {
    const stale = () => this.disposed || hair.released;
    hair.wearer = this;
    hair.setShading(this.hairShading);
    hair.useStrands(this.hairRender);
    hair.root.visible = false;
    this.root.add(hair.root);
    await arrival.pace();
    if (stale()) return;
    this.prepareShape();
    await arrival.pace();
    if (stale()) return;
    this.updateHairShape(this.profile, hair);
    this.root.updateMatrixWorld(true);
    await arrival.pace();
    if (stale()) return;
    await hair.preparePicking(arrival.pace);
    if (stale()) return;
    this.prepareScalp(hair);
    this.prepareHairVolume(hair);
    await Promise.all([hair.scalpJob, hair.volumeJob, hair.depthJob]);
    if (stale()) return;
    await arrival.compile(hair.root, hair);
    await arrival.pace();
  }
  private showHair(hair: AvatarHair | null, staged = false) {
    if (this.hair !== hair) {
      if (!staged) this.onBeforeHairChange?.();
      this.hair?.resetMotion();
      this.hair?.releaseStrands();
      this.hair?.root.removeFromParent();
      this.hair = hair;
      if (hair) hair.wearer = this;
      hair?.resetMotion();
      hair?.setShading(this.hairShading);
      hair?.useStrands(this.hairRender);
      if (hair) {
        hair.root.visible = true;
        this.root.add(hair.root);
        this.updateHairShape(this.profile);
        this.root.updateMatrixWorld(true);
      }
      this.prepareScalp();
      this.prepareHairVolume();
      this.showScalp();
      this.jewelry?.setHair(hair);
    } else if (hair) {
      const strands = hair.strandsShown;
      if (hair.wantsStrands(this.hairRender) !== strands && !hair.strandsMissing) this.onBeforeHairChange?.();
      if (hair.useStrands(this.hairRender)) {
        this.prepareScalp();
        this.jewelry?.setHair(hair, true);
      }
      if (!hair.wantsStrands(this.hairRender)) hair.releaseStrands();
    }
    this.hairLibrary!.trim(hair?.style ?? null);
  }
  /** Le visage est complet : télécharge déjà la coiffure mémorisée, montée plus tard par `loadAppearance()`. */
  fetchHairAhead(style: HairStyleId) {
    if (this.id === 'metahuman') this.hairLibrary?.fetchAhead(style);
  }
  /**
   * Charge la coiffure mémorisée puis les sourcils, dans cet ordre. Avec `arrival`, le visage est déjà à l'écran et se
   * maquille : les deux se préparent ensemble, sans image figée, et chacun paraît dès qu'il est prêt.
   */
  async loadAppearance(hairStyle: HairStyleId, browStyle: BrowStyleId, arrival: AppearanceArrival | null = null) {
    if (this.id !== 'metahuman') return;
    const hair = this.hairLibrary?.has(hairStyle) ? hairStyle : 'none';
    if (arrival) {
      this.arrival = this.brows.arrival = arrival;
      try {
        await Promise.all([this.setBrows(browStyle), this.setHair(hair)]);
      } finally {
        this.arrival = this.brows.arrival = null;
        dropAhead();
      }
      return;
    }
    // A failed preload leaves the avatar usable; the error is shown by the hair selector.
    await this.setHair(hair);
    if (this.disposed) return;
    await this.setBrows(browStyle);
  }
  async completeLoading(hairStyle: HairStyleId, browStyle: BrowStyleId) {
    await this.loadAppearance(hairStyle, browStyle);
    if (this.disposed || this.id !== 'metahuman') return;
    await this.warmupMorphology();
  }
  async warmupMorphology() {
    this.prepareShape();
    await this.shape!.warmup();
    await this.lashes.warmupShape();
  }
  /** Les champs morphologiques se déduisent du neutre pendant les temps morts du studio. */
  async warmupMorphologyIdle() {
    this.prepareShape();
    const shape = this.shape!;
    shape.captureNeutral();
    const lashes = this.lashes.captureNeutralShape();
    await shape.warmupIdle(() => this.disposed);
    await lashes?.warmupIdle(() => this.disposed || !this.lashes.hasShape(lashes));
  }
  setFaceProfile(source: FaceProfile) {
    const profile = parseFaceProfile(source);
    if (JSON.stringify(profile) === JSON.stringify(this.profile)) return;
    this.prepareShape();
    this.shape!.apply(profile);
    this.faceRig?.fitLids();
    this.updateHairShape(profile);
    this.lashes.setProfile(profile);
    this.brows.setProfile(profile);
    this.shapeTshirt(profile);
    this.jewelry?.update(true);
    this.profile = profile;
    if (this.groomLook) this.setGroom(this.groomLook, this.groomBefore);
  }
  private updateHairShape(profile: FaceProfile, hair = this.hair) {
    if (!hair) return;
    const active = ['headWidth', 'headHeight', 'headDepth'].some(
      id => faceParameter(profile, id as 'headWidth' | 'headHeight' | 'headDepth') !== 0,
    );
    let rest = this.hairRest.get(hair);
    if (!rest) {
      if (hair.root.matrixAutoUpdate) hair.root.updateMatrix();
      rest = { matrix: hair.root.matrix.clone(), auto: hair.root.matrixAutoUpdate };
      this.hairRest.set(hair, rest);
    }
    this.prepareShape();
    // Une coupe venant du cache/chargeur porte encore sa matrice monde sans le parent avatar.
    this.root.updateMatrixWorld(true);
    const headMatrix = this.shape!.hairMatrix(profile),
      next = headMatrix.clone().multiply(rest.matrix);
    this.skull!.prepare(HEAD_CENTRE.clone().applyMatrix4(rest.matrix));
    this.skull!.update(headMatrix);
    hair.bindSkull(this.root, this.skull!);
    const fitted = hair.fitSkull(),
      moved = !hair.root.matrix.equals(next);
    hair.root.matrixAutoUpdate = active ? false : rest.auto;
    hair.root.matrix.copy(active ? next : rest.matrix);
    hair.root.updateMatrixWorld(true);
    if (moved) hair.shadowRevision++;
    if (fitted) {
      this.prepareScalp(hair);
      this.prepareHairVolume(hair);
    }
  }
  private prepareShape() {
    if (!this.shape) {
      if (this.id === 'metahuman') this.skull ??= new HairSkullSurface(this.root, this.paintMesh);
      // Snapshot avant la première déformation, même si le premier style de sourcils arrive plus tard.
      if (this.id === 'metahuman') this.prepareBrowMapping();
      const meshes: THREE.Mesh[] = [];
      this.root.updateMatrixWorld(true);
      this.root.traverse(object => {
        const mesh = object as THREE.Mesh;
        if (!mesh.isMesh) return;
        const surface = (mesh.material as THREE.Material).userData?.makeupSurface;
        // Les cils du contrôleur ont leur morphologie propre ; les maillages historiques restent attachés au visage.
        if (
          mesh !== this.paintMesh &&
          !['eyes', 'teeth', ...EYE_SURROUND_SURFACES].includes(surface) &&
          !(surface === 'eyelashes' && !this.lashes.owns(mesh))
        )
          return;
        meshes.push(mesh);
      });
      this.shape = new FaceShape(this.root, meshes, this.shapeAnchor);
    }
  }
  private prepareBrowMapping() {
    return (this.browMapping ??= new BrowMapping(this.root, this.paintMesh, this.face));
  }
  private shapeAnchor = (id: number): THREE.Vector3 => {
    const saved = this.anchors.get(id);
    if (saved) return saved.clone();
    const point = this.neutralAnchor(id);
    this.anchors.set(id, point.clone());
    return point;
  };
  private neutralAnchor(id: number) {
    const uv = { u: this.face.uv[id * 2]!, v: this.face.uv[id * 2 + 1]! };
    const world = this.worldPoint(uv);
    if (world) return this.root.worldToLocal(world);
    // The canonical contour can lie just beyond the fitted high-resolution
    // UV boundary. Its nearest mapped vertex supplies only a shape anchor.
    const coords = this.paintMesh.geometry.getAttribute(this.id === 'canonical' ? 'uv' : 'uv1');
    const positions = this.paintMesh.geometry.getAttribute('position');
    let nearest = -1,
      distance = Infinity;
    for (let i = 0; i < coords.count; i++) {
      const u = coords.getX(i),
        v = this.id === 'canonical' ? coords.getY(i) : 1 - coords.getY(i);
      if (u < 0 || u > 1 || v < 0 || v > 1) continue;
      const d = (u - uv.u) ** 2 + (v - uv.v) ** 2;
      if (d < distance) {
        nearest = i;
        distance = d;
      }
    }
    if (nearest < 0 || distance > 0.01) throw new Error('Repère du visage indisponible.');
    return this.root.worldToLocal(
      new THREE.Vector3().fromBufferAttribute(positions, nearest).applyMatrix4(this.paintMesh.matrixWorld),
    );
  }
  setBrows(style: BrowStyleId): Promise<void> {
    return this.id === 'metahuman' ? this.brows.setStyle(style) : Promise.resolve();
  }
  setGroom(look: MakeupLook, before = false) {
    this.groomLook = look;
    this.groomBefore = before;
    this.lashes.setGroom(look, before);
    this.brows.setGroom(look, before);
  }
  setEyelashes(settings?: EyelashSettings) {
    this.lashes.setSettings(settings);
  }
  get groomedGuides() {
    return { brows: this.brows.groomedGuides, lashes: this.lashes.groomedGuides };
  }
  get fiberContactsPending() {
    return this.brows.fiberContactsPending || this.lashes.fiberContactsPending;
  }
  get fiberContactErrors() {
    return [this.brows.fiberContactError, this.lashes.fiberContactError].filter(Boolean);
  }
  get fiberContacts() {
    return { brows: this.brows.fiberContacts, lashes: this.lashes.fiberContacts };
  }
  setGroomCoating(coating: GroomCoating) {
    this.lashes.setCoating(coating);
    this.brows.setCoating(coating);
  }
  setBrowGel(source: BrowGelSource | null) {
    this.brows.setGel(source);
  }
  get browStyle() {
    return this.brows.style;
  }
  get browLoading() {
    return this.brows.loading;
  }
  get browError() {
    return this.brows.error;
  }
  get browTriangles() {
    return this.brows.triangles;
  }
  setSkinDetails(enabled: boolean) {
    if (!this.skinDetailsAvailable) return;
    const material = this.paintMesh.material as THREE.MeshPhysicalNodeMaterial;
    material.normalScale.set(enabled ? 1 : 0, enabled ? -1 : 0);
    this.normalScale.value.copy(material.normalScale);
    this.details.value = enabled ? 1 : 0;
  }
  setSkinShading(enabled: boolean) {
    this.skinShading.value = enabled && this.skinShadingAvailable ? 1 : 0;
  }
  get skinShadingEnabled() {
    return this.skinShading.value === 1;
  }
  setEyeShading(enabled: boolean) {
    this.eyeShading.value = enabled && this.eyeShadingAvailable ? 1 : 0;
  }
  /** eye-caustics-v1 : attache la table 3D sur les yeux ; renvoie vrai si un matériau doit être recompilé. */
  setEyeCaustics(tex: THREE.Data3DTexture | null, enabled: boolean) {
    let recompile = false;
    this.root.traverse(object => {
      const mesh = object as THREE.Mesh;
      if (mesh.isMesh && mesh.material instanceof EyeNodeMaterial)
        recompile = mesh.material.setCaustics(tex, enabled && this.eyeShadingAvailable) || recompile;
    });
    return recompile;
  }
  /** eye-pupil-v1 : taille des pupilles ; renvoie vrai si un matériau doit être recompilé. */
  setEyePupil(warp: EyeWarp | null) {
    let recompile = false;
    this.root.traverse(object => {
      const mesh = object as THREE.Mesh;
      if (mesh.isMesh && mesh.material instanceof EyeNodeMaterial)
        recompile = mesh.material.setPupil(warp) || recompile;
    });
    return recompile;
  }
  private get skinNodeMaterial() {
    return this.skinShadingAvailable && this.paintMesh.material instanceof SkinNodeMaterial
      ? this.paintMesh.material
      : null;
  }
  private ears: { ready: SkinThrough | null; job: Promise<boolean> } | null = null;
  /** ear-light-v1 (OP-35) : épaisseur mesurée une fois sur le visage neutre. La promesse aboutit à vrai si elle existe. */
  prepareEarLight(module: typeof import('./ear-light'), pace: () => Promise<unknown>) {
    const material = this.skinNodeMaterial;
    if (this.ears || !material) return this.ears?.job ?? Promise.resolve(false);
    const { geometry } = this.paintMesh,
      rest = this.shape?.restOf(this.paintMesh),
      neutral = new THREE.BufferGeometry();
    for (const name of ['uv', 'position', 'normal']) neutral.setAttribute(name, geometry.getAttribute(name));
    neutral.setIndex(geometry.index);
    if (rest) {
      neutral.setAttribute('position', new THREE.BufferAttribute(rest.position, 3));
      neutral.setAttribute('normal', new THREE.BufferAttribute(rest.normal, 3));
    }
    this.root.updateWorldMatrix(true, true);
    const millimetres = new THREE.Matrix4()
      .makeScale(1000, 1000, 1000)
      .multiply(this.root.matrixWorld.clone().invert())
      .multiply(this.paintMesh.matrixWorld);
    const ears = (this.ears = {
      ready: null as SkinThrough | null,
      job: module.earLight(material, neutral, millimetres, pace).then(through => {
        if (this.disposed) return false;
        ears.ready = through;
        return !!through;
      }),
    });
    return ears.job;
  }
  /** Vrai si le shader de peau doit être reconstruit. */
  showEarLight(on: boolean) {
    return this.skinNodeMaterial?.setThrough(on ? (this.ears?.ready ?? null) : null) ?? false;
  }
  get earLightReady() {
    return !!this.ears?.ready;
  }
  private enamel: ToothEnamel | null = null;
  /**
   * tooth-enamel-v1 (OP-36) : nœuds d'émail prêtés au matériau des dents ; `null` rend celui d'origine. Renvoie vrai si
   * le shader doit être reconstruit.
   */
  setToothEnamel(module: typeof import('./tooth-enamel') | null) {
    let teeth: THREE.Mesh | null = null;
    this.root.traverse(object => {
      const mesh = object as THREE.Mesh;
      if (mesh.isMesh && (mesh.material as THREE.Material).userData?.makeupSurface === 'teeth') teeth = mesh;
    });
    const mesh = teeth as THREE.Mesh | null;
    if (!mesh) return false;
    if (module && !this.enamel) {
      this.root.updateWorldMatrix(true, true);
      const millimetres = new THREE.Matrix4()
        .makeScale(1000, 1000, 1000)
        .multiply(this.root.matrixWorld.clone().invert())
        .multiply(mesh.matrixWorld);
      const rest = this.shape?.restOf(mesh);
      this.enamel = module.toothEnamel(
        mesh.geometry,
        rest ? new THREE.BufferAttribute(rest.position, 3) : mesh.geometry.getAttribute('position'),
        millimetres,
      );
    }
    const material = mesh.material as THREE.MeshPhysicalNodeMaterial,
      nodes = module ? this.enamel : null;
    if (material.colorNode === (nodes?.colorNode ?? null)) return false;
    material.colorNode = nodes?.colorNode ?? null;
    material.roughnessNode = nodes?.roughnessNode ?? null;
    material.needsUpdate = true;
    return true;
  }
  /** skin-sss-v2 ou diffusion de skin-shading-v1 ; renvoie vrai si le shader de peau doit être reconstruit. */
  setSkinSubsurface(model: SkinSubsurfaceModel) {
    return this.skinNodeMaterial?.setSubsurface(model) ?? false;
  }
  /** lip-microfold-v1, skin-sebum-v1 et lash-shadow-v1 : commutés par uniforme, sans recompiler le shader. */
  setLipMicrofold(model: LipMicrofoldModel) {
    this.skinNodeMaterial?.setLipMicrofold(model);
  }
  setSkinSebum(model: SkinSebumModel) {
    this.skinNodeMaterial?.setSkinSebum(model);
  }
  setLashShadow(model: LashShadowModel) {
    this.skinNodeMaterial?.setLashShadow(model);
  }
  /** powder-grain-v1 (OP-33) ; renvoie vrai si le shader de peau doit être reconstruit. */
  setPowderGrain(model: PowderGrainModel) {
    return this.skinNodeMaterial?.setPowderGrain(model) ?? false;
  }
  /** lid-fold-v1 : paupière dépliée ou bloc éclairci d'origine. La promesse aboutit à vrai si l'image change. */
  async setLidFold(model: LidFoldModel) {
    const state = this.lidFold,
      source = this.skinSource;
    state.wanted = model === LID_FOLD.model && !!source && !!this.lidMask;
    if (state.wanted === state.shown) return false;
    const fold = state.wanted
      ? await (state.data ??= loadLidFold(source!.directory, this.geometrySha256, source!.colorSha256))
      : null;
    // Un autre choix a pu passer pendant le chargement ; sans données, la paupière d'origine reste.
    if (state.wanted === state.shown || state.wanted !== !!fold || !applyLidFold(this.paintMesh.geometry, fold))
      return false;
    state.shown = !!fold;
    this.lidGain.value = fold ? 2 : FACE_MOTION.lidLift.gain;
    this.lidRelief.value = fold ? LID_FOLD.relief : 0;
    return true;
  }
  /** tear-meniscus-v1 ou bande humide eye-surround-v1 ; renvoie vrai si un matériau a changé. */
  setTearModel(model: TearModel) {
    let changed = false;
    this.root.traverse(object => {
      const mesh = object as THREE.Mesh;
      if (mesh.isMesh && mesh.userData.tearLine) changed = setTearModel(mesh, model) || changed;
    });
    return changed;
  }
  /** Habille ou découvre le buste ; renvoie vrai si l'image change. */
  setTshirt(model: TshirtModel) {
    const worn = model !== 'off' && this.id === 'metahuman';
    if (!worn || this.tshirt) {
      if (!this.tshirt || this.tshirt.mesh.visible === worn) return false;
      this.tshirt.mesh.visible = worn;
      return true;
    }
    // Sans édition du visage, `shape` n'existe pas encore : la peau affichée est le neutre.
    const mesh = createTshirt(this.paintMesh, this.shape?.restOf(this.paintMesh));
    if (!mesh) return false;
    (this.paintMesh.parent ?? this.root).add(mesh);
    mesh.updateMatrixWorld(true);
    this.tshirt = { mesh, shape: null };
    if (this.shape) this.shapeTshirt(this.profile);
    return true;
  }
  private shapeTshirt(profile: FaceProfile) {
    if (!this.tshirt) return;
    this.tshirt.shape ??= this.shape!.forMeshes([this.tshirt.mesh]);
    this.tshirt.shape.apply(profile);
  }
  /** Vrai si ce point de la peau (monde) est sous le vêtement porté : rien ne s'y voit, rien ne s'y pose. */
  underTshirt(point: THREE.Vector3) {
    if (!this.tshirt?.mesh.visible) return false;
    const { x, y, z } = this.paintMesh.worldToLocal(point.clone());
    return tshirtCovers(x, y, z, this.tshirt.mesh.userData.tshirtFit as TshirtFit);
  }
  setFreckles(settings?: FreckleSettings) {
    this.freckles.set(settings);
  }
  setVitiligo(settings?: VitiligoSettings) {
    this.freckles.setVitiligo(settings);
  }
  setJewelry(settings?: JewelrySettings) {
    this.jewelry?.set(settings);
  }
  /** Makeup fields seen by the skin; rebuilds the skin nodes (call before the material recompiles). */
  setMakeupInfluence(makeup: MakeupSkinInfluence | null) {
    if (!this.skinShadingAvailable) return;
    const material = this.paintMesh.material as SkinNodeMaterial;
    applySkinShading(
      material,
      this.skinNormalNode ?? material.normalMap!,
      material.roughnessMap!,
      this.reliefScale,
      this.details,
      this.skinShading,
      makeup,
    );
  }
  /** skin-wrinkles-v1 : permute les cartes de couleur et normale sur les mêmes nœuds (null = originaux exacts). */
  setSkinMaps(color: THREE.Texture | null, normal: THREE.Texture | null) {
    const material = this.paintMesh.material as THREE.MeshPhysicalNodeMaterial;
    if (this.skinColorNode && material.map) this.skinColorNode.value = color ?? material.map;
    if (this.skinNormalNode && material.normalMap) this.skinNormalNode.value = normal ?? material.normalMap;
  }
  get skinBaseMaps(): { color: THREE.Texture; normal: THREE.Texture } | null {
    const material = this.paintMesh.material as THREE.MeshPhysicalNodeMaterial;
    return material.map && material.normalMap ? { color: material.map, normal: material.normalMap } : null;
  }
  get currentFaceWeights(): Float32Array {
    return this.faceWeights;
  }
  animateHair(seconds: number) {
    this.hair?.animate(seconds);
  }
  stepHairPhysics(
    dt: number,
    headMotion?: HairHeadMotion | null,
    cameraImpulse?: HairCameraImpulse | null,
    seconds?: number,
  ) {
    return this.hair?.stepPhysics(dt, headMotion, cameraImpulse, seconds) ?? false;
  }
  resetHairMotion() {
    return this.hair?.resetMotion() ?? false;
  }
  animateFace(weights: Float32Array, lidClosure = 0) {
    // Une pose figée peut ne porter que les seize canaux de face-motion-v1.
    this.faceWeights.fill(0).set(weights.subarray(0, this.faceWeights.length));
    this.faceRig?.apply(weights);
    const [left, right] = this.lidFold.shown ? lidClosures(weights) : [lidClosure, lidClosure];
    this.lidClosure.left.value = left;
    this.lidClosure.right.value = right;
    this.jewelry?.followFace();
  }
  private eyes: { mesh: THREE.Mesh; centre: THREE.Vector3; version: number }[] | null = null;
  /**
   * eye-contact-v1 : direction d'un point du monde vue du milieu des deux yeux, en degrés dans le repère de la tête.
   * Lue sur les globes, mis en forme compris : la morphologie qui déplace un œil déplace aussi ce milieu.
   */
  gazeAngles(point: THREE.Vector3) {
    if (!this.eyes) {
      const found: { mesh: THREE.Mesh; centre: THREE.Vector3; version: number }[] = [];
      this.root.traverse(object => {
        const mesh = object as THREE.Mesh;
        if (mesh.isMesh && (mesh.material as THREE.Material).userData?.makeupSurface === 'eyes')
          found.push({ mesh, centre: new THREE.Vector3(), version: -1 });
      });
      this.eyes = found;
    }
    if (!this.eyes.length) return null;
    const middle = new THREE.Vector3();
    for (const eye of this.eyes) {
      const positions = eye.mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
      if (eye.version !== positions.version) {
        new THREE.Box3().setFromBufferAttribute(positions).getCenter(eye.centre);
        eye.version = positions.version;
      }
      middle.add(this.root.worldToLocal(eye.mesh.localToWorld(eye.centre.clone())));
    }
    const to = this.root.worldToLocal(point.clone()).sub(middle.divideScalar(this.eyes.length));
    return {
      yaw: THREE.MathUtils.radToDeg(Math.atan2(to.x, to.z)),
      pitch: THREE.MathUtils.radToDeg(Math.atan2(to.y, Math.hypot(to.x, to.z))),
    };
  }
  /** Zone du visage sous un point du monde, pour retenir le mouvement près du pinceau. */
  brushZone(point: THREE.Vector3): 'eyes' | 'mouth' | null {
    const local = this.root.worldToLocal(point.clone());
    this.zones ??= {
      outer: [this.shapeAnchor(33), this.shapeAnchor(263)],
      inner: [this.shapeAnchor(133), this.shapeAnchor(362)],
      corners: [this.shapeAnchor(61), this.shapeAnchor(291)],
    };
    const { outer, inner, corners } = this.zones;
    for (let i = 0; i < 2; i++)
      if (
        outer[i]!.clone().lerp(inner[i]!, 0.5).distanceTo(local) <
        outer[i]!.distanceTo(inner[i]!) * FACE_MOTION.brushRadius.eyes
      )
        return 'eyes';
    return corners[0]!.clone().lerp(corners[1]!, 0.5).distanceTo(local) <
      corners[0]!.distanceTo(corners[1]!) * FACE_MOTION.brushRadius.mouth
      ? 'mouth'
      : null;
  }
  /** Marge écran aux coins externes : garde la pose même si la pointe frôle la silhouette. */
  nearProjectedEye(camera: THREE.PerspectiveCamera, rect: DOMRect, x: number, y: number, radius: number) {
    for (const [outer, inner] of [
      [33, 133],
      [263, 362],
    ] as const) {
      const a = this.root.localToWorld(this.shapeAnchor(outer)).project(camera);
      const b = this.root.localToWorld(this.shapeAnchor(inner)).project(camera);
      if (a.z < -1 || a.z > 1) continue;
      const width = Math.hypot((a.x - b.x) * rect.width, (a.y - b.y) * rect.height) / 2;
      const distance = Math.hypot(
        x - rect.left - ((a.x + 1) * rect.width) / 2,
        y - rect.top - ((1 - a.y) * rect.height) / 2,
      );
      if (distance <= 6 + width * (0.45 + 4 * radius)) return true;
    }
    return false;
  }
  /** Visible hair, for the deep opacity map. */
  get visibleHair() {
    return this.hair;
  }
  private prepareScalp(hair = this.hair) {
    this.prepareHairDepth(hair);
    if (hair && (hair.scalpRevision !== hair.fitRevision || hair.scalpStrands !== hair.strandsShown))
      hair.scalpJob ??= this.measureScalp(hair).finally(() => {
        hair.scalpJob = null;
      });
  }
  /** Les résultats intermédiaires étaient écartés : attendre une forme stable évite
   * leurs copies de maillages et d'atlas pendant le glisser, sans changer les cartes finales. */
  private async waitForHairFit(hair: AvatarHair) {
    let revision: number;
    do {
      revision = hair.fitRevision;
      await new Promise(resolve => setTimeout(resolve, 32));
    } while (!this.disposed && !hair.released && revision !== hair.fitRevision);
  }
  /** hair-depth-v1 : mesurée une fois par forme, à côté du cuir chevelu ; les cartes ont déjà leur profondeur d'atlas. */
  private prepareHairDepth(hair = this.hair) {
    if (!hair || !this.hairDepth || !hair.strandsShown || hair.depthRevision === hair.fitRevision) return;
    hair.depthJob ??= this.measureHairDepth(hair).finally(() => {
      hair.depthJob = null;
    });
  }
  private async measureHairDepth(hair: AvatarHair) {
    const started = performance.now();
    try {
      do {
        await this.waitForHairFit(hair);
        if (this.disposed || hair.released || !this.hairDepth) return;
      } while (!(await hair.measureDepth()));
      if (!this.hairDepth) hair.clearDepth();
      this.lastHairDepth = { ms: performance.now() - started };
    } catch (error) {
      this.lastHairDepth = {
        ms: performance.now() - started,
        error: error instanceof Error ? error.message : String(error),
      };
    }
    if (!this.disposed && this.hair === hair) this.onHairMapsChange?.();
  }
  setHairDepth(on: boolean) {
    this.hairDepth = on;
    if (on) this.prepareHairDepth();
    else if (this.hair?.clearDepth()) this.onHairMapsChange?.();
  }
  /** Applied to the visible hair now and to each newly shown style. */
  private async measureScalp(hair: AvatarHair) {
    const started = performance.now();
    try {
      while (!this.disposed && !hair.released) {
        await this.waitForHairFit(hair);
        if (this.disposed || hair.released) return;
        const revision = hair.fitRevision;
        const strands = hair.strandRibbons();
        const map = await (strands
          ? measureStrandScalp(this.paintMesh, strands, hair.root)
          : measureScalp(...scalpInputs(this.paintMesh, hair.cards), hair.coverageMask));
        if (this.disposed || hair.released) return;
        if (revision !== hair.fitRevision || !!strands !== hair.strandsShown) continue;
        const previous = hair.scalp;
        hair.scalp = scalpTexture(map);
        hair.scalpRevision = revision;
        hair.scalpStrands = !!strands;
        this.lastScalp = { ms: performance.now() - started, stages: map.ms };
        this.showScalp();
        previous?.dispose();
        break;
      }
    } catch (error) {
      this.lastScalp = {
        ms: performance.now() - started,
        error: error instanceof Error ? error.message : String(error),
      };
    }
    if (!this.disposed) this.onHairMapsChange?.();
  }
  /** La grille n'est mesurée que si un modèle la lit : les comparaisons ne paient rien. */
  private prepareHairVolume(hair = this.hair) {
    if (
      hair &&
      hasVolumetricHair(this.hairShading) &&
      (hair.volumeRevision !== hair.fitRevision || hair.volumeStrands !== this.drawnHair(hair))
    )
      hair.volumeJob ??= this.measureHairVolume(hair).finally(() => {
        hair.volumeJob = null;
      });
  }
  /** Coupe dessinée ici, affichée en mèches : ses cartes ne disent rien de son épaisseur. */
  private drawnHair(hair: AvatarHair) {
    return (isDrawnHair(hair.style) || hair.tailored) && hair.strandsShown;
  }
  /** Bijoux et vêtement, pour le mouvement des mèches (HairWearer). */
  get hairBodies() {
    return this.jewelry?.hairBodies ?? [];
  }
  get clothed() {
    return !!this.tshirt?.mesh.visible;
  }
  /** Salon : la coiffure a changé, le cuir chevelu et la grille de volume sont à remesurer. */
  hairTailored() {
    if (!this.hair) return;
    this.hair.fitRevision++;
    this.prepareScalp();
    this.prepareHairVolume();
    // Les pendantes retombent selon la chevelure affichée.
    this.jewelry?.setHair(this.hair, true);
  }
  /** Relit les mèches de la coupe affichée : livrées, ou sur mesure (wornHairstyle). */
  async reloadStrands() {
    const { hair } = this;
    if (!hair) return;
    this.onBeforeHairChange?.();
    hair.releaseStrands();
    if (hair.needsStrands(this.hairRender)) await hair.loadStrands();
    if (this.disposed || this.hair !== hair) return;
    hair.useStrands(this.hairRender);
    this.hairTailored();
    this.onHairChange?.();
  }
  private async measureHairVolume(hair: AvatarHair) {
    const started = performance.now();
    try {
      while (!this.disposed && !hair.released) {
        await this.waitForHairFit(hair);
        if (this.disposed || hair.released) return;
        const revision = hair.fitRevision;
        const strands = this.drawnHair(hair) ? hair.strandRibbons()!.ribbons : null;
        const volume = await (strands
          ? measureStrandVolume(this.paintMesh, strands, hair.root)
          : measureHairVolume(this.paintMesh, hair.cards, hair.coverageMask, hair.root, hair.tangentAtlas));
        if (this.disposed || hair.released) {
          volume.dispose();
          return;
        }
        if (revision !== hair.fitRevision) {
          volume.dispose();
          continue;
        }
        const previous = hair.volume;
        hair.volume = volume;
        hair.volumeRevision = revision;
        hair.volumeStrands = !!strands;
        if (this.hair === hair) this.onHairMapsChange?.();
        previous?.dispose();
        this.lastHairVolume = { ms: performance.now() - started };
        break;
      }
    } catch (error) {
      this.lastHairVolume = {
        ms: performance.now() - started,
        error: error instanceof Error ? error.message : String(error),
      };
    }
  }
  get hairDepthPending() {
    return this.hair?.depthJob ?? Promise.resolve();
  }
  get hairVolumePending() {
    return this.hair?.volumeJob ?? Promise.resolve();
  }
  /** Calculation belongs to the style; a stale response cannot change the visible style. */
  get scalpPending() {
    return this.hair?.scalpJob ?? Promise.resolve();
  }
  setHairShading(model: HairShadingModel) {
    this.hairShading = model;
    this.hair?.setShading(model);
    if (this.hair && this.hair.scalpStrands !== this.hair.strandsShown) this.prepareScalp();
    this.showScalp();
    this.prepareHairVolume();
  }
  private showScalp() {
    if (this.id === 'metahuman')
      setScalp(this.hair?.scalp ?? null, this.hairShading === 'hair-shading-v2' || hasHairAppearance(this.hairShading));
  }
  private get lidShut() {
    return select(this.coordinates.x.greaterThan(0.5), this.lidClosure.left, this.lidClosure.right);
  }
  /** Relief d'Epic, atténué dans le pli qui se déroule (lid-fold-v1) ; option éteinte, il est multiplié par un. */
  private get reliefScale(): THREE.Node<'vec2'> {
    if (!this.lidMask) return this.normalScale;
    const unfolded = this.lidMask.div(LID_FOLD.full).min(1).mul(this.lidShut);
    return this.normalScale.mul(float(1).sub(unfolded.mul(this.lidRelief))) as unknown as THREE.Node<'vec2'>;
  }
  get nativeColor() {
    const base = this.skinColorNode ? this.skinColorNode.rgb : vec3(0.32);
    const lifted = this.lidMask ? base.mul(mix(float(1), this.lidGain, this.lidMask.mul(this.lidShut))) : base;
    return scalpColor(this.freckles.color(lifted, this.coordinates));
  }
  get nativeRoughness() {
    const material = this.paintMesh.material as THREE.MeshPhysicalNodeMaterial;
    return material.roughnessMap ? scalpRoughness(texture(material.roughnessMap, uv()).g) : float(0.65);
  }
  setLashPicking(enabled: boolean) {
    this.root.traverse(object => {
      if (object instanceof THREE.Mesh && (object.material as THREE.Material).userData?.makeupSurface === 'eyelashes')
        object.userData.paintLashes = enabled;
    });
  }
  get paintEdgeWeight() {
    if (this.id !== 'metahuman' || !this.paintMesh.geometry.hasAttribute('lidUV')) return float(1);
    const lid = attribute('lidUV', 'vec4');
    const weight = mix(float(1), lid.z.sub(1).clamp(0, 1), this.boundaryEnabled);
    const historical = this.neckFragment ? select(this.neckFragment, float(1), weight) : weight;
    return this.outerSkinFragment ? select(this.outerSkinFragment, float(1), historical) : historical;
  }
  setOuterSkin(enabled: boolean, access: boolean) {
    this.outerSkinEnabled.value = enabled ? 1 : 0;
    this.paintMesh.geometry.userData.outerSkinAccess = access;
  }
  setBoundaryAccess(enabled: boolean) {
    if (this.id === 'metahuman') setBoundaryAccess(this.paintMesh.geometry, enabled);
  }
  /** skin-uv1-repair-v1 : vrai si le correctif du mapping de peinture de ce visage est chargé. */
  get paintUVRepairAvailable() {
    return this.id === 'metahuman' && !!paintUVRepairOf(this.paintMesh.geometry);
  }
  get paintUVRepairError(): string | null {
    return this.id === 'metahuman' ? (this.paintMesh.geometry.userData.paintUVRepairError ?? null) : null;
  }
  /** Renvoie vrai quand le mapping demandé est réellement affiché ; sans données, le mapping historique reste. */
  setPaintUVRepair(enabled: boolean) {
    return this.id === 'metahuman' ? setPaintUVRepair(this.paintMesh.geometry, enabled) : false;
  }
  setSkinBoundary(enabled: boolean) {
    if (this.id === 'metahuman') {
      setSkinBoundary(this.paintMesh.geometry, enabled);
      setAlarMapping(this.paintMesh.geometry, enabled);
      setNeckSeam(this.paintMesh.geometry, enabled);
      this.boundaryEnabled.value = enabled ? 1 : 0;
    }
  }
  paintUV(hit: THREE.Intersection): CanonicalUV | null {
    if (
      hit.object !== this.paintMesh &&
      (!(hit.object instanceof THREE.Mesh) ||
        (hit.object.material as THREE.Material).userData?.makeupSurface !== 'eyelashes')
    )
      return null;
    return surfacePaintUV(hit, this.id === 'canonical');
  }
  canonicalUV(hit: THREE.Intersection): CanonicalUV | null {
    if (hit.object !== this.paintMesh) return null;
    const point = this.id === 'canonical' ? hit.uv : hit.uv1;
    if (!point) return null;
    const mapped = { u: point.x, v: this.id === 'canonical' ? point.y : 1 - point.y };
    return [mapped.u, mapped.v].every(n => Number.isFinite(n) && n >= 0 && n <= 1) ? mapped : null;
  }
  worldPoint(point: CanonicalUV): THREE.Vector3 | null {
    const geometry = this.paintMesh.geometry,
      coords = geometry.getAttribute(this.id === 'canonical' ? 'uv' : 'uv1'),
      positions = geometry.getAttribute('position');
    const index = geometry.index;
    if (!coords || !index) return null;
    // Used for framing/diagnostics, never once per pointer or frame.
    for (let i = 0; i < index.count; i += 3) {
      const ids = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
      const points = ids.map(id => ({
        u: coords.getX(id),
        v: this.id === 'canonical' ? coords.getY(id) : 1 - coords.getY(id),
      }));
      if (points.some(p => p.u < 0 || p.u > 1 || p.v < 0 || p.v > 1)) continue;
      const [a, b, c] = points as [CanonicalUV, CanonicalUV, CanonicalUV];
      const den = (b.v - c.v) * (a.u - c.u) + (c.u - b.u) * (a.v - c.v);
      if (Math.abs(den) < 1e-12) continue;
      const w0 = ((b.v - c.v) * (point.u - c.u) + (c.u - b.u) * (point.v - c.v)) / den;
      const w1 = ((c.v - a.v) * (point.u - c.u) + (a.u - c.u) * (point.v - c.v)) / den;
      const weights = [w0, w1, 1 - w0 - w1];
      if (Math.min(...weights) < -1e-6) continue;
      const result = new THREE.Vector3();
      ids.forEach((id, corner) =>
        result.addScaledVector(new THREE.Vector3().fromBufferAttribute(positions, id), weights[corner]!),
      );
      return result.applyMatrix4(this.paintMesh.matrixWorld);
    }
    return null;
  }
  /** Repérage de peinture dans la pose affichée, distinct des ancrages UV1 au repos. */
  paintWorldPoint(point: CanonicalUV, surface: 'auto' | 'skin' | 'eyelashes' = 'auto'): THREE.Vector3 | null {
    if (surface !== 'eyelashes') {
      const facePoint = surfacePaintPoint(this.paintMesh, point, this.id === 'canonical');
      if (facePoint || surface === 'skin') return facePoint;
    }
    let found: THREE.Vector3 | null = null;
    this.root.traverse(object => {
      if (
        found ||
        !(object instanceof THREE.Mesh) ||
        (object.material as THREE.Material).userData?.makeupSurface !== 'eyelashes'
      )
        return;
      found = surfacePaintPoint(object, point, false);
    });
    return found;
  }
  dispose() {
    this.disposed = true;
    this.onHairChange = null;
    this.onBeforeHairChange = null;
    this.onHairMapsChange = null;
    if (this.hair?.scalp) releaseScalp(this.hair.scalp);
    this.freckles.dispose();
    this.jewelry?.dispose();
    this.brows.dispose();
    this.lashes.dispose();
    this.hairLibrary?.dispose();
    this.hair = null;
    this.skull?.dispose();
    this.skinPreview?.dispose();
    for (const tex of this.textures) tex.dispose();
    this.root.traverse(object => {
      const mesh = object as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.geometry.dispose();
      disposeTearLine(mesh);
      for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) material.dispose();
    });
  }
}

/** Rôles dont la version réduite suffit au premier visage (`previews` de `lossless.v1.json`). */
const PREVIEWED = new Set(['skinSurface', 'skinNormal', 'teethColor']);
/**
 * `hairStyle` is preloaded with the MetaHuman avatar (the remembered choice); other styles load on demand.
 * startup-progressive-v1 : avec `deferred`, la coiffure, les sourcils et le préchauffage morphologique sont orchestrés
 * par le studio après la première image. Coiffure et sourcils restent séquentiels entre eux.
 */
export async function loadAvatarSurface(
  id: AvatarId,
  face: CanonicalFace,
  hairStyle: HairStyleId = 'none',
  metahumanFace: MetaHumanFaceId = 'makeup-neutral',
  browStyle: BrowStyleId = 'none',
  compressedTextures?: () => AvatarKtx2 | null,
  deferred = false,
) {
  if (id === 'canonical') {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(face.positions.slice(), 3));
    geometry.setAttribute('uv', new THREE.BufferAttribute(face.uv, 2));
    geometry.setIndex(new THREE.BufferAttribute(face.indices, 1));
    geometry.computeVertexNormals();
    const mesh = new THREE.Mesh(geometry, new THREE.MeshPhysicalNodeMaterial({ side: THREE.DoubleSide }));
    return new AvatarSurface(id, mesh, mesh, face);
  }
  const directory = faceDirectory(metahumanFace);
  const response = await fetch(directory + 'manifest.json');
  if (!response.ok) throw new Error(`Avatar MetaHuman indisponible (${response.status}).`);
  const manifest: {
    schemaVersion: number;
    geometry: string;
    sha256: string;
    bytes: number;
    canonicalUvSet: number;
    canonicalV: string;
    canonicalAtlas: string;
    skinTextures?: boolean;
    textureBytes?: number;
    textures?: Record<string, { file: string; colorSpace: string; uvSet: number; bytes: number; sha256: string }>;
    skinDetail?: {
      model: string;
      normalScale: number[];
      uvSet: number;
      specularChannel: string;
      specularF0Scale: number;
    };
    eyeDetails?: { file: string; bytes: number; model: string };
  } = await response.json();
  if (
    manifest.schemaVersion !== 1 ||
    !/^[\w.-]+\.glb$/.test(manifest.geometry) ||
    manifest.canonicalUvSet !== 1 ||
    manifest.canonicalV !== 'one-minus-gltf-v' ||
    manifest.canonicalAtlas !== 'mediapipe-canonical-468'
  )
    throw new Error('Manifest MetaHuman incompatible.');
  if (
    manifest.skinDetail &&
    (manifest.skinDetail.model !== 'epic-skin-detail-v1' ||
      manifest.skinDetail.uvSet !== 0 ||
      JSON.stringify(manifest.skinDetail.normalScale) !== '[1,-1]' ||
      manifest.skinDetail.specularChannel !== 'r' ||
      manifest.skinDetail.specularF0Scale !== 0.08)
  )
    throw new Error('Convention de peau MetaHuman incompatible.');
  const gltfLoader = import('three/addons/loaders/GLTFLoader.js').then(({ GLTFLoader }) => new GLTFLoader());
  const geometry = Promise.all([gltfLoader, losslessBytes(directory + manifest.geometry, manifest)]).then(
    ([loader, packed]) =>
      packed ? loader.parseAsync(packed, directory) : loader.loadAsync(directory + manifest.geometry),
  );
  // Sans rapport entre eux ni avec la géométrie déjà lue : demandés ensemble, le réseau ne reste jamais en attente.
  const lashesLoad = loadEyelashes(directory, manifest.sha256),
    motionLoad = loadFaceMotion(directory, manifest.sha256);
  for (const job of [lashesLoad, motionLoad]) void job.catch(() => {});
  const textures = new Map<string, THREE.Texture>(),
    previewed: PreviewedMap[] = [];
  let skin: THREE.Mesh | null = null,
    scene: THREE.Group | undefined;
  try {
    const maps = async () => {
      if (!manifest.skinTextures) return;
      const loader = new THREE.TextureLoader();
      const jobs = await Promise.allSettled(
        ['skinColor', 'skinSurface', 'eyeColor', 'teethColor', ...(manifest.skinDetail ? ['skinNormal'] : [])].map(
          async role => {
            const entry = manifest.textures?.[role];
            const linear = role === 'skinSurface' || role === 'skinNormal';
            if (
              !entry ||
              !/^[\w.-]+\.png$/.test(entry.file) ||
              entry.uvSet !== 0 ||
              entry.colorSpace !== (linear ? 'linear' : 'srgb')
            ) {
              throw new Error('Texture MetaHuman incompatible.');
            }
            const compressed =
              role === 'skinColor' || role === 'eyeColor' ? await compressedTextures?.()?.load(directory, entry) : null;
            const light = deferred && PREVIEWED.has(role) ? await previewTexture(directory + entry.file, entry) : null;
            if (light) previewed.push({ texture: light, url: directory + entry.file, entry });
            const tex =
              compressed ??
              light ??
              (await losslessTexture(directory + entry.file, entry)) ??
              (await loader.loadAsync(directory + entry.file));
            textures.set(role, tex);
            // GLB UV0 uses glTF image coordinates; these external PNGs follow the same convention.
            tex.flipY = false;
            tex.colorSpace = linear ? THREE.NoColorSpace : THREE.SRGBColorSpace;
            tex.needsUpdate = true;
          },
        ),
      );
      const failure = jobs.find(job => job.status === 'rejected');
      if (failure?.status === 'rejected') throw failure.reason;
    };
    const [loaded, painted] = await Promise.allSettled([geometry, maps()]);
    if (loaded.status === 'rejected') throw loaded.reason;
    scene = loaded.value.scene;
    if (painted.status === 'rejected') throw painted.reason;
    scene.traverse(object => {
      const mesh = object as THREE.Mesh;
      if (!mesh.isMesh) return;
      if (Array.isArray(mesh.material) || ('isSkinnedMesh' in mesh && mesh.isSkinnedMesh))
        throw new Error('Export statique MetaHuman attendu.');
      const kind = mesh.material.userData.makeupSurface;
      if (!['skin', 'teeth', 'eyes'].includes(kind)) throw new Error('Surface MetaHuman non identifiée.');
      if (kind === 'skin') {
        if (skin || !mesh.geometry.getAttribute('uv1') || !mesh.geometry.getAttribute('uv'))
          throw new Error('Surface de peau ou UV ambigus.');
        if (manifest.skinDetail && !mesh.geometry.getAttribute('tangent'))
          throw new Error('La peau détaillée exige les tangentes qualifiées du GLB.');
        skin = mesh;
      }
      mesh.material.dispose();
      const map = textures.get(kind === 'skin' ? 'skinColor' : kind === 'teeth' ? 'teethColor' : 'eyeColor');
      const Material =
        kind === 'skin' && manifest.skinDetail
          ? SkinNodeMaterial
          : kind === 'eyes'
            ? EyeNodeMaterial
            : THREE.MeshPhysicalNodeMaterial;
      mesh.material = new Material({
        map,
        color: map ? 0xffffff : new THREE.Color().setRGB(0.32, 0.32, 0.32),
        roughnessMap: kind === 'skin' ? textures.get('skinSurface') : null,
        normalMap: kind === 'skin' ? textures.get('skinNormal') : null,
        roughness: kind === 'skin' ? 1 : kind === 'eyes' ? 0.15 : 0.4,
        metalness: 0,
      });
      mesh.material.userData.makeupSurface = kind;
    });
    if (!skin) throw new Error('Le GLB ne contient pas la peau attendue.');
    const paintMesh: THREE.Mesh = skin;
    const neckBytes = await loadNeckMapping(paintMesh, directory, manifest.sha256);
    const lashes = await lashesLoad;
    scene.add(...lashes.root.children);
    textures.set('eyelashes', lashes.map);
    // eye-surround-v1: Epic's eyeshell and eyeEdge, exported with the head transform beside the skin GLB.
    let eyeDetailBytes = 0;
    if (manifest.eyeDetails) {
      if (manifest.eyeDetails.model !== 'eye-surround-v1' || !/^[\w.-]+\.glb$/.test(manifest.eyeDetails.file))
        throw new Error('Détails des yeux incompatibles.');
      const details = (await (await gltfLoader).loadAsync(directory + manifest.eyeDetails.file)).scene;
      const parts: THREE.Mesh[] = [];
      details.traverse(object => {
        if ((object as THREE.Mesh).isMesh) parts.push(object as THREE.Mesh);
      });
      const kinds = parts
        .map(mesh => (mesh.material as THREE.Material).userData?.makeupSurface)
        .sort()
        .join();
      if (kinds !== [...EYE_SURROUND_SURFACES].sort().join()) {
        details.traverse(object => {
          const mesh = object as THREE.Mesh;
          if (mesh.isMesh) {
            mesh.geometry.dispose();
            (mesh.material as THREE.Material).dispose();
          }
        });
        throw new Error('Détails des yeux incomplets.');
      }
      scene.add(...details.children);
      eyeDetailBytes = manifest.eyeDetails.bytes;
    }
    const faceRig = await motionLoad;
    if (faceRig) {
      const eyeSide = (mesh: THREE.Mesh) =>
        mesh.geometry.getAttribute('position').getX(0) > 0 ? 'eyeLeft' : 'eyeRight';
      scene.traverse(object => {
        const mesh = object as THREE.Mesh;
        if (!mesh.isMesh) return;
        const kind = (mesh.material as THREE.Material).userData?.makeupSurface;
        if (kind === 'skin') faceRig.bind(mesh, 'skin');
        else if (kind === 'teeth') faceRig.bind(mesh, 'teeth');
        else if (kind === 'eyes') faceRig.bind(mesh, eyeSide(mesh));
        else if (kind === 'eyeShell' || kind === 'tearLine') faceRig.bind(mesh, kind);
      });
      faceRig.bindLidUV(paintMesh);
    }
    // skin-uv1-repair-v1 : fichier facultatif, appliqué seulement aux études v0.24 (Studio).
    const repairBytes = await loadPaintUVRepair(paintMesh, directory, manifest.sha256, faceRig?.sha256 ?? null);
    // Normalize the visible face to the existing studio scale, independent of bust size.
    scene.updateMatrixWorld(true);
    const bounds = new THREE.Box3();
    const positions = paintMesh.geometry.getAttribute('position'),
      coords = paintMesh.geometry.getAttribute('uv1');
    for (let i = 0; i < positions.count; i++) {
      if (coords.getX(i) < 0 || coords.getX(i) > 1 || coords.getY(i) < 0 || coords.getY(i) > 1) continue;
      bounds.expandByPoint(new THREE.Vector3().fromBufferAttribute(positions, i).applyMatrix4(paintMesh.matrixWorld));
    }
    const height = bounds.getSize(new THREE.Vector3()).y;
    if (!Number.isFinite(height) || height < 0.1 || height > 0.4)
      throw new Error('Échelle de tête MetaHuman inattendue.');
    const centre = bounds.getCenter(new THREE.Vector3()),
      scale = 18 / height;
    scene.scale.setScalar(scale);
    scene.position
      .copy(centre)
      .multiplyScalar(-scale)
      .add(new THREE.Vector3(0, -0.6, 2));
    scene.updateMatrixWorld(true);
    // Preset faces reuse the cards fitted to MakeupNeutral, moved by their own face-hair-fit-v1.
    let fit = null;
    if (metahumanFace !== 'makeup-neutral') {
      const response = await fetch(directory + 'hair-fit.json');
      if (!response.ok) throw new Error(`Ajustement des coiffures indisponible (${response.status}).`);
      fit = parseFaceHairFit(await response.json(), manifest.sha256);
    }
    const hairLibrary = new HairLibrary(
      await loadHairManifest(),
      undefined,
      (style, entry, pace) => loadAvatarHair(style, entry, undefined, compressedTextures?.(), pace),
      fit,
    );
    const surface = new AvatarSurface(
      id,
      scene,
      paintMesh,
      face,
      manifest.bytes +
        (manifest.textureBytes ?? 0) +
        eyeDetailBytes +
        neckBytes +
        repairBytes +
        lashes.bytes +
        (faceRig?.bytes ?? 0),
      [...textures.values()],
      hairLibrary,
      faceRig,
    );
    surface.metahumanFace = metahumanFace;
    surface.geometrySha256 = manifest.sha256;
    surface.skinSource = {
      directory,
      colorSha256: manifest.textures?.skinColor?.sha256 ?? '',
      normalSha256: manifest.textures?.skinNormal?.sha256 ?? '',
    };
    if (previewed.length) {
      surface.skinPreview = new SkinPreview(previewed);
      surface.skinPreview.fetch();
    }
    if (!deferred) await surface.completeLoading(hairStyle, browStyle);
    return surface;
  } catch (error) {
    for (const tex of textures.values()) tex.dispose();
    void lashesLoad.then(
      lashes => lashes.map.dispose(),
      () => {},
    );
    scene?.traverse(object => {
      const mesh = object as THREE.Mesh;
      if (mesh.isMesh) {
        mesh.geometry.dispose();
        for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) material.dispose();
      }
    });
    throw error;
  }
}

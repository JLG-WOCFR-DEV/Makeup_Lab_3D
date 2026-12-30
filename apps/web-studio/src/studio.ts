import { CpuPaintTextures, paintTexture } from './cpu-paint-textures';
import { ShadePreview } from './shade-preview';
import { loadRingEnvironment } from './ring-environment';
import { bindCanvasPointer } from './canvas-pointer';
import {
  allowsPaintRegion,
  canExtendSkin,
  hasOuterSkin,
  isOuterSkinPoint,
  outerSkinLook,
  outerSkinRadius,
  supportsOuterSkin,
  wideBrowsLook,
} from '../../../packages/domain/src/outer-skin';
import { hasPaintMapping, paintMappingLook } from '../../../packages/domain/src/paint-mapping';
import {
  SKIN_WIDTH,
  footprintReach,
  hasSkinWidth,
  skinWidthLook,
  type SkinFootprint,
} from '../../../packages/domain/src/skin-width';
import { SkinWidthTable } from './skin-width';
import type { ViewAngle } from './shortcuts';
import type { LiveBrush } from './live-brush';
import type { PupilReflex } from './eye-pupil';
import type { HairProbe } from './hair-probe';
import { wearHairstyle, wornHairstyle, type HairStyleId } from './avatar-hair';
import type { HairSalonSession } from './hair-salon-session';
import type { ShaderPrewarmHandle } from './shader-prewarm';
import { allocationTable, HoverReservations } from './hover-reservations';
import { createPointerStroke } from './pointer-stroke';
import { cpuGroomCoating, gpuGroomCoating, hasMascaraFilm } from './groom-coating';
import { hasIndividualGroom } from './groom-system';
import { eyelashSettingsKey } from './eyelash-styles';
import { subzoneAt, faceTarget } from '../../../packages/domain/src/face-subzones';
import { cursorTexture, placeBrushCursor, placeMirrorCursor } from './brush-cursor';
import { buildMirrorStroke, mirrorCanonicalUV, pickPaintedProduct } from './brush-assist';
import { browMelanin, setBrowTint } from './brows';
import type { SkinVellus } from './skin-vellus';
import type { SkinWrinkles } from './skin-wrinkles';
import { fibreAmount } from './hair-fibres';
import { graphicsProfile, isConstrainedAdapter } from './graphics-quality';
import { AutoGraphics, CONSTRAINED_AUTO_LEVEL, initialAutoLevel } from './auto-graphics';
import { brushContact } from './brush-contact';
import { movesOf } from './pending-pointer-stroke';
import { PressIntake, closesStroke, type TouchGestures } from './press-intake';
import type { TouchHistoryAction } from './touch-history';
import { ZoneOutlines, productPaintsLashes, zoneClasses, zoneFields } from './zone-outlines';
import type { ChallengeHeatmap } from './challenge-heatmap';
import type { CpuFxData, MakeupFxScene } from './makeup-fx-scene';
import {
  addFaceGems,
  canUseMakeupFx,
  faceGem,
  hasMakeupFx,
  lastActionIsFaceGem,
  lookFxProfile,
  makeupFxLook,
  popFaceGemGroup,
  type FaceGemGroup,
} from '../../../packages/domain/src/makeup-fx';
import type { ChallengeHeatmapGrid } from '../../../packages/paint-engine/src/challenge-score';
import * as THREE from 'three/webgpu';
import type { RefObject } from 'react';
import {
  allocationRefusal,
  canAllocateLayers,
  compatibleSurfaceRegions,
  deferredLayersLook,
  expandedStudyLook,
  hasBoundaryFinish,
  hasPickup,
  hasFlow,
  MAX_STUDY_PRODUCTS,
  primaryRegions,
  STUDY_CAPACITY_V2,
  sourceProductId,
  withProductLayers,
  type FaceRegion,
} from '../../../packages/domain/src';
import { uniform } from 'three/tsl';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import {
  ATLAS,
  createFlowLook,
  createStudyLook,
  filmLook,
  finiteBrushLook,
  setLookFlow,
  REGION_LABELS,
  type BrushSample,
  type BrushStroke,
  type CanonicalUV,
  type CosmeticProduct,
  type MakeupLook,
  type ToolCleanEvent,
} from '../../../packages/domain/src';
import {
  REGION_IDS,
  parseCanonicalOBJ,
  regionAt,
  type CanonicalFace,
} from '../../../packages/face-canonical/src/model';
import { atlasMasks, densityResolution } from '../../../packages/paint-engine/src/density';
import { PaintAtlas } from '../../../packages/paint-engine/src/atlas';
import { brushCapacity } from '../../../packages/paint-engine/src/brush-transfer';
import { touchedSurfaceRegions } from '../../../packages/paint-engine/src/surface-contact';
import {
  FILM_HZ,
  advanceTimelineAsync,
  sumMaterialTiles,
  sumScalarTiles,
} from '../../../packages/paint-engine/src/film';
import { flowEnabled, flowEvents } from '../../../packages/paint-engine/src/flow';
import { probeCompute } from './compute-probe';
import { primeSkinNoise } from './skin-shading';
import { GPUPaintAtlas } from './gpu-paint';
import { loadAvatarSurface, type AvatarId, type AvatarSurface } from './avatar-surface';
import { AvatarKtx2 } from './avatar-ktx2';
import {
  adaptCheckpoint,
  validateCheckpoint,
  type PaintCheckpoint,
} from '../../../packages/paint-engine/src/checkpoint';
import { buildPaintLayout } from '../../../packages/paint-engine/src/layout';
import type { MakeupProject, OpenedProject } from '../../../packages/project-io/src/archive';
import type { MetaHumanFaceId } from './metahuman-faces';
import { HairMotionClock, hairMotionEnabled } from './hair-motion';
import { PaintingFaceMotion } from './painting-face-motion';
import { WorkPoseGate } from './work-pose-gate';
import { HeadPoise, headToward } from './head-poise';
import {
  FACE_MOTION,
  FaceMotionDirector,
  type FaceStage,
  type HeadAngles,
  faceMotionEnabled,
  facePoseFor,
  finishesLips,
  forcedEyePose,
  gazeToward,
  lidClosure,
  salonTalkEnabled,
  type ShootingExpressionId,
} from './face-motion';
import type { DirectLightAngles } from './liquid-glass';
import type { LightTouch } from './lighting';
import { preloadJewelry } from './jewelry-import';
import { JewelryMotionClock, jewelryMotionEnabled } from './jewelry-motion';
import {
  HairDeepShadow,
  hasCameraHair,
  hasTemporalHair,
  isFibreModel,
  setHairColor,
  setHairShadingModel,
  setHairTint,
  setHairAppearance,
  type ShadowHair,
} from './hair-shading';
import { resolveEyeColors, setEyeColors } from './eye-color';
import { toolAmount } from '../../../packages/paint-engine/src/pickup';
import { neutralFaceProfile, parseFaceProfile, type FaceProfile } from '../../../packages/domain/src/face-profile';
import { lightingPreset, lightingSettings } from './lighting';
import {
  drawPreviewPortrait,
  nextPreviewFrame,
  previewFraming,
  previewLightingSettings,
  previewPresetOrder,
  previewStillCover,
  waitWhileLoading,
  type LightingPreviewRequest,
  type PreviewFrameSlot,
} from './lighting-previews';
import { StudioLighting, type FaceShadow } from './studio-lighting';
import { paintedLayerIds, withoutLayerPaint } from './layer-edits';
import { LayerSession, type LayerLock } from './layer-session';
import { replayGroup, rewindJournal, type HistoryAction } from './history-rewind';
import {
  applyShadeSwap,
  canSwapShade,
  hasShadeSwaps,
  lastActionIsShadeSwap,
  revertShadeSwap,
  shadeSwapEvent,
  shadeSwapRefusal,
  skinApplicationProduct,
} from '../../../packages/domain/src';
import type { ShadeSwapEvent } from '../../../packages/domain/src';
import { captureLookScene } from './look-capture';
import {
  createVariantLock,
  variantMismatches,
  VariantLockError,
  type VariantRenderState,
  type VariantViewLock,
} from './variant-lock';
import type { LookImageMode, LookImagePair } from './look-images';
import { FaceProfileHistory } from './face-history';
import { bindPaintMaterial } from './paint-material';
import { pacedReplayYield, yieldForReplay } from './replay-scheduler';
import { FrameStats } from './frame-stats';
import { RegionMasks, regionDebugPixels } from './region-masks';
import { drawCpuAtlasPreview, drawGpuAtlasPreview } from './atlas-preview';
import { ReplayCheckpointCache, replaySuffix } from '../../../packages/paint-engine/src/replay-cache';
import type { PigmentModel } from '../../../packages/paint-engine/src/optics';

export * from './studio-types';
import { cameraPlacement } from './camera-views';
import { countPresses, popPress, redoGroup } from './press-history';
import { stageFrameCover } from './stage-frame';
import { SparkleLight } from './makeup-sparkle';
import type { FxMoodTarget } from './fx-mood';
import {
  INITIAL_SNAPSHOT,
  type GlassFrame,
  type ReplayReport,
  type ReplayScheduler,
  type StudioAudioEvent,
  type StudioOptions,
  type StudioSnapshot,
} from './studio-types';

import { NO_VIEW_INSET, sameViewInset, stepViewInset, viewOffsetFor, type ViewInset } from './view-inset';

/** Teinte historique de l'anneau du pinceau (option de teinte absente). */
const CURSOR_COLOR = '#8b4056';
/** Pointeur d'un tracé calculé (liner-guide-v1) : une souris, donc la pression réglée et non celle d'un stylet. */
const GUIDE_POINTER = { pointerType: 'mouse', pressure: 0.5, shiftKey: false, altKey: false } as PointerEvent;
const WEBGPU_REQUIRED =
  "Ce navigateur n'expose pas WebGPU : le studio en a besoin. Ouvrez-le dans une version récente de Chrome, Edge ou Safari.";
// Ces réglages du pinceau ne changent aucun champ de peinture existant.
const BRUSH_OPTIONS = new Set<keyof StudioOptions>([
  'productId',
  'tool',
  'brush',
  'brushAngle',
  'faceTarget',
  'radius',
  'pressure',
  'flow',
  'brushLoad',
  'brushUnlimited',
  'brushSymmetry',
  'brushStabilization',
]);
/** L'îlot `neck` couvre 0,14 × 0,12 en UV : ce facteur conserve la même taille 3D qu'au visage. */
const neckRadius = (radius: number) => Math.max(0.002, radius * 0.22);

export class Studio {
  private renderer!: THREE.WebGPURenderer;
  private avatarTextures: AvatarKtx2 | null = null;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(35, 1, 0.1, 150);
  private controls!: OrbitControls;
  private mesh!: THREE.Mesh<THREE.BufferGeometry, THREE.MeshPhysicalNodeMaterial>;
  private surface!: AvatarSurface;
  private raycaster = new THREE.Raycaster();
  private face!: CanonicalFace;
  private atlas!: PaintAtlas;
  private gpu: GPUPaintAtlas | null = null;
  private activeStampCount = 0;
  private gpuRevision = 0;
  private coatingRevision = 0;
  private inspectedCoatingRevision = -1;
  private inspectedRevision = -1;
  private previewRevision = -1;
  private inspectionPending = false;
  private lastInspection = 0;
  /** Dernière révision dont la miniature et les réserves d'outil sont affichées, sans les champs complets. */
  private lightRevision = -1;
  private lastFieldInspection = 0;
  private lastPointerPaint = -Infinity;
  private cpuTextures: CpuPaintTextures | null = null;
  private overlayKM = uniform(1);
  private debugTex!: THREE.DataTexture;
  /** zone-outlines-v1 : créé à la première activation ; `outlinesBound` dit si les cils lisent ses nœuds et si la surimpression est montée. */
  private shadePreview: ShadePreview | null = null;
  private zoneOutlines: ZoneOutlines | null = null;
  /** challenge-heatmap-v1 : chargée et attachée seulement à la demande du mode Défi. */
  private challengeHeatmap: ChallengeHeatmap | null = null;
  private heatmapShown = false;
  /** makeup-fx-v1 et face-gems-v1 (lot 30) : modules chargés et objets créés seulement si l'étude en porte. */
  private fxScene: MakeupFxScene | null = null;
  private fxLoading: Promise<void> | null = null;
  /** Sorties FX de la dernière composition CPU (repli), recopiées par la scène FX quand elle existe. */
  private cpuFxData: CpuFxData | null = null;
  private cpuFxSerial = 0;
  private heatmapSerial = 0;
  private outlinesBound = false;
  private hovering = false;
  private temporaryOrbit = false;
  /** Glisser d'OrbitControls en cours (rotation ou zoom) : aucun raycast de survol, la caméra bouge sous le pointeur. */
  private orbiting = false;
  /** Survol différé à la frame suivante : au plus un raycast de survol par image pour les vrais événements du pointeur. */
  private pendingHover: { x: number; y: number; buttons: number } | null = null;
  private lastPointer: { x: number; y: number } | null = null;
  private frameIndex = 0;
  /** Une modification de présentation ne demande aucune recomposition de l’atlas. */
  /** Aperçu tactile temporaire, prélevé avant que WebGPU ne présente la trame. */
  touchPreview: ((source: HTMLCanvasElement) => void) | null = null;
  /** liner-guide-v1 : appelé après chaque image présentée, pour suivre la peau sans boucle à part. */
  onPresented: (() => void) | null = null;
  private renderRequested = true;
  private settleHair = false;
  private lastPresentation = 0;
  private presentedContacts: AvatarSurface['fiberContacts'] | null = null;
  private hoverFrame = -1;
  /** Réception des gestes : verrous, appuis retenus, file des zones en préparation, stabilisateur (`press-intake.ts`). */
  private intake = this.createIntake();
  private atlasCanvas: HTMLCanvasElement;
  private atlasImage = new ImageData(ATLAS.width, ATLAS.height);
  private options: StudioOptions;
  private look: MakeupLook = createFlowLook();
  private simulationPlaying = true;
  private simulationFrame = 0;
  private simulationRemainder = 0;
  private idlePrewarmTimer: ReturnType<typeof setTimeout> | null = null;
  private layerFailure: string | null = null;
  /** layer-session-v1 : isolement, essai de teinte, verrous et réglages d'opacité annulables ; jamais enregistrés. */
  private layerSession = new LayerSession();
  private strokeContinuation: { sample: BrushSample; at: number; press: number; productId: string } | null = null;
  private hoverRegion: ReturnType<typeof regionAt> = null;
  private redoStack: (BrushStroke | ToolCleanEvent | ShadeSwapEvent | FaceGemGroup)[] = [];
  /** Retours groupés de l'historique visuel : action au sommet de la pile → taille du groupe et réserves d'avant le retour. */
  private rewindGroups = new WeakMap<object, { size: number; reserves?: Record<string, number> }>();
  /** Appui du pointeur de chaque geste de cette session : un glisser découpé par calque s'annule en une action. Hors look et hors projet. */
  private pressOf = new Map<string, number>();
  /** Dernier appui rechargé par le pinceau illimité. */
  private refilledPress = -1;
  /** Pinceau illimité : part de la charge sous laquelle le pinceau se recharge en cours de glisser. Réglage du studio, hors solveur. */
  private static readonly REDIP = 0.7;
  /** L'utilisateur peint pendant la vue « avant » : l'interface revient au maquillage. */
  onPaintHidden: (() => void) | null = null;
  /** Synthèse sonore ASMR optionnelle (lot 31) : module chargé à la demande, absent par défaut. */
  private audioSink: ((event: StudioAudioEvent) => void) | null = null;
  setAudioSink(sink: ((event: StudioAudioEvent) => void) | null) {
    this.audioSink = sink;
  }
  private isRemovingTool() {
    return this.options.tool === 'erase' || this.options.tool === 'cotton';
  }
  /** Pipette (Alt + clic) : renvoie le dernier produit posé sous le pointeur, sans modifier le look. */
  onHistoryTap: ((action: TouchHistoryAction) => void) | null = null;
  onProductPicked: ((product: CosmeticProduct | null, regionLabel: string) => void) | null = null;
  /** shade-swap-v1 : un produit de l'étude a changé d'identifiant (remplacement, annulation ou rétablissement d'une teinte). */
  onProductRenamed?: (from: string, to: string) => void;
  private historyAction: 'undo' | 'redo' | null = null;
  private replayCache = new ReplayCheckpointCache();
  private exampleReplay?: { source: MakeupLook; cache: ReplayCheckpointCache };
  private regions!: RegionMasks;
  private replayScheduler: ReplayScheduler = 'adaptive';
  private lastReplay: ReplayReport | null = null;
  private replayCaptureErrors = 0;
  private inspectedTools = new Float32Array();
  private archiveSerial = 0;
  private active: BrushStroke | null = null;
  /** studio-glass-v1 (lot 40c) : crochet posé par le plein écran ; rend la passe de verre de l'image, ou `null`. */
  private glassFrame: GlassFrame | null = null;
  private segmentStart = 0;
  /** Gestes clos dont le miroir attend une zone en préparation. */
  private lateMirrors: { source: BrushStroke; press: number | undefined }[] = [];
  private snapshot: StudioSnapshot = { ...INITIAL_SNAPSHOT };
  private dirty = true;
  private disposed = false;
  private observer: ResizeObserver;
  private sizeStale = false;
  private frameStats = new FrameStats();
  private initStartedAt = 0;
  private startupTimings: Record<string, number> = {};
  private layerAllocationStats = { count: 0, lastMs: 0, totalMs: 0 };
  private redipCount = 0;
  private autoGraphics = new AutoGraphics(initialAutoLevel());
  private materialStrokesCache: { look: MakeupLook | null; count: number; found: boolean } = {
    look: null,
    count: -1,
    found: false,
  };
  private gpuCost = 0;
  private gpuProbePending = false;
  private lastGPUProbe = 0;
  private lastBudgetFrame = 0;
  private needsShaderPreparation = true;
  private faceShadowOn = false;
  private glintFilter: FaceShadow | null = null;
  /** Jeux de zones déjà demandés au survol, par produit : une demande refusée ou ratée ne boucle pas. */
  private hoverReservations = new HoverReservations();
  private shaderPreparation: Promise<void> | null = null;
  private cursor = new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2),
    new THREE.MeshBasicMaterial({
      color: CURSOR_COLOR,
      depthTest: false,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      side: THREE.DoubleSide,
      map: cursorTexture(),
    }),
  );
  private mirrorCursor = new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2),
    new THREE.MeshBasicMaterial({
      color: CURSOR_COLOR,
      depthTest: false,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  /** studio-view-inset-v1 (lot 40) : couverture voulue et affichée de la scène, en px CSS ; vide = vue historique. */
  private viewInsetTarget: ViewInset = NO_VIEW_INSET;
  private viewInsetShown: ViewInset = NO_VIEW_INSET;
  private liveBrush: LiveBrush | null = null;
  /** hair-probe-v1 : sphère de test des cheveux (étape Cheveux), chargée à la demande. */
  private hairProbe: HairProbe | null = null;
  private hairProbeJob = 0;
  private hairSalon: HairSalonSession | null = null;
  private shaderPrewarm: ShaderPrewarmHandle | null = null;
  private hairQueue: Promise<unknown> = Promise.resolve();
  private probedHair: { setProbe(center: THREE.Vector3 | null, radius?: number): void } | null = null;
  private lastBrushRelaxTime = 0;
  private lastBrushPressure = 0;
  private cursorBrush: string | undefined;
  private keyLight = new THREE.DirectionalLight('#fff4e8', 3);
  private sparkleLight = new SparkleLight();
  private lighting: StudioLighting | null = null;
  private lightingPreviewActive = false;
  private lightingPreviewQueue: Promise<void> = Promise.resolve();
  private lightingPreviewFrame: PreviewFrameSlot | null = null;
  private lightingPreviewCover: HTMLCanvasElement | null = null;
  private retainedStageFrame: HTMLCanvasElement | null = null;
  /** Coiffure et sourcils du démarrage encore en route, pinceau déjà prêt (startup-early-brush-v1). */
  private arriving = false;
  /** skin-vellus-v1 : module et poils créés à la première demande. */
  private vellus: SkinVellus | null = null;
  private vellusJob: Promise<void> | null = null;
  /** skin-wrinkles-v1 : cartes de plis et rougeurs chargées et composées à la première demande. */
  private skinWrinkles: SkinWrinkles | null = null;
  private skinWrinklesJob: Promise<void> | null = null;
  private skinWrinklesMissingFor: THREE.Mesh | null = null;
  /** eye-caustics-v1 : table 3D construite une fois à la première demande (partagée entre visages). */
  private eyeCausticsTex: THREE.Data3DTexture | null = null;
  private eyeCausticsJob: Promise<void> | null = null;
  /** eye-pupil-v1 : module chargé à la première demande, et état commun aux deux yeux tant que l'option est active. */
  private pupilModule: typeof import('./eye-pupil') | null = null;
  private pupilJob: Promise<void> | null = null;
  private earJob: Promise<void> | null = null;
  private pupils: PupilReflex | null = null;
  private pupilTime = 0;
  /** hair-breeze-v1 : module chargé à la première demande. */
  private breezeModule: typeof import('./hair-breeze') | null = null;
  private breezeJob: Promise<void> | null = null;
  /** pearl-luster-v1 : matière de nacre, créée à la première demande. */
  private pearl: THREE.MeshPhysicalNodeMaterial | null = null;
  private pearlJob: Promise<void> | null = null;
  /** Tenue quand la coiffure et les sourcils du démarrage sont à l'écran (ou ont échoué). */
  dressed: Promise<void> = Promise.resolve();
  private lightingTurn: Promise<void> = Promise.resolve();
  private hairShadow: HairDeepShadow | null = null;
  private releaseListeners: (() => void)[] = [];
  private hairClock = new HairMotionClock();
  private jewelryClock = new JewelryMotionClock();
  private headPoise = new HeadPoise();
  private eyeApproach = false;
  private paintingFace = new PaintingFaceMotion();
  /** Le dernier contact venait d'un doigt ou d'un stylet : aucun survol n'annonce le suivant. */
  private directPointer = false;
  /** Un appui reçu pendant une transition attend la pose de travail ; `intake.pending` garde ses échantillons et leur heure. */
  private poseGate: WorkPoseGate | null = null;
  private faceClock = new HairMotionClock();
  private faceDirector = new FaceMotionDirector(0x5eed);
  private faceZone: 'eyes' | 'mouth' | null = null;
  private facePinned: Float32Array | null = null;
  private presentedFacePose: Float32Array | null = null;
  /** Tête au départ du défilé : elle suivait peut-être la caméra. */
  private catwalkFrom: HeadAngles = { yaw: 0, pitch: 0 };
  private catwalkBase: { offset: THREE.Vector3; target: THREE.Vector3 } | null = null;
  private shootingTexture: THREE.Texture | null = null;
  /** fx-mood-v1 : décor de l'ambiance de l'Atelier FX, montré quand le Shooting n'impose pas le sien. */
  private fxMoodBackdrop: { texture: THREE.Texture; blur: number } | null = null;
  /** Lumière et éclairage de l'ambiance posée, pour la rétablir après les aperçus d'éclairage. */
  private fxMoodLight: Pick<NonNullable<Parameters<FxMoodTarget['setFxMood']>[0]>, 'light' | 'rig'> | null = null;
  private flashLevel = 0;
  private lastFlashTime = 0;
  private coarsePointer = window.matchMedia('(pointer: coarse)');
  private reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  private faceProfile: FaceProfile = neutralFaceProfile();
  private faceHistory = new FaceProfileHistory();

  constructor(
    private host: HTMLDivElement,
    atlasCanvas: HTMLCanvasElement,
    options: StudioOptions,
    private onChange: (snapshot: StudioSnapshot, hoverOnly?: boolean) => void,
    initialKit?: CosmeticProduct[],
  ) {
    this.options = options;
    if (initialKit) {
      this.look = this.emptyStudy(initialKit);
      this.simulationPlaying = false;
      if (this.look.products.length && !this.look.products.some(p => p.id === this.options.productId)) {
        this.options = { ...this.options, productId: this.look.products[0]!.id };
      }
    }
    if (this.cursorBrush !== options.brush) {
      this.cursorBrush = options.brush;
      this.cursor.material.map?.dispose();
      this.cursor.material.map = cursorTexture(options.brush);
      this.cursor.material.needsUpdate = true;
    }
    this.mirrorCursor.material.map = this.cursor.material.map;
    this.mirrorCursor.material.needsUpdate = true;
    this.atlasCanvas = atlasCanvas;
    // Appliqué juste avant le rendu : redimensionner le canevas après la frame l'efface jusqu'à la suivante, donc il clignote pendant un glissement.
    this.observer = new ResizeObserver(() => {
      this.sizeStale = true;
    });
    const onMotionPreference = () => {
      this.updateMotionPreferences();
      this.emit();
    };
    const onVisibility = () => {
      this.renderRequested = true;
      this.simulationFrame = 0;
      this.lastBudgetFrame = 0;
      this.frameStats.suspend();
      this.suspendHairMotion();
      this.jewelryClock.suspend();
      this.faceClock.suspend();
    };
    this.reducedMotion.addEventListener('change', onMotionPreference);
    document.addEventListener('visibilitychange', onVisibility);
    this.releaseListeners.push(
      () => this.reducedMotion.removeEventListener('change', onMotionPreference),
      () => document.removeEventListener('visibilitychange', onVisibility),
    );
    this.updateMotionPreferences();
  }

  async init() {
    let stagedSurface: Promise<AvatarSurface> | undefined;
    try {
      this.initStartedAt = performance.now();
      this.startupTimings = { initStartMs: 0 };
      const response = await fetch('/assets/canonical/canonical_face_model.obj');
      if (!response.ok) throw new Error(`Maillage indisponible (${response.status}).`);
      this.face = parseCanonicalOBJ(await response.text());
      this.regions = new RegionMasks(this.face);
      this.startupTimings.canonicalMs = +(performance.now() - this.initStartedAt).toFixed(1);
      if (this.disposed) return;
      // Les chargements du visage et du bijou ne dépendent pas du moteur de calcul.
      // startup-progressive-v1 : coiffure, sourcils et préchauffage morphologique viennent après la première image,
      // la coiffure précède les sourcils. Le visage présenté porte déjà le profil enregistré.
      stagedSurface = loadAvatarSurface(
        'metahuman',
        this.face,
        this.options.hairStyle ?? 'bob',
        this.options.metahumanFace,
        this.options.brows ?? 'none',
        () => this.avatarTextures,
        true,
      );
      void stagedSurface.catch(() => {});
      const jewelryLoad = preloadJewelry(this.options.jewelry);
      void jewelryLoad.catch(() => {});
      const liveBrushLoad = import('./live-brush');
      void liveBrushLoad.catch(() => {});
      this.atlas = new PaintAtlas(ATLAS.width, this.regions.mask(this.look), this.regions.gridsFor(this.look));
      this.atlas.configureSimulation(this.look);
      if (!('gpu' in navigator)) throw new Error(WEBGPU_REQUIRED);
      this.renderer = new THREE.WebGPURenderer({ antialias: true, alpha: false });
      this.renderer.setPixelRatio(Math.min(devicePixelRatio, this.renderProfile().pixelRatio));
      this.renderer.setClearColor('#e7e7e3');
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = THREE.PCFShadowMap;
      // Head and hair fit in ±16 units from every key direction; a tighter frustum keeps macro views sharp.
      Object.assign(this.keyLight.shadow.camera, { left: -16, right: 16, top: 16, bottom: -16, near: 0.1, far: 80 });
      const shadowSize = this.renderProfile().shadowMapSize;
      this.keyLight.shadow.mapSize.set(shadowSize, shadowSize);
      this.keyLight.shadow.bias = -0.0001;
      this.keyLight.shadow.normalBias = 0.03;
      this.keyLight.shadow.radius = 3;
      this.renderer.onDeviceLost = info =>
        this.fail(`Connexion au GPU perdue : ${info.message}. Exportez vos gestes puis rechargez le studio.`);
      const rendererReady = this.renderer.init();
      const textureOptions = new URLSearchParams(location.search);
      // shader-prewarm-v1 : prépare le module en parallèle de renderer.init() (cache IndexedDB par clé de build).
      const prewarmModule = textureOptions.get('prewarm') !== '0' ? import('./shader-prewarm').catch(() => null) : null;
      const textureMode = textureOptions.get('textures');
      const colors = textureMode === 'astc8x8' ? 'astc8x8' : textureMode === 'ktx2' ? 'ktx2' : 'off';
      const hair = textureOptions.get('hairTextures') === 'ktx2';
      if (colors !== 'off' || hair) this.avatarTextures = new AvatarKtx2(this.renderer, rendererReady, colors, hair);
      await rendererReady;
      if (this.disposed) {
        this.renderer.dispose();
        return;
      }
      this.startupTimings.rendererInitMs = +(performance.now() - this.initStartedAt).toFixed(1);
      // Three bascule seul vers WebGL2 quand l'adaptateur WebGPU manque : le studio ne le prend plus en charge.
      if (!('isWebGPUBackend' in this.renderer.backend)) throw new Error(WEBGPU_REQUIRED);
      const gpuDevice = (this.renderer.backend as unknown as { device?: GPUDevice }).device;
      if (
        this.options.graphics === 'auto' &&
        this.autoGraphics.level > CONSTRAINED_AUTO_LEVEL &&
        isConstrainedAdapter(gpuDevice?.adapterInfo)
      ) {
        this.autoGraphics.level = CONSTRAINED_AUTO_LEVEL;
        this.renderer.setPixelRatio(Math.min(devicePixelRatio, this.renderProfile().pixelRatio));
        this.applyShadowMapSize();
      }
      if (prewarmModule) {
        const mod = await prewarmModule;
        if (this.disposed) return;
        if (gpuDevice && mod) this.shaderPrewarm = mod.startShaderPrewarm(gpuDevice);
      }
      // En parallèle du chargement du visage ; attendu avant la première compilation de la peau.
      const ringEnvironment = loadRingEnvironment(this.options.lighting);
      const skinNoise = primeSkinNoise(this.renderer).catch(() => {});
      const compute = await probeCompute(this.renderer);
      if (this.disposed) {
        this.renderer.dispose();
        return;
      }
      if (compute.status === 'passed' && new URLSearchParams(location.search).get('paint') !== 'cpu') {
        this.gpu = new GPUPaintAtlas(
          this.renderer,
          ATLAS.width,
          this.atlas.mask,
          this.look,
          undefined,
          this.regions.gridsFor(this.look),
        );
        await this.gpu.warmup();
        if (this.disposed) {
          this.gpu.dispose();
          this.renderer.dispose();
          return;
        }
        this.snapshot.paintingBackend = 'WebGPU compute';
      }
      this.startupTimings.computeWarmupMs = +(performance.now() - this.initStartedAt).toFixed(1);
      this.host.appendChild(this.renderer.domElement);
      this.renderer.domElement.setAttribute(
        'aria-label',
        'Visage 3D. Peignez les zones du produit choisi. Pour tourner, maintenez Espace ou utilisez le clic droit.',
      );
      this.renderer.domElement.setAttribute('role', 'img');
      if (!this.gpu) this.cpuTextures = new CpuPaintTextures();
      this.debugTex = paintTexture(regionDebugPixels(this.atlas.mask, 'regions'));
      // The studio shows the MetaHuman only; the canonical surface stays for the qualification harnesses.
      const surface = await stagedSurface;
      await jewelryLoad;
      await skinNoise;
      const ring = await ringEnvironment;
      if (this.disposed) return;
      this.startupTimings.avatarSurfaceMs = +(performance.now() - this.initStartedAt).toFixed(1);
      stagedSurface = undefined;
      this.intake.gate.startup = true;
      this.adoptSurface(surface, true);
      // La lumière clé accompagne la pose de tête (quelques degrés) : les ombres mises en cache restent exactes pendant le mouvement.
      this.headPoise.add(this.keyLight, this.keyLight.target);
      this.scene.add(this.headPoise);
      this.lighting = new StudioLighting(this.renderer, this.scene, this.camera, this.keyLight);
      this.lighting.onBeforeRender = () => this.updateSkinWrinkles();
      // Installs the key light's shadow filter: before any material is compiled.
      this.hairShadow = new HairDeepShadow(this.renderer, this.keyLight);
      if (ring) this.lighting.installRingEnvironment(ring);
      this.lighting.apply(this.shownLighting());
      await this.syncFaceShadow();
      if (this.disposed) return;
      this.cursor.visible = false;
      this.mirrorCursor.visible = false;
      this.cursor.renderOrder = 10;
      this.mirrorCursor.renderOrder = 10;
      this.scene.add(this.cursor);
      this.scene.add(this.mirrorCursor);
      const { LiveBrush } = await liveBrushLoad;
      if (this.disposed) return;
      this.liveBrush = new LiveBrush();
      this.liveBrush.root.visible = false;
      this.scene.add(this.liveBrush.root);
      this.liveBrush.setBrush(this.options.brush);
      this.syncLiveBrushAppearance();
      this.camera.position.set(0, -0.6, 39);
      this.camera.lookAt(0, -0.6, 2);
      this.controls = new OrbitControls(this.camera, this.renderer.domElement);
      this.controls.addEventListener('change', () => {
        this.renderRequested = true;
      });
      this.controls.target.set(0, -0.6, 2);
      this.controls.minDistance = 14;
      this.controls.maxDistance = 65;
      this.controls.minPolarAngle = Math.PI * 0.2;
      this.controls.maxPolarAngle = Math.PI * 0.8;
      this.controls.enablePan = false;
      this.controls.enableDamping = false;
      this.updateControls();
      this.view('front');
      this.bindEvents();
      this.observer.observe(this.host);
      this.resize();
      let adapter = 'Informations non exposées';
      if ('device' in this.renderer.backend) {
        const device = this.renderer.backend.device as GPUDevice;
        const onGPUError = (event: GPUUncapturedErrorEvent) => {
          if (!this.disposed)
            this.fail(
              `Le GPU a refusé un programme de rendu : ${event.error.message}. Exportez vos gestes puis rechargez le studio.`,
            );
        };
        device.addEventListener('uncapturederror', onGPUError);
        this.releaseListeners.push(() => device.removeEventListener('uncapturederror', onGPUError));
        void device.lost.then(info => {
          if (!this.disposed)
            this.fail(
              `Connexion au GPU perdue : ${info.message || info.reason}. Exportez vos gestes puis rechargez le studio.`,
            );
        });
        const info = device.adapterInfo;
        adapter =
          [info?.vendor, info?.architecture, info?.device, info?.description].filter(Boolean).join(' · ') ||
          'Adaptateur WebGPU';
      }
      this.snapshot = { ...this.snapshot, backend: 'WebGPU', compute, adapter };
      this.refresh();
      // Le tiroir d'une étape mémorisée est déjà ouvert : le premier visage prend sa place définitive, sans glisser
      // sous le pinceau à la fin du chargement.
      this.viewInsetShown = this.viewInsetTarget;
      this.applyViewOffset();
      this.arriving = true;
      surface.fetchHairAhead(this.options.hairStyle ?? 'bob');
      await this.prepareShaders('first-face');
      await surface.skinPreview?.settleArrived();
      if (this.disposed) return;
      this.startupTimings.firstFaceShadersMs = +(performance.now() - this.initStartedAt).toFixed(1);
      // startup-early-brush-v1 : le pinceau est prêt avec le visage.
      this.intake.gate.startup = false;
      this.snapshot.ready = true;
      this.shaderPrewarm?.shown();
      this.autoGraphics.reset(performance.now());
      this.intake.settle();
      this.emit();
      this.renderer.setAnimationLoop(time => this.frame(time));
      // L'étude s'ouvre et le pinceau sert dès maintenant ; ce qui demande la coiffure attend `dressed`.
      this.dressed = this.completeStartup(surface).catch(error => {
        if (!this.disposed) this.fail(error instanceof Error ? error.message : String(error));
      });
    } catch (error) {
      if (!this.disposed) this.fail(error instanceof Error ? error.message : String(error));
    } finally {
      if (stagedSurface)
        void stagedSurface.then(
          surface => surface.dispose(),
          () => {},
        );
    }
  }

  /**
   * startup-early-brush-v1 : le visage est à l'écran et se maquille. Coiffure et sourcils se préparent masqués, par
   * tranches et jamais pendant un trait, se compilent sans arrêter les images, puis paraissent entre deux traits.
   */
  private async completeStartup(surface: AvatarSurface) {
    const current = () => !this.disposed && !this.snapshot.error && this.surface === surface;
    this.syncHair();
    this.scheduleProductPrewarm(1500, true);
    const skin = surface.skinPreview?.settle(
      () => this.betweenStrokes(),
      () => {
        if (!current()) return;
        this.renderRequested = true;
        this.emit();
      },
    );
    try {
      await surface.loadAppearance(this.options.hairStyle ?? 'bob', this.options.brows ?? 'none', {
        pace: () => this.betweenStrokes(),
        compile: (root, hair) => this.compileUnseen(root, hair),
        shown: () => {
          if (!current()) return;
          this.renderRequested = true;
          // Le chargement ne se déclare fini qu'une fois la pièce posée.
          setTimeout(() => current() && this.emit(), 0);
        },
      });
      if (!current()) return;
      this.startupTimings.appearanceMs = +(performance.now() - this.initStartedAt).toFixed(1);
      await this.warmAlternateProfile();
      await skin;
    } finally {
      this.arriving = false;
      if (!this.disposed && this.surface === surface) {
        this.syncVellus();
        this.syncSkinWrinkles();
        this.syncEyeCaustics();
        this.syncEyePupil();
        this.syncEarLight();
        this.syncHairBreeze();
        this.syncHair();
        this.emit();
      }
    }
    if (!current()) return;
    this.startupTimings.interactiveShadersMs = +(performance.now() - this.initStartedAt).toFixed(1);
    // Une coupe ou des sourcils changés entre-temps.
    this.updateHair();
    // Figer le neutre avant le premier geste de coiffage. Les 26 champs de déformation
    // ne servent qu’à l’éditeur de visage et peuvent se préparer pendant les temps morts.
    void surface.warmupMorphologyIdle().catch(error => {
      if (current()) this.fail(String(error));
    });
  }
  /** Une image exportée montre le personnage complet : coiffure, sourcils et peau définitive. */
  private surfaceLoading() {
    return this.surface.hairLoading || this.surface.browLoading || this.surface.skinLoading;
  }
  /** Attend la fin des shaders, d'une opération ou d'une zone en préparation, et des matières avec `surface`. */
  private settled(signal: AbortSignal, timeoutMs: number, surface = false) {
    const { gate } = this.intake;
    return waitWhileLoading(
      () => gate.waits || !!gate.layer || (surface && this.surfaceLoading()),
      signal,
      () => {
        if (this.disposed || this.snapshot.error) throw new Error(this.refusal());
      },
      timeoutMs,
    );
  }
  /** Rend la main au navigateur, puis attend la fin de l'appui en cours : aucune tranche ne coupe un trait. */
  private async betweenStrokes() {
    do await new Promise(resolve => setTimeout(resolve, 0));
    while (!this.disposed && this.intake.pointerId !== null);
  }
  /** Une préparation d'éclairage à la fois : celle d'un réglage attend celle d'une pièce qui arrive, et l'inverse. */
  private prepareLighting(ao?: boolean, arriving?: THREE.Object3D): Promise<void> {
    const job = this.lightingTurn.then(async () => {
      if (!this.disposed && !this.snapshot.error) await this.lighting!.prepare(ao, arriving);
    });
    this.lightingTurn = job.catch(() => {});
    return job;
  }
  private async compileUnseen(root: THREE.Object3D, hair?: ShadowHair & { root: THREE.Object3D }) {
    this.startupTimings.unseenCompiles = (this.startupTimings.unseenCompiles ?? 0) + 1;
    await this.prepareLighting(undefined, root);
    // L'intensité de l'ombre reste nulle tant qu'aucune coupe n'est affichée : elle ne compte pas ici.
    const shading = this.options.hairShading ?? 'hair-shading-v12';
    if (!hair || this.disposed || !isFibreModel(shading) || !this.keyLight.castShadow) return;
    await this.betweenStrokes();
    if (!this.disposed) await this.hairShadow?.prepare(this.scene, hair, this.hairOccluder);
  }
  /** hair-head-occlusion-v1 : la tête masque la lumière clé pour les cheveux seulement. */
  private get hairOccluder() {
    return this.surface.id === 'metahuman' ? this.mesh : null;
  }
  /** Auto peut basculer les ombres de contact après un geste : cette variante se compile aussi, sans arrêter les images. */
  private async warmAlternateProfile() {
    if (this.options.graphics !== 'auto' || !lightingSettings(this.options).ambientOcclusion) return;
    const alternate = !this.shownLighting().ambientOcclusion;
    await this.prepareLighting(alternate);
    await this.betweenStrokes();
    if (this.disposed || this.snapshot.error || this.shaderPreparation) return;
    // Les quads de sortie aussi ; la seconde image, présentée dans la même tâche, est la seule visible.
    this.lighting!.render(alternate);
    this.lighting!.render();
  }
  private adoptSurface(surface: AvatarSurface, deferred = false) {
    try {
      surface.setFaceProfile(this.faceProfile);
    } catch (error) {
      surface.dispose();
      throw error;
    }
    surface.setJewelry(this.options.jewelry);
    if (surface.jewelry)
      surface.jewelry.onLoad = () => {
        if (this.surface === surface && !this.disposed) {
          this.snapshot.avatarBytes = surface.bytes;
          this.snapshot.triangles = surface.triangles;
          this.dirty = true;
          this.emit();
        }
      };
    if (this.surface) {
      this.surface.root.removeFromParent();
      this.surface.dispose();
    }
    this.shadePreview?.dispose();
    this.shadePreview = null;
    this.surface = surface;
    this.presentedFacePose = null;
    if (this.gpu) this.markPaintChanged();
    this.updateControls();
    this.jewelryClock = new JewelryMotionClock();
    surface.onBeforeHairChange = () => {
      if (this.surface === surface && this.snapshot.ready) {
        this.retainStageFrame();
        this.needsShaderPreparation = true;
      }
    };
    surface.onHairChange = staged => {
      if (this.surface === surface) {
        this.surface.visibleHair?.tracker?.suspend();
        if (!this.snapshot.hairMotionEnabled) this.surface.resetHairMotion();
        this.syncHair();
        // La passe du filtre temporel tournait déjà sans mèche : son histoire repart à vide.
        if (staged) this.lighting?.resetHairTemporal();
        else this.needsShaderPreparation = true;
        this.emit();
      }
    };
    surface.onHairMapsChange = () => {
      if (this.surface === surface) this.renderRequested = true;
    };
    surface.hairRender = this.options.hairRender ?? 'cards';
    if (deferred) this.syncHair();
    else this.updateHair();
    this.mesh = surface.paintMesh as THREE.Mesh<THREE.BufferGeometry, THREE.MeshPhysicalNodeMaterial>;
    this.mesh.material.side = surface.id === 'canonical' ? THREE.DoubleSide : THREE.FrontSide;
    this.mesh.receiveShadow = surface.id === 'metahuman';
    this.castFaceShadow();
    this.mesh.material.clearcoatRoughness = 0.08;
    this.connectPaintMaterial();
    this.headPoise.rest();
    this.eyeApproach = false;
    this.paintingFace.resetContact();
    this.poseGate = null;
    this.scene.add(this.headPoise);
    this.headPoise.add(surface.root);
    surface.root.updateWorldMatrix(true, true);
    this.snapshot.avatar = surface.id;
    this.snapshot.avatarBytes = surface.bytes;
    this.snapshot.triangles = surface.triangles;
    this.snapshot.metahumanFace = surface.metahumanFace;
    this.needsShaderPreparation = true;
  }
  private applyFaceProfile(profile: FaceProfile) {
    this.surface.setFaceProfile(profile);
    this.faceProfile = structuredClone(profile);
    this.snapshot.faceProfile = structuredClone(profile);
    this.cursor.visible = false;
    this.hideLiveBrush();
    this.dirty = true;
  }
  /** Faux quand une préparation en cours empêche le changement. */
  setFaceProfile(source: FaceProfile, preview = false): boolean {
    if (!this.snapshot.ready || this.intake.gate.locks || this.snapshot.error) return false;
    const profile = parseFaceProfile(source);
    if (JSON.stringify(profile) === JSON.stringify(this.faceProfile)) return true;
    this.finishStroke();
    this.intake.pointerId = null;
    if (!preview) this.commitFaceEdit();
    const previous = structuredClone(this.faceProfile);
    this.applyFaceProfile(profile);
    if (preview) this.faceHistory.preview(previous);
    else this.faceHistory.record(previous);
    this.emitFaceHistory();
    return true;
  }
  commitFaceEdit() {
    this.faceHistory.commit(this.faceProfile);
    this.emitFaceHistory();
  }
  undoFace() {
    if (!this.canMutate()) return;
    this.finishStroke();
    this.intake.pointerId = null;
    this.commitFaceEdit();
    const previous = this.faceHistory.undo(this.faceProfile);
    if (!previous) return;
    this.applyFaceProfile(previous);
    this.emitFaceHistory();
  }
  redoFace() {
    if (!this.canMutate()) return;
    this.finishStroke();
    this.intake.pointerId = null;
    this.commitFaceEdit();
    const next = this.faceHistory.redo(this.faceProfile);
    if (!next) return;
    this.applyFaceProfile(next);
    this.emitFaceHistory();
  }
  private emitFaceHistory() {
    this.snapshot.canUndoFace = this.faceHistory.canUndo;
    this.snapshot.canRedoFace = this.faceHistory.canRedo;
    if (this.snapshot.ready) this.emit();
  }
  private updateBrows() {
    const surface = this.surface;
    void surface.setBrows(this.options.brows ?? 'none').then(() => {
      if (this.surface === surface && !this.disposed) {
        this.syncHair();
        this.emit();
      }
    });
  }
  private updateHair() {
    this.surface.hairRender = this.options.hairRender ?? 'cards';
    void this.surface.setHair(this.options.hairStyle ?? 'bob');
    this.syncHair();
  }
  private syncHair() {
    this.updateHairShading();
    const shown = this.surface.hairStyle;
    this.snapshot.hairStyle = this.options.hairStyle ?? 'bob';
    this.snapshot.hairShown = shown;
    // startup-progressive-v1 : la coiffure mémorisée compte comme en chargement tant que la finition n'est pas faite.
    this.snapshot.hairLoading =
      this.surface.hairLoading || (this.arriving && shown === 'none' && (this.options.hairStyle ?? 'bob') !== 'none');
    this.snapshot.hairError = this.surface.hairError;
    const strands = this.surface.visibleHair;
    this.snapshot.hairRender = !strands?.wantsStrands(this.options.hairRender ?? 'cards')
      ? 'cards'
      : strands.strandsShown
        ? 'strands'
        : strands.strandsMissing
          ? 'missing'
          : 'cards';
    this.snapshot.hairTriangles = this.surface.hairTriangles;
    this.snapshot.triangles = this.surface.triangles;
    this.snapshot.avatarBytes = this.surface.bytes;
    // Without hair, the shadow is faded out instead of switched off: toggling castShadow back on left compiled
    // materials with a disposed ShadowNode (bob → none → bob stopped the studio, three 0.186).
    this.keyLight.castShadow = this.surface.id === 'metahuman';
    this.keyLight.shadow.intensity = shown !== 'none' || this.faceShadowOn ? 1 : 0;
    this.dirty = true;
  }
  /** face-shadow-v1 : charge le filtre au premier usage, puis l'échange ; les matériaux éclairés se recompilent. */
  private async syncFaceShadow() {
    const on = this.options.faceShadow === 'face-shadow-v1';
    if (on === this.faceShadowOn) return this.syncGlintShadow();
    const filter = on ? (await import('./face-shadow')).faceShadow : null;
    // L'option a pu changer pendant le chargement : seul le dernier choix compte.
    if (this.disposed || !this.lighting || on === this.faceShadowOn) return;
    if (on !== (this.options.faceShadow === 'face-shadow-v1')) return;
    this.retainStageFrame();
    this.faceShadowOn = on;
    this.lighting.setFaceShadow(filter);
    this.castFaceShadow();
    this.keyLight.shadow.intensity = on || this.surface.visibleHair ? 1 : 0;
    this.glintFilter = filter;
    this.syncGlintShadow();
    this.needsShaderPreparation = true;
    this.renderRequested = true;
  }
  /** glint-shadow-v1 : les paillettes suivent les ombres du visage ; leurs seuls matériaux sont reconstruits. */
  private syncGlintShadow() {
    const filter = this.options.glintShadow === 'off' ? null : this.glintFilter;
    if (!!filter === !!this.sparkleLight.shadow) return;
    const onSkin = this.sparkleActive(),
      shown = !!this.mesh && (onSkin || !!this.fxScene?.attached);
    // L'image retenue se prend avant l'échange : après, les nouveaux shaders ne sont pas encore prêts.
    if (shown) this.retainStageFrame();
    this.sparkleLight.shadow = filter?.glints(this.keyLight) ?? null;
    if (!shown) return;
    if (onSkin) this.connectPaintMaterial();
    else this.syncMakeupFx();
    this.needsShaderPreparation = true;
    this.renderRequested = true;
  }
  /** La peau ne projette dans la carte d'ombre qu'avec l'option : sinon la carte garde les seuls bijoux. */
  private castFaceShadow() {
    if (!this.mesh) return;
    const on = this.faceShadowOn && this.surface.id === 'metahuman';
    this.mesh.castShadow = on;
    // La face éclairée, pas l'envers : le visage est une surface ouverte.
    this.mesh.material.shadowSide = on ? THREE.FrontSide : null;
  }
  /** Éclairage réglé, borné par le niveau graphique : un niveau bas n'efface pas la préférence d'ombres de contact. */
  private renderProfile() {
    return this.options.graphics === 'auto' ? this.autoGraphics.profile : graphicsProfile(this.options.graphics);
  }
  private shownLighting() {
    const settings = lightingSettings(this.options);
    return { ...settings, ambientOcclusion: settings.ambientOcclusion && this.renderProfile().ambientOcclusion };
  }
  private updateHairShading() {
    const model = this.options.hairShading ?? 'hair-shading-v12',
      tint = this.options.hairTint ?? 'brown';
    this.surface.setHairShading(model);
    setHairTint(tint);
    setHairColor(this.options.hairColor, tint);
    setHairShadingModel(model);
    const appearance = setHairAppearance(this.options.hairDensity, this.options.hairRoughness);
    if (this.surface.visibleHair?.setHairline(this.options.hairline)) {
      this.renderRequested = true;
    }
    this.surface.visibleHair?.setDensity(appearance.density);
    this.surface.visibleHair?.setFibres(
      fibreAmount(this.options.hairFibres) * this.renderProfile().fibres,
      this.options.hairFibreMode ?? 'full',
    );
    this.snapshot.hairFibres = fibreAmount(this.options.hairFibres);
    this.snapshot.hairFibreCount = this.surface.visibleHair?.fibreCount ?? 0;
    this.snapshot.hairTriangles = this.surface.hairTriangles;
    this.snapshot.triangles = this.surface.triangles;
    this.snapshot.hairDensity = appearance.density;
    this.snapshot.hairRoughness = appearance.roughness;
    setBrowTint(this.options.browTint ?? 'hair', tint);
    this.snapshot.hairShading = model;
    this.snapshot.hairTint = tint;
  }
  private pointerPressure(e: PointerEvent) {
    return this.options.pressure * (e.pointerType === 'pen' && e.pressure > 0 ? e.pressure : 1);
  }
  private hideLiveBrush() {
    if (!this.liveBrush) return;
    this.liveBrush.root.visible = false;
    this.liveBrush.resetDynamics();
  }
  private syncLiveBrushAppearance() {
    if (!this.liveBrush) return;
    const product = this.look.products.find(p => p.id === this.options.productId) ?? this.look.products[0];
    if (!product) {
      this.liveBrush.setAppearance(null, 0);
      return;
    }
    if (this.options.tool === 'deposit') {
      const charge =
        this.options.brushUnlimited && !this.active ? (this.options.brushLoad ?? 0.65) : this.brushReserve(product.id);
      this.liveBrush.setAppearance(product.parameters.opticalTintLinear, charge);
    } else if (this.options.tool === 'smudge' && this.snapshot.blenderReserve > 0) {
      this.liveBrush.setAppearance(product.parameters.opticalTintLinear, this.snapshot.blenderReserve);
    } else {
      this.liveBrush.setAppearance(null, 0);
    }
  }
  private updateEyeColor() {
    const { left, right } = resolveEyeColors(this.options.eyeColor, this.options.eyeColorRight);
    setEyeColors(left, right);
    this.snapshot.eyeColor = left;
    this.snapshot.eyeColorRight = this.options.eyeColorRight ?? null;
  }
  /** Deep opacity map of the visible hair, from the key light, before the frame that uses it. */
  private renderHairShadow() {
    const hair = this.surface.visibleHair;
    if (hair) {
      hair.updateDetail(this.camera, this.host.clientHeight || 800);
      this.snapshot.hairFibreCount = hair.fibreCount;
      this.snapshot.hairTriangles = hair.triangles;
      this.snapshot.triangles = this.surface.triangles;
    }
    const shading = this.options.hairShading ?? 'hair-shading-v12';
    // startup-progressive-v1 : la coiffure attendue fixe déjà la passe principale (MRT du filtre temporel), sinon la
    // scène entière se recompilerait à son arrivée. Sans mèche affichée, le masque est nul et l'histoire inutilisée.
    const awaitedHair = this.arriving && (this.options.hairStyle ?? 'bob') !== 'none';
    this.lighting?.setHairTemporal(
      hasTemporalHair(shading) && (!!hair || awaitedHair),
      hair?.root.uuid ?? '',
      hair?.animationTime ?? 0,
      this.camera,
      hair?.root.matrixWorld,
      hasCameraHair(shading),
    );
    this.hairShadow?.render(
      this.scene,
      hair && this.keyLight.castShadow && this.keyLight.shadow.intensity > 0 ? hair : null,
      isFibreModel(shading),
      this.hairOccluder,
    );
  }
  private suspendHairMotion() {
    this.hairClock.suspend();
    this.surface?.visibleHair?.tracker?.suspend();
  }
  private syncHairBreeze() {
    const wanted = this.options.hairBreeze === 'hair-breeze-v1';
    if (this.breezeModule) this.breezeModule.setHairBreeze(wanted);
    else if (wanted && !this.arriving)
      this.breezeJob ??= import('./hair-breeze')
        .then(async module => {
          await this.betweenStrokes();
          if (this.disposed) return;
          this.breezeModule = module;
          this.syncHairBreeze();
        })
        .catch((error: unknown) => console.error('Courant d’air indisponible', error))
        .finally(() => (this.breezeJob = null));
  }
  private updateMotionPreferences() {
    this.syncHairBreeze();
    this.renderRequested = true;
    const hairEnabled = hairMotionEnabled(this.options.hairMotion, this.reducedMotion.matches);
    if (!hairEnabled) {
      this.suspendHairMotion();
      this.surface?.resetHairMotion();
    }
    this.snapshot.hairMotionEnabled = hairEnabled;
    const enabled = jewelryMotionEnabled(this.options.jewelryMotion, this.reducedMotion.matches);
    if (enabled !== this.snapshot.jewelryMotionEnabled) this.jewelryClock.suspend();
    this.snapshot.jewelryMotionEnabled = enabled;
    this.snapshot.faceMotionEnabled = faceMotionEnabled(this.options.faceMotion, this.reducedMotion.matches);
    if (!this.snapshot.faceMotionEnabled && this.intake.pointerId === null) this.headPoise.rest();
  }
  private syncSkinModels(options = this.options) {
    this.surface.setSkinDetails(options.skinDetails ?? true);
    this.surface.setSkinShading((options.skinShading ?? true) && this.renderProfile().skinShading);
    this.surface.setEyeShading(options.eyeShading ?? true);
    this.surface.setSkinSubsurface(options.skinSubsurface ?? 'skin-sss-v1');
    this.surface.setLipMicrofold(options.lipMicrofold ?? 'off');
    this.surface.setSkinSebum(options.skinSebum ?? 'off');
    this.surface.setLashShadow(options.lashShadow ?? 'off');
    this.surface.setPowderGrain(options.powderGrain ?? 'off');
    this.syncVellus();
    this.syncSkinWrinkles();
    this.syncEyeCaustics();
    this.syncEyePupil();
    this.syncEarLight();
    this.syncPearlLuster();
    const { surface } = this;
    void surface.setLidFold(options.lidFold ?? 'off').then(changed => {
      if (!changed || this.disposed || this.surface !== surface) return;
      surface.animateFace(
        this.facePinned ?? this.faceDirector.weights,
        lidClosure(this.facePinned ?? this.faceDirector.weights),
      );
      this.renderRequested = true;
    });
    this.surface.setTearModel(options.tearModel ?? 'tear-line-v1');
    if (this.surface.setTshirt(options.tshirt ?? 'off')) this.snapshot.triangles = this.surface.triangles;
  }
  /**
   * skin-vellus-v1 : les poils arrivent masqués, compilés avant de paraître. Rien n'est chargé tant que l'option est à
   * zéro, ni pendant l'arrivée de la coiffure et des sourcils.
   */
  private syncVellus() {
    const { mesh, surface } = this,
      amount = surface?.id === 'metahuman' ? (this.options.skinVellus ?? 0) : 0;
    if (!mesh) return;
    if (this.vellus && !this.vellus.fits(mesh)) {
      this.vellus.dispose();
      this.vellus = null;
    }
    if (this.vellusJob) return;
    const visible = amount > 0 && this.options.view === 'material';
    if (this.vellus) {
      if (amount > 0) this.vellus.set(amount);
      this.vellus.show(visible);
      this.renderRequested = true;
    } else if (visible && !this.arriving && this.lighting) {
      const current = () => !this.disposed && this.mesh === mesh;
      this.vellusJob = import('./skin-vellus')
        .then(async ({ SkinVellus }) => {
          await this.betweenStrokes();
          if (!current()) return;
          const scale = new THREE.Vector3(),
            perMetre = surface.root.getWorldScale(scale).x / mesh.getWorldScale(new THREE.Vector3()).x;
          const vellus = new SkinVellus(mesh, this.face, perMetre, browMelanin);
          this.vellus = vellus;
          vellus.show(false);
          await this.compileUnseen(vellus.object);
        })
        .catch((error: unknown) => console.error('Duvet indisponible', error))
        .finally(() => {
          this.vellusJob = null;
          if (!this.disposed && this.vellus) this.syncVellus();
        });
    }
  }
  private syncSkinWrinkles() {
    const { mesh, surface } = this,
      wanted =
        surface?.id === 'metahuman' &&
        this.options.skinWrinkles === 'skin-wrinkles-v1' &&
        this.options.view === 'material';
    if (!mesh || !surface) return;
    if (this.skinWrinkles && !this.skinWrinkles.fits(mesh)) {
      this.skinWrinkles.dispose();
      this.skinWrinkles = null;
    }
    if (!wanted) {
      surface.setSkinMaps(null, null);
      this.renderRequested = true;
      return;
    }
    if (this.skinWrinkles) {
      this.renderRequested = true;
      return;
    }
    if (this.skinWrinklesJob || this.arriving || surface.skinLoading || this.skinWrinklesMissingFor === mesh) return;
    const source = surface.skinSource,
      base = surface.skinBaseMaps;
    if (!source || !base) return;
    const current = () => !this.disposed && this.mesh === mesh && this.surface === surface;
    this.skinWrinklesJob = import('./skin-wrinkles')
      .then(async ({ SkinWrinkles, loadSkinWrinkles }) => {
        const assets = await loadSkinWrinkles(
          source.directory,
          surface.geometrySha256,
          source.colorSha256,
          source.normalSha256,
        );
        if (!current()) {
          if (assets) {
            assets.cm1.dispose();
            assets.cm3.dispose();
            assets.wm1.dispose();
            assets.wm3.dispose();
            assets.maskA.dispose();
            assets.maskB.dispose();
          }
          return;
        }
        if (!assets) {
          this.skinWrinklesMissingFor = mesh;
          return;
        }
        await this.betweenStrokes();
        if (!current()) {
          assets.cm1.dispose();
          assets.cm3.dispose();
          assets.wm1.dispose();
          assets.wm3.dispose();
          assets.maskA.dispose();
          assets.maskB.dispose();
          return;
        }
        const wrinkles = new SkinWrinkles(mesh, base.color, base.normal, assets);
        await wrinkles.compile(this.renderer);
        if (!current()) {
          wrinkles.dispose();
          return;
        }
        this.skinWrinkles = wrinkles;
      })
      .catch((error: unknown) => console.error('Plis d’expression indisponibles', error))
      .finally(() => {
        this.skinWrinklesJob = null;
        if (!this.disposed && this.skinWrinkles) this.syncSkinWrinkles();
      });
  }
  /** pearl-luster-v1 : une seule matière pour les perles des bijoux et celles posées sur la peau. */
  private syncPearlLuster() {
    if (!this.surface) return;
    const wanted = this.options.pearlLuster === 'pearl-luster-v1';
    if (wanted && !this.pearl) {
      this.pearlJob ??= import('./pearl-luster')
        .then(({ pearlLusterMaterial }) => {
          if (this.disposed) return;
          this.pearl = pearlLusterMaterial();
          this.syncPearlLuster();
        })
        .catch((error: unknown) => console.error('Nacre indisponible', error))
        .finally(() => (this.pearlJob = null));
      return;
    }
    if (this.surface.jewelry?.setPearl(wanted ? this.pearl : null)) this.needsShaderPreparation = true;
    this.renderRequested = true;
  }
  private syncEyeCaustics() {
    const { surface } = this,
      wanted = surface?.eyeShadingAvailable && this.options.eyeCaustics === 'eye-caustics-v1';
    if (!surface || !surface.eyeShadingAvailable) return;
    if (!wanted) {
      surface.setEyeCaustics(null, false);
      this.renderRequested = true;
      return;
    }
    if (this.eyeCausticsTex) {
      if (surface.setEyeCaustics(this.eyeCausticsTex, true)) this.needsShaderPreparation = true;
      this.renderRequested = true;
      return;
    }
    if (this.eyeCausticsJob || this.arriving) return;
    this.eyeCausticsJob = import('./eye-caustics')
      .then(async ({ eyeCausticsTexture }) => {
        await this.betweenStrokes();
        if (this.disposed) return;
        this.eyeCausticsTex = eyeCausticsTexture();
      })
      .catch((error: unknown) => console.error('Caustiques de cornée indisponibles', error))
      .finally(() => {
        this.eyeCausticsJob = null;
        if (!this.disposed && this.eyeCausticsTex) this.syncEyeCaustics();
      });
  }
  /** ear-light-v1 : l'épaisseur des oreilles se mesure au premier usage de chaque visage, entre deux gestes. */
  private syncEarLight() {
    const { surface } = this,
      wanted = this.options.earLight === 'ear-light-v1' && surface?.id === 'metahuman';
    if (!surface) return;
    if (!wanted || surface.earLightReady) {
      if (surface.showEarLight(wanted)) {
        this.retainStageFrame();
        this.needsShaderPreparation = this.renderRequested = true;
      }
      return;
    }
    if (this.earJob || this.arriving) return;
    const pace = () => this.betweenStrokes();
    let ready = false;
    this.earJob = import('./ear-light')
      .then(async module => {
        await pace();
        if (!this.disposed && this.surface === surface) ready = await surface.prepareEarLight(module, pace);
      })
      .catch((error: unknown) => console.error('Oreilles à contre-jour indisponibles', error))
      .finally(() => {
        this.earJob = null;
        // Un autre visage a pu arriver pendant la mesure.
        if (!this.disposed && (ready || this.surface !== surface)) this.syncEarLight();
      });
  }
  private syncEyePupil() {
    const { surface, pupilModule } = this;
    if (!surface?.eyeShadingAvailable) return;
    if (this.options.eyePupil !== 'eye-pupil-v1') {
      this.pupils = null;
      if (surface.setEyePupil(null)) this.needsShaderPreparation = this.renderRequested = true;
      return;
    }
    if (pupilModule) {
      if (!this.pupils) this.pupils = new pupilModule.PupilReflex(pupilModule.eyeLux(this.lighting!.eyeLight));
      if (surface.setEyePupil(pupilModule.pupilWarp(pupilModule.drawnPupil(surface.metahumanFace))))
        this.needsShaderPreparation = true;
      this.renderRequested = true;
      return;
    }
    if (this.pupilJob || this.arriving) return;
    this.pupilJob = import('./eye-pupil')
      .then(async module => {
        await this.betweenStrokes();
        if (!this.disposed) this.pupilModule = module;
      })
      .catch((error: unknown) => console.error('Pupilles sensibles à la lumière indisponibles', error))
      .finally(() => {
        this.pupilJob = null;
        if (!this.disposed && this.pupilModule) this.syncEyePupil();
      });
  }
  /** Les pupilles rejoignent la lumière affichée ; le rendu continue jusqu'à leur arrivée. */
  private stepPupils(time: number) {
    const { pupils, pupilModule } = this,
      seconds = Math.min(0.1, Math.max(0, (time - this.pupilTime) / 1000));
    this.pupilTime = time;
    if (!pupils || !pupilModule) return;
    if (pupils.aim(pupilModule.eyeLux(this.lighting!.eyeLight))) {
      if (this.reducedMotion.matches) pupils.settle();
      else pupils.step(seconds);
      this.renderRequested = true;
    }
    pupilModule.setShownPupil(pupils.radiusUV);
  }
  /** Image hors de la boucle : pupilles déjà à leur taille. La prochaine image normale remet celles de la scène. */
  private settledPupils() {
    const { pupils, pupilModule } = this;
    if (pupils && pupilModule)
      pupilModule.setShownPupil(new pupilModule.PupilReflex(pupilModule.eyeLux(this.lighting!.eyeLight)).radiusUV);
  }
  private updateSkinWrinkles() {
    const { mesh, surface, skinWrinkles } = this;
    if (!mesh || !surface || surface.id !== 'metahuman') return;
    const active =
      this.options.skinWrinkles === 'skin-wrinkles-v1' &&
      this.options.view === 'material' &&
      !!skinWrinkles &&
      skinWrinkles.fits(mesh);
    if (!active) {
      surface.setSkinMaps(null, null);
      return;
    }
    const { color, normal } = skinWrinkles.update(this.renderer, surface.currentFaceWeights);
    surface.setSkinMaps(color, normal);
  }
  private connectPaintMaterial() {
    this.needsShaderPreparation = true;
    this.syncSkinBoundary();
    this.surface.setEyelashes(this.options.eyelashes);
    this.surface.setLashPicking(
      this.look.products.find(p => p.id === this.options.productId)?.surfaceCosmetic?.kind === 'mascara',
    );
    this.surface.setFreckles(this.options.freckles);
    this.surface.setVitiligo(this.options.vitiligo);
    this.syncSkinModels();
    this.updateEyeColor();
    this.updateHairShading();
    bindPaintMaterial(this.mesh.material, this.surface, {
      gpu: this.gpu,
      view: this.options.view,
      cpu: this.cpuTextures,
      debugTex: this.debugTex,
      overlayKM: this.overlayKM,
      outlines: this.outlinesActive() ? this.ensureZoneOutlines() : null,
      sparkle: this.sparkleActive() ? this.sparkleLight : null,
    });
    this.outlinesBound = this.outlinesActive();
    this.syncZoneOutlines();
    this.syncChallengeHeatmap();
    this.fxScene?.overlay?.detach();
    this.syncMakeupFx();
  }
  /** Same look on another surface; for the MetaHuman, `metahumanFace` picks the face. */
  async switchAvatar(id: AvatarId, metahumanFace: MetaHumanFaceId = this.options.metahumanFace ?? 'makeup-neutral') {
    if (!this.canMutate()) return this.refusal();
    this.intake.cancelRetained('Geste annulé pendant le chargement : le personnage a changé.');
    if (id === this.surface.id && (id === 'canonical' || metahumanFace === this.surface.metahumanFace)) return null;
    const wasPlaying = this.simulationPlaying;
    this.simulationPlaying = false;
    this.finishStroke();
    this.clearExpression();
    this.hideChallengeHeatmap();
    this.intake.pointerId = null;
    this.cursor.visible = false;
    this.hideLiveBrush();
    this.retainStageFrame();
    this.snapshot.ready = false;
    this.emit();
    try {
      const surface = await loadAvatarSurface(
        id,
        this.face,
        this.options.hairStyle ?? 'bob',
        metahumanFace,
        this.options.brows ?? 'none',
        () => this.avatarTextures,
      );
      if (this.disposed) {
        surface.dispose();
        return null;
      }
      // Une pièce du visage précédent peut encore compiler.
      await this.lightingTurn;
      this.adoptSurface(surface);
      this.view('front');
      this.dirty = true;
      this.refresh();
      await this.prepareShaders();
      return null;
    } catch (error) {
      this.releaseStageFrame();
      return error instanceof Error ? error.message : String(error);
    } finally {
      this.simulationPlaying = wasPlaying;
      this.simulationFrame = 0;
      if (!this.disposed) {
        this.snapshot.ready = true;
        this.emit();
      }
    }
  }
  private startupPressContextKey(options = this.options) {
    return [
      options.tool,
      options.productId,
      options.brush ?? '',
      options.faceTarget ?? 'all',
      options.radius,
      options.flow ?? 1,
      !!options.brushSymmetry,
      options.brushStabilization ?? 'off',
      !!options.before,
      options.view,
      this.surface?.id ?? '',
      this.surface?.metahumanFace ?? '',
    ].join('|');
  }
  /** Outil de peinture en main, hors rotation temporaire. */
  private get paints() {
    return this.options.tool !== 'orbit' && !this.temporaryOrbit;
  }
  private createIntake() {
    const host = () => this;
    return new PressIntake({
      get options() {
        return host().options;
      },
      set options(options) {
        host().options = options;
      },
      state: () => ({
        ready: this.snapshot.ready,
        error: this.snapshot.error,
        preparing: !!this.snapshot.preparingShaders,
        closed: this.disposed,
      }),
      hit: (x, y) => this.hit(x, y),
      uvOf: hit => this.surface.paintUV(hit),
      lastUV: () => this.active?.samples.at(-1)?.uv ?? this.strokeContinuation?.sample.uv,
      openPress: () => (this.active ? this.pressOf.get(this.active.id) : undefined),
      deposit: (e, hit, at, uv) => this.deposit(e, hit, at, uv),
      finishStroke: (keepContinuation, keepTouch) => this.finishStroke(keepContinuation, keepTouch),
      zoneReady: () => this.placeMirrors(),
      strokeCount: () => this.look.strokes.length,
      openPose: (x, y) => this.openPoseGate(x, y),
      posing: () => !!this.poseGate,
      leavePose: complete => {
        if (complete) this.completePose();
        this.poseGate = null;
      },
      pressBegan: e => {
        this.pendingHover = null;
        // Mode Défi : reprendre le pinceau éteint la carte thermique, devenue périmée.
        this.hideChallengeHeatmap();
        this.directPointer = e.pointerType !== 'mouse';
        // Peindre reprend l'étude entière : un geste ne se pose jamais sur un aperçu.
        this.endLayerPreview();
        this.lastBrushPressure = this.pointerPressure(e);
        this.liveBrush?.setInteraction(this.lastBrushPressure, true, 0);
      },
      pressEnded: () => {
        this.lastBrushPressure = 0;
        this.liveBrush?.setInteraction(0, false, 1 / 60);
      },
      capturePointer: pointerId => {
        try {
          this.renderer.domElement.setPointerCapture(pointerId);
        } catch {
          // Le pointeur s'est retiré entre-temps : la capture est optionnelle.
        }
      },
      contextKey: options => this.startupPressContextKey(options),
      paints: () => this.paints,
      announce: message => {
        this.snapshot.region = message;
        this.emit();
      },
      refresh: () => {
        this.renderRequested = true;
        this.emit();
      },
    });
  }
  private bindEvents() {
    const canvas = this.renderer.domElement;
    const startupScope = new AbortController();
    const startupSignals = { signal: startupScope.signal };
    const retain = (e: PointerEvent) => {
      if (e.target !== this.host && e.target !== canvas) return;
      if (e.button !== 0 || e.altKey || !this.paints || this.options.faceGem) return;
      this.intake.retain(e);
      // Les réglages du pinceau se figent dès que l'appui attend.
      if (this.snapshot.adjustable && !this.canAdjust()) this.emit();
    };
    this.host.addEventListener('pointerdown', retain, startupSignals);
    this.host.addEventListener('pointermove', e => this.intake.retainMove(e), startupSignals);
    for (const eventName of ['pointerup', 'pointercancel'] as const)
      this.host.addEventListener(eventName, e => this.intake.retainEnd(e), startupSignals);
    this.releaseListeners.push(
      () => startupScope.abort(),
      bindCanvasPointer(canvas, this.controls, {
        down: e => this.pointerDown(e),
        move: e => this.pointerMove(e),
        end: e => this.pointerEnd(e),
        leave: () => this.pointerLeave(),
        orbit: active => this.setOrbiting(active),
      }),
    );
  }
  private pointerDown(e: PointerEvent) {
    this.previewShade(null);
    this.renderRequested = true;
    this.intake.approach(e);
    if (e.pointerType === 'touch') {
      this.intake.touch.down(e, this.canMutate() && this.intake.pointerId === null);
      // Une peinture déjà commencée reste annulable quand un second doigt la rejoint.
      if (this.intake.touch.size > 1) {
        this.abandonPress();
        this.emit();
        return;
      }
    }
    if (e.altKey && e.button === 0 && this.pickAt(e.clientX, e.clientY)) {
      e.preventDefault();
      return;
    }
    if (this.options.faceGem && e.button === 0 && !this.temporaryOrbit && this.canMutate()) {
      // face-gems-v1 : un clic pose une gemme sur la peau visée, sans geste de peinture.
      const hit = this.hit(e.clientX, e.clientY);
      const uv = hit ? this.surface.paintUV(hit) : null;
      if (uv) {
        e.preventDefault();
        const refusal = this.placeFaceGem(uv);
        if (refusal) {
          this.snapshot.region = refusal;
          this.emit();
        }
      }
      return;
    }
    const { press } = this.intake.gate;
    if (this.paints && e.button === 0 && (press === 'paint' || press === 'hold')) this.intake.begin(e);
  }
  private pointerMove(e: PointerEvent) {
    if (e.pointerType === 'touch') this.intake.touch.move(e);
    this.lastPointer = { x: e.clientX, y: e.clientY };
    if (e.pointerType === 'mouse' && this.intake.pointerId === null) this.directPointer = false;
    // Pendant un geste, chaque échantillon compte : un seul raycast sert au curseur et au dépôt.
    if (e.pointerId === this.intake.pointerId) {
      this.pendingHover = null;
      this.lastBrushPressure = this.pointerPressure(e);
      const accepts = () => !this.intake.gate.waits || !!this.intake.gate.layer,
        moves = movesOf(e);
      for (const { event, at } of moves.slice(0, -1))
        if (!this.intake.pending.append(event, at) && accepts())
          this.intake.receive(event, this.hit(event.clientX, event.clientY) ?? null, at);
      if (this.intake.pending.append(e)) return;
      const hit = this.hover(e.clientX, e.clientY, e.buttons);
      if (accepts()) this.intake.receive(e, hit ?? null);
      this.syncLiveBrushAppearance();
      this.emit(true);
      return;
    }
    if (this.orbiting || this.intake.touch.size > 1) {
      // La pose des yeux reste celle du produit pendant qu'on tourne autour du visage.
      if (this.options.tool !== 'orbit' && !this.temporaryOrbit)
        this.paintingFace.faceActivity = this.faceClock.seconds;
      return;
    }
    // Les événements synthétiques des harness restent traités immédiatement : ils lisent le survol juste après.
    if (e.isTrusted && this.hoverFrame === this.frameIndex) {
      this.pendingHover = { x: e.clientX, y: e.clientY, buttons: e.buttons };
      return;
    }
    this.hoverFrame = this.frameIndex;
    this.pendingHover = null;
    this.hover(e.clientX, e.clientY, e.buttons);
    this.emit(true);
  }
  private pointerEnd(e: PointerEvent) {
    if (e.pointerId === this.intake.pointerId) {
      if (e.type === 'pointercancel') this.paintingFace.glancePending = false;
      this.intake.end(e);
      this.emit();
    }
    if (e.pointerType === 'touch') {
      const action = this.intake.touch.end(e, e.type === 'pointerup');
      if (action && this.canMutate()) this.onHistoryTap?.(action);
    }
  }
  private pointerLeave() {
    this.renderRequested = true;
    this.eyeApproach = false;
    this.lastPointer = null;
    this.pendingHover = null;
    this.cursor.visible = false;
    this.mirrorCursor.visible = false;
    this.hideLiveBrush();
    this.hovering = false;
    this.snapshot.hover = null;
    this.emit();
  }
  /** Lot 40e : active (`TOUCH_GESTURES`) ou retire (`null`) la retenue tactile ; une tape retenue est déposée. */
  setTouchGestures(gestures: TouchGestures | null) {
    this.intake.setGestures(gestures);
  }
  /** OrbitControls signale le début et la fin de chaque glisser ou cran de molette. */
  private setOrbiting(active: boolean) {
    if (active === this.orbiting) return;
    this.orbiting = active;
    this.renderRequested = true;
    this.pendingHover = null;
    if (active) {
      if (this.faceDirector.activeExpression?.id === 'catwalk') {
        this.catwalkBase = null;
        this.faceDirector.clearExpression();
        this.headPoise.rest();
      }
      if (this.cursor.visible || this.mirrorCursor.visible || this.liveBrush?.root.visible || this.snapshot.hover) {
        this.cursor.visible = false;
        this.mirrorCursor.visible = false;
        this.hideLiveBrush();
        this.hovering = false;
        this.snapshot.hover = null;
        this.emit();
      }
      return;
    }
    // La caméra a bougé sous un pointeur immobile : replacer le curseur à la frame suivante.
    const rect = this.renderer.domElement.getBoundingClientRect(),
      at = this.lastPointer;
    if (at && at.x >= rect.left && at.x <= rect.right && at.y >= rect.top && at.y <= rect.bottom)
      this.pendingHover = { x: at.x, y: at.y, buttons: 0 };
  }
  /** Raycast de survol : curseur, zone visée et pinceau 3D. Ne dépose rien. */
  private hover(x: number, y: number, buttons: number) {
    this.renderRequested = true;
    const hit = this.hit(x, y);
    this.snapshot.uv = hit ? this.surface.paintUV(hit) : null;
    const region = this.contactRegion(this.snapshot.uv);
    this.snapshot.region = region ? REGION_LABELS[region] : 'Hors des zones maquillables';
    const painting = this.options.tool !== 'orbit' && !this.temporaryOrbit;
    this.hovering = !!hit && painting;
    this.faceZone = hit ? this.surface.brushZone(hit.point) : null;
    this.eyeApproach =
      painting &&
      !hit &&
      !!this.options.faceMotion &&
      this.surface.id === 'metahuman' &&
      this.surface.nearProjectedEye(
        this.camera,
        this.renderer.domElement.getBoundingClientRect(),
        x,
        y,
        this.options.radius,
      );
    if (this.hovering || this.eyeApproach) this.paintingFace.faceActivity = this.faceClock.seconds;
    this.cursor.visible = !!hit && !!this.snapshot.uv && painting;
    this.updateHover(region);
    if (painting && this.snapshot.uv && region) this.prewarmZones(this.snapshot.uv, region);
    if (hit && hit.face) {
      placeBrushCursor(
        this.cursor,
        hit,
        this.surface.id === 'canonical',
        this.options.radius,
        this.options.brushAngle ?? 0,
        this.cursorFootprint(region),
      );
      const mirrorUV =
        this.options.brushSymmetry && this.cursor.visible && this.snapshot.uv
          ? mirrorCanonicalUV(this.snapshot.uv)
          : null;
      this.mirrorCursor.visible = !!mirrorUV;
      if (mirrorUV) placeMirrorCursor(this.mirrorCursor, this.cursor, this.surface.root);
      if (this.liveBrush) {
        this.liveBrush.setInteraction(this.lastBrushPressure, this.intake.pointerId !== null, 1 / 60);
        this.liveBrush.place(this.cursor, this.camera, performance.now());
        this.liveBrush.root.visible &&=
          !!this.snapshot.hover?.allowed &&
          !this.intake.gate.waits &&
          !(buttons & 2) &&
          this.intake.touch.size < 2 &&
          this.options.view === 'material' &&
          !this.options.before;
        if (!this.liveBrush.root.visible) this.liveBrush.resetDynamics();
      }
    } else {
      this.mirrorCursor.visible = false;
      this.hideLiveBrush();
    }
    return hit;
  }
  private readonly skinWidthTable = new SkinWidthTable();
  /** Le tracé guidé en cours donne sa largeur en mm sur la peau ; les guides de liner et des lèvres la donnent en unités d'atlas. */
  private guideOnSkin = false;
  /** Table de largeur du visage affiché (skin-width-v1), ou `null` si l'étude garde un rayon constant dans l'atlas. */
  private skinWidths() {
    if (this.surface?.id !== 'metahuman' || !hasSkinWidth(this.look)) return null;
    const { paintMesh } = this.surface,
      { mask } = this.atlas,
      cellOf = REGION_IDS.map(region => 1 / densityResolution(this.look, ATLAS.width, region));
    return this.skinWidthTable.of(
      paintMesh.geometry,
      // La scène compte 100 unités par mètre.
      new THREE.Vector3().setFromMatrixScale(paintMesh.matrixWorld).x * 10,
      (u, v) =>
        cellOf[
          mask[
            Math.min(ATLAS.height - 1, Math.floor((1 - v) * ATLAS.height)) * ATLAS.width +
              Math.min(ATLAS.width - 1, Math.floor(u * ATLAS.width))
          ]! - 1
        ] ?? 0,
      SKIN_WIDTH,
    );
  }
  /** brush-contact-v4 : ovale de l'atlas qui laisse la largeur annoncée sur la peau. Cou, oreilles et cils ont leur propre échelle. */
  private footprintAt(uv: CanonicalUV, region: FaceRegion, radius: number): SkinFootprint | undefined {
    if (
      !this.options.brush ||
      (this.intake.gate.guide && !this.guideOnSkin) ||
      region === 'neck' ||
      region === 'outerSkin' ||
      region.endsWith('Eyelashes')
    )
      return;
    return this.skinWidths()?.at(uv.u, uv.v, radius) ?? undefined;
  }
  /** Demi-hauteur dans l'atlas de l'empreinte qu'un tracé guidé `onSkin` posera ici : un guide y ajuste ses couches. */
  guideReach(uv: CanonicalUV, radius: number) {
    return footprintReach({ footprint: this.skinWidths()?.at(uv.u, uv.v, radius) ?? undefined }, radius)[1];
  }
  /** Le curseur montre l'empreinte du prochain geste. */
  private cursorFootprint(region: FaceRegion | null) {
    const { uv } = this.snapshot,
      product = region && this.look.products.find(entry => entry.id === this.options.productId);
    return uv && region && product && this.usesContinuousSkin(product)
      ? this.footprintAt(uv, region, this.options.radius)
      : undefined;
  }
  /** Plus grand demi-axe de l'empreinte dans l'atlas. */
  private reachAt(uv: CanonicalUV, region: FaceRegion, radius: number) {
    return Math.max(...footprintReach({ footprint: this.footprintAt(uv, region, radius) }, radius));
  }
  /**
   * Prépare au survol les zones que le pinceau va toucher, pour que le premier geste parte sans attendre.
   * Le survol ne dépense que la capacité déjà ouverte : il n'agrandit jamais l'étude (pas de promotion v0.15) et ne
   * signale aucun refus ; la réservation au contact reste le recours. Une demande n'est faite qu'une fois par jeu de zones.
   */
  private prewarmZones(uv: CanonicalUV, region: FaceRegion) {
    if (region === 'outerSkin' && !canExtendSkin(this.look)) return;
    if (
      this.intake.pointerId !== null ||
      this.intake.gate.layer ||
      this.isRemovingTool() ||
      this.options.before ||
      !canAllocateLayers(this.look) ||
      !this.canMutate()
    )
      return;
    const product = this.look.products.find(entry => entry.id === this.options.productId);
    if (!product || !allowsPaintRegion(product, region) || !subzoneAt(uv, this.options.faceTarget, region)) return;
    const touched =
      region === 'outerSkin'
        ? [region]
        : this.usesContinuousSkin(product)
          ? touchedSurfaceRegions(
              ATLAS.width,
              this.atlas.mask,
              { uv },
              this.reachAt(uv, region, this.options.radius),
              compatibleSurfaceRegions(product, region),
            )
          : [];
    const mirror = this.options.brushSymmetry ? mirrorCanonicalUV(uv) : null;
    const initialWanted = touched.length ? touched : [region];
    const expandedWanted = this.expandedPrimaryRegions(product, region, initialWanted);
    const wanted = this.hoverReservations.take(
      this.look,
      product,
      expandedWanted,
      mirror && this.contactRegion(mirror),
    );
    if (!wanted) return;
    this.extendStudy(product, wanted).catch(() => {
      /* Le contact du pinceau réessaiera et dira pourquoi. */
    });
  }
  private clearPrewarmTimer() {
    if (this.idlePrewarmTimer) {
      clearTimeout(this.idlePrewarmTimer);
      this.idlePrewarmTimer = null;
    }
  }
  private scheduleProductPrewarm(delayMs: number, onlyWhenEmpty = false) {
    this.clearPrewarmTimer();
    this.idlePrewarmTimer = setTimeout(() => {
      this.idlePrewarmTimer = null;
      // Table de largeur (skin-width-v1) calculée ici, pas au premier appui.
      if (!this.disposed && this.snapshot.ready && this.intake.pointerId === null) this.skinWidths();
      this.prewarmProduct(this.options.productId, onlyWhenEmpty);
    }, delayMs);
  }
  private prewarmProduct(productId: string, onlyWhenEmpty = false) {
    if (
      this.disposed ||
      !this.snapshot.ready ||
      this.intake.gate.startup ||
      this.snapshot.error ||
      this.intake.pointerId !== null ||
      this.intake.gate.layer ||
      this.isRemovingTool() ||
      this.options.before ||
      this.options.tool !== 'deposit' ||
      !canAllocateLayers(this.look) ||
      !this.canMutate()
    )
      return;
    if (onlyWhenEmpty && this.look.layers.length > 0) return;
    const product = this.look.products.find(entry => entry.id === productId);
    if (!product) return;
    const primaries = primaryRegions(product).filter(zone => zone !== 'outerSkin' && zone !== 'neck');
    if (!primaries.length) return;
    const missing = primaries.filter(
      zone => !this.look.layers.some(entry => entry.productId === product.id && entry.region === zone),
    );
    if (!missing.length) return;
    const expanded = this.expandedPrimaryRegions(product, primaries[0]!, missing);
    const wanted = this.hoverReservations.take(this.look, product, expanded, null);
    if (!wanted) return;
    this.extendStudy(product, wanted).catch(() => {});
  }
  /** Regroupe dès la première touche les régions primaires d'un produit continu afin d'éviter des réallocations en plein glisser. */
  private expandedPrimaryRegions(
    product: CosmeticProduct,
    region: FaceRegion,
    missing: readonly FaceRegion[],
  ): FaceRegion[] {
    if (!this.usesContinuousSkin(product) || region === 'outerSkin' || region === 'neck') return [...missing];
    const primary = new Set(primaryRegions(product));
    const candidates = compatibleSurfaceRegions(product, region).filter(
      zone =>
        (primary.has(zone) || zone === 'faceSkin') &&
        !this.look.layers.some(entry => entry.productId === product.id && entry.region === zone),
    );
    const combined = [...new Set([...missing, ...candidates])];
    if (combined.length <= missing.length) return [...missing];
    const refusal = allocationRefusal(
      this.look.layers,
      product.id,
      combined,
      allocationTable(this.look, combined),
      STUDY_CAPACITY_V2,
    );
    return refusal ? [...missing] : combined;
  }
  private hit(x: number, y: number) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const product = this.look.products.find(entry => entry.id === this.options.productId);
    this.surface.setBoundaryAccess(!!product && this.usesBoundaryFinish(product));
    this.surface.setOuterSkin(
      hasOuterSkin(this.look) && !this.options.before,
      !!product && canExtendSkin(this.look) && supportsOuterSkin(product),
    );
    const spoolie = this.options.brush === 'spoolie' && product?.surfaceCosmetic?.kind === 'mascara';
    const contact = brushContact(
      this.raycaster,
      this.camera,
      rect,
      x,
      y,
      this.surface,
      spoolie,
      this.options.mascaraContact,
    );
    return contact && this.surface.underTshirt(contact.point) ? undefined : contact;
  }
  /**
   * Dépose un échantillon reçu : calque, geste, solveur. `null` : hors de la peau, le geste se clôt. L'échantillon peut
   * venir d'une tape garée : clore ne touche jamais à l'appui plus récent qui attend encore.
   */
  private deposit(e: PointerEvent, hit: THREE.Intersection | null, at: number, uv: CanonicalUV | null) {
    // Clore un geste réserve parfois la zone de son miroir : la suite attend, rien ne se peint sur un moteur remplacé.
    if (this.intake.gate.layer) return this.intake.hold(e, hit, at, uv);
    const region = this.contactRegion(uv);
    const product = this.look.products.find(p => p.id === this.options.productId);
    const continuous = !!product && this.usesContinuousSkin(product);
    const boundary = !!product && this.usesBoundaryFinish(product);
    const radius =
      region === 'outerSkin'
        ? outerSkinRadius(this.options.radius)
        : region === 'neck'
          ? neckRadius(this.options.radius)
          : this.options.radius;
    const findLayer = () => this.look.layers.find(l => l.productId === product?.id && l.region === region);
    if (product && region && this.layerSession.refusal(product.id, region)) {
      this.finishStroke(false, true);
      this.updateHover(region);
      this.emit();
      return;
    }
    let layer = findLayer();
    if (
      uv &&
      region &&
      product &&
      allowsPaintRegion(product, region) &&
      subzoneAt(uv, this.options.faceTarget, region) &&
      !this.isRemovingTool() &&
      canAllocateLayers(this.look)
    ) {
      const previous = this.active?.surface
        ? this.active.samples.at(-1)
        : this.strokeContinuation?.press === this.intake.press && this.strokeContinuation.productId === product.id
          ? this.strokeContinuation.sample
          : undefined;
      const touched =
        region === 'outerSkin'
          ? [region]
          : continuous
            ? touchedSurfaceRegions(
                ATLAS.width,
                this.atlas.mask,
                { uv },
                this.reachAt(uv, region, radius),
                compatibleSurfaceRegions(product, region),
                previous?.uv,
              )
            : [region];
      const missing = touched.filter(
        zone =>
          !this.layerSession.refusal(product.id, zone) &&
          !this.look.layers.some(entry => entry.productId === product.id && entry.region === zone),
      );
      if (missing.length) {
        const refusal = allocationRefusal(
          this.look.layers,
          product.id,
          missing,
          allocationTable(this.look, missing),
          STUDY_CAPACITY_V2,
        );
        if (refusal) {
          this.layerFailure = refusal;
          this.finishStroke(false, true);
          this.updateHover(region);
          this.emit();
          return;
        }
        const continuation = this.captureContinuation(product.id);
        const toAllocate = this.expandedPrimaryRegions(product, region, missing);
        this.reserveLayers(product, toAllocate);
        this.strokeContinuation = continuation;
        layer = findLayer();
        if (this.intake.gate.layer) {
          this.intake.hold(e, hit, at, uv);
          return;
        }
      }
    }
    if (
      !uv ||
      !region ||
      !product ||
      !layer ||
      !allowsPaintRegion(product, region) ||
      !subzoneAt(uv, this.options.faceTarget, region)
    ) {
      this.finishStroke(false, true);
      return;
    }
    if (this.active?.layerId !== layer.id && !this.active?.surface?.layerIds.includes(layer.id)) {
      const continuation =
        this.strokeContinuation?.press === this.intake.press && this.strokeContinuation.productId === product.id
          ? this.strokeContinuation
          : null;
      this.finishStroke(false, true);
      if (this.intake.gate.layer) {
        this.strokeContinuation = continuation;
        this.intake.hold(e, hit, at, uv);
        return;
      }
      // Pinceau illimité : équivaut à « Recharger » au début de l'appui, puis dès que la réserve passe sous REDIP ; finite-brush-v1 reste inchangé.
      // Un changement de zone ne recharge plus à lui seul : chaque zone repartait à pleine charge et marquait un raccord.
      const load = this.options.brushLoad ?? 0.65;
      const refill =
        this.options.tool === 'deposit' &&
        !!this.options.brushUnlimited &&
        (this.refilledPress !== this.intake.press || this.brushReserve(product.id) < Studio.REDIP * load);
      const supply = refill ? load : this.brushReserve(product.id);
      const grooming =
        (region.endsWith('Eyebrow') || region.endsWith('Eyelashes')) &&
        this.options.tool === 'deposit' &&
        this.options.brush === 'spoolie' &&
        (product.browCosmetic?.kind === 'gel' || product.surfaceCosmetic?.kind === 'mascara');
      if (this.options.tool === 'deposit' && supply <= 0 && !grooming) {
        this.snapshot.region = 'Pinceau vide : rechargez-le pour déposer.';
        this.emit();
        return;
      }
      if (this.look.strokes.length >= 2000) {
        this.snapshot.region = 'Limite de 2 000 tracés atteinte. Exportez ou créez une copie de travail.';
        this.emit();
        return;
      }
      this.clearRedo();
      this.segmentStart = (continuation?.at ?? at) - this.intake.strokeStart;
      const { look: next, stroke } = createPointerStroke(this.look, this.options, {
        product,
        layer,
        radius,
        supply,
        continuous,
        boundary,
        grooming,
        previous: continuation?.sample,
        skinWidth: (!this.intake.gate.guide || this.guideOnSkin) && !!this.skinWidths(),
        locked: entry => this.layerSession.isLocked(entry),
      });
      if (next.schemaVersion !== this.look.schemaVersion) {
        this.gpu?.configureSimulation(next);
        this.atlas.configureSimulation(next);
      }
      this.look = next;
      if (refill && 'brushReserves' in this.look) this.look.brushReserves[product.id] = supply;
      if (refill) this.refilledPress = this.intake.press;
      this.active = stroke;
      this.activeStampCount = 0;
      this.look.strokes.push(this.active);
      this.pressOf.set(this.active.id, this.intake.press);
      this.syncSkinBoundary();
      if (this.options.before) this.onPaintHidden?.();
    }
    const previous = this.active.samples.at(-1);
    const minSampleDistance =
      region === 'outerSkin' || region === 'neck' ? (0.0004 * radius) / this.options.radius : 0.0004;
    if (previous && Math.hypot(previous.uv.u - uv.u, previous.uv.v - uv.v) < minSampleDistance) return;
    if (this.active.samples.length >= 5000) {
      this.finishStroke(false, true);
      return;
    }
    const started = performance.now();
    const footprint =
      this.active.contact?.model === SKIN_WIDTH.model ? this.footprintAt(uv, region, this.active.radiusUV) : undefined;
    const sample = {
      uv,
      ...(footprint && { footprint }),
      pressure: e.pointerType === 'pen' ? Math.max(0.01, e.pressure) : this.options.pressure,
      angleRad: this.options.brushAngle ?? 0,
      tMs: at - this.intake.strokeStart - this.segmentStart,
      simulationTick: 'simulation' in this.look ? this.look.simulation.tick : 0,
    };
    this.active.samples.push(sample);
    if (this.intake.gate.guide) return;
    if (this.audioSink) {
      const speed = previous
        ? Math.min(
            1,
            (Math.hypot(uv.u - previous.uv.u, uv.v - previous.uv.v) / Math.max(1, sample.tMs - previous.tMs)) * 450,
          )
        : 0.35;
      this.audioSink({
        type: 'move',
        tool: this.options.tool,
        product,
        speed,
        pressure: sample.pressure,
        saturation: this.snapshot.blenderReserve,
      });
    }
    this.paintingFace.strokeReleased = this.faceClock.seconds;
    // Seul un dépôt qui ferme les yeux appelle un regard vers le résultat ; estomper ou effacer poursuit le travail.
    this.paintingFace.glancePending =
      this.active.mode === 'deposit' && facePoseFor(sourceProductId(product)) === 'closed';
    if (this.gpu) {
      this.activeStampCount = this.gpu.apply(this.active, product, this.activeStampCount);
      this.markPaintChanged(product);
    } else {
      this.activeStampCount = this.atlas.applyStroke(this.active, product, layer, this.activeStampCount);
    }
    if (this.active.grooming || hasMascaraFilm(this.active)) this.surface.setGroom(this.look, this.options.before);
    this.updateBrushAfter(this.active);
    // Recharge en cours de glisser : le geste se clôt ici et le prochain échantillon en ouvre un autre, à pleine charge, dans le même appui.
    if (
      this.options.brushUnlimited &&
      this.active.transfer &&
      !this.active.grooming &&
      this.brushReserve(product.id) < Studio.REDIP * this.active.load
    ) {
      this.redipCount++;
      const closed = this.active,
        closedPress = this.pressOf.get(closed.id);
      this.strokeContinuation = this.captureContinuation(product.id);
      this.active = null;
      this.activeStampCount = 0;
      if (this.options.brushSymmetry) this.applyMirrorStroke(closed, closedPress);
    }
    this.snapshot.lastPaintMs = performance.now() - started;
    this.dirty = true;
  }
  /**
   * liner-guide-v1 : pose des tracés calculés comme un seul appui, donc une seule annulation. Mêmes calques, verrous,
   * solveur et format qu'au pointeur ; les réglages du pinceau ne changent que le temps de la pose. `replace` retire
   * d'abord l'appui d'un tracé précédent s'il est encore le dernier. Une chaîne rendue est un refus : rien n'est posé.
   */
  async traceGuide(
    strokes: readonly { radius: number; samples: readonly { uv: CanonicalUV; angleRad: number }[] }[],
    settings: Pick<StudioOptions, 'brush' | 'pressure' | 'flow' | 'brushLoad'> & { pace: number; onSkin?: boolean },
    replace?: number,
  ): Promise<number | string> {
    try {
      // « Tracer » touché pendant une préparation attend son tour, comme un appui retenu.
      await this.settled(new AbortController().signal, 15_000);
    } catch (error) {
      return error instanceof Error ? error.message : String(error);
    }
    if (!this.canMutate() || this.intake.pointerId !== null) return this.refusal();
    const product = this.look.products.find(entry => entry.id === this.options.productId),
      regions = new Set<FaceRegion>();
    if (!product || !canAllocateLayers(this.look) || !this.usesContinuousSkin(product))
      return 'Cette étude ou ce produit ne permet pas le tracé guidé.';
    for (const { radius, samples } of strokes)
      samples.forEach(({ uv }, i) => {
        const region = regionAt(this.face, uv, this.regions.version(this.look));
        for (const zone of touchedSurfaceRegions(
          ATLAS.width,
          this.atlas.mask,
          { uv },
          radius,
          compatibleSurfaceRegions(product, region ?? 'faceSkin'),
          samples[i - 1]?.uv,
        ))
          regions.add(zone);
      });
    for (const region of regions) {
      const refusal = this.layerSession.refusal(product.id, region);
      if (refusal) return refusal;
    }
    if (this.look.strokes.length + strokes.length * 2 > 2000)
      return 'Limite de 2 000 tracés presque atteinte : exportez ou créez une copie de travail.';
    if (replace !== undefined && this.isLastPress(replace)) {
      await this.undo();
      if (this.isLastPress(replace)) {
        // Annuler a repris un réglage d'opacité, plus récent que le tracé : le rendre et le dire.
        await this.redo();
        return 'Un réglage de calque a suivi ce tracé : annulez-le avant de retracer.';
      }
    }
    const missing = [...regions].filter(
      zone => !this.look.layers.some(layer => layer.productId === product.id && layer.region === zone),
    );
    if (missing.length) {
      try {
        await this.extendStudy(product, missing);
      } catch (error) {
        return error instanceof Error ? error.message : String(error);
      }
    }
    if (!this.canMutate() || this.intake.pointerId !== null) return this.refusal();
    this.previewShade(null);
    this.endLayerPreview();
    this.hideChallengeHeatmap();
    this.finishStroke();
    const before = this.look.strokes.length,
      press = this.intake.openGuided(performance.now()),
      productId = product.id,
      { brush, pressure, flow, brushLoad, pace } = settings;
    let at = this.intake.strokeStart,
      yielded = at,
      traced = false;
    this.intake.gate.guide = true;
    this.guideOnSkin = !!settings.onSkin;
    this.emit(true);
    try {
      for (const { radius, samples } of strokes) {
        // L'interface peut réécrire les options entre deux tracés : elles ne sont prêtées que le temps d'un tracé.
        const kept = this.options;
        try {
          // Chaque tracé part à pleine charge, comme avec « Recharger » : sinon les derniers seraient plus pâles.
          this.refilledPress = -1;
          for (const { uv, angleRad } of samples) {
            this.options = {
              ...kept,
              brush,
              pressure,
              flow,
              brushLoad,
              radius,
              productId,
              tool: 'deposit',
              brushAngle: angleRad,
              brushUnlimited: true,
              brushSymmetry: false,
              brushStabilization: 'off',
              faceTarget: 'all',
              stencil: null,
            };
            this.intake.receive(GUIDE_POINTER, null, (at += pace), uv);
          }
          const active = this.active,
            layer = active && this.look.layers.find(entry => entry.id === active.layerId);
          if (active && layer) {
            if (this.gpu) {
              this.activeStampCount = this.gpu.apply(active, product, this.activeStampCount);
              this.markPaintChanged(product);
            } else this.activeStampCount = this.atlas.applyStroke(active, product, layer, this.activeStampCount);
            this.updateBrushAfter(active);
          }
          this.finishStroke();
        } finally {
          this.options = kept;
        }
        // Le trait se dessine sous les yeux de l'utilisateur, sans figer la page sur un appareil lent.
        if (performance.now() - yielded > 24) {
          this.renderRequested = true;
          await new Promise(resolve => setTimeout(resolve));
          yielded = performance.now();
          if (this.disposed || this.snapshot.error) return this.refusal();
        }
      }
    } finally {
      this.intake.gate.guide = false;
      this.guideOnSkin = false;
      traced = this.look.strokes.length > before;
      // Un tracé n'appelle pas le regard : le guide choisit lui-même la pose des yeux.
      this.paintingFace.glancePending = false;
      // Un appui reçu pendant le tracé se pose après lui.
      this.intake.settle();
    }
    this.renderRequested = true;
    this.emit();
    return traced ? press : 'Rien n’a pu être posé ici.';
  }
  /** Le dernier geste du journal vient de cet appui, sans nettoyage depuis. */
  isLastPress(press: number) {
    const last = this.look.strokes.at(-1);
    return (
      !!last &&
      this.pressOf.get(last.id) === press &&
      !(hasPickup(this.look) && this.look.toolCleanEvents.some(clean => clean.afterStrokeId === last.id))
    );
  }
  private captureContinuation(productId: string) {
    const sample = this.active?.surface && this.active.samples.at(-1);
    return sample
      ? {
          sample: structuredClone(sample),
          at: this.intake.strokeStart + this.segmentStart + sample.tMs,
          press: this.intake.press,
          productId,
        }
      : this.strokeContinuation?.press === this.intake.press && this.strokeContinuation.productId === productId
        ? this.strokeContinuation
        : null;
  }
  /** `keepTouch` : clore le geste peint sans annuler l'arbitrage tactile d'un appui plus récent (rejeu de la file). */
  private finishStroke(keepContinuation = false, keepTouch = false) {
    // Le stabilisateur suit l'appui, pas le geste : une recharge ou une zone franchie clôt un geste sans relever le
    // pinceau. Il repart à neuf à l'appui suivant, ou quand le pointeur quitte la peau.
    if (!keepContinuation) this.strokeContinuation = null;
    if (!keepTouch) this.intake.flush(false);
    const closed = this.active,
      closedPress = closed ? this.pressOf?.get(closed.id) : undefined;
    const hadActive = !!closed;
    const layer = closed && this.look.layers.find(entry => entry.id === closed.layerId);
    if (closed?.samples.length && layer && finishesLips(this.productSource(layer.productId)))
      this.paintingFace.lipFinishAt = this.faceClock.seconds;
    this.active = null;
    this.activeStampCount = 0;
    if (this.options?.brushSymmetry && closed?.samples.length) this.applyMirrorStroke(closed, closedPress);
    if (hadActive) {
      this.audioSink?.({ type: 'end' });
      this.lastPointerPaint = performance.now();
      if (
        this.options.tool !== 'deposit' ||
        (hasIndividualGroom(this.look) && this.inspectedCoatingRevision < this.coatingRevision)
      )
        this.inspectGPU(true);
    }
  }
  /** La zone est prête : ses miroirs se posent avant la suite du trait, le moteur ne tenant qu'un geste à la fois. */
  private placeMirrors() {
    const late = this.lateMirrors;
    this.lateMirrors = [];
    const continuation = this.strokeContinuation;
    for (const { source, press } of late)
      if (this.look.strokes.some(entry => entry.id === source.id)) this.applyMirrorStroke(source, press);
    this.strokeContinuation = continuation;
  }
  /** Applique le geste miroir d'un segment clos dans le même groupe d'annulation (`press`), à 100 % compatible `.makeup`. */
  private applyMirrorStroke(source: BrushStroke, press: number | undefined) {
    if (this.disposed) return;
    // Posé sur le moteur qu'on remplace, le miroir resterait au journal sans être peint.
    if (this.intake.gate.layer) {
      this.lateMirrors.push({ source, press });
      return;
    }
    if (this.look.strokes.length >= 2000) {
      this.snapshot.region = 'Limite de 2 000 tracés atteinte : trait miroir non ajouté. Exportez votre étude.';
      this.emit();
      return;
    }
    const sourceLayer = this.look.layers.find(entry => entry.id === source.layerId);
    const product = sourceLayer && this.look.products.find(entry => entry.id === sourceLayer.productId);
    if (!product) return;
    const load = this.options.brushLoad ?? 0.65;
    const unlimitedDeposit = source.mode === 'deposit' && !!this.options.brushUnlimited;
    const supply = unlimitedDeposit ? load : this.brushReserve(product.id);
    if (source.mode === 'deposit' && supply <= 0 && !source.grooming) return;
    const tick = 'simulation' in this.look ? this.look.simulation.tick : 0;
    const continuous = this.usesContinuousSkin(product),
      reach = Math.max(...source.samples.map(sample => Math.max(...footprintReach(sample, source.radiusUV))));
    const plan = buildMirrorStroke(
      source,
      this.look,
      product,
      uv => this.contactRegion(uv),
      this.options.faceTarget,
      tick,
      supply,
      continuous
        ? (uv, region, prev) =>
            touchedSurfaceRegions(
              ATLAS.width,
              this.atlas.mask,
              { uv },
              reach,
              compatibleSurfaceRegions(product, region),
              prev,
            )
        : undefined,
      entry => this.layerSession.isLocked(entry),
    );
    if (plan.kind === 'skip') return;
    if (plan.kind === 'missing') {
      if (source.mode === 'erase' || !canAllocateLayers(this.look) || !this.canMutate()) return;
      const refusal = allocationRefusal(
        this.look.layers,
        product.id,
        plan.regions,
        allocationTable(this.look, plan.regions),
        STUDY_CAPACITY_V2,
      );
      if (refusal) {
        this.layerFailure = refusal;
        this.emit();
        return;
      }
      this.lateMirrors.push({ source, press });
      this.extendStudy(product, plan.regions).catch(() => {
        // La zone n'a pas pu se préparer : le trait reste sans miroir.
        this.lateMirrors = [];
      });
      // Repli CPU : la zone est déjà là.
      if (!this.gpu) this.placeMirrors();
      return;
    }
    if (unlimitedDeposit && 'brushReserves' in this.look) this.look.brushReserves[product.id] = supply;
    this.look.strokes.push(plan.stroke);
    if (press !== undefined) this.pressOf.set(plan.stroke.id, press);
    if (this.gpu) {
      this.gpu.apply(plan.stroke, product, 0);
      this.markPaintChanged(product);
    } else {
      this.atlas.applyStroke(plan.stroke, product, plan.layer, 0);
    }
    if (plan.stroke.grooming || hasMascaraFilm(plan.stroke)) this.surface.setGroom(this.look, this.options.before);
    this.updateBrushAfter(plan.stroke);
    this.dirty = true;
  }
  private resize() {
    if (!this.renderer || this.disposed) return;
    const { width, height } = this.host.getBoundingClientRect();
    if (!width || !height) return;
    this.renderer.setSize(width, height);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.applyViewOffset();
    this.snapshot.dpr = this.renderer.getPixelRatio();
    this.snapshot.resolution = `${this.renderer.domElement.width} × ${this.renderer.domElement.height}`;
  }
  private refresh() {
    if (!this.atlas || !this.mesh) return;
    const started = performance.now();
    this.composePaintDisplay(this.options.before, true);
    this.snapshot.strokes = this.look.strokes.length;
    this.snapshot.presses = countPresses(this.pressOf, this.look.strokes);
    this.syncHistoryState();
    if (this.gpu) {
      this.snapshot.textureBytes = this.gpu.bytes;
    } else {
      this.snapshot.mass = this.atlas.mass();
      this.snapshot.materialTotals = this.atlas.materialTotals();
      this.snapshot.textureBytes =
        ATLAS.width * ATLAS.height * (20 + this.atlas.fields.size * 4 + this.atlas.materialFields.size * 16) +
        this.atlas.workspaceBytes +
        this.atlas.brushFields.size * 32;
    }
    this.snapshot.lastComposeMs = performance.now() - started;
    this.syncLiveBrushAppearance();
    this.dirty = false;
    this.emit(this.intake.pointerId !== null);
    if (this.gpu) this.inspectGPU();
  }
  private composePaintDisplay(before: boolean, preview = false) {
    const shown = this.layerSession.display(this.look);
    this.syncSkinBoundary(before);
    this.surface.setGroom(shown, before);
    if (this.gpu) {
      this.gpu.sync(shown, before, this.pigmentModel());
      this.syncMakeupFx(before);
      return;
    }
    if (hasIndividualGroom(shown)) this.surface.setGroomCoating(cpuGroomCoating(shown, this.atlas));
    const overlay = this.surface.id === 'metahuman';
    const composed = this.atlas.compose(
      before ? { ...shown, layers: [] } : shown,
      undefined,
      undefined,
      overlay,
      this.pigmentModel(),
    );
    this.cpuTextures!.update(composed);
    // makeup-fx-v1 : textures propres à la surimpression, créées au premier fini FX, remises à zéro ensuite.
    this.cpuFxData = composed.fx ?? null;
    this.cpuFxSerial++;
    this.syncMakeupFx(before);
    this.overlayKM.value = this.pigmentModel() === 'pigment-km-v1' ? 1 : 0;
    if (preview)
      drawCpuAtlasPreview(
        this.atlasCanvas,
        this.atlasImage,
        composed,
        this.atlas.mask,
        overlay,
        this.face,
        this.regions.version(this.look),
      );
  }
  /** Un dépôt de teint ou de rouge ne modifie pas la pellicule des cils et des sourcils. */
  private markPaintChanged(product?: CosmeticProduct) {
    this.gpuRevision++;
    if (!product || product.surfaceCosmetic?.kind === 'mascara' || product.browCosmetic?.kind === 'gel')
      this.coatingRevision++;
  }
  private isAtlasPreviewVisible() {
    return this.atlasCanvas.isConnected && this.atlasCanvas.getBoundingClientRect().width > 0;
  }
  private inspectGPU(force = false) {
    const gpu = this.gpu;
    if (!gpu || this.disposed || this.snapshot.error || this.inspectionPending) return;
    const now = performance.now();
    if (!force && (this.inspectedRevision === this.gpuRevision || now - this.lastInspection < 250)) return;
    // Les champs complets pèsent des dizaines de Mio (76 pour un soft glam) : les relire toutes les 250 ms faisait sauter
    // trois images à chaque fois. Pendant un appui et juste après, seules la miniature (si visible) et les réserves d'outil
    // attendent le calme pour les totaux. Un mascara ou un gel qui agit sur les fibres garde sa lecture immédiate.
    if (this.intake.pointerId !== null) this.lastPointerPaint = now;
    const fibres = hasIndividualGroom(this.look) && this.inspectedCoatingRevision < this.coatingRevision;
    const light =
      !fibres &&
      (now - this.lastPointerPaint < 400 || (this.simulationPlaying && now - this.lastFieldInspection < 2000));
    if (light && this.lightRevision === this.gpuRevision) return;
    const revision = this.gpuRevision,
      coatingRevision = this.coatingRevision,
      look = this.look,
      strokes = look.strokes.length;
    // Le visage affiche déjà les champs GPU. Les totaux et la miniature attendent
    // la fin d’un dépôt dans tous les niveaux graphiques ; laisser réagir immédiatement les fibres et l’estompeur.
    if (
      this.intake.pointerId !== null &&
      this.options.tool === 'deposit' &&
      !this.simulationPlaying &&
      this.inspectedCoatingRevision === coatingRevision
    )
      return;
    const wantPreview = this.isAtlasPreviewVisible() && (force || this.previewRevision !== this.gpuRevision);
    if (light && !fibres && !wantPreview && this.options.tool === 'deposit' && !force) return;
    this.inspectionPending = true;
    this.snapshot.gpuInspectionPending = true;
    this.lastInspection = now;
    if (!light) this.lastFieldInspection = now;
    // Les fibres consomment encore les champs. L'inspection numérique seule ne relit que des sous-totaux.
    const fields = fibres ? Promise.all([gpu.readback(), gpu.readbackMaterial()]) : null;
    const reduced = light || fibres ? null : gpu.readReducedTotals();
    void Promise.all([fields, reduced, wantPreview ? gpu.preview() : null, gpu.readbackTools()])
      .then(([read, totals, pixels, tools]) => {
        if (this.disposed || this.gpu !== gpu) return;
        this.inspectedTools = tools;
        this.lightRevision = revision;
        if (pixels) {
          drawGpuAtlasPreview(this.atlasCanvas, pixels, gpu.previewSize, this.face, this.regions.version(this.look));
          this.previewRevision = revision;
        }
        if (totals) {
          this.snapshot.materialTotals = totals.material;
          this.snapshot.mass =
            totals.scalar + totals.material.pigment + totals.material.binder + totals.material.vehicle;
          // Sans fibres à coiffer, la pellicule lue est celle de cette révision.
          this.inspectedCoatingRevision = Math.max(this.inspectedCoatingRevision, coatingRevision);
          this.inspectedRevision = revision;
        }
        if (!read) return;
        const [values, materials] = read;
        // Tiles of atlas-density-v1 have their own resolution: integrate each at its cell area.
        const scalar = sumScalarTiles(values, gpu.layout);
        this.snapshot.materialTotals = sumMaterialTiles(materials, gpu.layout);
        // Une simulation active avance la révision à chaque pas : une lecture achevée reste plus récente que la
        // pellicule affichée tant que le journal n'a pas changé. L'accepter dans l'ordre, la suivante suivra.
        const current =
          this.coatingRevision === coatingRevision || (this.look === look && look.strokes.length === strokes);
        if (current && this.inspectedCoatingRevision < coatingRevision) {
          if (hasIndividualGroom(this.look)) {
            this.surface.setGroomCoating(gpuGroomCoating(this.look, gpu.layout, values, materials));
            this.renderRequested = true;
          }
          this.inspectedCoatingRevision = coatingRevision;
        }
        this.snapshot.mass =
          scalar +
          this.snapshot.materialTotals.pigment +
          this.snapshot.materialTotals.binder +
          this.snapshot.materialTotals.vehicle;
        this.inspectedRevision = revision;
      })
      .catch(error => {
        if (!this.disposed && this.gpu === gpu && !this.snapshot.error)
          this.fail(error instanceof Error ? error.message : String(error));
      })
      .finally(() => {
        this.inspectionPending = false;
        this.snapshot.gpuInspectionPending = false;
        if (!this.disposed) {
          this.emit();
          if (this.inspectedRevision !== this.gpuRevision) this.inspectGPU();
        }
      });
  }
  private productSource(id: string) {
    const product = this.look.products.find(entry => entry.id === id);
    return product ? sourceProductId(product) : '';
  }
  /**
   * hair-probe-v1 : affiche ou retire la sphère de test des cheveux. Elle ne touche ni le look ni le projet ;
   * tant qu'elle est présente, la physique des mèches tourne même si « Animer les mèches » est coupé.
   * Rend `false` sans coiffure affichée.
   */
  async setHairProbe(active: boolean): Promise<boolean> {
    const job = ++this.hairProbeJob;
    if (!active) {
      this.removeHairProbe();
      return false;
    }
    if (this.hairProbe) return true;
    const hair = this.surface?.visibleHair;
    const placement = hair?.probePlacement([0.2, 1.53, 0.03], 0.035);
    if (!placement) return false;
    const { HairProbe } = await import('./hair-probe');
    if (job !== this.hairProbeJob || this.disposed) return false;
    this.hairProbe = new HairProbe(this.renderer.domElement, this.camera, placement.center, placement.radius, () => {
      this.renderRequested = true;
    });
    this.scene.add(this.hairProbe.mesh);
    this.renderRequested = true;
    return true;
  }
  /**
   * hair-salon-v1 : le pointeur coiffe la coupe affichée, jusqu'à closeHairSalon(). Hors look et projet. Ouvertures et
   * fermetures passent l'une après l'autre : le module et les mèches se chargent en différé.
   */
  openHairSalon(): Promise<HairSalonSession> {
    return this.queueHair(async () => {
      if (this.hairSalon) return this.hairSalon;
      const { surface } = this;
      if (!surface || !this.canMutate()) throw new Error('Le studio termine une opération. Réessayez dans un instant.');
      this.removeHairProbe();
      const { openHairSalon } = await import('./hair-salon-session'),
        session = await openHairSalon({
          canvas: this.renderer.domElement,
          camera: this.camera,
          scene: this.scene,
          surface,
          controls: this.controls,
          poseHead: (yaw, pitch = 0) => this.headPoise.pose(yaw, pitch),
          restHead: () => this.headPoise.rest(),
          idle: () => !this.temporaryOrbit && this.canMutate(),
          render: () => {
            this.renderRequested = true;
          },
        });
      // Les mèches se coiffent au repos : ce que lit le pointeur est ce qui s'affiche.
      surface.resetHairMotion();
      return (this.hairSalon = session);
    });
  }
  closeHairSalon(revert = false): Promise<void> {
    return this.queueHair(async () => {
      const session = this.hairSalon;
      this.hairSalon = null;
      this.renderRequested = true;
      await (revert ? session?.revert() : session?.close());
    });
  }
  /** Porte une coiffure de Mes coiffures, ou rend la coupe livrée avec `null`. */
  async wearHairstyle(style: HairStyleId, id: string | null): Promise<void> {
    await this.closeHairSalon();
    await this.queueHair(async () => {
      if (wornHairstyle(style) === id) return;
      wearHairstyle(style, id);
      if (this.surface?.visibleHair?.style === style) await this.surface.reloadStrands();
    });
  }
  private queueHair<T>(work: () => Promise<T>): Promise<T> {
    const done = this.hairQueue.then(work);
    this.hairQueue = done.catch(() => {});
    return done;
  }
  private removeHairProbe() {
    if (!this.hairProbe) return;
    this.hairProbe.dispose();
    this.hairProbe = null;
    this.surface?.visibleHair?.setProbe(null);
    this.probedHair?.setProbe(null);
    this.probedHair = null;
    this.renderRequested = true;
  }
  /** Rejoue la fin de lèvres à la demande ; hors look, comme toute l'animation du visage. */
  playLipFinish() {
    this.paintingFace.lipFinishAt = null;
    this.faceDirector.playLips();
  }
  /** Mode Shooting (lot 32) : expressions déclenchables, décor bokeh et flash hors look/projet. */
  playExpression(id: ShootingExpressionId) {
    if (this.disposed || this.facePinned || !this.surface?.faceRig || !this.options.faceMotion) return;
    this.faceDirector.playExpression(id);
    if (id === 'catwalk' && this.controls) {
      this.catwalkFrom = { yaw: this.headPoise.rotation.y, pitch: this.headPoise.rotation.x };
      if (!this.catwalkBase) {
        this.catwalkBase = {
          offset: this.camera.position.clone().sub(this.controls.target),
          target: this.controls.target.clone(),
        };
      }
    } else if (this.catwalkBase) {
      this.restoreCatwalkCamera();
    }
    this.renderRequested = true;
  }
  /** Scène jouée ou pose tenue (`face-scenes.ts`, OP-30), hors look et projet. Rend faux si le visage ne s'anime pas. */
  performFace(stage: (head: HeadAngles) => FaceStage): boolean {
    if (this.disposed || this.facePinned || !this.surface?.faceRig || !this.options.faceMotion) return false;
    if (this.catwalkBase) {
      this.faceDirector.clearExpression();
      this.restoreCatwalkCamera();
    }
    this.faceDirector.perform(stage({ yaw: this.headPoise.rotation.y, pitch: this.headPoise.rotation.x }));
    this.renderRequested = true;
    return true;
  }
  clearExpression() {
    if (this.disposed) return;
    this.faceDirector?.clearExpression();
    this.faceDirector?.perform(null);
    this.restoreCatwalkCamera();
    // Tournée vers la caméra, la tête y reste ou en revient par son ressort, sans sauter.
    if (!this.paintingFace?.turned || this.facePinned || !this.snapshot?.faceMotionEnabled) this.headPoise?.rest();
    if (!this.facePinned && this.surface?.faceRig) this.showFace(this.faceDirector.rest());
    this.renderRequested = true;
  }
  setHeadPose(yaw: number, pitch = 0) {
    if (this.disposed) return;
    this.headPoise.pose(yaw, pitch);
    this.renderRequested = true;
  }
  setShootingBackdrop(texture: THREE.Texture | null, blur = 0) {
    if (this.disposed) {
      texture?.dispose();
      return;
    }
    if (this.shootingTexture && this.shootingTexture !== texture) this.shootingTexture.dispose();
    this.shootingTexture = texture;
    const mood = texture ? null : this.fxMoodBackdrop;
    this.lighting?.setShootingBackdrop(texture ?? mood?.texture ?? null, mood ? mood.blur : blur);
    this.renderRequested = true;
  }
  /**
   * fx-mood : ambiance de l'Atelier FX (lumière teintée, décor), hors look et projet. Le studio devient propriétaire
   * de la texture du décor ; `null` rend l'illuminant et le fond du préréglage à l'identique.
   */
  setFxMood(mood: Parameters<FxMoodTarget['setFxMood']>[0]) {
    if (this.disposed) {
      mood?.backdrop.dispose();
      return;
    }
    if (this.fxMoodBackdrop && this.fxMoodBackdrop.texture !== mood?.backdrop) this.fxMoodBackdrop.texture.dispose();
    this.fxMoodBackdrop = mood ? { texture: mood.backdrop, blur: mood.blur } : null;
    this.fxMoodLight = mood ? { light: mood.light, rig: mood.rig } : null;
    this.setFxMoodShown();
    this.renderRequested = true;
  }
  private setFxMoodShown() {
    this.lighting?.setMoodLight(this.fxMoodLight?.light ?? null, this.fxMoodLight?.rig ?? null);
    const { texture = null, blur = 0 } = this.fxMoodBackdrop ?? {};
    if (!this.shootingTexture) this.lighting?.setShootingBackdrop(texture, blur);
  }
  triggerFlash(peak = 1) {
    if (this.disposed) return;
    this.flashLevel = Math.max(0, Math.min(1, peak));
    this.lastFlashTime = 0;
    this.lighting?.setFlashBoost(this.flashLevel);
    this.renderRequested = true;
  }
  private restoreCatwalkCamera() {
    if (!this.catwalkBase || !this.controls) return;
    this.camera.position.copy(this.catwalkBase.target).add(this.catwalkBase.offset);
    this.controls.target.copy(this.catwalkBase.target);
    this.controls.update();
    this.catwalkBase = null;
  }
  /** Pose figée pour les harness ; `null` rend la main au réalisateur. */
  pinFaceMotion(weights: Float32Array | null) {
    this.renderRequested = true;
    this.headPoise.rest();
    this.facePinned = weights;
    this.presentedFacePose = null;
    this.faceClock.suspend();
    this.surface?.animateFace(weights ?? this.faceDirector.rest(), lidClosure(weights ?? this.faceDirector.weights));
  }
  /** Pose des yeux du produit tenu, avant toute question de présence du pinceau. */
  private get stepPose() {
    const settings = this.options.faceMotion;
    const painting = this.options.tool !== 'orbit' && !this.temporaryOrbit && this.options.view === 'material';
    return {
      painting,
      wanted:
        settings?.eyeSteps && painting && !this.options.before
          ? facePoseFor(this.productSource(this.options.productId))
          : null,
    };
  }
  /** Doigt ou stylet : la pose reste en place entre deux contacts, faute de survol pour l'annoncer. */
  private get keepsPose() {
    return this.directPointer || this.coarsePointer.matches;
  }
  /** Les appuis partent toujours de la même pose : paupière arrivée et, pour ces produits ou au tactile, tête au centre. */
  private openPoseGate(x: number, y: number): THREE.Intersection | null | undefined {
    this.poseGate = null;
    if (
      this.facePinned ||
      !this.surface.faceRig ||
      !this.options.faceMotion ||
      this.options.before ||
      this.options.view !== 'material'
    )
      return undefined;
    const hit = this.hit(x, y);
    const eyes = hit
      ? this.surface.brushZone(hit.point) === 'eyes'
      : this.surface.nearProjectedEye(
          this.camera,
          this.renderer.domElement.getBoundingClientRect(),
          x,
          y,
          this.options.radius,
        );
    // Une pose tenue finit de céder avant le premier dépôt, où qu'il soit.
    const gate = new WorkPoseGate(
      eyes || this.faceDirector.staged,
      this.faceDirector,
      this.headPoise,
      this.paintingFace.turned,
    );
    if (!gate.ready(this.workPoseInput(), this.keepsPose)) this.poseGate = gate;
    return hit ?? null;
  }
  private workPoseInput() {
    const settings = this.options.faceMotion!;
    const pose = forcedEyePose(settings.eyes ?? 'auto', this.stepPose.wanted);
    return {
      live: this.snapshot.faceMotionEnabled,
      intensity: settings.intensity,
      pose,
      holdEyes: true,
      holdMouth: false,
      keepOpen: (settings.eyes ?? 'auto') === 'open',
    };
  }
  /** Regard qui viserait la caméra, seulement quand quelque chose le demande. */
  private cameraGaze() {
    if (!this.options.faceMotion?.eyeContact && this.faceDirector.activeExpression?.id !== 'gaze') return null;
    const at = this.surface.gazeAngles(this.camera.position);
    return at && gazeToward(at.yaw, at.pitch);
  }
  /** head-follow-v1 : tête qui relaierait les yeux, d'après la caméra vue du corps et non de la tête déjà tournée. */
  private cameraTurn() {
    if (!this.options.faceMotion?.eyeContact || this.options.tool !== 'orbit') return null;
    const at = this.surface.gazeAngles(this.camera.position);
    if (!at) return null;
    const { yaw, pitch } = this.headPoise.fromHead(at.yaw, at.pitch);
    return headToward(yaw, pitch);
  }
  private showFace(weights: Float32Array) {
    if (this.surface.faceRig?.matchesPose(weights)) return;
    this.surface.animateFace(weights, lidClosure(weights));
    // Après la coupure de la micro-vie, le réalisateur tend exponentiellement
    // vers le repos. Le rig et le picking conservent les poids exacts. Cumuler
    // les variations sous la précision d’un poids Float32 normalisé avant
    // d’envoyer une image, et toujours présenter une pose arrivée à zéro.
    const previous = this.presentedFacePose;
    if (
      this.snapshot.faceMotionEnabled ||
      !previous ||
      weights.some((w, i) => Math.abs(w - previous[i]!) > 1e-4 || (w === 0 && previous[i] !== 0))
    ) {
      this.renderRequested = true;
      if (previous) previous.set(weights);
      else this.presentedFacePose = weights.slice();
    }
  }
  private completePose() {
    const gate = this.poseGate;
    if (!gate || !this.options.faceMotion) return;
    const weights = gate.finish(this.workPoseInput(), this.keepsPose);
    if (weights) this.showFace(weights);
  }
  private stepFace(time: number) {
    if (this.hairSalon?.previewing) return;
    if (this.facePinned || !this.surface.faceRig) return;
    if (!this.options.faceMotion) {
      if (this.intake.pointerId === null) this.headPoise.rest();
      return;
    }
    // La pose peut se préparer au survol, mais aucun mouvement ne déplace la
    // surface sous un dépôt. L'horloge reprend sans rattrapage au relâchement.
    const gate = this.poseGate;
    if (gate?.expired(time)) {
      // Doigt immobile, peut-être une tape ou un appui long : la pose s'achève, le dépôt attend encore.
      if (this.intake.pending.waitingForTouch) {
        this.completePose();
        this.poseGate = null;
      } else this.intake.flush(true);
      return;
    }
    if ((this.intake.pointerId !== null && !gate) || this.intake.gate.layer) {
      this.faceClock.suspend();
      return;
    }
    const previous = this.faceClock.seconds,
      delta = this.faceClock.step(time, !document.hidden) - previous;
    if (!(delta > 0)) return;
    const settings = this.options.faceMotion,
      { painting, wanted } = this.stepPose,
      now = this.faceClock.seconds;
    if (gate) {
      const input = this.workPoseInput();
      const weights = gate.advance(input, this.keepsPose, delta);
      if (weights) this.showFace(weights);
      // Pose atteinte : le tracé en attente se projette sur la peau telle qu'elle restera.
      if (gate.ready(input, this.keepsPose)) {
        this.poseGate = null;
        if (!this.intake.pending.waitingForTouch) this.intake.flush(true);
      }
      return;
    }
    const weights = this.paintingFace.step(this.faceDirector, this.headPoise, {
      now,
      delta,
      settings,
      painting,
      wanted,
      live: this.snapshot.faceMotionEnabled,
      stroking: this.intake.pointerId !== null,
      hovering: this.hovering,
      zone: this.faceZone,
      eyeApproach: this.eyeApproach,
      orbiting: this.orbiting,
      keepsPose: this.keepsPose,
      salonTalk: salonTalkEnabled(settings, this.reducedMotion.matches),
      camera: this.cameraGaze(),
      towards: this.cameraTurn(),
      stage: this.options.tool === 'orbit',
    });
    const { stageHead } = this.faceDirector;
    if (stageHead) this.headPoise.pose(stageHead.yaw, stageHead.pitch);
    const shooting = this.faceDirector.activeExpression;
    if (shooting?.id === 'catwalk') {
      const from = 1 - THREE.MathUtils.smoothstep(shooting.age, 0, 0.6);
      this.headPoise.pose(
        shooting.headYaw + this.catwalkFrom.yaw * from,
        shooting.headPitch + this.catwalkFrom.pitch * from,
      );
      if (this.orbiting) this.catwalkBase = null;
      else if (this.catwalkBase && this.controls) {
        const offset = this.catwalkBase.offset
          .clone()
          .applyAxisAngle(THREE.Object3D.DEFAULT_UP, shooting.cameraYaw)
          .multiplyScalar(shooting.cameraDistanceScale);
        this.camera.position.copy(this.catwalkBase.target).add(offset);
        this.controls.target.copy(this.catwalkBase.target);
      }
    } else if (this.catwalkBase) {
      this.restoreCatwalkCamera();
      this.headPoise.rest();
    }
    if (weights) this.showFace(weights);
  }
  /** Orientation directe de la keyLight (lot 34) ; `null` rétablit le préréglage d'éclairage courant. */
  /**
   * studio-view-inset-v1 : part de la scène couverte par l'interface (px CSS). Le canevas garde sa taille ; le visage se
   * recentre dans la zone libre par décalage de vue, animé entre deux gestes. `null` ou zéro = vue historique.
   */
  setViewInset(inset: Partial<ViewInset> | null) {
    const next = { ...NO_VIEW_INSET, ...inset };
    if (sameViewInset(next, this.viewInsetTarget, 0.01)) return;
    this.viewInsetTarget = next;
    this.renderRequested = true;
  }
  /** Décalage de vue en vigueur, pour les preuves : taille du canevas et fenêtre de la caméra. */
  viewState() {
    const size = this.renderer?.getSize(new THREE.Vector2());
    return {
      width: size?.x ?? 0,
      height: size?.y ?? 0,
      canvas: this.renderer ? [this.renderer.domElement.width, this.renderer.domElement.height] : [0, 0],
      inset: { ...this.viewInsetShown },
      target: { ...this.viewInsetTarget },
      offset: this.camera.view?.enabled ? { ...this.camera.view } : null,
    };
  }
  private applyViewOffset(suspended = false) {
    if (!this.renderer) return;
    const size = this.renderer.getSize(new THREE.Vector2());
    const view = suspended ? null : viewOffsetFor(size.x, size.y, this.viewInsetShown);
    if (view) this.camera.setViewOffset(view.fullWidth, view.fullHeight, view.x, view.y, view.width, view.height);
    else if (this.camera.view?.enabled) this.camera.clearViewOffset();
  }
  /** Curseur parlant (lot 40) : l'anneau prend la teinte du produit, assombrie si elle se confond avec la peau. */
  /**
   * Pipette (Alt + clic, appui long tactile du lot 40b) : produit déjà posé sous le point, sans relecture GPU.
   * Rend faux si le studio n'est pas prêt.
   */
  pickAt(clientX: number, clientY: number) {
    if (!this.snapshot.ready || this.snapshot.error || this.intake.gate.waits) return false;
    const hit = this.hit(clientX, clientY);
    const uv = hit ? this.surface.paintUV(hit) : null;
    const region = this.contactRegion(uv);
    const picked = uv ? pickPaintedProduct(this.look, uv, region) : null;
    this.onProductPicked?.(picked, region ? REGION_LABELS[region] : 'hors du visage');
    return true;
  }
  /** Lecture seule de la région faciale sous un point écran (suggestion contextuelle en mode Rotation). */
  regionAtScreen(clientX: number, clientY: number): { region: FaceRegion; label: string } | null {
    if (!this.snapshot.ready || this.snapshot.error || this.intake.gate.waits) return null;
    const hit = this.hit(clientX, clientY);
    const uv = hit ? this.surface.paintUV(hit) : null;
    const region = this.contactRegion(uv);
    return region ? { region, label: REGION_LABELS[region] } : null;
  }
  /**
   * Abandonne l'appui tactile en cours comme l'arrivée d'un second doigt (échantillons retenus retirés, geste clos).
   * Rend vrai si cet appui a déjà enregistré un geste : l'appelant l'annule alors par `undo()`, au bit près.
   */
  cancelPress() {
    return this.intake.pointerId !== null && this.abandonPress();
  }
  private abandonPress() {
    this.paintingFace.glancePending = false;
    this.cursor.visible = false;
    this.hideLiveBrush();
    this.renderRequested = true;
    return this.intake.abandon();
  }
  /** Nombre de gestes du look (double tap du lot 40b : recadrer seulement si les tapes n'ont rien déposé). */
  get strokeCount() {
    return this.look.strokes.length;
  }
  /**
   * studio-glass-v1 (lot 40c) : pose (ou repose) le crochet du verre liquide et demande une image. Appelé avant chaque
   * image présentée, il rend la passe à appliquer ; sans crochet, rendu historique au pixel près.
   */
  setGlass(frame: GlassFrame | null) {
    this.glassFrame = frame;
    this.renderRequested = true;
    return this.renderer;
  }
  /** Charge le verre liquide (chunk paresseux) et le pose sur les îlots de `root` ; rend la fonction de retrait. */
  attachGlass(host: RefObject<HTMLElement | null>, root: HTMLElement) {
    return import('./studio-glass').then(module => module.attachStudioGlass(this, host, root));
  }
  setCursorTint(color: string | null) {
    const tint = new THREE.Color(color ?? CURSOR_COLOR);
    if (color) {
      const hsl = tint.getHSL({ h: 0, s: 0, l: 0 });
      if (hsl.l > 0.42) tint.setHSL(hsl.h, Math.min(1, hsl.s * 1.1), 0.3);
    }
    if (tint.equals(this.cursor.material.color)) return;
    this.cursor.material.color.copy(tint);
    this.mirrorCursor.material.color.copy(tint);
    this.renderRequested = true;
  }
  setDirectLight(angles: DirectLightAngles | null) {
    if (!this.lighting) return;
    this.lighting.setDirectLight(angles);
    this.renderRequested = true;
  }
  /** light-touch-v1 : douceur de la source et débouchage, comme l'orientation : jusqu'au prochain préréglage. */
  setLightTouch(touch: LightTouch | null) {
    if (!this.lighting) return;
    this.lighting.setLightTouch(touch);
    this.renderRequested = true;
  }
  getDirectLight(): DirectLightAngles {
    return this.lighting?.getDirectLightAngles() ?? { azimuth: 20, elevation: 25 };
  }
  get hasDirectLightOverride(): boolean {
    return this.lighting?.hasDirectLightOverride ?? false;
  }
  /** Capture l'image affichée juste avant qu’un réglage ne change les shaders. */
  private retainStageFrame() {
    if (
      !this.snapshot.ready ||
      !this.lighting ||
      this.retainedStageFrame ||
      this.snapshot.error ||
      this.lightingPreviewActive
    )
      return;
    const visible = [this.cursor.visible, this.mirrorCursor.visible, this.liveBrush?.root.visible ?? false] as const;
    try {
      this.cursor.visible = this.mirrorCursor.visible = false;
      if (this.liveBrush) this.liveBrush.root.visible = false;
      this.renderHairShadow();
      this.lighting.render();
      const cover = stageFrameCover(this.renderer.domElement);
      if (!cover) return;
      this.host.append(cover);
      this.retainedStageFrame = cover;
    } catch {
      /* Le message de préparation prend le relais si la capture est indisponible. */
    } finally {
      [this.cursor.visible, this.mirrorCursor.visible] = [visible[0], visible[1]];
      if (this.liveBrush) this.liveBrush.root.visible = visible[2];
    }
  }
  private releaseStageFrame() {
    this.retainedStageFrame?.remove();
    this.retainedStageFrame = null;
  }
  /** Prépare les vrais passages (MRT, ombres, post-traitement), puis l'applicateur invisible. */
  private prepareShaders(stage: 'first-face' | 'interactive' = 'interactive'): Promise<void> {
    if (this.shaderPreparation) return this.shaderPreparation;
    this.needsShaderPreparation = false;
    this.shaderPreparation = (async () => {
      this.simulationFrame = 0;
      this.suspendHairMotion();
      this.jewelryClock.suspend();
      this.faceClock.suspend();
      this.snapshot.preparingShaders = true;
      this.emit();
      const canvas = this.renderer.domElement,
        visibility = canvas.style.visibility;
      const cursorVisible = this.cursor.visible,
        brushVisible = this.liveBrush?.root.visible ?? false;
      const culling = new Map<THREE.Object3D, boolean>();
      canvas.style.visibility = 'hidden';
      try {
        // Une tranche rend la main à l'interface avant la préparation GPU.
        await new Promise(resolve => setTimeout(resolve, 0));
        if (this.disposed) return;
        this.cursor.visible = true;
        if (this.liveBrush) this.liveBrush.root.visible = true;
        for (const root of this.liveBrush ? [this.cursor, this.liveBrush.root] : [this.cursor])
          root.traverse(o => {
            culling.set(o, o.frustumCulled);
            o.frustumCulled = false;
          });
        this.renderHairShadow();
        // Auto peut basculer les ombres de contact après un geste. Chauffer aussi
        // cette variante avant de rendre le canevas interactif, avec les mêmes mèches.
        if (
          stage === 'interactive' &&
          this.options.graphics === 'auto' &&
          lightingSettings(this.options).ambientOcclusion
        ) {
          const alternateAO = !this.shownLighting().ambientOcclusion;
          await this.prepareLighting(alternateAO);
          if (this.disposed) return;
          this.lighting!.render(alternateAO);
        }
        await this.prepareLighting();
        if (this.disposed) return;
        this.lighting!.render();
        const device = (this.renderer.backend as unknown as { device?: GPUDevice }).device;
        await device?.queue.onSubmittedWorkDone();
        if (!this.disposed) {
          const rect = canvas.getBoundingClientRect();
          // Prépare aussi les bornes et les caches CPU de la pose courante.
          for (const [u, v] of [
            [0.5, 0.5],
            [0.35, 0.55],
            [0.65, 0.55],
            [0.5, 0.3],
            [0.5, 0.7],
          ])
            this.hit(rect.left + rect.width * u!, rect.top + rect.height * v!);
        }
      } finally {
        this.cursor.visible = cursorVisible;
        if (this.liveBrush) this.liveBrush.root.visible = brushVisible;
        culling.forEach((value, object) => {
          object.frustumCulled = value;
        });
        try {
          if (!this.disposed && !this.snapshot.error) {
            this.renderHairShadow();
            this.lighting!.render();
          }
        } finally {
          canvas.style.visibility = visibility;
          this.releaseStageFrame();
          this.snapshot.preparingShaders = false;
          this.shaderPreparation = null;
          this.autoGraphics.reset(performance.now());
          this.gpuCost = 0;
          this.lastBudgetFrame = 0;
          this.frameStats = new FrameStats();
          if (!this.disposed) this.intake.settle();
          if (!this.disposed) this.emit();
        }
      }
    })();
    return this.shaderPreparation;
  }
  private applyShadowMapSize() {
    const size = this.renderProfile().shadowMapSize;
    const { shadow } = this.keyLight;
    if (shadow.mapSize.x === size && shadow.mapSize.y === size) return;
    shadow.mapSize.set(size, size);
    shadow.map?.dispose();
    shadow.needsUpdate = true;
  }
  private hasMaterialStrokes(): boolean {
    if (!('simulation' in this.look)) return false;
    const count = this.look.strokes.length;
    if (!this.dirty && this.materialStrokesCache.look === this.look && this.materialStrokesCache.count === count) {
      return this.materialStrokesCache.found;
    }
    const found = this.look.strokes.some(stroke => 'material' in stroke && stroke.material);
    this.materialStrokesCache = { look: this.look, count, found };
    return found;
  }
  private applyAutoProfile() {
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, this.renderProfile().pixelRatio));
    this.applyShadowMapSize();
    this.sizeStale = true;
    this.updateHairShading();
    this.lighting!.apply(this.shownLighting());
    this.gpuCost = 0;
    this.snapshot.autoQuality = this.autoGraphics.level + 1;
    this.renderRequested = true;
  }
  private budgetFrame(start: number, time: number) {
    if (this.options.graphics !== 'auto') return;
    const device = (this.renderer.backend as unknown as { device?: GPUDevice }).device;
    if (device && !this.gpuProbePending && time - this.lastGPUProbe > 150) {
      this.gpuProbePending = true;
      this.lastGPUProbe = time;
      void device.queue
        .onSubmittedWorkDone()
        .then(() => {
          this.gpuCost = performance.now() - start;
        })
        .catch(() => {})
        .finally(() => {
          this.gpuProbePending = false;
        });
    }
    const gap = this.lastBudgetFrame ? time - this.lastBudgetFrame : 0;
    this.lastBudgetFrame = time;
    // Les échéances manquées restent un signal de surcharge que la file WebGPU
    // ne mesure pas. Le délai volontaire de 33,3 ms n'est pas un coût.
    const cost = Math.max(performance.now() - start, this.gpuCost, gap > 40 ? gap : 0);
    this.snapshot.renderCostMs = cost;
    this.snapshot.autoQuality = this.autoGraphics.level + 1;
    if (
      this.autoGraphics.sample(
        time,
        cost,
        this.arriving || this.intake.pointerId !== null || this.intake.gate.waits || document.hidden,
      )
    ) {
      this.applyAutoProfile();
    }
  }
  private frame(time: number) {
    if (this.disposed || this.snapshot.error) return;
    if (document.hidden) {
      this.simulationFrame = 0;
      this.frameStats.record(time, true);
      this.autoGraphics.reset(time);
      return;
    }
    if (this.shaderPreparation || this.intake.gate.startup) return;
    if (
      this.needsShaderPreparation &&
      this.intake.pointerId === null &&
      !this.intake.gate.waits &&
      !this.lightingPreviewActive
    ) {
      void this.prepareShaders().catch(error => this.fail(String(error)));
      return;
    }
    if (this.lightingPreviewActive) {
      // Three's passes and shadows update once per animation frame, not once per render() call.
      this.simulationFrame = 0;
      this.suspendHairMotion();
      this.jewelryClock.suspend();
      this.faceClock.suspend();
      this.restoreCatwalkCamera();
      this.headPoise.rest();
      if (!this.facePinned && this.surface.faceRig?.active) this.surface.animateFace(this.faceDirector.rest(), 0);
      const pending = this.lightingPreviewFrame;
      this.lightingPreviewFrame = null;
      pending?.run();
      return;
    }
    try {
      const simulationActive = !this.intake.gate.locks && this.simulationPlaying && this.hasMaterialStrokes();
      const hair = this.surface.visibleHair;
      const movingJewelry = this.snapshot.jewelryMotionEnabled && (this.surface.jewelry?.pendantCount ?? 0) > 0;
      const contacts = this.surface.fiberContacts;
      const idleQuiet =
        this.snapshot.renderIdle &&
        !this.renderRequested &&
        !this.dirty &&
        !this.settleHair &&
        !this.sizeStale &&
        !simulationActive &&
        !this.pendingHover &&
        this.intake.pointerId === null &&
        !this.intake.retained.active &&
        !this.orbiting &&
        !this.hairProbe &&
        !this.probedHair &&
        !this.hairSalon &&
        !this.snapshot.hairMotionEnabled &&
        !(hair && (hair.physicsActive || hair.animationTime !== 0)) &&
        !movingJewelry &&
        !this.snapshot.faceMotionEnabled &&
        !this.poseGate &&
        !this.faceDirector.activeExpression &&
        !this.faceDirector.lipsPlaying &&
        !this.catwalkBase &&
        !this.paintingFace.turned &&
        !this.paintingFace.glancePending &&
        this.paintingFace.lipFinishAt === null &&
        this.flashLevel === 0 &&
        !this.lightingPreviewCover &&
        !(this.liveBrush?.root.visible && this.liveBrush.isSettling) &&
        contacts.brows === this.presentedContacts?.brows &&
        contacts.lashes === this.presentedContacts?.lashes &&
        sameViewInset(this.viewInsetShown, this.viewInsetTarget);
      if (idleQuiet) {
        this.simulationFrame = time;
        this.pupilTime = time;
        this.lastBrushRelaxTime = time;
        this.inspectGPU();
        if (
          this.gpu &&
          this.previewRevision !== this.gpuRevision &&
          this.intake.pointerId === null &&
          !this.inspectionPending &&
          this.isAtlasPreviewVisible()
        )
          this.inspectGPU(true);
        if (
          this.options.graphics === 'auto' &&
          this.autoGraphics.sampleRest(
            time,
            this.arriving || this.intake.pointerId !== null || this.intake.gate.waits || document.hidden,
          )
        ) {
          this.applyAutoProfile();
          this.emit();
        }
        this.lastBudgetFrame = 0;
        return;
      }
      if (simulationActive && this.simulationFrame) {
        this.simulationRemainder += Math.min(0.1, Math.max(0, (time - this.simulationFrame) / 1000)) * FILM_HZ;
        const ticks = Math.floor(this.simulationRemainder);
        if (ticks) {
          this.simulationRemainder -= ticks;
          this.advanceTicks(ticks);
        }
      }
      this.simulationFrame = time;
      if (this.options.graphics === 'auto' && !this.snapshot.renderIdle && !this.autoGraphics.due(time)) return;
      const renderStart = performance.now();
      if (this.sizeStale) {
        this.sizeStale = false;
        this.resize();
        this.renderRequested = true;
      }
      // Recadrage d'un tiroir : jamais pendant un appui, pour que le visage ne glisse pas sous le pinceau.
      // Un appui retenu compte : il sera rejoué sous le cadrage où il a été tracé.
      if (
        this.intake.pointerId === null &&
        !this.intake.retained.active &&
        !sameViewInset(this.viewInsetShown, this.viewInsetTarget)
      ) {
        this.viewInsetShown = this.reducedMotion.matches
          ? this.viewInsetTarget
          : stepViewInset(this.viewInsetShown, this.viewInsetTarget, 0.3);
        this.applyViewOffset();
        this.renderRequested = true;
      }
      this.frameIndex++;
      const queued = this.pendingHover;
      if (queued && !this.orbiting) {
        this.pendingHover = null;
        this.hoverFrame = this.frameIndex;
        this.hover(queued.x, queued.y, queued.buttons);
        this.emit(true);
      }
      const probe = this.hairProbe;
      // Une coupe gardée en cache ne doit pas rester écartée par la sphère.
      if (this.probedHair && this.probedHair !== hair) this.probedHair.setProbe(null);
      this.probedHair = probe ? hair : null;
      hair?.setProbe(probe ? probe.center : null, probe?.radius ?? 0);
      this.hairSalon?.frame(time);
      const salonPreview = !!this.hairSalon?.previewing;
      const hairEnabled =
        !!hair && (!this.hairSalon || salonPreview) && (this.snapshot.hairMotionEnabled || !!probe || salonPreview);
      const jewelryTime = this.jewelryClock.step(time, movingJewelry);
      const headYaw = this.headPoise.rotation.y;
      const headPitch = this.headPoise.rotation.x;
      if (this.flashLevel > 0) {
        const flashDt = this.lastFlashTime ? Math.min(0.1, Math.max(0, (time - this.lastFlashTime) / 1000)) : 0;
        this.lastFlashTime = time;
        if (flashDt > 0) {
          this.flashLevel *= Math.exp(-flashDt / 0.11);
          if (this.flashLevel < 0.004) this.flashLevel = 0;
          this.lighting?.setFlashBoost(this.flashLevel);
        }
        this.renderRequested = true;
      }
      this.stepPupils(time);
      // Les échéances de la pose de travail continuent même quand la micro-vie est coupée.
      this.stepFace(time);
      this.controls.update();
      let hairActive = false;
      if (hairEnabled) {
        const prevHairTime = this.hairClock.seconds;
        const hairTime = this.hairClock.step(time, true);
        const hairDt = hairTime - prevHairTime;
        const camPos = this.camera.position,
          target = this.controls.target;
        const tracker = hair.tracker;
        const impulse =
          tracker?.sample(
            hairDt,
            this.headPoise.rotation.x,
            this.headPoise.rotation.y,
            this.headPoise.rotation.z,
            this.headPoise.position.x,
            this.headPoise.position.y,
            this.headPoise.position.z,
            camPos.x - target.x,
            camPos.y - target.y,
            camPos.z - target.z,
            this.faceDirector.weights,
          ) ?? false;
        const shouldStep = hair.hasAmbientBreeze || hair.physicsActive || impulse || hair.hasProbe;
        if (shouldStep && hairDt > 0)
          hairActive = this.surface.stepHairPhysics(hairDt, tracker?.head, tracker?.camera, hairTime);
        else if (shouldStep) hairActive = true;
        else if (movingJewelry || this.renderRequested || this.dirty) hair.applyJewelryContact();
      } else {
        this.suspendHairMotion();
        if (hair && (hair.physicsActive || hair.animationTime !== 0)) {
          if (this.surface.resetHairMotion()) this.renderRequested = true;
        } else if (hair && (movingJewelry || this.renderRequested || this.dirty)) {
          hair.applyJewelryContact();
        }
      }
      this.surface.jewelry?.animate(jewelryTime);
      let brushActive = false;
      if (this.liveBrush?.root.visible && this.liveBrush.isSettling) {
        const brushDt = this.lastBrushRelaxTime
          ? Math.min(0.1, Math.max(0, (time - this.lastBrushRelaxTime) / 1000))
          : 1 / 60;
        this.liveBrush.relax(brushDt);
        brushActive = true;
      }
      this.lastBrushRelaxTime = time;
      const latestContacts = this.surface.fiberContacts;
      const changed =
        this.renderRequested ||
        this.dirty ||
        hairActive ||
        movingJewelry ||
        brushActive ||
        Math.abs(this.headPoise.rotation.y - headYaw) > 1e-5 ||
        Math.abs(this.headPoise.rotation.x - headPitch) > 1e-5 ||
        !!this.faceDirector.activeExpression ||
        this.flashLevel > 0 ||
        !!this.lightingPreviewCover ||
        latestContacts.brows !== this.presentedContacts?.brows ||
        latestContacts.lashes !== this.presentedContacts?.lashes;
      if (!changed && !this.settleHair) {
        // Une relecture différée peut encore être due après le dernier dépôt.
        this.inspectGPU();
        if (
          this.gpu &&
          this.previewRevision !== this.gpuRevision &&
          this.intake.pointerId === null &&
          !this.inspectionPending &&
          this.isAtlasPreviewVisible()
        )
          this.inspectGPU(true);
        if (!this.snapshot.renderIdle && time - this.lastPresentation >= 250) {
          this.snapshot.renderIdle = true;
          this.snapshot.fps = 0;
          this.frameStats.suspend();
          this.emit();
        }
        if (
          this.options.graphics === 'auto' &&
          this.snapshot.renderIdle &&
          this.autoGraphics.sampleRest(
            time,
            this.arriving || this.intake.pointerId !== null || this.intake.gate.waits || document.hidden,
          )
        ) {
          this.applyAutoProfile();
          this.emit();
        }
        // Une attente volontaire ne doit pas compter comme surcharge en qualité Auto.
        this.lastBudgetFrame = 0;
        return;
      }
      if (this.snapshot.renderIdle) {
        this.snapshot.renderIdle = false;
        this.autoGraphics.resume(time);
        this.gpuCost = 0;
        this.emit(this.intake.pointerId !== null);
      }
      this.lastPresentation = time;
      this.presentedContacts = latestContacts;
      this.renderRequested = false;
      // À pose et caméra identiques la passe cheveux attribue un poids nul à
      // l’historique. Cette dernière présentation efface la reprojection en mouvement.
      this.settleHair = changed && !!hair && hasTemporalHair(this.options.hairShading ?? 'hair-shading-v12');
      this.syncZoneOutlines();
      this.syncChallengeHeatmap();
      if (this.dirty) this.refresh();
      this.syncMakeupFx();
      if (this.sparkleActive() || this.fxScene?.attached) this.sparkleLight.update(this.keyLight);
      this.renderHairShadow();
      this.lighting!.glass =
        this.glassFrame?.(this.intake.pointerId !== null, this.options, this.snapshot.backend) ?? null;
      if (this.lighting!.renderPaced(time)) this.renderRequested = true;
      this.touchPreview?.(this.renderer.domElement);
      this.onPresented?.();
      this.lightingPreviewCover?.remove();
      this.lightingPreviewCover = null;
      // A change made during the readback throttle window must still be inspected later.
      // In particular, undo/redo can change the GPU without generating another pointer event.
      this.inspectGPU();
      if (
        this.gpu &&
        this.previewRevision !== this.gpuRevision &&
        this.intake.pointerId === null &&
        !this.inspectionPending &&
        this.isAtlasPreviewVisible()
      )
        this.inspectGPU(true);
      this.budgetFrame(renderStart, time);
      const report = this.frameStats.record(time, document.hidden);
      if (report) {
        Object.assign(this.snapshot, report);
        this.emit(this.intake.pointerId !== null);
      }
    } catch (error) {
      this.fail(error instanceof Error ? error.message : String(error));
    }
  }
  previewShade(product: CosmeticProduct | null) {
    if (product && this.canMutate() && this.options.view === 'material' && !this.options.before) {
      this.shadePreview ??= new ShadePreview(this.mesh, this.surface.paintCoordinates);
      this.shadePreview.show(product, this.atlas.mask);
    } else if (this.shadePreview?.mesh.visible) {
      this.shadePreview.mesh.visible = false;
    } else return;
    this.renderRequested = true;
  }
  setOptions(options: StudioOptions) {
    if (this.look?.products.length && !this.look.products.some(p => p.id === options.productId)) {
      options = { ...options, productId: this.look.products[0]!.id };
    }
    const prevProductId = this.options.productId;
    const prevTool = this.options.tool;
    this.previewShade(null);
    this.renderRequested = true;
    const changedEyelashes = eyelashSettingsKey(this.options.eyelashes) !== eyelashSettingsKey(options.eyelashes);
    if (changedEyelashes) this.finishStroke();
    if (this.options.productId !== options.productId) {
      this.paintingFace.faceActivity = this.faceClock.seconds + FACE_MOTION.pose.selection - FACE_MOTION.pose.away;
      this.layerFailure = null;
    }
    if (closesStroke(this.options, options)) this.finishStroke();
    // Sortie de l'étape, changement d'outil ou comparaison : un regard encore en attente ne partira pas plus tard.
    if (
      this.options.productId !== options.productId ||
      this.options.tool !== options.tool ||
      this.options.view !== options.view ||
      this.options.before !== options.before ||
      !options.faceMotion ||
      (this.options.faceMotion?.eyes ?? 'auto') !== (options.faceMotion.eyes ?? 'auto')
    )
      this.paintingFace.glancePending = false;
    const changedView = this.options.view !== options.view;
    const changedSparkle = (this.options.sparkle ?? 'off') !== (options.sparkle ?? 'off');
    const brushSelectionOnly =
      this.options.productId !== options.productId &&
      (Object.keys({ ...this.options, ...options }) as (keyof StudioOptions)[]).every(
        key => BRUSH_OPTIONS.has(key) || this.options[key] === options[key],
      );
    // zone-outlines-v1, symétrie et stabilisateur n'agissent pas sur les champs déjà posés.
    const uiOnly =
      (Object.keys({ ...this.options, ...options }) as (keyof StudioOptions)[]).every(
        key =>
          key === 'zoneOutlines' ||
          key === 'studioGlass' ||
          key === 'brushSymmetry' ||
          key === 'brushStabilization' ||
          this.options[key] === options[key],
      ) &&
      (this.options.zoneOutlines !== options.zoneOutlines ||
        this.options.studioGlass !== options.studioGlass ||
        this.options.brushSymmetry !== options.brushSymmetry ||
        this.options.brushStabilization !== options.brushStabilization);
    const changedHair =
      this.options.hairStyle !== options.hairStyle ||
      (this.options.hairRender ?? 'cards') !== (options.hairRender ?? 'cards');
    const changedGraphics = (this.options.graphics ?? 'high') !== (options.graphics ?? 'high');
    const changedBrows = (this.options.brows ?? 'none') !== (options.brows ?? 'none');
    // Le pinceau n'est pas dans cette liste : chaque produit a le sien, et une préparation complète masque le canevas
    // une à plusieurs secondes. Choisir une teinte figeait donc le studio, et un geste commencé à ce moment était ignoré.
    // Un applicateur jamais affiché se compile à sa première image.
    if (
      (
        [
          'view',
          'hairShading',
          'skinShading',
          'eyeShading',
          'ambientOcclusion',
          'toneMapping',
          'sparkle',
          'skinSubsurface',
          'powderGrain',
          'tearModel',
          'tshirt',
        ] as const
      ).some(key => this.options[key] !== options[key]) ||
      changedGraphics ||
      changedEyelashes ||
      changedBrows
    ) {
      this.retainStageFrame();
      this.needsShaderPreparation = true;
    }
    this.intake.checkContext(options);
    this.options = options;
    if (this.cursorBrush !== options.brush) {
      this.liveBrush?.setBrush(options.brush);
      this.cursorBrush = options.brush;
      this.cursor.material.map?.dispose();
      this.cursor.material.map = cursorTexture(options.brush);
      this.cursor.material.needsUpdate = true;
      this.mirrorCursor.material.map = this.cursor.material.map;
      this.mirrorCursor.material.needsUpdate = true;
    }
    this.syncLiveBrushAppearance();
    this.updateMotionPreferences();
    // Le canevas reprend sa taille juste avant le prochain rendu, comme après un redimensionnement.
    if (changedGraphics && this.renderer) {
      this.autoGraphics.reset(performance.now());
      this.renderer.setPixelRatio(Math.min(devicePixelRatio, this.renderProfile().pixelRatio));
      this.applyShadowMapSize();
      this.sizeStale = true;
    }
    if (!this.mesh) return;
    if (changedEyelashes) {
      this.surface.setEyelashes(options.eyelashes);
      this.snapshot.triangles = this.surface.triangles;
    }
    this.surface.setLashPicking(
      this.look.products.find(p => p.id === options.productId)?.surfaceCosmetic?.kind === 'mascara',
    );
    this.surface.setFreckles(options.freckles);
    this.surface.setVitiligo(options.vitiligo);
    this.surface.setJewelry(options.jewelry);
    this.snapshot.avatarBytes = this.surface.bytes;
    this.syncSkinModels(options);
    this.updateEyeColor();
    this.updateHairShading();
    if (changedBrows) this.updateBrows();
    if (changedHair) {
      this.finishStroke();
      this.updateHair();
      this.cursor.visible = false;
      this.mirrorCursor.visible = false;
      this.hideLiveBrush();
    }
    this.updateControls();
    if (options.before || options.view !== 'material') this.hideLiveBrush();
    if (options.tool === 'orbit') {
      this.pendingHover = null;
      this.cursor.visible = false;
      this.mirrorCursor.visible = false;
      this.hideLiveBrush();
      this.hovering = false;
      this.snapshot.hover = null;
    }
    if (!options.brushSymmetry) this.mirrorCursor.visible = false;
    this.mesh.material.wireframe = options.view === 'wireframe';
    if (changedView || changedSparkle) {
      if (changedView && (options.view === 'regions' || options.view === 'uv')) {
        (this.debugTex.image.data as Uint8Array).set(regionDebugPixels(this.atlas.mask, options.view));
        this.debugTex.needsUpdate = true;
      }
      this.connectPaintMaterial();
    }
    this.flashLevel = 0;
    this.lighting?.apply(this.shownLighting());
    void this.syncFaceShadow();
    if (uiOnly) this.emit();
    else if (!brushSelectionOnly) {
      if (this.gpu) {
        this.gpu.sync(this.layerSession.display(this.look), options.before, this.pigmentModel());
        this.markPaintChanged();
      }
      this.dirty = true;
    } else {
      this.syncSkinBoundary();
      this.emit();
    }
    if (
      this.snapshot.ready &&
      !this.intake.gate.startup &&
      options.tool === 'deposit' &&
      (prevProductId !== options.productId || prevTool === 'orbit')
    ) {
      this.scheduleProductPrewarm(0, false);
    }
  }
  private pigmentModel(): PigmentModel {
    return this.options.pigmentModel ?? 'pigment-km-v1';
  }
  /** Left drag paints; right drag, two fingers or a held Space key always rotate; the wheel zooms. */
  private updateControls() {
    if (!this.controls) return;
    // Inspecter aussi l’arrière de la tête ; le canonique reste une surface frontale.
    this.controls.minAzimuthAngle = this.surface.id === 'metahuman' ? -Infinity : -Math.PI * 0.49;
    this.controls.maxAzimuthAngle = this.surface.id === 'metahuman' ? Infinity : Math.PI * 0.49;
    const orbit = this.options.tool === 'orbit' || this.temporaryOrbit;
    this.controls.enableRotate = true;
    this.controls.mouseButtons = {
      LEFT: orbit ? THREE.MOUSE.ROTATE : null,
      MIDDLE: THREE.MOUSE.DOLLY,
      RIGHT: THREE.MOUSE.ROTATE,
    };
    this.controls.touches = { ONE: orbit ? THREE.TOUCH.ROTATE : null, TWO: THREE.TOUCH.DOLLY_ROTATE };
    this.renderer.domElement.style.cursor = this.temporaryOrbit ? 'grab' : '';
  }
  setTemporaryOrbit(active: boolean) {
    if (active === this.temporaryOrbit) return;
    this.temporaryOrbit = active;
    this.renderRequested = true;
    if (active) {
      this.intake.cancelRetained('Geste annulé pendant le chargement : rotation activée.');
      this.finishStroke();
      this.intake.pointerId = null;
      this.pendingHover = null;
      this.cursor.visible = false;
      this.mirrorCursor.visible = false;
      this.hideLiveBrush();
      this.hovering = false;
      this.snapshot.hover = null;
      this.emit();
    }
    this.updateControls();
  }
  private updateHover(region: ReturnType<typeof regionAt>) {
    this.hoverRegion = region;
    const product = this.look.products.find(p => p.id === this.options.productId);
    if (!this.hovering || !product) {
      this.snapshot.hover = null;
      return;
    }
    const reachable =
      !!region &&
      allowsPaintRegion(product, region) &&
      !!this.snapshot.uv &&
      subzoneAt(this.snapshot.uv, this.options.faceTarget, region);
    const refusal = reachable ? this.layerRefusalFor(product, region!) : null,
      allowed = reachable && !refusal;
    const empty =
      allowed && this.options.tool === 'deposit' && !this.options.brushUnlimited && this.brushReserve(product.id) <= 0;
    const label = region
      ? allowed && faceTarget(this.options.faceTarget).bits
        ? faceTarget(this.options.faceTarget).label
        : REGION_LABELS[region]
      : 'Hors des zones maquillables';
    this.snapshot.hover = { label: this.intake.gate.layer ? 'Préparation de la zone…' : (refusal ?? label), allowed };
    const color = empty ? '#b7791f' : allowed ? '#8b4056' : '#8a8a86';
    (this.cursor.material as THREE.MeshBasicMaterial).color.set(color);
    (this.cursor.material as THREE.MeshBasicMaterial).opacity = allowed ? 0.9 : 0.55;
    (this.mirrorCursor.material as THREE.MeshBasicMaterial).color.set(color);
    (this.mirrorCursor.material as THREE.MeshBasicMaterial).opacity = allowed ? 0.55 : 0.3;
  }
  view(angle: ViewAngle) {
    if (this.faceDirector.activeExpression?.id === 'catwalk') {
      this.catwalkBase = null;
      this.faceDirector.clearExpression();
      this.headPoise.rest();
    } else this.catwalkBase = null;
    this.renderRequested = true;
    if (!this.controls) return;
    this.cursor.visible = false;
    this.mirrorCursor.visible = false;
    this.hideLiveBrush();
    this.finishStroke();
    const placement = cameraPlacement(angle, this.surface);
    this.camera.position.copy(placement.position);
    this.controls.target.copy(placement.target);
    this.controls.update();
    this.surface?.visibleHair?.tracker?.suspend();
  }
  private async withHistory(action: 'undo' | 'redo', work: () => Promise<void>) {
    this.historyAction = action;
    try {
      await this.withProjectIO(work);
    } finally {
      this.historyAction = null;
      if (!this.disposed) this.emit();
    }
  }
  async undo() {
    if (!this.canMutate()) return;
    this.intake.cancelRetained('Geste annulé pendant le chargement : historique modifié.');
    this.hideChallengeHeatmap();
    this.paintingFace.glancePending = false;
    this.endLayerPreview();
    if (this.restoreLayerOpacity('undo')) return;
    this.simulationPlaying = false;
    if (hasMakeupFx(this.look) && lastActionIsFaceGem(this.look)) {
      // face-gems-v1 : aucun solveur ne lit les gemmes, l'annulation ne rejoue rien.
      this.finishStroke();
      const { look, gems } = popFaceGemGroup(this.look);
      this.look = look;
      this.redoStack.push({ model: 'face-gems-v1', id: gems[0]!.id, gems });
      this.archiveSerial++;
      this.renderRequested = true;
      this.emit();
      return;
    }
    if (hasFlow(this.look)) {
      if (!this.hasHistory()) return;
      return this.withHistory('undo', async () => {
        const next = structuredClone(this.look);
        if (lastActionIsShadeSwap(next) && hasShadeSwaps(next)) {
          // shade-swap-v1 : seul le produit remplacé est rejoué, les autres gardent leurs champs au bit près.
          const { look: reverted, event } = revertShadeSwap(next);
          await this.replaceFlowJournal(reverted, 'undo', new Set([event.from.id]));
          this.redoStack.push(event);
          this.productRenamed(event.to.id, event.from.id);
          this.emit();
          return;
        }
        if (hasPickup(next)) {
          const clean = next.toolCleanEvents.at(-1);
          if (clean && clean.afterStrokeId === (next.strokes.at(-1)?.id ?? null)) {
            next.toolCleanEvents.pop();
            await this.replaceFlowJournal(next, 'undo');
            this.redoStack.push(clean);
            this.emit();
            return;
          }
        }
        const removed = popPress(this.pressOf, next);
        await this.replaceFlowJournal(next, 'undo');
        this.redoStack.push(...removed);
        this.emit();
      });
    }
    this.finishStroke();
    this.redoStack.push(...popPress(this.pressOf, this.look));
    this.replayPaint();
    this.dirty = true;
  }
  async redo() {
    if (!this.canMutate()) return;
    this.intake.cancelRetained('Geste annulé pendant le chargement : historique modifié.');
    this.hideChallengeHeatmap();
    this.paintingFace.glancePending = false;
    this.endLayerPreview();
    if (this.restoreLayerOpacity('redo')) return;
    this.simulationPlaying = false;
    if (hasFlow(this.look)) {
      const action = this.redoStack.at(-1);
      if (!action) return;
      if ('model' in action && action.model === 'face-gems-v1' && !this.rewindGroups.get(action)) {
        this.look = addFaceGems(this.look, action.gems);
        this.redoStack.pop();
        this.archiveSerial++;
        this.renderRequested = true;
        this.emit();
        return;
      }
      return this.withHistory('redo', async () => {
        const rewound = this.rewindGroups.get(action);
        if (rewound && this.redoStack.length >= rewound.size) {
          // Historique visuel : un seul Rétablir rend tout le groupe retiré, réserves comprises.
          const group = this.redoStack.slice(-rewound.size).reverse() as HistoryAction[];
          const restored = replayGroup(this.look, group, rewound.reserves);
          const swaps = group.filter(
            (entry): entry is ShadeSwapEvent => 'model' in entry && entry.model === 'shade-swap-v1',
          );
          await this.replaceFlowJournal(restored, 'redo');
          this.redoStack.length -= rewound.size;
          for (const swap of swaps) this.productRenamed(swap.from.id, swap.to.id);
          this.emit();
          return;
        }
        if ('model' in action && action.model === 'shade-swap-v1') {
          await this.replaceFlowJournal(applyShadeSwap(this.look, action), 'redo', new Set([action.to.id]));
          this.redoStack.pop();
          this.productRenamed(action.from.id, action.to.id);
          this.emit();
          return;
        }
        const next = structuredClone(this.look),
          group = redoGroup(this.pressOf, this.redoStack);
        if (group.length) next.strokes.push(...group);
        else if (hasPickup(next) && !('samples' in action) && !('model' in action)) next.toolCleanEvents.push(action);
        else throw new Error('Action d’historique incompatible.');
        await this.replaceFlowJournal(next, 'redo');
        this.redoStack.length -= Math.max(1, group.length);
        for (const stroke of group) this.updateBrushAfter(stroke);
        this.emit();
      });
    }
    this.finishStroke();
    const group = redoGroup(this.pressOf, this.redoStack);
    if (group.length) {
      this.redoStack.length -= group.length;
      this.look.strokes.push(...group);
    } else this.redoStack.pop();
    this.replayPaint();
    this.dirty = true;
    for (const stroke of group) this.updateBrushAfter(stroke);
  }
  private replayPaint() {
    if (this.gpu) {
      this.gpu.replay(this.look);
      this.markPaintChanged();
    } else this.atlas.replay(this.look);
  }
  /** Erases every gesture. Refused (false) during IO or a replay, whose result would bring the gestures back, and after a failure. */
  clear() {
    if (!this.canMutate()) return false;
    this.clearPrewarmTimer();
    this.intake.cancelRetained('Geste annulé pendant le chargement : étude effacée.');
    const wasFlowEnabled = flowEnabled(
      flowEvents(this.look),
      'simulation' in this.look ? this.look.simulation.tick : 0,
    );
    this.paintingFace.glancePending = false;
    this.finishStroke();
    this.clearExpression();
    this.hideChallengeHeatmap();
    this.look.strokes = [];
    this.clearRedo();
    this.layerSession.reset();
    this.replayCache.clear();
    this.atlas.reset();
    this.syncSkinBoundary();
    this.look = finiteBrushLook(this.look);
    if ('simulation' in this.look) this.look.simulation.tick = 0;
    if (hasFlow(this.look)) this.look.simulation.flowEvents = [{ tick: 0, enabled: wasFlowEnabled }];
    if (hasPickup(this.look)) this.look.toolCleanEvents = [];
    // Les changements de teinte s'ancrent sur des gestes : effacer l'étude garde la trousse courante, sans historique.
    if (hasShadeSwaps(this.look)) this.look.shadeSwaps = [];
    if (hasMakeupFx(this.look)) this.look.faceGems = [];
    this.inspectedTools = new Float32Array();
    this.atlas.configureSimulation(this.look);
    for (const product of this.look.products) this.look.brushReserves[product.id] = this.options.brushLoad ?? 0.65;
    if (this.gpu) {
      this.gpu.reset();
      this.gpu.configureSimulation(this.look);
      this.markPaintChanged();
    }
    this.snapshot.mass = 0;
    this.dirty = true;
    return true;
  }
  /** Replaces the study. Rejected while the look may not change; IO already holding the lock uses `loadLook()`. */
  async load(look: MakeupLook) {
    if (!this.canMutate()) throw new Error(this.refusal());
    this.intake.cancelRetained('Geste annulé pendant le chargement : étude remplacée.');
    await this.loadLook(look);
  }
  async showStyleChapter(source: MakeupLook, count: number) {
    const { lookPrefix, replayChapters } = await import('./style-replay');
    if (this.disposed || !this.snapshot.ready || this.snapshot.error) throw new Error(this.refusal());
    if (this.exampleReplay?.source !== source) {
      const ends = new Set(replayChapters(source).map(chapter => chapter.to));
      // Seuls les états issus du rejeu de cette recette entrent dans ce cache.
      this.exampleReplay = { source, cache: new ReplayCheckpointCache(undefined, undefined, ends) };
    }
    const prefix = lookPrefix(source, count);
    const { cache } = this.exampleReplay;
    await this.withProjectIO(async () => this.loadLook(prefix, cache));
  }
  private loadLook(look: MakeupLook, chapterCache?: ReplayCheckpointCache) {
    this.clearPrewarmTimer();
    this.hideChallengeHeatmap();
    this.paintingFace.glancePending = false;
    if (hasFlow(look))
      return this.withProjectIO(async () => {
        this.replayCache.clear();
        await this.replaceFlowJournal(look, 'load', undefined, chapterCache);
        this.clearRedo();
        this.layerSession.reset();
        this.simulationPlaying = false;
        this.simulationRemainder = 0;
        this.archiveSerial++;
      });
    this.finishStroke();
    this.replayCache.clear();
    this.look = structuredClone(look);
    this.clearRedo();
    this.layerSession.reset();
    this.inspectedTools = new Float32Array();
    this.simulationPlaying = false;
    this.simulationRemainder = 0;
    this.adoptMask(this.look);
    if (this.gpu) {
      const previous = this.gpu;
      this.gpu = new GPUPaintAtlas(
        this.renderer,
        ATLAS.width,
        this.atlas.mask,
        this.look,
        undefined,
        this.regions.gridsFor(this.look),
      );
      previous.dispose();
      this.connectPaintMaterial();
    }
    this.replayPaint();
    this.dirty = true;
    this.archiveSerial++;
  }
  /** Moves the CPU atlas, the region view to the mask of the shown look. */
  private adoptMask(look: MakeupLook) {
    const mask = this.regions.mask(look);
    if (this.atlas.mask !== mask) this.atlas = new PaintAtlas(ATLAS.width, mask, this.regions.gridsFor(look));
    this.atlas.configureSimulation(look);
    if (this.debugTex && (this.options.view === 'regions' || this.options.view === 'uv')) {
      (this.debugTex.image.data as Uint8Array).set(regionDebugPixels(this.atlas.mask, this.options.view));
      this.debugTex.needsUpdate = true;
    }
  }
  /** True when nothing would be lost by replacing the look: no gesture, clean or redo action. */
  canChangeKit() {
    return (
      this.look.strokes.length === 0 &&
      !this.redoStack.length &&
      !(hasPickup(this.look) && this.look.toolCleanEvents.length) &&
      !(hasShadeSwaps(this.look) && this.look.shadeSwaps.length) &&
      !(hasMakeupFx(this.look) && this.look.faceGems.length)
    );
  }
  /** Starts a fresh study with another kit. Only on an empty study: saved products are never rewritten. */
  async setKit(products: CosmeticProduct[]) {
    // Un refus muet laissait l'appelant croire la trousse changée (constat d'OP-07).
    if (!this.canMutate()) throw new Error(this.refusal());
    if (!this.canChangeKit()) throw new Error('Effacez l’étude avant de changer de trousse.');
    await this.load(this.emptyStudy(products));
    this.emit();
  }
  private emptyStudy(products: CosmeticProduct[]) {
    const flow = flowEnabled(flowEvents(this.look), 'simulation' in this.look ? this.look.simulation.tick : 0);
    // Une nouvelle étude libre part sur le masque v8 (queues de sourcils prolongées) ; une étude peinte garde le sien.
    const created = deferredLayersLook(setLookFlow(createStudyLook(products), flow));
    const wide = wideBrowsLook(created);
    // skin-uv1-repair-v1 : seulement sur demande explicite, et seulement pour cette étude vide.
    const mapped = this.options.paintMapping === 'skin-uv1-repair-v1' ? paintMappingLook(wide, 'p1-regions-v9') : wide;
    // brush-contact-v4 : de même, seulement pour une étude vide qui a l'UV corrigé.
    const look = (this.options.skinWidth === SKIN_WIDTH.model ? skinWidthLook(mapped) : mapped) as typeof created;
    look.title = this.look.title;
    for (const product of look.products) look.brushReserves[product.id] = this.options.brushLoad ?? 0.65;
    // makeup-fx-v1 : une trousse qui contient un fini FX ouvre directement une étude v0.25.
    return (products.some(product => product.fx) ? makeupFxLook(look) : look) as typeof created;
  }
  /** Ajoute le produit et ses réserves ; ses zones attendent le premier contact. */
  async addProduct(product: CosmeticProduct) {
    if (!this.canMutate()) throw new Error(this.refusal());
    if (!canAllocateLayers(this.look)) throw new Error('Cette étude garde ses produits d’origine.');
    if (this.look.products.some(entry => entry.id === product.id)) return;
    if (this.look.products.length >= MAX_STUDY_PRODUCTS)
      throw new Error(`Cette étude a atteint ses ${MAX_STUDY_PRODUCTS} produits.`);
    await this.extendStudy(product, []);
  }
  /** Why this region cannot receive a new layer; null when it has one or can get one. An eraser finds nothing to remove. */
  private layerRefusalFor(product: CosmeticProduct, region: FaceRegion) {
    const lock = this.layerSession.refusal(product.id, region);
    if (lock) return lock;
    if (this.isRemovingTool() || !canAllocateLayers(this.look)) return null;
    const regions =
      region === 'outerSkin'
        ? [region]
        : this.usesContinuousSkin(product) && this.snapshot.uv
          ? touchedSurfaceRegions(
              ATLAS.width,
              this.atlas.mask,
              { uv: this.snapshot.uv },
              this.reachAt(this.snapshot.uv, region, this.options.radius),
              compatibleSurfaceRegions(product, region),
            )
          : [region];
    return (
      this.layerFailure ??
      allocationRefusal(this.look.layers, product.id, regions, allocationTable(this.look, regions), STUDY_CAPACITY_V2)
    );
  }
  private usesContinuousSkin(product: CosmeticProduct) {
    return canAllocateLayers(this.look) && !product.browCosmetic && !product.surfaceCosmetic;
  }
  private usesBoundaryFinish(product: CosmeticProduct) {
    return this.usesContinuousSkin(product) && compatibleSurfaceRegions(product, 'faceSkin').length > 0;
  }
  private sparkleActive() {
    return (this.options.sparkle ?? 'off') !== 'off';
  }
  private outlinesActive() {
    return (this.options.zoneOutlines ?? 'off') !== 'off';
  }
  private ensureZoneOutlines() {
    return (this.zoneOutlines ??= new ZoneOutlines(ATLAS.width));
  }
  /**
   * zone-outlines-v1 : le mode actif ajoute une surimpression de la peau et des tirets aux cils (une compilation) ;
   * produit, restriction de zone, masque de l'étude et visibilité ne changent ensuite que la texture et des uniformes.
   */
  private syncZoneOutlines() {
    if (!this.mesh) return;
    if (this.outlinesActive() !== this.outlinesBound) {
      this.connectPaintMaterial();
      return;
    }
    if (!this.outlinesBound || !this.zoneOutlines) {
      this.zoneOutlines?.detach();
      return;
    }
    const mode = this.options.zoneOutlines === 'all' ? 'all' : 'product',
      outlines = this.zoneOutlines;
    const found = this.look.products.find(entry => entry.id === this.options.productId);
    // Au goupillon, le mascara ne cherche que les brins (mascara-picking) : aucune zone de peau.
    const lashOnly = !!found && this.options.brush === 'spoolie' && found.surfaceCosmetic?.kind === 'mascara';
    const product =
      found && lashOnly
        ? {
            ...found,
            allowedRegions: found.allowedRegions.filter(
              region => region === 'rightEyelashes' || region === 'leftEyelashes',
            ),
          }
        : found;
    const target = this.options.faceTarget ?? 'all',
      mask = this.atlas.mask,
      version = this.regions.version(this.look);
    const key =
      mode === 'all'
        ? `all|${version}`
        : `product|${version}|${product?.id ?? ''}|${product?.allowedRegions.join(',') ?? ''}|${lashOnly}|${target}`;
    // Une demande de rendu suffit à appliquer la texture et les uniformes, sans recomposer le maquillage.
    outlines.update(key, () => zoneFields(zoneClasses(mask, ATLAS.width, mode, product, target), ATLAS.width, mode));
    // Sans pinceau en main, le mode « produit » ne trace rien ; la comparaison avant/après montre le visage nu.
    const visible =
      !this.options.before && this.options.view !== 'wireframe' && (mode === 'all' || this.options.tool !== 'orbit');
    outlines.attach(this.mesh, this.surface.paintCoordinates);
    outlines.show(visible);
    const lashes = mode === 'product' && productPaintsLashes(product) ? 1 : 0,
      ratio = this.renderer.getPixelRatio();
    outlines.visible.value = +visible;
    outlines.lashes.value = lashes;
    outlines.pixelRatio.value = ratio;
  }
  /** Masques anatomiques de l'étude, pour composer la cible du défi dans un atlas jetable. */
  challengeRegions() {
    if (!this.regions) throw new Error(this.refusal());
    return this.regions;
  }
  /**
   * Mode Défi (lot 29) : copie du look et de son checkpoint, composés ensuite dans un atlas jetable. Comme
   * `composeOverlay()`, ni rejeu ni mutation de l'étude.
   */
  async captureChallenge() {
    return this.withProjectIO(async () => {
      if (!this.snapshot.ready || this.snapshot.error) throw new Error(this.refusal());
      const look = this.exportLook();
      const checkpoint = this.gpu ? await this.gpu.checkpoint(look) : this.atlas.checkpoint(look);
      return { look, checkpoint };
    });
  }
  /** challenge-heatmap-v1 : affiche la carte thermique (surimpression de la peau), ou l'éteint avec `null`. */
  async showChallengeHeatmap(grid: ChallengeHeatmapGrid | null) {
    const serial = ++this.heatmapSerial;
    if (!grid) return this.hideChallengeHeatmap();
    const { ChallengeHeatmap } = await import('./challenge-heatmap');
    if (this.disposed || serial !== this.heatmapSerial) return;
    this.challengeHeatmap ??= new ChallengeHeatmap();
    this.challengeHeatmap.update(grid);
    this.heatmapShown = true;
    this.syncChallengeHeatmap();
    this.snapshot.challengeHeatmap = true;
    this.renderRequested = true;
    this.emit();
  }
  hideChallengeHeatmap() {
    this.heatmapSerial = (this.heatmapSerial ?? 0) + 1;
    if (!this.heatmapShown) return;
    this.heatmapShown = false;
    // Sans carte, aucun maillage de surimpression ne reste dans la scène : rendu historique à l'octet près.
    this.challengeHeatmap?.detach();
    if (this.snapshot) this.snapshot.challengeHeatmap = false;
    this.renderRequested = true;
    this.emit();
  }
  private syncChallengeHeatmap() {
    if (!this.challengeHeatmap) return;
    if (!this.heatmapShown || !this.mesh) {
      this.challengeHeatmap.detach();
      return;
    }
    this.challengeHeatmap.attach(this.mesh, this.surface.paintCoordinates);
    this.challengeHeatmap.show(!this.options.before && this.options.view !== 'wireframe');
  }
  /**
   * makeup-fx-v1 et face-gems-v1 (lot 30) : la surimpression FX n'existe que si un calque de l'étude porte un fini FX,
   * les gemmes que si l'étude en a posé. Sinon aucun module n'est chargé et la scène reste celle d'avant (0/255).
   */
  private syncMakeupFx(before = this.options.before) {
    if (!this.mesh || !this.surface) return;
    const profile = lookFxProfile(this.look);
    const wantsFx =
      (profile.duochrome || profile.glitter || profile.fluorescence) &&
      this.surface.id === 'metahuman' &&
      this.options.view === 'material';
    const gems = hasMakeupFx(this.look) ? this.look.faceGems : [];
    if ((wantsFx || gems.length) && !this.fxScene)
      this.fxLoading ??= import('./makeup-fx-scene').then(
        module => {
          if (this.disposed) return;
          this.fxScene = new module.MakeupFxScene();
          this.renderRequested = true;
        },
        (error: unknown) => console.error('Atelier FX indisponible', error),
      );
    this.fxScene?.sync({
      mesh: this.mesh,
      surface: this.surface,
      gpu: this.gpu,
      sparkleLight: this.sparkleLight,
      wantsFx,
      gems,
      pearl: this.options.pearlLuster === 'pearl-luster-v1' ? this.pearl : null,
      ultraviolet: lightingPreset(this.shownLighting().preset).ultraviolet ?? 0,
      before,
      wireframe: this.options.view === 'wireframe',
      cpu: this.cpuFxData,
      cpuSerial: this.cpuFxSerial,
    });
    this.snapshot.makeupFx = !!this.fxScene?.attached;
    this.snapshot.faceGems = gems.length ? (this.fxScene?.gemCount ?? gems.length) : 0;
  }
  /** Surimpression FX affichée (preuves). */
  get fxOverlay() {
    return this.fxScene?.overlay ?? null;
  }
  /**
   * face-gems-v1 : pose une gemme aux coordonnées de peinture `uv`, et sa gemme miroir si la symétrie est active (même
   * groupe d'annulation). L'étude passe en v0.25 au premier strass. Renvoie un refus lisible, ou null.
   */
  placeFaceGem(uv: CanonicalUV, choice = this.options.faceGem): string | null {
    if (!choice) return 'Choisissez un strass.';
    if (!this.canMutate()) return this.refusal();
    if (!canUseMakeupFx(this.look))
      return 'Les strass exigent une étude récente : ouvrez une nouvelle étude pour les poser.';
    const gemLock = (at: CanonicalUV) => {
      const region = regionAt(this.face, at, this.regions.version(this.look));
      return region && this.layerSession.refusal('', region);
    };
    const locked = gemLock(uv);
    if (locked) return locked;
    this.finishStroke();
    this.clearExpression();
    this.hideChallengeHeatmap();
    const group = (hasMakeupFx(this.look) ? (this.look.faceGems.at(-1)?.group ?? 0) : 0) + 1;
    const gems = [faceGem(this.look, choice.kind, choice.size, uv, 0, group)];
    const mirror = this.options.brushSymmetry ? mirrorCanonicalUV(uv) : null;
    if (mirror && Math.abs(mirror.u - uv.u) > 0.004 && !gemLock(mirror))
      gems.push(faceGem(this.look, choice.kind, choice.size, mirror, 0, group));
    try {
      this.look = addFaceGems(this.look, gems);
    } catch (error) {
      return error instanceof Error ? error.message : String(error);
    }
    this.clearRedo();
    this.archiveSerial++;
    this.renderRequested = true;
    this.emit();
    return null;
  }
  /** Preuves : écarts (m) entre le dos des gemmes et la peau affichée, et leurs positions monde. */
  faceGemDiagnostics() {
    // Même synchronisation qu'une image : résolution sur la peau affichée puis suivi des sommets déformés.
    this.syncMakeupFx();
    return (
      this.fxScene?.diagnostics(this.mesh) ?? { count: 0, onShownSkin: false, unresolved: 0, gaps: [], positions: [] }
    );
  }
  private syncSkinBoundary(before = this.options.before) {
    // Le repère de peinture suit l'étude ouverte, y compris en comparaison avant/après : ce n'est pas un rendu du maquillage.
    const mapped = hasPaintMapping(this.look);
    this.snapshot.paintMapping = !mapped
      ? (this.surface.setPaintUVRepair(false), 'off')
      : this.surface.setPaintUVRepair(true)
        ? 'applied'
        : 'fallback';
    this.surface.setSkinBoundary(!before && hasBoundaryFinish(this.look));
    const product = this.look.products.find(entry => entry.id === this.options.productId);
    this.surface.setBoundaryAccess(!!product && this.usesBoundaryFinish(product));
    this.surface.setOuterSkin(
      hasOuterSkin(this.look) && !before,
      !!product && canExtendSkin(this.look) && supportsOuterSkin(product),
    );
  }
  /** Au bord, l'empreinte peut toucher la peau même si son centre est dans le collier prolongé. */
  private contactRegion(uv: CanonicalUV | null): FaceRegion | null {
    if (!uv) return null;
    if (isOuterSkinPoint(uv) && canExtendSkin(this.look)) return 'outerSkin';
    const region = regionAt(this.face, uv, this.regions.version(this.look));
    if (region) return region;
    const product = this.look.products.find(entry => entry.id === this.options.productId);
    if (!product || !this.usesBoundaryFinish(product)) return null;
    const touched = touchedSurfaceRegions(
      ATLAS.width,
      this.atlas.mask,
      { uv },
      this.reachAt(uv, 'faceSkin', this.options.radius),
      compatibleSurfaceRegions(product, 'faceSkin'),
    );
    return (
      touched.find(zone => this.look.layers.some(layer => layer.productId === product.id && layer.region === zone)) ??
      touched[0] ??
      null
    );
  }
  private reserveLayers(product: CosmeticProduct, regions: FaceRegion[]) {
    if (this.isRemovingTool() || !canAllocateLayers(this.look) || !this.canMutate()) return;
    // Clore le geste peut réserver la zone de son miroir : l'échantillon attend celle-ci, puis redemande la sienne.
    this.finishStroke(false, true);
    if (this.intake.gate.layer) return;
    this.extendStudy(product, regions).catch((error: unknown) => {
      this.layerFailure = error instanceof Error ? error.message : String(error);
      if (!this.disposed) {
        this.updateHover(this.hoverRegion);
        this.emit();
      }
    });
  }
  /**
   * Appended layers change no solver input, so history, redo and the replay cache stay valid. The GPU kernels
   * embed the tiles: a warmed replacement takes over the fields, and the old engine draws until it is ready.
   */
  private extendStudy(product: CosmeticProduct, regions: readonly FaceRegion[]): Promise<void> {
    this.finishStroke(false, true);
    // Une extension à la fois, sur le résultat de la précédente : deux moteurs préparés ensemble s'écraseraient.
    if (this.intake.gate.layer) {
      const next = () => (this.disposed ? undefined : this.extendStudy(product, regions));
      return this.intake.gate.layer.then(next, next);
    }
    if (product.fx && !canUseMakeupFx(this.look))
      return Promise.reject(new Error('Les finis FX exigent une étude récente : ouvrez une nouvelle étude.'));
    // makeup-fx-v1 : un produit à fini FX fait passer l'étude en v0.25, sans rien changer d'autre.
    if (product.fx && !hasMakeupFx(this.look)) this.look = makeupFxLook(this.look);
    const refusal = allocationRefusal(
      this.look.layers,
      product.id,
      regions,
      allocationTable(this.look, regions),
      STUDY_CAPACITY_V2,
    );
    if (refusal) return Promise.reject(new Error(refusal));
    const base = regions.includes('outerSkin') && !hasOuterSkin(this.look) ? outerSkinLook(this.look) : this.look;
    const next = expandedStudyLook(withProductLayers(base, product, regions, this.options.brushLoad ?? 0.65));
    if (!this.gpu) {
      if (base !== this.look) {
        const checkpoint = adaptCheckpoint(this.atlas.checkpoint(this.look), next, this.layoutOf(next));
        const replacement = new PaintAtlas(ATLAS.width, this.regions.mask(next), this.regions.gridsFor(next));
        replacement.restoreCheckpoint(next, checkpoint);
        this.atlas = replacement;
      }
      this.look = next;
      this.atlas.configureSimulation(next);
      if (this.surface) this.syncSkinBoundary();
      this.dirty = true;
      this.emit();
      return Promise.resolve();
    }
    if (!regions.length) {
      this.gpu.appendProduct(next);
      this.look = next;
      this.emit();
      return Promise.resolve();
    }
    this.intake.gate.layer = this.swapPaintEngine(next).then(
      () => this.releaseLayerJob(true),
      (error: unknown) => {
        this.releaseLayerJob(false);
        throw error;
      },
    );
    this.emit();
    return this.intake.gate.layer;
  }
  private async swapPaintEngine(next: MakeupLook) {
    const allocStarted = performance.now();
    const previousCheckpoint: PaintCheckpoint =
      this.gpu!.layout.tiles.length === 0 && (!hasPickup(this.look) || this.look.toolCleanEvents.length === 0)
        ? {
            format: hasPickup(this.look) ? 'paint-f32-v2' : 'paint-f32-v1',
            layout: structuredClone(this.gpu!.layout),
            tick: this.gpu!.tick,
            strokeCount: this.look.strokes.length,
            scalar: new Float32Array(this.gpu!.layout.count),
            material: new Float32Array(this.gpu!.layout.count * 4),
            ...(hasPickup(this.look)
              ? {
                  brush: {
                    model: 'brush-pickup-v1' as const,
                    productIds: this.look.products.map(product => product.id),
                    cleanCount: this.look.toolCleanEvents.length,
                    values: new Float32Array(this.look.products.length * 8),
                  },
                }
              : {}),
          }
        : await this.gpu!.checkpoint(this.look);
    const checkpoint = adaptCheckpoint(previousCheckpoint, next, this.layoutOf(next));
    const replacement = new GPUPaintAtlas(
      this.renderer,
      ATLAS.width,
      this.regions.mask(next),
      next,
      checkpoint,
      this.regions.gridsFor(next),
      this.gpu!,
    );
    await new Promise<void>(resolve => setTimeout(resolve, 0));
    if (this.disposed) {
      replacement.dispose();
      return;
    }
    try {
      await replacement.warmup();
    } catch (error) {
      replacement.dispose();
      throw error;
    }
    if (this.disposed) {
      replacement.dispose();
      return;
    }
    const previous = this.gpu;
    this.look = next;
    this.gpu = replacement;
    this.inspectedTools = new Float32Array();
    this.markPaintChanged();
    const pending = this.needsShaderPreparation;
    // Même shader : les matériaux gardent leurs nœuds, qui lisent les tampons du nouveau moteur. Sinon (duvet ou
    // gel des sourcils ajouté), le matériau de peau se reconstruit à l'image suivante.
    if (!replacement.takeOver(previous)) this.connectPaintMaterial();
    previous?.dispose();
    const allocMs = +(performance.now() - allocStarted).toFixed(1);
    this.layerAllocationStats.count++;
    this.layerAllocationStats.lastMs = allocMs;
    this.layerAllocationStats.totalMs = +(this.layerAllocationStats.totalMs + allocMs).toFixed(1);
    this.adoptMask(next);
    if (this.surface) this.syncSkinBoundary();
    this.dirty = true;
    // Pas de préparation complète ici : elle masque le canevas, qui ne reçoit alors plus le pointeur, et un geste
    // commencé pendant ce voile était perdu. Une préparation déjà demandée ailleurs (coiffure, réglage) reste due.
    this.needsShaderPreparation = pending;
  }
  private releaseLayerJob(done: boolean) {
    this.simulationFrame = 0;
    if (!done) {
      this.strokeContinuation = null;
      this.lateMirrors = [];
    }
    this.intake.layerDone(done);
    if (this.disposed) return;
    this.updateHover(this.hoverRegion);
    this.emit();
  }
  private layoutOf(look: MakeupLook) {
    const mask = this.regions.mask(look);
    return buildPaintLayout(
      ATLAS.width,
      mask,
      look.layers,
      atlasMasks(look, ATLAS.width, mask, this.regions.gridsFor(look)).density,
    );
  }
  private yieldPhysics = () => yieldForReplay(this.replayScheduler);
  /**
   * Rebuilds the fields of a v0.4/v0.5 journal in a replacement engine. Resumes from the furthest
   * exact boundary checkpoint, then replays only the suffix; the result has the bits of a full replay.
   */
  private async replaceFlowJournal(
    look: MakeupLook,
    reason: ReplayReport['reason'],
    editedProducts?: ReadonlySet<string>,
    cache = this.replayCache,
  ): Promise<void> {
    const started = performance.now(),
      start = cache.nearest(look),
      from = start.entry?.boundary ?? 0;
    const fromTick = start.entry?.tick ?? 0;
    let replacement: GPUPaintAtlas | null = null;
    try {
      const mask = this.regions.mask(look);
      // Layers added since this boundary was cached change nothing before it (layer-allocation-v1).
      const checkpoint = start.entry
        ? adaptCheckpoint(start.entry.checkpoint, start.prefix!, this.layoutOf(start.prefix!))
        : undefined;
      replacement = this.gpu
        ? new GPUPaintAtlas(
            this.renderer,
            ATLAS.width,
            mask,
            start.prefix ?? look,
            checkpoint,
            this.regions.gridsFor(look),
            this.gpu,
          )
        : null;
      const cpu = replacement ? null : new PaintAtlas(ATLAS.width, mask, this.regions.gridsFor(look)),
        target = replacement ?? cpu!;
      if (replacement) await replacement.warmup();
      else if (checkpoint) cpu!.restoreCheckpoint(start.prefix!, checkpoint);
      const device = (this.renderer.backend as unknown as { device?: GPUDevice }).device;
      const pause =
        replacement && device && reason === 'load' && this.replayScheduler === 'adaptive'
          ? pacedReplayYield(() => device.queue.onSubmittedWorkDone())
          : this.yieldPhysics;
      const { captured, failures } = await replaySuffix(
        look,
        cache,
        start,
        target,
        prefix => (replacement ? replacement.checkpoint(prefix) : cpu!.checkpoint(prefix)),
        pause,
        () => this.disposed || !!this.snapshot.error,
      );
      this.replayCaptureErrors += failures;
      if (this.disposed || this.snapshot.error) {
        replacement?.dispose();
        if (this.snapshot.error) throw new Error(this.refusal());
        return;
      }
      if (this.snapshot.error) throw new Error(this.refusal());
      if (editedProducts) {
        if (replacement) replacement.keepUneditedProducts(this.gpu!, editedProducts);
        else cpu!.keepUneditedProducts(this.atlas, look, editedProducts);
      }
      this.look = structuredClone(look);
      this.syncSkinBoundary();
      if (replacement) {
        const previous = this.gpu;
        this.gpu = replacement;
        this.inspectedTools = new Float32Array();
        this.markPaintChanged();
        // Même shader (la table des calques ne dépend pas de l'étude) : mêmes nœuds de matériau, donc ni reconstruction
        // ni voile, y compris à l'ouverture d'une étude ou d'une trousse. Seul le pinceau à cils dépend des produits.
        if (!replacement.takeOver(previous)) this.connectPaintMaterial();
        else
          this.surface.setLashPicking(
            this.look.products.find(p => p.id === this.options.productId)?.surfaceCosmetic?.kind === 'mascara',
          );
        previous?.dispose();
        this.adoptMask(look);
      } else {
        this.atlas = cpu!;
        this.adoptMask(look);
      }
      this.lastReplay = {
        reason,
        fromBoundary: from,
        strokes: look.strokes.length,
        replayedStrokes: look.strokes.length - from,
        ticks: ('simulation' in look ? look.simulation.tick : 0) - fromTick,
        ms: performance.now() - started,
        captured,
      };
      this.dirty = true;
    } catch (error) {
      replacement?.dispose();
      // A cached start is an optimization only: drop the cache and fall back to the full replay once.
      if (start.entry && !this.disposed && !this.snapshot.error) {
        cache.clear();
        this.replayCaptureErrors++;
        return this.replaceFlowJournal(look, reason, editedProducts, cache);
      }
      throw error;
    }
  }
  /** Harness and diagnostics only: cache budget (0 disables it) and replay yield strategy. */
  configureReplay(settings: { cacheBytes?: number; scheduler?: ReplayScheduler }) {
    if (settings.cacheBytes !== undefined) {
      this.replayCache = new ReplayCheckpointCache(Math.max(0, settings.cacheBytes));
    }
    if (settings.scheduler) this.replayScheduler = settings.scheduler;
  }
  /**
   * L'interface va chercher l'étude enregistrée après `init()`. Annoncé avant, le pinceau ne se déclare prêt qu'une fois
   * l'étude ouverte : un appui reçu entre-temps se pose sur elle au lieu d'être coupé ou remplacé.
   */
  expectStudy() {
    this.intake.gate.study = true;
  }
  /** L'étude est ouverte et ses produits sont à l'écran : les appuis retenus se posent. */
  studyOpened() {
    if (!this.intake.gate.study) return;
    this.intake.gate.study = false;
    if (this.disposed) return;
    this.intake.settle();
    // Le premier trait peut arriver tout de suite : son produit se prépare sans attendre un temps mort.
    this.scheduleProductPrewarm(0, true);
    this.emit();
  }
  /** Freeze only the logical state while IO runs; rendering remains responsive. */
  async withProjectIO<T>(work: () => Promise<T>): Promise<T> {
    this.previewShade(null);
    // La file d'une zone peut en demander une autre.
    while (this.intake.gate.layer) await this.intake.gate.layer.catch(() => undefined);
    this.finishStroke();
    this.intake.pointerId = null;
    this.hideLiveBrush();
    this.renderRequested = true;
    this.intake.gate.operations++;
    this.simulationFrame = 0;
    this.emit();
    try {
      return await work();
    } finally {
      this.intake.gate.operations--;
      this.simulationFrame = 0;
      if (!this.disposed) this.emit();
    }
  }
  async captureProject(): Promise<MakeupProject> {
    this.commitFaceEdit();
    return this.withProjectIO(async () => {
      if (!this.snapshot.ready || this.snapshot.error)
        throw new Error('Le rendu doit être disponible pour enregistrer ses champs. Exportez les gestes JSON.');
      const look = this.exportLook();
      const checkpoint = this.gpu ? await this.gpu.checkpoint(look) : this.atlas.checkpoint(look);
      if (this.disposed || this.snapshot.error) throw new Error(this.refusal());
      const { sha256 } = await import('../../../packages/project-io/src/archive');
      return {
        look,
        checkpoint,
        maskSha256: await sha256(this.atlas.mask),
        faceProfile: structuredClone(this.faceProfile),
      };
    });
  }
  /**
   * Capture pour le brouillon automatique, que l'utilisateur n'a pas demandée : elle ne coupe jamais un appui (null si
   * le studio travaille), et un appui commencé pendant la lecture est retenu puis rejoué à ses heures d'arrivée.
   */
  async captureDraft(): Promise<MakeupProject | null> {
    if (this.recoveryKey() === null) return null;
    this.intake.gate.draft = true;
    try {
      return await this.captureProject();
    } finally {
      this.intake.gate.draft = false;
      this.intake.settle();
    }
  }
  /**
   * Maquillage composé en calque (`compose(…, overlay)`), pour l'essayage photo (lot 5.3) : teinte linéaire et
   * transmittance par texel UV1. Les champs viennent du checkpoint du moteur autoritaire, restaurés dans un atlas CPU
   * jetable : ni rejeu, ni mutation de l'étude.
   */
  async composeOverlay() {
    return this.withProjectIO(async () => {
      if (!this.snapshot.ready || this.snapshot.error) throw new Error(this.refusal());
      const look = this.exportLook();
      const checkpoint = this.gpu ? await this.gpu.checkpoint(look) : this.atlas.checkpoint(look);
      const atlas = new PaintAtlas(ATLAS.width, this.regions.mask(look), this.regions.gridsFor(look));
      atlas.configureSimulation(look);
      atlas.restoreCheckpoint(look, checkpoint);
      const model = this.options.pigmentModel ?? 'alpha',
        { color, transmit } = atlas.compose(look, undefined, undefined, true, model);
      return { size: ATLAS.width, color: color.slice(), transmit: transmit.slice(), model };
    });
  }
  async captureLibraryProject() {
    if (!this.canMutate()) throw new Error(this.refusal());
    return this.withProjectIO(async () => {
      const project = await this.captureProject();
      const thumbnail = this.surfaceLoading() ? undefined : this.renderLookImages('thumbnail');
      return { project, thumbnail };
    });
  }
  recoveryKey(onlyIdle = true) {
    if (onlyIdle && (!this.canMutate() || this.intake.pointerId !== null || this.orbiting || this.faceHistory.editing))
      return null;
    const look = this.look,
      last = look.strokes.at(-1);
    const cleans = hasPickup(look) ? look.toolCleanEvents : [];
    // En lecture, un point de reprise par tranche de 30 secondes. En pause le tick exact compte.
    const tick =
      'simulation' in look
        ? this.simulationPlaying
          ? 900 * Math.floor(look.simulation.tick / 900)
          : look.simulation.tick
        : 0;
    return JSON.stringify([
      this.archiveSerial,
      look.id,
      look.title,
      look.schemaVersion,
      look.strokes.length,
      last?.id,
      last?.samples.length,
      cleans.length,
      cleans.at(-1)?.id,
      tick,
      flowEvents(look),
      look.products.map(product => product.id),
      look.layers
        .filter(layer => !layer.visible || layer.opacity !== 1)
        .map(layer => [layer.id, layer.visible, layer.opacity]),
      'brushReserves' in look ? look.brushReserves : null,
      this.faceProfile,
    ]);
  }
  /** Vérifie en lecture seule qu'un projet ouvert est compatible avec le masque et la disposition du studio. */
  async checkProjectCompatibility(project: OpenedProject): Promise<string | null> {
    if (!project.checkpoint) return null;
    try {
      const { sha256 } = await import('../../../packages/project-io/src/archive');
      const mask = this.regions.mask(project.look);
      if (project.maskSha256 !== (await sha256(mask))) return 'Ce checkpoint utilise un autre masque anatomique.';
      validateCheckpoint(
        project.checkpoint,
        project.look,
        buildPaintLayout(
          ATLAS.width,
          mask,
          project.look.layers,
          atlasMasks(project.look, ATLAS.width, mask, this.regions.gridsFor(project.look)).density,
        ),
      );
      return null;
    } catch (error) {
      return error instanceof Error ? error.message : String(error);
    }
  }
  async loadProject(project: OpenedProject) {
    // À l'ouverture, les appuis retenus attendent justement cette étude : ils se posent sur elle.
    if (!this.intake.gate.study) this.intake.cancelRetained('Geste annulé pendant le chargement : projet ouvert.');
    const profile = project.faceProfile
      ? parseFaceProfile(project.faceProfile)
      : project.checkpoint
        ? neutralFaceProfile()
        : null;
    return this.withProjectIO(async () => {
      if (!this.snapshot.ready || this.snapshot.error) throw new Error(this.refusal());
      const { checkpoint, look } = project;
      if (!checkpoint) {
        await this.loadLook(look);
        if (profile) this.applyFaceProfile(profile);
        return;
      }
      const { sha256 } = await import('../../../packages/project-io/src/archive');
      const mask = this.regions.mask(look);
      if (project.maskSha256 !== (await sha256(mask)))
        throw new Error('Ce checkpoint utilise un autre masque anatomique.');
      validateCheckpoint(
        checkpoint,
        look,
        buildPaintLayout(
          ATLAS.width,
          mask,
          look.layers,
          atlasMasks(look, ATLAS.width, mask, this.regions.gridsFor(look)).density,
        ),
      );
      // Build and warm the replacement before releasing the current resources.
      const replacement = this.gpu
        ? new GPUPaintAtlas(this.renderer, ATLAS.width, mask, look, checkpoint, this.regions.gridsFor(look))
        : null;
      if (replacement) {
        try {
          await replacement.warmup();
        } catch (error) {
          replacement.dispose();
          throw error;
        }
      }
      if (this.disposed || this.snapshot.error) {
        replacement?.dispose();
        if (this.snapshot.error) throw new Error(this.refusal());
        return;
      }
      try {
        if (profile) this.applyFaceProfile(profile);
      } catch (error) {
        replacement?.dispose();
        throw error;
      }
      if (replacement) {
        const previous = this.gpu;
        this.gpu = replacement;
        this.inspectedTools = new Float32Array();
        this.markPaintChanged();
        this.connectPaintMaterial();
        previous?.dispose();
        this.adoptMask(look);
      } else {
        this.adoptMask(look);
        this.atlas.restoreCheckpoint(look, checkpoint);
      }
      this.look = structuredClone(look);
      this.hideChallengeHeatmap();
      this.clearRedo();
      this.layerSession.reset();
      this.replayCache.clear();
      this.simulationPlaying = false;
      this.simulationRemainder = 0;
      this.archiveSerial++;
      this.syncSkinBoundary();
      this.faceHistory.reset();
      this.emitFaceHistory();
      this.dirty = true;
      this.emit();
    });
  }
  exportLook() {
    return structuredClone(this.look);
  }
  async captureTimelapseSource() {
    if (!this.canMutate()) throw new Error(this.refusal());
    const options = structuredClone(this.options),
      avatar = this.surface.id;
    if (this.surface.metahumanFace) options.metahumanFace = this.surface.metahumanFace;
    const project = await this.captureProject();
    return { project, options, avatar };
  }
  projectTitle() {
    return this.look.title;
  }
  private brushReserve(productId: string) {
    return this.look.schemaVersion !== '0.1.0' ? (this.look.brushReserves[productId] ?? 0.65) : 0.65;
  }
  private updateBrushAfter(stroke: BrushStroke) {
    if (!stroke.transfer || this.look.schemaVersion === '0.1.0') return;
    const report = this.gpu ? this.gpu.lastTransfer : this.atlas.lastTransfer;
    const layer = this.look.layers.find(layer => layer.id === stroke.layerId)!;
    if (report?.strokeId === stroke.id) this.look.brushReserves[layer.productId] = report.remaining;
  }
  refillBrush() {
    if (!this.canMutate()) return false;
    this.finishStroke();
    this.look = finiteBrushLook(this.look);
    const product = this.look.products.find(product => product.id === this.options.productId) ?? this.look.products[0]!;
    this.look.brushReserves[product.id] = this.options.brushLoad ?? 0.65;
    this.syncLiveBrushAppearance();
    this.emit();
    return true;
  }
  private advanceTicks(ticks: number) {
    if (!('simulation' in this.look)) return;
    this.look.simulation.tick = Math.min(108000, this.look.simulation.tick + ticks);
    if (this.look.simulation.tick === 108000) this.simulationPlaying = false;
    if (this.gpu) {
      this.gpu.advanceToTick(this.look.simulation.tick);
      this.markPaintChanged();
    } else this.atlas.advanceToTick(this.look.simulation.tick);
    this.dirty = true;
  }
  async advanceSimulation(seconds: number) {
    if (!this.snapshot.ready || this.snapshot.error || this.intake.gate.locks) return;
    if (!Number.isFinite(seconds) || seconds < 0) throw new Error('Durée de simulation invalide.');
    this.finishStroke();
    this.look = filmLook(this.look);
    this.simulationPlaying = false;
    if (hasFlow(this.look)) {
      return this.withProjectIO(async () => {
        const target = this.gpu ?? this.atlas;
        await advanceTimelineAsync(
          target,
          Math.min(108000, target.tick + Math.round(seconds * FILM_HZ)),
          flowEvents(this.look),
          this.yieldPhysics,
        );
        if ('simulation' in this.look) this.look.simulation.tick = target.tick;
        if (this.gpu) this.markPaintChanged();
        this.dirty = true;
        this.emit();
      });
    }
    this.advanceTicks(Math.round(seconds * FILM_HZ));
    this.emit();
  }
  async setSurfaceFlow(enabled: boolean) {
    if (!this.snapshot.ready || this.snapshot.error || this.intake.gate.locks) return;
    return this.withProjectIO(async () => {
      const next = setLookFlow(this.look, enabled);
      try {
        this.gpu?.configureSimulation(next);
        if (this.gpu) await this.gpu.warmup();
        this.atlas.configureSimulation(next);
      } catch (error) {
        this.gpu?.configureSimulation(this.look);
        this.atlas.configureSimulation(this.look);
        throw error;
      }
      this.look = next;
      this.dirty = true;
      this.emit();
    });
  }
  async cleanBlender() {
    if (!this.snapshot.ready || this.snapshot.error || this.intake.gate.locks || !hasPickup(this.look)) return;
    return this.withProjectIO(async () => {
      if (!hasPickup(this.look)) return;
      if (this.look.toolCleanEvents.length >= 2000)
        throw new Error('Limite de nettoyages atteinte. Exportez votre étude.');
      const product =
        this.look.products.find(product => product.id === this.options.productId) ?? this.look.products[0]!;
      const event: ToolCleanEvent = {
        id: crypto.randomUUID(),
        productId: product.id,
        afterStrokeId: this.look.strokes.at(-1)?.id ?? null,
        tick: this.look.simulation.tick,
      };
      if (this.gpu) {
        this.gpu.cleanTool(product.id);
        this.markPaintChanged();
      } else this.atlas.cleanTool(product.id);
      this.look.toolCleanEvents.push(event);
      this.clearRedo();
      this.dirty = true;
    });
  }
  private clearRedo() {
    this.redoStack = [];
    this.layerSession.clearRedo(this.look);
  }
  private syncHistoryState() {
    this.snapshot.canUndo = this.hasHistory() || this.layerSession.canUndo(this.look);
    this.snapshot.canRedo = !!this.redoStack.length || this.layerSession.canRedo(this.look);
    this.snapshot.layerSession = this.layerSession.view();
  }
  private hasHistory() {
    return (
      this.look.strokes.length > 0 ||
      (hasPickup(this.look) && this.look.toolCleanEvents.length > 0) ||
      (hasShadeSwaps(this.look) && this.look.shadeSwaps.length > 0) ||
      (hasMakeupFx(this.look) && this.look.faceGems.length > 0)
    );
  }
  toggleSimulation() {
    if (!this.canMutate()) return;
    this.look = filmLook(this.look);
    this.simulationPlaying = !this.simulationPlaying;
    this.simulationFrame = 0;
    this.emit();
  }
  getLayers() {
    return this.look.layers;
  }
  getPaintedLayerIds() {
    return paintedLayerIds(this.look);
  }
  getProducts() {
    return structuredClone(this.look.products);
  }
  toggleLayer(id: string) {
    if (!this.canMutate()) return false;
    // L'œil agit sur l'étude : une zone isolée est d'abord rendue à son ensemble.
    this.endLayerPreview();
    const layer = this.look.layers.find(l => l.id === id);
    if (layer) layer.visible = !layer.visible;
    if (this.gpu) this.markPaintChanged();
    this.dirty = true;
    return true;
  }
  /** Règle un calque, et son jumeau de l'autre côté quand ils sont liés. Annulable ; un côté verrouillé reste intact. */
  setLayerOpacity(id: string, opacity: number) {
    if (!this.canMutate() || !Number.isFinite(opacity)) return false;
    const layer = this.look.layers.find(entry => entry.id === id);
    if (!layer) return false;
    const changed = this.layerSession.setOpacity(this.look, id, THREE.MathUtils.clamp(opacity, 0, 1));
    if (changed.length) this.layersChanged(this.look.products.find(product => product.id === layer.productId));
    return true;
  }
  /** Fin d'un glisser d'opacité : le réglage suivant s'annulera à part. */
  commitLayerEdit() {
    this.layerSession.commit();
  }
  setLayersLinked(linked: boolean) {
    this.layerSession.linked = linked;
    this.emit();
  }
  setLayerLock(target: LayerLock, locked: boolean) {
    this.finishStroke();
    this.layerSession.lock(target, locked);
    this.emit();
  }
  /** N'affiche que ces calques, sans toucher à leur visibilité ; `null` rend l'étude entière. */
  isolateLayers(ids: readonly string[] | null) {
    if (!this.canMutate()) return false;
    this.layerSession.isolate(this.look, ids);
    this.layersChanged();
    return true;
  }
  /** Affiche les gestes posés avec une autre teinte de la même sorte : mêmes champs, aucun rejeu, étude intacte. */
  previewLayerShade(productId: string, shade: CosmeticProduct | null) {
    if (!this.canMutate()) return false;
    const current = this.look.products.find(product => product.id === productId);
    if (!current) return false;
    if (shade && shadeSwapRefusal(current, current.application ? skinApplicationProduct(shade) : shade)) return false;
    this.layerSession.tryShade(productId, shade);
    this.layersChanged();
    return true;
  }
  private endLayerPreview() {
    if (this.layerSession.endPreview()) this.layersChanged();
  }
  private restoreLayerOpacity(action: 'undo' | 'redo') {
    if (!this.layerSession[action](this.look)) return false;
    this.finishStroke();
    this.layersChanged();
    return true;
  }
  private layersChanged(product?: CosmeticProduct) {
    if (this.gpu) this.markPaintChanged(product);
    this.dirty = true;
    this.emit();
  }
  private lockedRefusal(layers: readonly MakeupLook['layers'][number][]) {
    const layer = layers.find(entry => this.layerSession.isLocked(entry));
    return layer && `${layer.label} : verrouillé. Déverrouillez-le dans Calques.`;
  }
  async clearLayerPaint(ids: readonly string[]) {
    if (!this.canMutate()) throw new Error(this.refusal());
    const lock = this.lockedRefusal(this.look.layers.filter(layer => ids.includes(layer.id)));
    if (lock) throw new Error(lock);
    this.endLayerPreview();
    return this.withProjectIO(async () => {
      const selected = new Set(ids),
        next = withoutLayerPaint(this.look, selected);
      if (!next) return false;
      const editedProducts = new Set(next.layers.filter(layer => selected.has(layer.id)).map(layer => layer.productId));
      await this.replaceFlowJournal(next, 'layer-clear', editedProducts);
      if (this.disposed || this.snapshot.error) throw new Error(this.refusal());
      this.clearRedo();
      this.simulationPlaying = false;
      this.archiveSerial++;
      return true;
    });
  }
  /**
   * shade-swap-v1 : remplace la teinte d'un produit déjà posé par une teinte du catalogue de la même famille. Les mêmes
   * gestes sont rejoués avec la nouvelle définition ; les champs et réserves des autres produits passent du moteur
   * précédent au bit près (chemin du lot 3). Annulable et rétablissable ; l'étude passe en v0.23 au premier remplacement.
   */
  async swapShade(productId: string, shade: CosmeticProduct) {
    if (!this.canMutate()) throw new Error(this.refusal());
    const lock = this.lockedRefusal(this.look.layers.filter(layer => layer.productId === productId));
    if (lock) throw new Error(lock);
    this.endLayerPreview();
    return this.withProjectIO(async () => {
      const current = this.look.products.find(product => product.id === productId);
      if (!current) throw new Error('Ce produit n’est plus dans l’étude.');
      if (!canSwapShade(this.look) || !hasFlow(this.look))
        throw new Error('Cette étude ancienne garde ses teintes : ouvrez une nouvelle étude pour changer de teinte.');
      const to = current.application ? skinApplicationProduct(shade) : structuredClone(shade);
      const refusal = shadeSwapRefusal(current, to);
      if (refusal) throw new Error(refusal);
      if (to.fx && !canUseMakeupFx(this.look)) throw new Error('Les finis FX exigent une étude récente.');
      const base = to.fx ? makeupFxLook(this.look) : this.look;
      const next = applyShadeSwap(base, shadeSwapEvent(base, productId, to));
      await this.replaceFlowJournal(next, 'shade-swap', new Set([to.id]));
      if (this.disposed || this.snapshot.error) throw new Error(this.refusal());
      this.clearRedo();
      this.simulationPlaying = false;
      this.archiveSerial++;
      this.productRenamed(current.id, to.id);
      return structuredClone(to);
    });
  }
  /**
   * Historique visuel : revient à l'état qui suit les `count` premiers gestes (et les actions ancrées juste après eux),
   * comme autant d'annulations successives, rejouées en une fois. Un seul Rétablir rend tout le groupe. Renvoie le
   * nombre d'actions retirées.
   */
  async rewindTo(count: number) {
    if (!this.canMutate()) throw new Error(this.refusal());
    this.endLayerPreview();
    if (!hasFlow(this.look)) throw new Error('Cette étude ancienne revient en arrière geste par geste (Annuler).');
    let removed = 0;
    await this.withHistory('undo', async () => {
      this.paintingFace.glancePending = false;
      this.simulationPlaying = false;
      const reserves = 'brushReserves' in this.look ? structuredClone(this.look.brushReserves) : undefined;
      const { look: next, undone } = rewindJournal(this.look, count);
      if (!undone.length) return;
      await this.replaceFlowJournal(next, 'rewind');
      this.redoStack.push(...undone);
      this.rewindGroups.set(undone.at(-1)!, { size: undone.length, reserves });
      for (const action of undone)
        if ('model' in action && action.model === 'shade-swap-v1') this.productRenamed(action.to.id, action.from.id);
      removed = undone.length;
    });
    return removed;
  }
  /** Un produit a changé d'identifiant (teinte remplacée, annulée ou rétablie) : le pinceau le suit. */
  private productRenamed(from: string, to: string) {
    this.layerSession.rename(from, to);
    if (this.options.productId === from) this.options = { ...this.options, productId: to };
    this.onProductRenamed?.(from, to);
  }
  screenshot() {
    this.previewShade(null);
    this.renderHairShadow();
    this.lighting!.render();
    return this.renderer.domElement.toDataURL('image/png');
  }

  async measureCheeks() {
    const { cheekReadings } = await import('./cheek-color');
    if (!this.canMutate()) throw new Error(this.refusal());
    return this.withProjectIO(async () => {
      if (this.sizeStale) {
        this.resize();
        this.sizeStale = false;
      }
      const rect = this.renderer.domElement.getBoundingClientRect();
      const pair = this.renderLookImages('comparison');
      const readings = cheekReadings(pair, uv => {
        const point = this.screenPoint(uv, 'skin');
        if (!point) return null;
        const hit = this.hit(point.x, point.y),
          contact = hit && this.surface.paintUV(hit);
        if (!contact || Math.hypot(contact.u - uv.u, contact.v - uv.v) > 0.012) return null;
        return { x: (point.x - rect.left) / rect.width, y: (point.y - rect.top) / rect.height };
      });
      if (!readings.length)
        throw new Error('Cadrez le visage de face ou de trois quarts pour rendre une pommette visible.');
      return readings;
    });
  }
  async captureLookImages(mode: 'photo' | 'video'): Promise<HTMLCanvasElement>;
  async captureLookImages(mode: 'comparison'): Promise<LookImagePair>;
  async captureLookImages(mode: 'sheet'): Promise<LookImagePair & { title: string; products: string[] }>;
  async captureLookImages(mode: Exclude<LookImageMode, 'thumbnail'>) {
    if (!this.canMutate()) throw new Error(this.refusal());
    return this.withProjectIO(async () => {
      if (this.surfaceLoading()) throw new Error('Attendez la fin du chargement du personnage.');
      return this.renderLookImages(mode);
    });
  }
  private renderLookImages(mode: 'comparison'): LookImagePair;
  private renderLookImages(mode: 'thumbnail'): HTMLCanvasElement;
  private renderLookImages(
    mode: LookImageMode,
  ): HTMLCanvasElement | LookImagePair | (LookImagePair & { title: string; products: string[] });
  private renderLookImages(mode: LookImageMode) {
    // Vignettes, fiches et comparaisons montrent l'étude ; une photo garde l'aperçu que l'on a sous les yeux.
    const asSeen = mode === 'photo' || mode === 'video',
      preview = asSeen ? null : this.layerSession.endPreview();
    if (!asSeen) this.settledPupils();
    if (!preview) return this.renderLookScene(mode);
    this.dirty = true;
    try {
      return this.renderLookScene(mode);
    } finally {
      this.layerSession.resume(preview);
      this.dirty = true;
      this.renderRequested = true;
    }
  }
  private renderLookScene(mode: LookImageMode) {
    this.previewShade(null);
    this.renderRequested = true;
    if (this.sizeStale) {
      this.sizeStale = false;
      this.resize();
    }
    if (this.dirty) this.refresh();
    const options = this.options,
      restorePreparation = this.needsShaderPreparation;
    const displayMaterial = mode !== 'photo' && options.view !== 'material';
    return captureLookScene(mode, {
      renderer: this.renderer,
      look: this.look,
      before: options.before,
      indicators: this.liveBrush
        ? [this.cursor, this.mirrorCursor, this.liveBrush.root]
        : [this.cursor, this.mirrorCursor],
      prepareView: () => {
        this.applyViewOffset(true);
        // Les îlots ne font pas partie des images exportées.
        this.lighting!.glass = null;
        if (displayMaterial) {
          this.options = { ...options, view: 'material' };
          this.mesh.material.wireframe = false;
          this.connectPaintMaterial();
        }
        this.zoneOutlines?.show(false);
        if (this.zoneOutlines) this.zoneOutlines.visible.value = 0;
        this.challengeHeatmap?.show(false);
      },
      restoreView: () => {
        this.applyViewOffset();
        if (!displayMaterial) return;
        this.intake.checkContext(options);
        this.options = options;
        this.mesh.material.wireframe = options.view === 'wireframe';
        this.connectPaintMaterial();
        this.needsShaderPreparation = restorePreparation;
      },
      compose: before => this.composePaintDisplay(before),
      syncOutlines: () => {
        this.syncZoneOutlines();
        this.syncChallengeHeatmap();
      },
      render: () => {
        this.renderHairShadow();
        this.lighting!.render();
      },
      canRender: () => !this.snapshot.error,
    });
  }
  private variantRenderState(): VariantRenderState {
    const size = this.renderer.getSize(new THREE.Vector2()),
      touch = this.lighting?.lightTouch;
    return {
      options: this.options,
      directLight: this.hasDirectLightOverride ? this.getDirectLight() : null,
      lightTouch: touch && (touch.softness || touch.fill) ? { ...touch } : null,
      quality: (this.options.graphics ?? 'high') === 'auto' ? (this.snapshot.autoQuality ?? null) : null,
      backdrop: (this.shootingTexture ?? this.fxMoodBackdrop?.texture)?.uuid ?? null,
      width: size.x,
      height: size.y,
    };
  }
  /**
   * variant-compare-v1 (OP-08) : image du look courant sous un verrou de vue. Sans verrou, en prend un depuis la caméra
   * actuelle ; avec un verrou, refuse (`VariantLockError`) si le personnage, la lumière, le rendu ou la taille ont
   * changé. Dans la même tâche : caméra du verrou, pose de repos (visage, tête, mèches), puis tout est rendu. Ni le look
   * ni les champs ne changent ; la physique des mèches repart du repos après la capture.
   */
  async captureVariantImage(lock: VariantViewLock | null) {
    if (!this.canMutate()) throw new Error(this.refusal());
    return this.withProjectIO(async () => {
      if (this.surfaceLoading()) throw new Error('Attendez la fin du chargement du personnage.');
      if (!this.controls) throw new Error(this.refusal());
      const state = this.variantRenderState();
      if (lock) {
        const reasons = variantMismatches(lock, state);
        if (reasons.length) throw new VariantLockError(reasons);
      }
      const locked = lock ?? createVariantLock(state, this.camera.position.toArray(), this.controls.target.toArray());
      const position = this.camera.position.clone(),
        quaternion = this.camera.quaternion.clone(),
        pitch = this.headPoise.rotation.x,
        yaw = this.headPoise.rotation.y,
        shown = this.facePinned ?? this.presentedFacePose?.slice() ?? null,
        rig = this.surface.faceRig?.active ?? false;
      try {
        this.camera.position.fromArray(locked.position);
        this.camera.lookAt(new THREE.Vector3().fromArray(locked.target));
        this.camera.updateMatrixWorld(true);
        this.headPoise.rest();
        if (rig) this.surface.animateFace(this.faceDirector.rest(), 0);
        if (this.snapshot.hairMotionEnabled) this.surface.resetHairMotion();
        const image = this.renderLookImages('variant') as HTMLCanvasElement;
        return { image, lock: locked };
      } finally {
        this.camera.position.copy(position);
        this.camera.quaternion.copy(quaternion);
        this.camera.updateMatrixWorld(true);
        this.headPoise.pose(yaw, pitch);
        if (rig && shown) this.surface.animateFace(shown, lidClosure(shown));
        this.renderRequested = true;
      }
    });
  }
  /** Transient portraits of the authoritative scene, with no replay, asset copy or persistence. */
  captureLightingPreviews(request: LightingPreviewRequest): Promise<void> {
    const job = this.lightingPreviewQueue.then(async () => {
      const { signal, onPreview, height: portraitHeight = 480 } = request;
      signal.throwIfAborted();
      // Le guide ouvert pendant une préparation attend son tour. Un refus y laissait des cases vides jusqu'à ce que
      // l'utilisateur relance lui-même.
      await this.settled(signal, 60_000, true);
      if (!this.canMutate()) throw new Error(this.refusal());
      await this.withProjectIO(async () => {
        this.lightingPreviewActive = true;
        this.suspendHairMotion();
        const options = this.options,
          cursorVisible = this.cursor.visible,
          pixelRatio = this.renderer.getPixelRatio(),
          moodGlint = this.fxOverlay?.moodGlint.value.clone();
        const settings = lightingSettings(options),
          materialView = options.view !== 'material';
        const showLook = materialView || options.before;
        const captureOptions = showLook ? { ...options, before: false, view: 'material' as const } : options;
        const presets = previewPresetOrder(settings.preset, request.presets);
        const portrait = document.createElement('canvas');
        portrait.width = portraitHeight * 0.8;
        portrait.height = portraitHeight;
        const context = portrait.getContext('2d');
        let directLight: DirectLightAngles | null = null,
          touch: LightTouch | null = null;
        try {
          if (!context) throw new Error('La création des aperçus est indisponible.');
          // Keep a still of the stage while the same renderer visits the lights.
          // No second renderer or avatar is allocated; only this small-lived canvas is added.
          if (!this.lightingPreviewCover) {
            const cover = previewStillCover(this.renderer.domElement, () => this.lighting!.render());
            this.host.append(cover);
            this.lightingPreviewCover = cover;
          }
          // Les portraits ne montrent pas les îlots ; la boucle rétablit le verre à sa reprise.
          this.lighting!.glass = null;
          // Keep camera/CSS framing, with a larger target for the two-light comparison.
          const height = this.renderer.getSize(new THREE.Vector2()).y;
          this.renderer.setPixelRatio(Math.min(pixelRatio, portraitHeight / Math.max(1, height)));
          // Visiter les préréglages efface l'orientation choisie ; elle revient avec la scène.
          if (this.lighting!.hasDirectLightOverride) directLight = this.lighting!.getDirectLightAngles();
          touch = this.lighting!.lightTouch;
          this.cursor.visible = false;
          this.hideLiveBrush();
          this.options = captureOptions;
          if (showLook) {
            this.mesh.material.wireframe = false;
            if (materialView) this.connectPaintMaterial();
            this.dirty = true;
          }
          if (request.onFraming) {
            const source = this.renderer.domElement;
            request.onFraming(
              previewFraming(uv => this.surface.worldPoint(uv)?.project(this.camera), source.width, source.height),
            );
          }
          // Une ambiance de soirée remplace le préréglage : sans ce retrait, tous les aperçus seraient identiques.
          if (this.fxMoodLight) {
            this.lighting!.setMoodLight(null);
            if (!this.shootingTexture) this.lighting!.setShootingBackdrop(null);
            this.fxOverlay?.moodGlint.value.set(1, 1, 1);
          }
          for (const preset of presets) {
            await this.nextLightingPreviewFrame(signal, () => {
              if (this.dirty) this.refresh();
              this.lighting!.apply(previewLightingSettings(settings, preset.id));
              if (request.sources) this.lighting!.setSources(request.sources);
              this.settledPupils();
              // Hors de la boucle d'image, paillettes et pigments UV liraient encore la lumière de la scène.
              this.sparkleLight.update(this.keyLight);
              if (this.fxOverlay) this.fxOverlay.ultraviolet.value = preset.ultraviolet ?? 0;
              this.renderHairShadow();
              this.lighting!.render();
            });
            await this.nextLightingPreviewFrame(signal, () => {
              this.renderHairShadow();
              this.lighting!.render();
              drawPreviewPortrait(context, portrait, this.renderer.domElement);
            });
            signal.throwIfAborted();
            onPreview(preset.id, portrait.toDataURL('image/webp', 0.9));
          }
        } finally {
          this.lightingPreviewActive = false;
          this.renderRequested = true;
          this.suspendHairMotion();
          if (this.options === captureOptions) this.options = options;
          this.cursor.visible = cursorVisible;
          this.hideLiveBrush();
          if (!this.disposed) {
            this.renderer.setPixelRatio(pixelRatio);
            this.mesh.material.wireframe = this.options.view === 'wireframe';
            if (materialView) this.connectPaintMaterial();
            if (showLook) this.dirty = true;
            this.lighting!.setSources(null);
            this.lighting!.apply(this.shownLighting());
            if (touch) this.lighting!.setLightTouch(touch);
            if (directLight) this.lighting!.setDirectLight(directLight);
            // L'ambiance encore posée revient ; retirée entre-temps, elle reste retirée.
            if (this.fxMoodLight) {
              this.setFxMoodShown();
              if (moodGlint) this.fxOverlay?.moodGlint.value.copy(moodGlint);
            }
            this.sparkleLight.update(this.keyLight);
            if (this.fxOverlay)
              this.fxOverlay.ultraviolet.value = lightingPreset(this.shownLighting().preset).ultraviolet ?? 0;
            // The next normal frame restores all cached passes before removing the still.
          }
        }
      });
    });
    // StrictMode, a quick reopen or a retry must never overlap two captures.
    this.lightingPreviewQueue = job.catch(() => {});
    return job;
  }
  private nextLightingPreviewFrame(signal: AbortSignal, render: () => void): Promise<void> {
    signal.throwIfAborted();
    if (this.disposed || this.snapshot.error) return Promise.reject(new Error(this.refusal()));
    return nextPreviewFrame(signal, render, slot => {
      this.lightingPreviewFrame = slot;
    });
  }
  diagnostics() {
    return {
      ...this.snapshot,
      interactive: this.canMutate(),
      gpuInspectionPending: !!this.gpu && (this.inspectionPending || this.inspectedRevision !== this.gpuRevision),
      paintRevision: this.gpu ? this.gpuRevision : null,
      inspectedPaintRevision: this.gpu ? this.inspectedRevision : null,
      faceShapeBytes: this.surface?.shapeBytes ?? 0,
      startupTimings: { ...this.startupTimings },
      layerAllocations: { ...this.layerAllocationStats },
      redipCount: this.redipCount,
      replay: {
        last: this.lastReplay,
        cacheEntries: this.replayCache.size,
        cacheBytes: this.replayCache.bytes,
        cacheBudget: this.replayCache.budgetBytes,
        cacheEvictions: this.replayCache.evictions,
        captureErrors: this.replayCaptureErrors,
        scheduler: this.replayScheduler,
      },
      date: new Date().toISOString(),
      browser: navigator.userAgent,
      three: THREE.REVISION,
      atlas: ATLAS,
      frameTimesMs: [...this.frameStats.times],
      gpuCells: this.gpu?.layout.count ?? null,
      cpuPaintFields: (this.atlas?.fields.size ?? 0) + (this.atlas?.materialFields.size ?? 0) * 4,
      measures: this.gpu
        ? 'lastPaintMs = préparation et soumission CPU, pas durée GPU. Composition du visage sur GPU ; aperçu et quantité relus à cadence limitée.'
        : 'FPS et durées de frames via requestAnimationFrame ; lastPaintMs = CPU avant composition, pas latence écran.',
    };
  }
  screenPoint(uv: CanonicalUV, surface: 'auto' | 'skin' | 'eyelashes' = 'auto') {
    const point = this.surface.paintWorldPoint(uv, surface);
    if (!point) return null;
    const projected = point.project(this.camera),
      rect = this.renderer.domElement.getBoundingClientRect();
    if (projected.z < -1 || projected.z > 1) return null;
    return { x: rect.left + ((projected.x + 1) / 2) * rect.width, y: rect.top + ((1 - projected.y) / 2) * rect.height };
  }
  /** Peau peignable affichée et caméra, pour projeter un guide sans rayon (liner-guide-v1). */
  get guideSurface() {
    return this.surface?.id === 'metahuman'
      ? { mesh: this.surface.paintMesh, camera: this.camera, canvas: this.renderer.domElement }
      : null;
  }
  /** Recule la caméra d'un facteur, sans changer de direction : le guide de liner fait tenir ses pointes à l'écran. */
  stepBack(factor: number) {
    const { target } = this.controls;
    this.camera.position.sub(target).multiplyScalar(factor).add(target);
    this.controls.update();
    this.renderRequested = true;
  }
  /**
   * Coordonnée de peau sous un point de l'écran, comme pour le pinceau. Une lecture : un brouillon qui s'enregistre ou une
   * préparation ne la bloque pas, sinon un point de guide tiré à ce moment ne suivrait plus le doigt.
   */
  skinAt(clientX: number, clientY: number): CanonicalUV | null {
    const { reason } = this.intake.gate,
      hit = reason === 'error' || reason === 'closed' || reason === 'absent' ? undefined : this.hit(clientX, clientY);
    return hit ? this.surface.paintUV(hit) : null;
  }
  /** The look may change: rendering works and no IO, replay or avatar change is in flight (`GATE_RULES`). */
  canMutate() {
    return this.intake.gate.open;
  }
  /**
   * Outil, taille et symétrie peuvent changer. La lecture du brouillon ne s'y oppose pas, sauf si un appui attend : il
   * serait annulé, car il ne se pose jamais avec d'autres réglages que les siens.
   */
  canAdjust() {
    const { gate, waiting } = this.intake;
    if (this.disposed || !this.snapshot.ready || this.snapshot.error) return false;
    return !gate.waits || (gate.onlyDraft && !waiting);
  }
  /** Why `canMutate()` is false, for the notices of refused actions. */
  refusal() {
    return this.intake.gate.refusal;
  }
  /** Zone en préparation, ou `null` : l'étude peut changer dès qu'elle se termine. */
  get preparingZone(): Promise<void> | null {
    return this.intake.gate.layer;
  }
  /** Lus par les pilotes de `scripts/`, sans effet sur la réception. */
  get pointerId() {
    return this.intake.pointerId;
  }
  get layerJob() {
    return this.intake.gate.layer;
  }
  get ioLocks() {
    return this.intake.gate.locks;
  }
  get startupPending() {
    return this.intake.gate.startup;
  }
  get openingStudy() {
    return this.intake.gate.study;
  }
  get heldSamples() {
    return this.intake.held;
  }
  private fail(error: string) {
    this.snapshot.error = error;
    this.simulationPlaying = false;
    this.releaseStageFrame();
    this.lightingPreviewFrame?.reject(new Error(error));
    this.renderer?.setAnimationLoop(null);
    this.emit();
  }
  private emit(hoverOnly = false) {
    // La manière du geste (sens, zigzag) ne peut être jugée qu'après son dernier échantillon.
    const tail = this.look.strokes.at(-1);
    this.snapshot.lastClosedStrokeId = (tail && tail === this.active ? this.look.strokes.at(-2) : tail)?.id;
    this.snapshot.strokes = this.look.strokes.length;
    this.snapshot.presses = countPresses(this.pressOf, this.look.strokes);
    this.syncHistoryState();
    this.snapshot.faceGems = hasMakeupFx(this.look) ? this.look.faceGems.length : 0;
    this.snapshot.retainingFrame = !!this.retainedStageFrame;
    this.snapshot.browStyle = this.surface?.browStyle ?? 'none';
    this.snapshot.browLoading =
      (this.surface?.browLoading ?? false) || (this.intake.gate.startup && (this.options.brows ?? 'none') !== 'none');
    this.snapshot.completingStartup =
      this.intake.gate.startup || (this.arriving && (this.snapshot.hairLoading || this.snapshot.browLoading));
    this.snapshot.skinLoading = this.surface?.skinLoading ?? false;
    this.snapshot.skinError = this.surface?.skinPreview?.error ?? null;
    this.snapshot.browError = this.surface?.browError ?? null;
    this.snapshot.browTriangles = this.surface?.browTriangles ?? 0;
    this.snapshot.jewelryCount = this.surface?.jewelry?.count ?? 0;
    this.snapshot.jewelryError = this.surface?.jewelry?.error ?? null;
    this.snapshot.skinDetailsAvailable = this.surface?.skinDetailsAvailable ?? false;
    this.snapshot.skinDetailsEnabled = this.snapshot.skinDetailsAvailable && (this.options.skinDetails ?? true);
    this.snapshot.skinShadingAvailable = this.surface?.skinShadingAvailable ?? false;
    this.snapshot.skinShadingEnabled = this.snapshot.skinShadingAvailable && (this.options.skinShading ?? true);
    this.snapshot.faceMotionAvailable = !!this.surface?.faceRig;
    this.snapshot.eyeShadingAvailable = this.surface?.eyeShadingAvailable ?? false;
    this.snapshot.eyeShadingEnabled = this.snapshot.eyeShadingAvailable && (this.options.eyeShading ?? true);
    this.snapshot.busy = this.intake.gate.waits;
    this.snapshot.historyAction = this.intake.gate.waits ? this.historyAction : null;
    this.snapshot.interactive =
      this.snapshot.ready && !this.snapshot.error && !this.intake.gate.waits && !this.disposed;
    this.snapshot.adjustable = this.canAdjust();
    this.snapshot.canChangeKit = this.canChangeKit();
    this.snapshot.canAddProducts = canAllocateLayers(this.look);
    this.snapshot.simulationTick = 'simulation' in this.look ? this.look.simulation.tick : 0;
    this.snapshot.simulationPlaying = 'simulation' in this.look && this.simulationPlaying;
    this.snapshot.surfaceFlowEnabled = flowEnabled(flowEvents(this.look), this.snapshot.simulationTick);
    const product = this.look.products.find(product => product.id === this.options.productId) ?? this.look.products[0]!;
    this.snapshot.brushReserve =
      this.options.brushUnlimited && this.options.tool === 'deposit' && !this.active
        ? (this.options.brushLoad ?? 0.65)
        : this.brushReserve(product.id);
    this.snapshot.brushCapacity = brushCapacity(product);
    const productIndex = this.look.products.indexOf(product),
      tool = this.gpu
        ? this.inspectedTools.subarray(productIndex * 8, productIndex * 8 + 8)
        : this.atlas?.brushFields.get(product.id);
    this.snapshot.blenderReserve =
      tool?.length === 8 ? Math.min(1, Math.max(0, toolAmount(tool) / brushCapacity(product))) : 0;
    this.snapshot.blenderRemoved = tool?.length === 8 ? toolAmount(tool, 4) : 0;
    this.snapshot.gpuInspectionPending =
      !!this.gpu && (this.inspectionPending || this.inspectedRevision !== this.gpuRevision);
    this.onChange({ ...this.snapshot }, hoverOnly);
  }
  dispose() {
    this.clearPrewarmTimer();
    this.hairProbeJob++;
    this.removeHairProbe();
    void this.closeHairSalon();
    this.audioSink?.({ type: 'end' });
    this.audioSink = null;
    this.exampleReplay = undefined;
    this.intake.dispose();
    this.disposed = true;
    this.observer.disconnect();
    this.releaseListeners.forEach(fn => fn());
    this.lightingPreviewFrame?.reject(new Error('Le studio a été fermé.'));
    this.lightingPreviewCover?.remove();
    this.lightingPreviewCover = null;
    this.releaseStageFrame();
    this.liveBrush?.dispose();
    this.controls?.dispose();
    this.renderer?.setAnimationLoop(null);
    if (this.surface) {
      this.surface.root.removeFromParent();
      this.surface.dispose();
    }
    this.pearl?.dispose();
    this.scene.traverse(obj => {
      const mesh = obj as THREE.Mesh;
      if (mesh.isMesh) {
        mesh.geometry.dispose();
        const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        materials.forEach(m => m.dispose());
      }
    });
    this.cursor.material.map?.dispose();
    this.cpuTextures?.dispose();
    this.debugTex?.dispose();
    this.shadePreview?.dispose();
    this.zoneOutlines?.dispose();
    this.challengeHeatmap?.dispose();
    this.fxScene?.dispose();
    this.vellus?.dispose();
    this.skinWrinkles?.dispose();
    this.gpu?.dispose();
    this.hairShadow?.dispose();
    this.shootingTexture?.dispose();
    this.shootingTexture = null;
    this.fxMoodBackdrop?.texture.dispose();
    this.fxMoodBackdrop = null;
    this.lighting?.dispose();
    this.keyLight.dispose();
    this.avatarTextures?.dispose();
    this.shaderPrewarm?.dispose();
    this.shaderPrewarm = null;
    this.renderer?.dispose();
    this.renderer?.domElement.remove();
  }
}

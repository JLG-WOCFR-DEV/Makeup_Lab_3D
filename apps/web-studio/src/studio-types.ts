import type { LidFoldModel } from './lid-fold';
import type {
  LashShadowModel,
  LipMicrofoldModel,
  PowderGrainModel,
  SkinSebumModel,
  SkinSubsurfaceModel,
} from './skin-shading';
import type { TearModel } from './eye-surround';
import type { StudioGlassModel } from './studio-glass-preference';
import type { SparkleModel } from '../../../packages/paint-engine/src/sparkle';
import type { MascaraContactModel } from './mascara-picking';
import type { FaceMotionSettings } from './face-motion';
import type { ContactBrush } from '../../../packages/domain/src/brush-contact';
import type { BrowStyleId, BrowTint } from './brows';
import type { EyelashSettings } from './eyelash-styles';
import type { BrushMode, CanonicalUV, FaceGemKind, FaceGemSize } from '../../../packages/domain/src';
import type { StencilShape } from '../../../packages/domain/src/brush-stencil';
import { emptyMaterialTotals, type MaterialTotals } from '../../../packages/paint-engine/src/film';
import type { PigmentModel } from '../../../packages/paint-engine/src/optics';
import { neutralFaceProfile, type FaceProfile } from '../../../packages/domain/src/face-profile';
import type { ComputeProbe } from './compute-probe';
import type { AvatarId } from './avatar-surface';
import type { HairRender, HairStyleId } from './avatar-hair';
import type { HairlineSettings } from './hairline-recession';
import type { MetaHumanFaceId } from './metahuman-faces';
import type { HairShadingModel, HairTint } from './hair-shading';
import type { HairColorSettings } from './hair-color';
import { HAIR_APPEARANCE } from './hair-appearance';
import type { HairFibreMode } from './hair-fibres';
import type { EyeColorId } from './eye-color';
import type { LightingPreset, ToneMappingId } from './lighting';
import type { FreckleSettings } from './freckles';
import type { LayerSessionView } from './layer-session';
import type { TshirtModel } from './avatar-tshirt';
import type { VitiligoSettings } from './vitiligo';
import type { ZoneOutlineMode } from './zone-outlines';
import type { StrokeStabilization } from './brush-assist';
import type { GraphicsLevel } from './graphics-quality';
import type { JewelrySettings } from './jewelry';

/** Options, snapshot and replay types shared by the studio and its UI (re-exported by studio.ts). */
export type ViewMode = 'material' | 'regions' | 'uv' | 'wireframe';
export type Tool = BrushMode | 'cotton' | 'orbit';
export type StudioAudioTexture = 'powder' | 'cream' | 'pencil' | 'cotton' | 'gloss';
export type StudioAudioEvent =
  | {
      type: 'move';
      texture?: StudioAudioTexture;
      tool?: Tool;
      product?: import('../../../packages/domain/src').CosmeticProduct;
      speed: number;
      pressure: number;
      saturation: number;
    }
  | { type: 'end' };
export type { ReplayScheduler } from './replay-scheduler';
/** Last asynchronous replay of the journal: where it resumed and what it had to recompute. */
export interface ReplayReport {
  reason: 'undo' | 'redo' | 'load' | 'layer-clear' | 'shade-swap' | 'rewind';
  fromBoundary: number;
  strokes: number;
  replayedStrokes: number;
  ticks: number;
  ms: number;
  captured: number;
}
export interface StudioOptions {
  brush?: ContactBrush;
  brushAngle?: number;
  faceTarget?: string;
  tool: Tool;
  productId: string;
  radius: number;
  pressure: number;
  before: boolean;
  view: ViewMode;
  lighting: LightingPreset;
  kelvin?: number;
  exposureEV?: number;
  toneMapping?: ToneMappingId;
  ambientOcclusion?: boolean;
  brushLoad?: number;
  /** Recharge le pinceau au début de chaque geste de dépôt ; absent = réserve finie, comme les anciens harness. */ brushUnlimited?: boolean;
  /** Symétrie miroir gauche ↔ droite : absent = désactivée, comme les anciens harness. */ brushSymmetry?: boolean;
  /** Stabilisateur de tracé (« lazy mouse ») : absent = direct, comme les anciens harness. */ brushStabilization?: StrokeStabilization;
  flow?: number;
  hairStyle?: HairStyleId;
  hairMotion?: boolean;
  /** hair-breeze-v1 : courant d'air qui traverse la chevelure ; absent ou `off` = brise d'origine exacte. */
  hairBreeze?: 'off' | 'hair-breeze-v1';
  /** hair-depth-v1 : creux sombres entre les vraies mèches ; absent ou `off` = rendu d'avant, comme les anciens harness. */
  hairDepth?: 'off' | 'hair-depth-v1';
  skinDetails?: boolean;
  /** Optical composition only; default pigment-km-v1. Fields, gestures and projects are unchanged. */
  pigmentModel?: PigmentModel;
  /** skin-sss-v2 : diffusion selon la courbure ; absent = skin-shading-v1. */
  skinSubsurface?: SkinSubsurfaceModel;
  /** lip-microfold-v1 (lot 33) : micro-plis dynamiques des lèvres ; absent ou `off` = rendu historique. */
  lipMicrofold?: LipMicrofoldModel;
  /** skin-vellus-v1 : duvet en vrais poils, de 0 (éteint, rien n'est chargé) à 1. */
  skinVellus?: number;
  /** skin-wrinkles-v1 : plis et rougeurs d'expression d'Epic ; absent ou `off` = rendu historique. */
  skinWrinkles?: 'off' | 'skin-wrinkles-v1';
  /** skin-sebum-v1 (lot 33) et v2 (OP-22) : brillance zone T matifiable ; absent ou `off` = rendu historique. */
  skinSebum?: SkinSebumModel;
  /** lash-shadow-v1 (lot 33) : ombre douce des cils sur la paupière ; absent ou `off` = rendu historique. */
  lashShadow?: LashShadowModel;
  /** powder-grain-v1 (OP-33) : la poudre accroche les reliefs du grain de peau ; absent ou `off` = rendu historique. */
  powderGrain?: PowderGrainModel;
  /** face-shadow-v1 : ombres du visage sur lui-même ; absent ou `off` = rendu historique. Hors look et projet. */
  faceShadow?: 'off' | 'face-shadow-v1';
  /** glint-shadow-v1 (OP-32) : suit `faceShadow` ; `off` ne sert qu'à comparer (bancs, revue à l'aveugle). */
  glintShadow?: 'off' | 'glint-shadow-v1';
  /** Paupière close dépliée (`lid-fold-v1`), hors look et projet. */
  lidFold?: LidFoldModel;
  /** tear-meniscus-v1 : ménisque lacrymal ; absent = bande humide eye-surround-v1. */
  tearModel?: TearModel;
  /** makeup-sparkle-v1 : reflets des paillettes et micro-nacres ; absent ou `off` = rendu historique. */
  sparkle?: SparkleModel;
  /** skin-shading-v1 on the MetaHuman skin: scattering, dual lobe, pores, fuzz. Display only. */
  skinShading?: boolean;
  /** skin-freckles-v1, taches ajoutées à la peau avant le maquillage. Affichage uniquement. */
  freckles?: FreckleSettings;
  /** skin-vitiligo-v1, plages dépigmentées ajoutées à la peau avant le maquillage. Affichage uniquement. */
  vitiligo?: VitiligoSettings;
  /** avatar-tshirt-v1 : buste habillé ; absent ou `off` = buste nu, le rendu historique. Affichage uniquement. */
  tshirt?: TshirtModel;
  /** zone-outlines-v1 : contours pointillés des zones maquillables ; absent = « off », le rendu historique. Affichage uniquement. */
  zoneOutlines?: ZoneOutlineMode;
  /** graphics-quality-v1, plafonds de rendu ; absent = « Élevé », le rendu historique. */
  graphics?: GraphicsLevel;
  /** studio-glass-v1 (lot 40c) : verre liquide sous les îlots du plein écran ; absent ou `off` = rendu historique. */
  studioGlass?: StudioGlassModel;
  /** face-jewelry-v2 : composition de bijoux, préférence locale de rendu. */
  jewelry?: JewelrySettings;
  /** pearl-luster-v1 : nacre des perles, bijoux et perles posées ; absent ou `off` = perle unie. */
  pearlLuster?: 'off' | 'pearl-luster-v1';
  /** pendant-sway-v1 : choix de rendu, suit la réduction de mouvement en l'absence de choix explicite. */
  jewelryMotion?: boolean;
  /** Absent : visage immobile, comme les harness historiques. */
  faceMotion?: FaceMotionSettings;
  /** eye-shading-v1 on the MetaHuman eyes: refractive cornea, limbus, tear film. Display only. */
  eyeShading?: boolean;
  /** eye-caustics-v1 : caustiques de la cornée sur l'iris ; absent ou `off` = eye-shading-v2 exact. */
  eyeCaustics?: 'off' | 'eye-caustics-v1';
  /** eye-pupil-v1 (OP-34) : pupilles sensibles à la lumière ; absent ou `off` = texture d'origine exacte. */
  eyePupil?: 'off' | 'eye-pupil-v1';
  /** ear-light-v1 (OP-35) : à contre-jour, l'oreille laisse passer la lumière selon son épaisseur. */
  earLight?: 'off' | 'ear-light-v1';
  /** tooth-enamel-v1 (OP-36) : reflet net de l'émail et bord translucide des incisives. */
  toothEnamel?: 'off' | 'tooth-enamel-v1';
  /** eye-color-v3 iris colour of the MetaHuman eyes; `native` keeps the Epic texture. Display only. */
  eyeColor?: EyeColorId;
  /** Hétérochromie (lot 33) : couleur indépendante de l'œil droit ; absent/null = identique à `eyeColor`. */
  eyeColorRight?: EyeColorId | null;
  /** hair-shading-v1 (fibre BSDF, deep opacity shadows) or the historical cards. Display only. */
  hairShading?: HairShadingModel;
  /** Melanin preset of hair-shading-v1. Display only. */
  hairTint?: HairTint;
  /** hair-color-v1, lu par hair-shading-v13 seulement ; absent : préréglage de `hairTint`. Affichage uniquement. */
  hairColor?: HairColorSettings;
  /** hair-shading-v3 : multiplicateur de densité optique et rugosité longitudinale, affichage uniquement. */
  hairDensity?: number;
  hairRoughness?: number;
  hairFibres?: number;
  /** Cartes ou vraies mèches (hair-strands-v1, essai). Absent : cartes, comme les anciens bancs. */
  hairRender?: HairRender;
  /** hairline-recession-v1 : implantation frontale et recul des tempes (affichage uniquement, hors look/projet). */
  hairline?: HairlineSettings;
  hairFibreMode?: HairFibreMode;
  /** epic-brow-cards-v1, outside the look and project. */
  brows?: BrowStyleId;
  browTint?: BrowTint;
  eyelashes?: EyelashSettings;
  /** MetaHuman face loaded with the MetaHuman avatar; outside the look and the project. */
  metahumanFace?: MetaHumanFaceId;
  /** Portée du goupillon de mascara. Absente : `mascara-contact-v1`, celle des anciens harness. */
  mascaraContact?: MascaraContactModel;
  /** mascara-profile-v1 : dépôt racine → pointe des nouveaux gestes de mascara (étude v0.21 → v0.22). Absent : transfert historique. */
  mascaraProfile?: 'mascara-profile-v1';
  /** skin-uv1-repair-v1 : une nouvelle étude vide passe sur l'UV de peinture corrigé (v0.21 → v0.24). Absent : mapping historique. */
  paintMapping?: 'skin-uv1-repair-v1';
  /** brush-contact-v4 (OP-26) : une nouvelle étude vide garde la largeur des traits en mm sur la peau (v0.24 → v0.26). Absent : rayon constant dans l'atlas. */
  skinWidth?: 'brush-contact-v4';
  /** brush-stencil-v1 (lot 30) : pochoir graphique des nouveaux gestes ; absent = empreinte historique. */
  stencil?: StencilShape | null;
  /** face-gems-v1 (lot 30) : un clic gauche pose une gemme au lieu de peindre ; absent = peinture. */
  faceGem?: { kind: FaceGemKind; size: FaceGemSize } | null;
}
export interface StudioSnapshot {
  /** skin-uv1-repair-v1 : `applied` (étude v0.24, correctif chargé), `fallback` (étude v0.24 sans correctif sur ce visage) ou `off`. */
  paintMapping?: 'applied' | 'fallback' | 'off';
  preparingShaders?: boolean;
  retainingFrame?: boolean;
  /** startup-progressive-v1 : visage présenté, coiffure, sourcils et morphologie encore en préparation. */
  completingStartup?: boolean;
  autoQuality?: number;
  renderCostMs?: number;
  p99FrameMs?: number;
  maxFrameMs?: number;
  /** `ready && !busy && !error`: the look may change. After a GPU loss only the gesture export stays available. */
  ready: boolean;
  busy: boolean;
  error: string | null;
  interactive: boolean;
  /**
   * Outil, taille et symétrie peuvent changer : `interactive`, ou lecture du brouillon automatique tant qu'aucun appui
   * n'attend (il serait annulé).
   */
  adjustable: boolean;
  /** Annulation ou rétablissement en cours : l'interface l'annonce au lieu du message de chargement. */
  historyAction?: 'undo' | 'redo' | null;
  /** layer-session-v1 : isolement, essai de teinte, verrous et liaison gauche/droite du moment. */
  layerSession?: LayerSessionView;
  backend: string;
  compute: ComputeProbe;
  region: string;
  uv: CanonicalUV | null;
  strokes: number;
  /** Appuis du journal (un glisser découpé par la recharge du pinceau compte une fois) : compteur affiché. */
  presses?: number;
  lastClosedStrokeId?: string;
  /** Mode Défi : carte thermique affichée sur la peau (affichage seul). */
  challengeHeatmap?: boolean;
  /** makeup-fx-v1 : surimpression FX attachée (calque à fini FX visible) ; face-gems-v1 : gemmes posées et affichées. */
  makeupFx?: boolean;
  faceGems?: number;
  canUndo: boolean;
  canRedo: boolean;
  fps: number;
  renderIdle: boolean;
  p95FrameMs: number;
  mass: number;
  triangles: number;
  adapter: string;
  dpr: number;
  resolution: string;
  textureBytes: number;
  lastPaintMs: number;
  lastComposeMs: number;
  paintingBackend: 'CPU reference' | 'WebGPU compute';
  gpuInspectionPending: boolean;
  avatar: AvatarId;
  avatarBytes: number;
  metahumanFace: MetaHumanFaceId;
  /** Requested style; hairShown is on screen until a pending load ends (hairLoading). */
  hairStyle: HairStyleId;
  hairShown: HairStyleId;
  hairLoading: boolean;
  /** skin-preview-v1 : la peau est affichée en version réduite, la définitive arrive. */
  skinLoading: boolean;
  skinError: string | null;
  hairError: string | null;
  hairTriangles: number;
  hairMotionEnabled: boolean;
  hairShading: HairShadingModel;
  hairTint: HairTint;
  hairDensity: number;
  hairRoughness: number;
  hairFibres: number;
  hairFibreCount: number;
  /** Rendu réellement affiché : `missing` quand la coupe n'a pas de mèches et reste en cartes. */
  hairRender: HairRender | 'missing';
  skinDetailsAvailable: boolean;
  skinDetailsEnabled: boolean;
  skinShadingAvailable: boolean;
  skinShadingEnabled: boolean;
  eyeShadingAvailable: boolean;
  eyeShadingEnabled: boolean;
  eyeColor: EyeColorId;
  eyeColorRight?: EyeColorId | null;
  browStyle: BrowStyleId;
  browLoading: boolean;
  browError: string | null;
  browTriangles: number;
  jewelryCount: number;
  jewelryError: string | null;
  jewelryMotionEnabled: boolean;
  faceMotionAvailable: boolean;
  /** Le visage a son sourire à dents visibles (open-smile-v2). */
  openSmileAvailable: boolean;
  faceMotionEnabled: boolean;
  brushReserve: number;
  brushCapacity: number;
  simulationTick: number;
  simulationPlaying: boolean;
  materialTotals: MaterialTotals;
  surfaceFlowEnabled: boolean;
  blenderReserve: number;
  blenderRemoved: number;
  faceProfile: FaceProfile;
  canUndoFace: boolean;
  canRedoFace: boolean;
  /** Region under the pointer for the selected product, null outside the face or in rotation. */
  hover: { label: string; allowed: boolean } | null;
  /** Empty study with no redo: the kit can be replaced without losing anything. */
  canChangeKit: boolean;
  /** layer-allocation-v1 : cette étude accepte de nouveaux produits en cours de route. */
  canAddProducts: boolean;
}
export const INITIAL_SNAPSHOT: StudioSnapshot = {
  ready: false,
  busy: false,
  error: null,
  interactive: false,
  adjustable: false,
  backend: 'Initialisation',
  compute: { status: 'unavailable', detail: 'Test en attente.' },
  region: 'Survolez une joue',
  uv: null,
  strokes: 0,
  presses: 0,
  canUndo: false,
  canRedo: false,
  fps: 0,
  renderIdle: false,
  p95FrameMs: 0,
  mass: 0,
  triangles: 898,
  adapter: 'Non exposé',
  dpr: 1,
  resolution: '',
  textureBytes: 0,
  lastPaintMs: 0,
  lastComposeMs: 0,
  paintingBackend: 'CPU reference',
  gpuInspectionPending: false,
  avatar: 'metahuman',
  avatarBytes: 0,
  metahumanFace: 'makeup-neutral',
  hairStyle: 'bob',
  hairShown: 'none',
  hairLoading: false,
  skinLoading: false,
  skinError: null,
  hairError: null,
  hairTriangles: 0,
  hairMotionEnabled: true,
  hairShading: 'hair-shading-v12',
  hairTint: 'brown',
  hairDensity: HAIR_APPEARANCE.density.default,
  hairRoughness: HAIR_APPEARANCE.roughness.default,
  hairFibres: 1,
  hairFibreCount: 0,
  hairRender: 'cards',
  skinDetailsAvailable: false,
  skinDetailsEnabled: false,
  skinShadingAvailable: false,
  skinShadingEnabled: false,
  eyeShadingAvailable: false,
  eyeShadingEnabled: false,
  eyeColor: 'blue',
  browStyle: 'none',
  browLoading: false,
  browError: null,
  browTriangles: 0,
  jewelryCount: 0,
  jewelryError: null,
  jewelryMotionEnabled: true,
  faceMotionAvailable: false,
  openSmileAvailable: false,
  faceMotionEnabled: false,
  brushReserve: 0.65,
  brushCapacity: 0.004,
  simulationTick: 0,
  simulationPlaying: true,
  materialTotals: emptyMaterialTotals(),
  surfaceFlowEnabled: true,
  blenderReserve: 0,
  blenderRemoved: 0,
  faceProfile: neutralFaceProfile(),
  canUndoFace: false,
  canRedoFace: false,
  hover: null,
  canChangeKit: true,
  canAddProducts: false,
};

/**
 * studio-glass-v1 (lot 40c) : crochet du verre liquide, appelé avant chaque image présentée (appui en cours, options,
 * moteur). Rend la passe à appliquer à cette image, ou `null` pour le rendu historique.
 */
export type GlassFrame = (
  pressing: boolean,
  options: StudioOptions,
  backend: string,
) => { render(scene: () => void): void } | null;

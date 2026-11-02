import type { BrushMode, CanonicalUV } from '../../../packages/domain/src';
import { emptyMaterialTotals, type MaterialTotals } from '../../../packages/paint-engine/src/film';
import type { PigmentModel } from '../../../packages/paint-engine/src/optics';
import { neutralFaceProfile, type FaceProfile } from '../../../packages/domain/src/face-profile';
import type { ComputeProbe } from './compute-probe';
import type { AvatarId } from './avatar-surface';
import type { HairStyleId } from './avatar-hair';
import type { BrowStyleId, BrowTint } from './brows';
import type { LashSettings } from './lash-styling';
import type { EyeColorId } from './eye-shading';
import type { MetaHumanFaceId } from './metahuman-faces';
import type { HairShadingModel, HairTint } from './hair-shading';
import type { LightingPreset, ToneMappingId } from './lighting';
import type { SkinType } from './skin-type';

/** Options, snapshot and replay types shared by the studio and its UI (re-exported by studio.ts). */
export type ViewMode = 'material' | 'regions' | 'uv' | 'wireframe';
export type Tool = BrushMode | 'orbit';
export type { ReplayScheduler } from './replay-scheduler';
/** Last asynchronous replay of the journal: where it resumed and what it had to recompute. */
export interface ReplayReport { reason: 'undo' | 'redo' | 'load'; fromBoundary: number; strokes: number; replayedStrokes: number; ticks: number; ms: number; captured: number }
export interface StudioOptions { tool: Tool; productId: string; radius: number; pressure: number; before: boolean; view: ViewMode; lighting: LightingPreset; kelvin?: number; exposureEV?: number; toneMapping?: ToneMappingId; ambientOcclusion?: boolean; brushLoad?: number; flow?: number; hairStyle?: HairStyleId; hairMotion?: boolean; skinDetails?: boolean;
  /** Optical composition only; default pigment-km-v1. Fields, gestures and projects are unchanged. */
  pigmentModel?: PigmentModel;
  /** skin-shading-v1 on the MetaHuman skin: scattering, dual lobe, pores, fuzz. Display only. */
  skinShading?: boolean;
  /** skin-transmission-v1 over skin-thickness-v1 (light through ears from the key and the environment); for comparisons, no UI. Display only. */
  skinTransmission?: boolean;
  /** skin-type-v1 over the MetaHuman skin (shine, pores, relief, fuzz); default « normal ». Display only. */
  skinType?: SkinType;
  /** eye-shading-v1 on the MetaHuman eyes: refractive cornea, limbus, tear film. Display only. */
  eyeShading?: boolean;
  /** epic-eyelash-cards-v1 on the MetaHuman; default shown. Display only. */
  eyelashes?: boolean;
  /** lash-styling-v1: length, curl, density, colour and false lashes; default the Epic lashes. Display only. */
  lashStyle?: LashSettings;
  /** eye-color-v1 iris colour; default the Epic texture. Display only. */
  eyeColor?: EyeColorId;
  /** Brow melanin: the hair tint by default. Display only. */
  browTint?: BrowTint;
  /** epic-brow-cards-v1 style on the MetaHuman; default « natural ». Display only. */
  brows?: BrowStyleId;
  /** hair-shading-v1 (fibre BSDF, deep opacity shadows) or the historical cards. Display only. */
  hairShading?: HairShadingModel;
  /** Melanin preset of hair-shading-v1. Display only. */
  hairTint?: HairTint;
  /** MetaHuman face loaded with the MetaHuman avatar; outside the look and the project. */
  metahumanFace?: MetaHumanFaceId;
  /** lookdev-v1, display only and never remembered: lighting orientation in degrees around the head (default 0). */
  lightAngle?: number;
  /** lookdev-v1: the lighting turns around the head. */
  lightOrbit?: boolean;
  /** lookdev-v1: the camera sweeps in front of the face, lights fixed. */
  turntable?: boolean }
export interface StudioSnapshot {
  /** `ready && !busy && !error`: the look may change. After a GPU loss only the gesture export stays available. */
  ready: boolean; busy: boolean; error: string | null; interactive: boolean; backend: string; compute: ComputeProbe; region: string; uv: CanonicalUV | null;
  strokes: number; canUndo: boolean; canRedo: boolean; fps: number; p95FrameMs: number; mass: number; triangles: number;
  adapter: string; dpr: number; resolution: string; textureBytes: number; lastPaintMs: number;
  lastComposeMs: number;
  paintingBackend: 'CPU reference' | 'WebGPU compute';
  gpuInspectionPending: boolean;
  avatar: AvatarId; avatarBytes: number; metahumanFace: MetaHumanFaceId;
  /** Requested style; hairShown is on screen until a pending load ends (hairLoading). */
  hairStyle: HairStyleId; hairShown: HairStyleId; hairLoading: boolean; hairError: string | null; hairTriangles: number; hairMotionEnabled: boolean;
  hairShading: HairShadingModel; hairTint: HairTint;
  skinDetailsAvailable: boolean; skinDetailsEnabled: boolean; skinShadingAvailable: boolean; skinShadingEnabled: boolean; skinTypeAvailable: boolean; eyeShadingAvailable: boolean; eyeShadingEnabled: boolean;
  eyelashesAvailable: boolean;
  /** Eyebrow style on screen (none while a request loads or failed), and the last error. */
  browStyle: BrowStyleId; browError: string | null;
  brushReserve: number; brushCapacity: number;
  simulationTick: number; simulationPlaying: boolean; materialTotals: MaterialTotals;
  surfaceFlowEnabled: boolean;
  blenderReserve: number; blenderRemoved: number;
  faceProfile: FaceProfile; canUndoFace: boolean; canRedoFace: boolean;
  /** Region under the pointer for the selected product, null outside the face or in rotation. */
  hover: { label: string; allowed: boolean } | null;
  /** Empty study with no redo: the kit can be replaced without losing anything. */
  canChangeKit: boolean;
}
export const INITIAL_SNAPSHOT: StudioSnapshot = {
  ready: false, busy: false, error: null, interactive: false, backend: 'Initialisation', compute: { status: 'unavailable', detail: 'Test en attente.' }, region: 'Survolez une joue', uv: null,
  strokes: 0, canUndo: false, canRedo: false, fps: 0, p95FrameMs: 0, mass: 0, triangles: 898,
  adapter: 'Non exposé', dpr: 1, resolution: '', textureBytes: 0, lastPaintMs: 0, lastComposeMs: 0, paintingBackend: 'CPU reference', gpuInspectionPending: false,
  avatar: 'canonical', avatarBytes: 0, metahumanFace: 'makeup-neutral',
  hairStyle: 'bob', hairShown: 'none', hairLoading: false, hairError: null, hairTriangles: 0, hairMotionEnabled: true,
  hairShading: 'hair-shading-v1', hairTint: 'brown',
  skinDetailsAvailable: false, skinDetailsEnabled: false, skinShadingAvailable: false, skinShadingEnabled: false, skinTypeAvailable: false, eyeShadingAvailable: false, eyeShadingEnabled: false,
  eyelashesAvailable: false, browStyle: 'none', browError: null,
  brushReserve: .65, brushCapacity: .004,
  simulationTick: 0, simulationPlaying: true, materialTotals: emptyMaterialTotals(),
  surfaceFlowEnabled: true,
  blenderReserve: 0, blenderRemoved: 0,
  faceProfile: neutralFaceProfile(), canUndoFace: false, canRedoFace: false,
  hover: null,
  canChangeKit: true,
};

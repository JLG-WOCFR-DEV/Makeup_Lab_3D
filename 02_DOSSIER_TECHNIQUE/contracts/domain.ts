/**
 * Makeup Lab 3D v0.1 — contrats conceptuels.
 * Ce fichier n'est PAS une implémentation GPU et n'a pas été compilé ici.
 * Les unités normalisées représentent un modèle de prototype et non des mesures physiques.
 */

export type ProductFamily = 'powder' | 'cream' | 'gloss';
export type FaceRegion =
  | 'leftCheek' | 'rightCheek'
  | 'upperLip' | 'lowerLip'
  | 'leftEyelid' | 'rightEyelid';

/** Coordonnées dans l'atlas CANONIQUE, indépendantes du maillage studio. */
export interface CanonicalUV { u: number; v: number }

export interface AtlasDescriptor {
  id: string;
  atlasVersion: string;
  topologyVersion: string;
  width: number;
  height: number;
  regionMaskVersion: string;
  handedness: 'subject';
}

/** Propriétés simplifiées normalisées entre 0 et 1, non calibrées. */
export interface MaterialParameters {
  viscosity: number;
  adhesion: number;
  grain: number;
  pigmentStrength: number;
  spread: number;
  wetness: number;
  roughness: number;
  specular: number;
  /** Couleur optique approximative en RGB linéaire, PAS masse de pigment. */
  opticalTintLinear: [number, number, number];
  seed: number;
}

export interface CosmeticProduct {
  id: string;
  label: string;
  family: ProductFamily;
  parameters: MaterialParameters;
  allowedRegions: FaceRegion[];
}

export interface MakeupLayer {
  id: string;
  productId: string;
  label: string;
  region: FaceRegion;
  visible: boolean;
  opacity: number;
  order: number;
}

export type BrushMode = 'deposit' | 'smudge' | 'erase';
export type ApplicatorKind = 'soft-brush' | 'precision-tip';

export interface BrushSample {
  uv: CanonicalUV;
  /** Millisecondes écoulées depuis le début du stroke. */
  tMs: number;
  /** Pression normalisée, simulée avec souris si nécessaire. */
  pressure: number;
  /** Orientation tangentielle du pinceau en radians dans l'atlas. */
  angleRad: number;
}

export interface BrushStroke {
  id: string;
  layerId: string;
  mode: BrushMode;
  applicator: ApplicatorKind;
  /** Rayon UV relatif; pour la prod, stocker aussi sa conversion en unités de surface. */
  radiusUV: number;
  load: number;
  seed: number;
  samples: BrushSample[];
}

/** Chemin relatif à l'archive locale `.makeup`; aucune photo caméra implicite. */
export interface AtlasCheckpoint {
  layerId: string;
  path: string;
  field: 'pigment' | 'film' | 'wetness';
  encoding: 'r16f-le' | 'rg16f-le' | 'rgba16f-le';
  width: number;
  height: number;
  /** Hash pour contrôle d'intégrité et reprojection. */
  sha256?: string;
}

export interface MakeupLook {
  schemaVersion: '0.1.0';
  id: string;
  title: string;
  createdAt: string;
  atlas: AtlasDescriptor;
  products: CosmeticProduct[];
  layers: MakeupLayer[];
  strokes: BrushStroke[];
  checkpoints: AtlasCheckpoint[];
  /** Aucune image, frame, landmark ou identifiant biométrique utilisateur. */
  metadata?: { authorDisplayName?: string; notes?: string };
}

/** Frontières entre les sous-systèmes. */
export interface SurfaceProjector {
  /** Point 3D hit sur avatar -> face canonique + région. */
  projectHitToCanonical(hit: unknown): { uv: CanonicalUV; region: FaceRegion } | null;
}
export interface CosmeticSolver {
  applyStroke(stroke: BrushStroke, product: CosmeticProduct): Promise<void>;
  /** Évolution temporelle à pas stable, en secondes. */
  step(dtSeconds: number): Promise<void>;
  exportLook(): Promise<MakeupLook>;
}
export interface StudioRenderer {
  setLook(look: MakeupLook): Promise<void>;
  setLightingPreset(preset: 'softbox' | 'raking' | 'neutral'): void;
}
export interface ARProjector {
  setLook(look: MakeupLook): Promise<void>;
  /** Le module AR ne fait PAS avancer le solveur cosmétique. */
  updateLandmarks(frameLandmarks: ReadonlyArray<{ x: number; y: number; z: number }>): void;
}

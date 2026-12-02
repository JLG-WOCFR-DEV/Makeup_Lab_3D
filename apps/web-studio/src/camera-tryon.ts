import type { CanonicalFace } from '../../../packages/face-canonical/src/model';
import {
  composeMakeup,
  estimateLight,
  lightScratch,
  rasterizeFace,
  type FaceRaster,
  type Landmark,
  type LightLevels,
  type MakeupOverlay,
  type PhotoLight,
} from './photo-tryon';

/**
 * Essayage à la caméra en direct (`camera-tryon-v1`, lot 6) : même projection que l'essayage photo, image après image.
 *
 * - Le maquillage est composé **une seule fois** depuis le checkpoint (`Studio.composeOverlay()`), puis réutilisé.
 * - Chaque image : repères FaceLandmarker (mode VIDEO), filtrés par un filtre « One Euro » par coordonnée
 *   (`CAMERA_TRYON.landmarks`) pour calmer le tremblement sans retarder les mouvements francs ; rastérisation dans des
 *   tampons réutilisés ; lumière photo-tryon-v2 dont la référence de peau et le blanc de la sclérotique sont lissés dans
 *   le temps (constante `CAMERA_TRYON.lightSeconds`) ; composition en linéaire identique à l'essayage photo.
 * - Aucune image n'est envoyée ni stockée. Les constantes sont versionnées : en changer une exige un nouveau modèle.
 */
export const CAMERA_TRYON = {
  model: 'camera-tryon-v1',
  /** Bord long de l'image traitée, en pixels. */
  maxEdge: 640,
  /** Constante de temps du lissage de la référence de peau et du blanc (s). */
  lightSeconds: 0.5,
  /** Filtre One Euro (Casiez et al., 2012), coordonnées normalisées de MediaPipe, fréquences en Hz. */
  landmarks: { minCutoff: 1.5, beta: 6, derivativeCutoff: 1 },
  /** Au-delà de cet intervalle sans visage, filtres et lissage repartent de zéro (s). */
  resetAfter: 0.5,
} as const;

const smoothing = (dt: number, cutoff: number) => {
  const r = 2 * Math.PI * cutoff * dt;
  return r / (r + 1);
};

/** Filtre One Euro appliqué à chaque coordonnée des repères (x, y, z). */
export class LandmarkFilter {
  private value: Float64Array | null = null;
  private speed: Float64Array | null = null;
  private time = 0;
  reset() {
    this.value = null;
    this.speed = null;
  }
  /** `time` en secondes. Renvoie de nouveaux repères filtrés (les repères reçus ne sont pas modifiés). */
  apply(points: readonly Landmark[], time: number): Landmark[] {
    const n = points.length * 3,
      { minCutoff, beta, derivativeCutoff } = CAMERA_TRYON.landmarks;
    const dt = time - this.time;
    if (!this.value || this.value.length !== n || !(dt > 0) || dt > CAMERA_TRYON.resetAfter) {
      this.value = new Float64Array(n);
      this.speed = new Float64Array(n);
      points.forEach((point, i) => {
        this.value![i * 3] = point.x;
        this.value![i * 3 + 1] = point.y;
        this.value![i * 3 + 2] = point.z;
      });
      this.time = time;
      return points.map(point => ({ x: point.x, y: point.y, z: point.z }));
    }
    const value = this.value,
      speed = this.speed!,
      alphaSpeed = smoothing(dt, derivativeCutoff);
    const out: Landmark[] = new Array(points.length);
    for (let i = 0; i < points.length; i++) {
      const raw = points[i]!,
        filtered = [raw.x, raw.y, raw.z];
      for (let k = 0; k < 3; k++) {
        const j = i * 3 + k,
          previous = value[j]!;
        speed[j] = speed[j]! + alphaSpeed * ((filtered[k]! - previous) / dt - speed[j]!);
        const alpha = smoothing(dt, minCutoff + beta * Math.abs(speed[j]!));
        value[j] = previous + alpha * (filtered[k]! - previous);
        filtered[k] = value[j]!;
      }
      out[i] = { x: filtered[0]!, y: filtered[1]!, z: filtered[2]! };
    }
    this.time = time;
    return out;
  }
}

/** Lissage exponentiel de la référence de peau (en logarithme) et du blanc, selon le temps réel écoulé. */
export class LightSmoother {
  private levels: LightLevels | null = null;
  private time = 0;
  reset() {
    this.levels = null;
  }
  apply(measured: LightLevels, time: number): LightLevels {
    const dt = time - this.time;
    this.time = time;
    if (!this.levels || !(dt > 0) || dt > CAMERA_TRYON.resetAfter) {
      this.levels = { reference: measured.reference, white: [...measured.white] };
      return this.levels;
    }
    const k = 1 - Math.exp(-dt / CAMERA_TRYON.lightSeconds),
      previous = this.levels;
    this.levels = {
      reference: Math.exp(
        Math.log(previous.reference) + k * (Math.log(measured.reference) - Math.log(previous.reference)),
      ),
      white: previous.white.map((c, i) => c + k * (measured.white[i]! - c)) as [number, number, number],
    };
    return this.levels;
  }
}

export interface CameraFrameStats {
  pixels: number;
  changed: number;
  light?: PhotoLight;
}

/**
 * Composition du maquillage sur les images successives d'une même caméra. Le calque reste celui reçu à la création ;
 * seuls des tampons de travail sont réutilisés d'une image à l'autre.
 */
export class CameraFrameComposer {
  private readonly filter = new LandmarkFilter();
  private readonly light = new LightSmoother();
  private raster: FaceRaster | null = null;
  private readonly scratch = lightScratch();
  constructor(
    private readonly face: CanonicalFace,
    private readonly overlay: MakeupOverlay,
  ) {}
  reset() {
    this.filter.reset();
    this.light.reset();
  }
  /** Les UV et le gain sont réutilisés à la prochaine projection. */
  project(width: number, height: number, landmarks: readonly Landmark[], time: number, photo: ImageData | null) {
    const points = this.filter.apply(landmarks, time),
      n = width * height;
    if (!this.raster || this.raster.depth.length !== n)
      this.raster = { depth: new Float32Array(n), uvAt: new Float32Array(n * 2) };
    const { uvAt } = rasterizeFace(width, height, points, this.face, this.raster);
    const lit = photo
      ? estimateLight(photo, points, uvAt, measured => this.light.apply(measured, time), this.scratch)
      : null;
    if (!photo) this.light.reset();
    return { uvAt, lit };
  }
  /** Compose en place une image CPU. Un visage absent laisse les pixels et les filtres intacts. */
  process(
    image: ImageData,
    landmarks: readonly Landmark[] | null,
    time: number,
    adaptLight: boolean,
  ): CameraFrameStats {
    if (!landmarks || landmarks.length < 468) return { pixels: 0, changed: 0 };
    const { uvAt, lit } = this.project(image.width, image.height, landmarks, time, adaptLight ? image : null);
    const { pixels, changed } = composeMakeup(image.data, uvAt, this.overlay, lit);
    return { pixels, changed, ...(lit ? { light: lit.light } : {}) };
  }
}

/** Taille de l'image traitée : bord long borné à `CAMERA_TRYON.maxEdge`, proportions de la vidéo conservées. */
export function processingSize(width: number, height: number) {
  const scale = Math.min(1, CAMERA_TRYON.maxEdge / Math.max(1, width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/** Message clair pour un refus ou une absence de caméra (`getUserMedia`). */
export function cameraErrorMessage(error: unknown) {
  const name = error instanceof DOMException || error instanceof Error ? error.name : '';
  if (name === 'NotAllowedError' || name === 'SecurityError' || name === 'PermissionDeniedError')
    return 'Accès à la caméra refusé. Autorisez la caméra pour ce site dans les réglages du navigateur, puis réessayez.';
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError' || name === 'OverconstrainedError')
    return 'Aucune caméra n’a été trouvée sur cet appareil.';
  if (name === 'NotReadableError' || name === 'TrackStartError' || name === 'AbortError')
    return 'La caméra ne répond pas : elle est peut-être utilisée par une autre application.';
  return `Caméra indisponible : ${error instanceof Error ? error.message : String(error)}`;
}

import { buildMask, type CanonicalFace } from '../../../packages/face-canonical/src/model';

/** Taches de rousseur ajoutées à la peau, hors MakeupLook et hors projet. */
export const FRECKLES = { model: 'skin-freckles-v1', resolution: 1024, candidates: 4200, maxSeed: 65535 } as const;
export const FRECKLE_TINTS = [
  { id: 'honey', label: 'Miel', attenuation: [0.72, 0.48, 0.3] },
  { id: 'copper', label: 'Cuivré', attenuation: [0.6, 0.32, 0.2] },
  { id: 'brown', label: 'Brun', attenuation: [0.4, 0.25, 0.18] },
] as const;
export type FreckleTint = (typeof FRECKLE_TINTS)[number]['id'];
export interface FreckleSettings {
  enabled: boolean;
  density: number;
  intensity: number;
  size: number;
  spread: number;
  tint: FreckleTint;
  seed: number;
}
export const DEFAULT_FRECKLES: Readonly<FreckleSettings> = Object.freeze({
  enabled: false,
  density: 0.45,
  intensity: 0.65,
  size: 0.45,
  spread: 0.2,
  tint: 'copper',
  seed: 1701,
});
export const isFreckleTint = (value: unknown): value is FreckleTint => FRECKLE_TINTS.some(tint => tint.id === value);
/** Préférences anciennes, partielles ou corrompues : valeurs finies et bornées uniquement. */
export function freckleSettings(value: unknown = {}): FreckleSettings {
  const source = value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
  const unit = (key: 'density' | 'intensity' | 'size' | 'spread') =>
    typeof source[key] === 'number' && Number.isFinite(source[key])
      ? Math.min(1, Math.max(0, source[key]))
      : DEFAULT_FRECKLES[key];
  return {
    enabled: typeof source.enabled === 'boolean' ? source.enabled : DEFAULT_FRECKLES.enabled,
    density: unit('density'),
    intensity: unit('intensity'),
    size: unit('size'),
    spread: unit('spread'),
    tint: isFreckleTint(source.tint) ? source.tint : DEFAULT_FRECKLES.tint,
    seed:
      typeof source.seed === 'number' && Number.isFinite(source.seed)
        ? Math.max(0, Math.min(FRECKLES.maxSeed, Math.round(source.seed)))
        : DEFAULT_FRECKLES.seed,
  };
}

const gaussian = (u: number, v: number, x: number, y: number, rx: number, ry: number) =>
  Math.exp(-2 * (((u - x) / rx) ** 2 + ((v - y) / ry) ** 2));
/** Joues et arête du nez en priorité ; l'étendue ajoute front et bas des joues. */
export function freckleDistribution(u: number, v: number, spread: number) {
  const cheeks = Math.max(gaussian(u, v, 0.29, 0.535, 0.145, 0.085), gaussian(u, v, 0.71, 0.535, 0.145, 0.085));
  const nose = gaussian(u, v, 0.5, 0.54, 0.105, 0.075) * 0.9;
  const extended = Math.max(
    gaussian(u, v, 0.5, 0.76, 0.3, 0.115) * 0.65,
    gaussian(u, v, 0.26, 0.44, 0.16, 0.14),
    gaussian(u, v, 0.74, 0.44, 0.16, 0.14),
  );
  return Math.min(1, Math.max(cheeks, nose) + spread * extended * 0.7);
}

export const freckleSkinMask = (face: CanonicalFace) => buildMask(face, FRECKLES.resolution, 'p1-regions-v2');
/**
 * Motif déterministe, indépendant de l'horloge et du masque du look. Augmenter la densité
 * ajoute des taches sans déplacer les précédentes. RGBA linéaire, lignes du haut vers le bas.
 */
export function frecklePixels(settings: FreckleSettings, mask: Uint8Array): Uint8Array {
  const n = FRECKLES.resolution;
  if (mask.length !== n * n) throw new Error('Masque de peau incompatible avec les taches de rousseur.');
  const pixels = new Uint8Array(n * n * 4);
  let seed = settings.seed >>> 0;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < FRECKLES.candidates; i++) {
    const u = 0.13 + random() * 0.74,
      v = 0.3 + random() * 0.55;
    const threshold = random(),
      radius = (0.0014 + random() * 0.0018) * (0.55 + settings.size * 1.6);
    const aspect = 0.7 + random() * 0.55,
      angle = random() * Math.PI * 2,
      opacity = 0.5 + random() * 0.5;
    if (threshold >= settings.density * freckleDistribution(u, v, settings.spread)) continue;
    const cx = u * n - 0.5,
      cy = (1 - v) * n - 0.5,
      extent = radius * n * 1.5;
    const cos = Math.cos(angle),
      sin = Math.sin(angle);
    for (let y = Math.max(0, Math.floor(cy - extent)); y <= Math.min(n - 1, Math.ceil(cy + extent)); y++) {
      for (let x = Math.max(0, Math.floor(cx - extent)); x <= Math.min(n - 1, Math.ceil(cx + extent)); x++) {
        const code = mask[y * n + x];
        if (code !== 1 && code !== 2 && code !== 7) continue;
        const dx = (x - cx) / (radius * n),
          dy = (y - cy) / (radius * n);
        const a = (dx * cos + dy * sin) / aspect,
          b = -dx * sin + dy * cos;
        const theta = Math.atan2(b, a),
          edge = 1 + 0.1 * Math.sin(theta * 3 + angle) + 0.06 * Math.cos(theta * 5 - angle);
        const distance = Math.hypot(a, b) / edge;
        const t = Math.max(0, Math.min(1, (1 - distance) / 0.4));
        const value = Math.round(255 * opacity * t * t * (3 - 2 * t));
        const index = (y * n + x) * 4;
        pixels[index] = Math.max(pixels[index]!, value);
      }
    }
  }
  return pixels;
}

import { buildMask, type CanonicalFace } from '../../../packages/face-canonical/src/model';

/** Taches de rousseur ajoutées à la peau, hors MakeupLook et hors projet. */
export const FRECKLES = { model: 'skin-freckles-v1', resolution: 1024, candidates: 4200, maxSeed: 65535 } as const;
export const FRECKLE_TINTS = [
  { id: 'honey', label: 'Miel', attenuation: [.72, .48, .30] },
  { id: 'copper', label: 'Cuivré', attenuation: [.60, .32, .20] },
  { id: 'brown', label: 'Brun', attenuation: [.40, .25, .18] },
] as const;
export type FreckleTint = typeof FRECKLE_TINTS[number]['id'];
export interface FreckleSettings {
  enabled: boolean; density: number; intensity: number; size: number; spread: number; tint: FreckleTint; seed: number;
}
export const DEFAULT_FRECKLES: Readonly<FreckleSettings> = Object.freeze({
  enabled: false, density: .45, intensity: .65, size: .45, spread: .2, tint: 'copper', seed: 1701,
});
export const isFreckleTint = (value: unknown): value is FreckleTint => FRECKLE_TINTS.some(tint => tint.id === value);
/** Préférences anciennes, partielles ou corrompues : valeurs finies et bornées uniquement. */
export function freckleSettings(value: unknown = {}): FreckleSettings {
  const source = value && typeof value === 'object' ? value as Record<string, unknown> : {};
  const unit = (key: 'density' | 'intensity' | 'size' | 'spread') => typeof source[key] === 'number' && Number.isFinite(source[key])
    ? Math.min(1, Math.max(0, source[key])) : DEFAULT_FRECKLES[key];
  return { enabled: typeof source.enabled === 'boolean' ? source.enabled : DEFAULT_FRECKLES.enabled,
    density: unit('density'), intensity: unit('intensity'), size: unit('size'), spread: unit('spread'),
    tint: isFreckleTint(source.tint) ? source.tint : DEFAULT_FRECKLES.tint,
    seed: typeof source.seed === 'number' && Number.isFinite(source.seed) ? Math.max(0, Math.min(FRECKLES.maxSeed, Math.round(source.seed))) : DEFAULT_FRECKLES.seed };
}

const gaussian = (u: number, v: number, x: number, y: number, rx: number, ry: number) => Math.exp(-2 * (((u - x) / rx) ** 2 + ((v - y) / ry) ** 2));
/** Joues et arête du nez en priorité ; l'étendue ajoute front et bas des joues. */
export function freckleDistribution(u: number, v: number, spread: number) {
  const cheeks = Math.max(gaussian(u, v, .29, .535, .145, .085), gaussian(u, v, .71, .535, .145, .085));
  const nose = gaussian(u, v, .5, .54, .105, .075) * .9;
  const extended = Math.max(gaussian(u, v, .5, .76, .30, .115) * .65,
    gaussian(u, v, .26, .44, .16, .14), gaussian(u, v, .74, .44, .16, .14));
  return Math.min(1, Math.max(cheeks, nose) + spread * extended * .7);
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
  const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  for (let i = 0; i < FRECKLES.candidates; i++) {
    const u = .13 + random() * .74, v = .30 + random() * .55;
    const threshold = random(), radius = (.0014 + random() * .0018) * (.55 + settings.size * 1.6);
    const aspect = .7 + random() * .55, angle = random() * Math.PI * 2, opacity = .5 + random() * .5;
    if (threshold >= settings.density * freckleDistribution(u, v, settings.spread)) continue;
    const cx = u * n - .5, cy = (1 - v) * n - .5, extent = radius * n * 1.5;
    const cos = Math.cos(angle), sin = Math.sin(angle);
    for (let y = Math.max(0, Math.floor(cy - extent)); y <= Math.min(n - 1, Math.ceil(cy + extent)); y++) {
      for (let x = Math.max(0, Math.floor(cx - extent)); x <= Math.min(n - 1, Math.ceil(cx + extent)); x++) {
        const code = mask[y * n + x];
        if (code !== 1 && code !== 2 && code !== 7) continue;
        const dx = (x - cx) / (radius * n), dy = (y - cy) / (radius * n);
        const a = (dx * cos + dy * sin) / aspect, b = -dx * sin + dy * cos;
        const theta = Math.atan2(b, a), edge = 1 + .10 * Math.sin(theta * 3 + angle) + .06 * Math.cos(theta * 5 - angle);
        const distance = Math.hypot(a, b) / edge;
        const t = Math.max(0, Math.min(1, (1 - distance) / .4));
        const value = Math.round(255 * opacity * t * t * (3 - 2 * t));
        const index = (y * n + x) * 4;
        pixels[index] = Math.max(pixels[index]!, value);
      }
    }
  }
  return pixels;
}

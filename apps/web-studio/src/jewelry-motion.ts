import { readPreference, writePreference } from './preference-store';

/** Mouvement de présentation, indépendant du maquillage et des horloges des cheveux. */
export const JEWELRY_MOTION_V1 = 'pendant-sway-v1';
export { JEWELRY_PHYSICS as JEWELRY_MOTION } from './jewelry-physics';
const KEY = 'makeup-lab.jewelry-motion.v1';
export function preferredJewelryMotion(): boolean | undefined {
  const value = readPreference(KEY);
  return value === 'on' ? true : value === 'off' ? false : undefined;
}
export function rememberJewelryMotion(enabled: boolean) {
  writePreference(KEY, enabled ? 'on' : 'off');
}
export const jewelryMotionEnabled = (preference: boolean | undefined, reducedMotion: boolean) =>
  preference ?? !reducedMotion;

export class JewelryMotionClock {
  seconds = 0;
  private previous: number | null = null;
  step(nowMs: number, playing: boolean) {
    if (!playing || !Number.isFinite(nowMs)) {
      this.suspend();
      return this.seconds;
    }
    const delta = this.previous === null ? 0 : nowMs - this.previous;
    this.previous = nowMs;
    // Aucun rattrapage après un onglet caché, une compilation ou une longue frame.
    if (delta > 0 && delta < 250) this.seconds += Math.min(delta, 50) / 1000;
    return this.seconds;
  }
  suspend() {
    this.previous = null;
  }
}

/** `pendant-sway-v1`, modèle de comparaison isolé dans `legacy/` (lot 5.4, suite) ; l'import par ce module reste valable. */
export { PendantSway } from './legacy/pendant-sway-v1';

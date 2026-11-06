import { Euler, MathUtils, Quaternion } from 'three/webgpu';
import type { JewelrySlot } from './jewelry';

/** Mouvement de présentation, indépendant du maquillage et des horloges des cheveux. */
export const JEWELRY_MOTION_V1 = 'pendant-sway-v1';
export { JEWELRY_PHYSICS as JEWELRY_MOTION } from './jewelry-physics';
const KEY = 'makeup-lab.jewelry-motion.v1';
export function preferredJewelryMotion(): boolean | undefined {
  try { const value = localStorage.getItem(KEY); return value === 'on' ? true : value === 'off' ? false : undefined; }
  catch { return undefined; }
}
export function rememberJewelryMotion(enabled: boolean) {
  try { localStorage.setItem(KEY, enabled ? 'on' : 'off'); } catch { /* Choix conservé pour cette session. */ }
}
export const jewelryMotionEnabled = (preference: boolean | undefined, reducedMotion: boolean) => preference ?? !reducedMotion;

export class JewelryMotionClock {
  seconds = 0;
  private previous: number | null = null;
  step(nowMs: number, playing: boolean) {
    if (!playing || !Number.isFinite(nowMs)) { this.suspend(); return this.seconds; }
    const delta = this.previous === null ? 0 : nowMs - this.previous;
    this.previous = nowMs;
    // Aucun rattrapage après un onglet caché, une compilation ou une longue frame.
    if (delta > 0 && delta < 250) this.seconds += Math.min(delta, 50) / 1000;
    return this.seconds;
  }
  suspend() { this.previous = null; }
}

/** Oscillation libre < 2,6°, ensuite contrainte par pendant-contact-v1. */
export class PendantSway {
  private age = 0;
  private phase = 0;
  private readonly offset: number;
  private readonly euler = new Euler();
  constructor(slot: JewelrySlot, private readonly bar: boolean) {
    this.offset = (slot.startsWith('left') ? .35 : 2.1) + Number(slot.at(-1)) * .73;
  }
  advance(delta: number, size: number, target: Quaternion) {
    if (!(delta > 0) || !Number.isFinite(delta)) return;
    this.age += delta;
    // Intégrer la phase conserve la pose quand l'utilisateur règle la taille.
    this.phase += delta / Math.sqrt(MathUtils.clamp(size, .6, 1.5));
    const t = this.phase * (this.bar ? 1.08 : 1), p = this.offset;
    const gain = MathUtils.smootherstep(this.age, 0, 1.5);
    const side = (.031 * Math.sin(t * 2.7 + p) + .011 * Math.sin(t * 1.43 + p * 1.7)) * gain;
    const depth = (.011 * Math.sin(t * 2.39 + p * 1.3) + .004 * Math.sin(t * 1.11 - p)) * gain;
    target.setFromEuler(this.euler.set(depth, 0, side));
  }
}

import { Euler, MathUtils, Quaternion } from 'three/webgpu';
import type { JewelrySlot } from '../jewelry';

/**
 * Modèle de comparaison `pendant-sway-v1`, remplacé dans le studio par `jewelry-pendulum-v2` et suivants.
 * Isolé ici sans changement de valeur ; `jewelry-motion.ts` le réexporte.
 */
/** Oscillation libre < 2,6°, ensuite contrainte par pendant-contact-v1. */
export class PendantSway {
  private age = 0;
  private phase = 0;
  private readonly offset: number;
  private readonly euler = new Euler();
  constructor(
    slot: JewelrySlot,
    private readonly bar: boolean,
  ) {
    this.offset = (slot.startsWith('left') ? 0.35 : 2.1) + Number(slot.at(-1)) * 0.73;
  }
  advance(delta: number, size: number, target: Quaternion) {
    if (!(delta > 0) || !Number.isFinite(delta)) return;
    this.age += delta;
    // Intégrer la phase conserve la pose quand l'utilisateur règle la taille.
    this.phase += delta / Math.sqrt(MathUtils.clamp(size, 0.6, 1.5));
    const t = this.phase * (this.bar ? 1.08 : 1),
      p = this.offset;
    const gain = MathUtils.smootherstep(this.age, 0, 1.5);
    const side = (0.031 * Math.sin(t * 2.7 + p) + 0.011 * Math.sin(t * 1.43 + p * 1.7)) * gain;
    const depth = (0.011 * Math.sin(t * 2.39 + p * 1.3) + 0.004 * Math.sin(t * 1.11 - p)) * gain;
    target.setFromEuler(this.euler.set(depth, 0, side));
  }
}

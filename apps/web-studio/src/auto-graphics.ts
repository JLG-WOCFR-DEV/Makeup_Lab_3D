import type { GraphicsProfile } from './graphics-quality';

/** auto-graphics-v1 : uniquement le rendu, jamais les atlas ou les pas de physique.
 * Du plus économique au rendu historique. Le dernier cran conserve toute la qualité.
 * auto-graphics-v2 (9 décembre 2026, à la demande de l'utilisateur) : le cran le plus bas garde 25 % des fibres de
 * cheveux, comme le cran suivant, au lieu de n'en garder aucune ; seul le ratio de pixels les distingue désormais. */
export const AUTO_PROFILES: readonly GraphicsProfile[] = [
  { pixelRatio: 0.75, fibres: 0.25, ambientOcclusion: false, skinShading: true },
  { pixelRatio: 1, fibres: 0.25, ambientOcclusion: false, skinShading: true },
  { pixelRatio: 1, fibres: 0.5, ambientOcclusion: true, skinShading: true },
  { pixelRatio: 1.25, fibres: 0.75, ambientOcclusion: true, skinShading: true },
  { pixelRatio: 1.5, fibres: 1, ambientOcclusion: true, skinShading: true },
];
export class AutoGraphics {
  level = AUTO_PROFILES.length - 1;
  private next = 0;
  private samples: { time: number; cost: number }[] = [];
  private stableSince = 0;
  private cooldown = 0;
  get profile() {
    return AUTO_PROFILES[this.level]!;
  }
  reset(time = 0) {
    this.samples = [];
    this.stableSince = time;
    this.cooldown = time + 2000;
    this.next = 0;
  }
  /** Garde la cadence sur écrans 60/90/120 Hz, sans rafales après un retard. */
  due(time: number) {
    if (this.next && time < this.next - 0.8) return false;
    if (!this.next || time - this.next > 1000 / 30) this.next = time;
    this.next += 1000 / 30;
    return true;
  }
  /** Coût CPU + achèvement GPU asynchrone, pas l'intervalle volontaire de 33 ms. */
  sample(time: number, cost: number, locked: boolean) {
    if (!Number.isFinite(cost) || cost < 0) return false;
    this.samples.push({ time, cost });
    while (this.samples[0] && time - this.samples[0].time > 1600) this.samples.shift();
    // Observer la charge du geste, mais attendre son relâchement pour changer
    // de qualité. Sinon une longue peinture lente ne ferait jamais réagir Auto.
    if (locked) {
      this.stableSince = time;
      return false;
    }
    if (time < this.cooldown || this.samples.length < 8 || time - this.samples[0]!.time < 1200) return false;
    const sorted = this.samples.map(s => s.cost).sort((a, b) => a - b);
    const p80 = sorted[Math.floor(sorted.length * 0.8)]!;
    if (p80 > 29 && this.level > 0) {
      this.level--;
      this.reset(time);
      return true;
    }
    if (p80 >= 20) this.stableSince = time;
    if (p80 < 20 && time - this.stableSince >= 10000 && this.level < AUTO_PROFILES.length - 1) {
      this.level++;
      this.reset(time);
      return true;
    }
    return false;
  }
}

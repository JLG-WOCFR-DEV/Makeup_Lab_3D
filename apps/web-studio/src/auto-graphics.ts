import { isConstrainedDevice, type GraphicsProfile } from './graphics-quality';

/** auto-graphics-v1 : uniquement le rendu, jamais les atlas ou les pas de physique.
 * Du plus économique au rendu historique. Le dernier cran conserve toute la qualité.
 * auto-graphics-v2 (9 décembre 2026, à la demande de l'utilisateur) : le cran le plus bas garde 25 % des fibres de
 * cheveux, comme le cran suivant, au lieu de n'en garder aucune ; seul le ratio de pixels les distingue désormais. */
export const AUTO_PROFILES: readonly GraphicsProfile[] = [
  { pixelRatio: 0.75, fibres: 0.25, ambientOcclusion: false, skinShading: true, shadowMapSize: 512, antialias: false },
  { pixelRatio: 1, fibres: 0.25, ambientOcclusion: false, skinShading: true, shadowMapSize: 512, antialias: false },
  { pixelRatio: 1, fibres: 0.5, ambientOcclusion: true, skinShading: true, shadowMapSize: 1024, antialias: true },
  { pixelRatio: 1.25, fibres: 0.75, ambientOcclusion: true, skinShading: true, shadowMapSize: 1024, antialias: true },
  { pixelRatio: 1.5, fibres: 1, ambientOcclusion: true, skinShading: true, shadowMapSize: 2048, antialias: true },
];
export const CONSTRAINED_AUTO_LEVEL = 2;
export function initialAutoLevel(constrained = isConstrainedDevice()): number {
  return constrained ? CONSTRAINED_AUTO_LEVEL : AUTO_PROFILES.length - 1;
}
export class AutoGraphics {
  level: number;
  private next = 0;
  private samples: { time: number; cost: number }[] = [];
  private stableSince = 0;
  private cooldown = 0;
  private promoteWindowMs = 10_000;
  private lastPromoteAt = -Infinity;
  private lastPromotedLevel = -1;
  private idleSince: number | null = null;
  constructor(initialLevel = AUTO_PROFILES.length - 1) {
    this.level = Math.max(0, Math.min(AUTO_PROFILES.length - 1, Math.round(initialLevel)));
  }
  get profile() {
    return AUTO_PROFILES[this.level]!;
  }
  get promoteDelayMs() {
    return this.promoteWindowMs;
  }
  reset(time = 0) {
    this.promoteWindowMs = 10_000;
    this.lastPromoteAt = -Infinity;
    this.lastPromotedLevel = -1;
    this.resetWindow(time);
  }
  resume(time = 0) {
    this.resetWindow(time);
  }
  private resetWindow(time = 0, cooldownMs = 2000) {
    this.samples = [];
    this.stableSince = time;
    this.cooldown = time + cooldownMs;
    this.next = 0;
    this.idleSince = null;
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
    this.idleSince = null;
    this.samples.push({ time, cost });
    while (this.samples[0] && time - this.samples[0].time > 1600) this.samples.shift();
    // Observer la charge du geste, mais attendre son relâchement pour changer
    // de qualité. Sinon une longue peinture lente ne ferait jamais réagir Auto.
    if (locked) {
      this.stableSince = time;
      return false;
    }
    if (time < this.cooldown || this.samples.length < 4) return false;
    const span = time - this.samples[0]!.time;
    const sorted = this.samples.map(s => s.cost).sort((a, b) => a - b);
    const p80 = sorted[Math.floor(sorted.length * 0.8)]!;
    const severe = p80 > 50 && span >= 450;
    const normal = this.samples.length >= 8 && span >= 1200;
    if ((severe || (normal && p80 > 29)) && this.level > 0) {
      if (this.level === this.lastPromotedLevel && time - this.lastPromoteAt <= 15_000) {
        this.promoteWindowMs = Math.min(60_000, this.promoteWindowMs * 2);
      }
      this.level--;
      this.resetWindow(time, severe ? 600 : 2000);
      return true;
    }
    if (!normal) return false;
    if (p80 >= 20) this.stableSince = time;
    if (p80 < 20 && time - this.stableSince >= this.promoteWindowMs && this.level < AUTO_PROFILES.length - 1) {
      if (time - this.lastPromoteAt >= this.promoteWindowMs * 2) {
        this.promoteWindowMs = Math.max(10_000, Math.floor(this.promoteWindowMs / 2));
      }
      this.level++;
      this.lastPromoteAt = time;
      this.lastPromotedLevel = this.level;
      this.resetWindow(time);
      return true;
    }
    return false;
  }
  /** Restaure progressivement les détails au repos (renderIdle), sans boucle ni oscillation. */
  sampleRest(time: number, locked: boolean) {
    if (locked || this.level >= AUTO_PROFILES.length - 1) {
      this.idleSince = null;
      return false;
    }
    if (this.idleSince === null) {
      this.idleSince = time;
      return false;
    }
    if (time < this.cooldown || time - this.idleSince < this.promoteWindowMs) return false;
    this.level++;
    this.lastPromoteAt = time;
    this.lastPromotedLevel = this.level;
    this.resetWindow(time);
    return true;
  }
}

import type { CosmeticProduct } from '../../../packages/domain/src';
import type { StudioAudioEvent, StudioAudioTexture, Tool } from './studio-types';

export { STUDIO_AUDIO_KEY, preferredStudioAudio, rememberStudioAudio } from './studio-audio-preference';

export function resolveAudioTexture(tool?: Tool, product?: CosmeticProduct): StudioAudioTexture {
  if (tool === 'cotton') return 'cotton';
  if (!product) return 'powder';
  if (product.family === 'powder') return 'powder';
  if (product.family === 'gloss') return 'gloss';
  if (
    product.browCosmetic?.kind === 'pencil' ||
    (product.parameters.viscosity >= 0.8 && product.parameters.adhesion >= 0.88)
  )
    return 'pencil';
  return 'cream';
}

export type StudioClickKind = 'tool' | 'case' | 'cotton';

type AudioCtor = new () => AudioContext;

const TEXTURE_VOICES: Record<StudioAudioTexture, [BiquadFilterType, number, number, number, number]> = {
  powder: ['bandpass', 1100, 900, 0.9, 0.075],
  cream: ['lowpass', 480, 380, 0.65, 0.055],
  gloss: ['lowpass', 620, 440, 0.8, 0.048],
  pencil: ['bandpass', 2500, 1300, 2.4, 0.065],
  cotton: ['bandpass', 1950, 650, 1.15, 0.07],
};

function resolveAudioContext(): AudioCtor | null {
  if (typeof globalThis === 'undefined') return null;
  const host = globalThis as { AudioContext?: AudioCtor; webkitAudioContext?: AudioCtor };
  return host.AudioContext ?? host.webkitAudioContext ?? null;
}

/** Génère 2 s de bruit rose pur (filtre de Paul Kellet, 0 octet réseau). */
function createPinkNoiseBuffer(ctx: AudioContext): AudioBuffer {
  const length = Math.max(1, Math.floor(ctx.sampleRate * 2));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  let b0 = 0,
    b1 = 0,
    b2 = 0,
    b3 = 0,
    b4 = 0,
    b5 = 0,
    b6 = 0;
  let state = 0x5eed1234;
  for (let i = 0; i < length; i++) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    const white = (state / 0xffffffff) * 2 - 1;
    b0 = 0.99886 * b0 + white * 0.0555179;
    b1 = 0.99332 * b1 + white * 0.0750759;
    b2 = 0.969 * b2 + white * 0.153852;
    b3 = 0.8665 * b3 + white * 0.3104856;
    b4 = 0.55 * b4 + white * 0.5329522;
    b5 = -0.7616 * b5 - white * 0.016898;
    data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.05;
    b6 = white * 0.115926;
  }
  return buffer;
}

/**
 * Micro-design sonore ASMR synthétique (lot 31) : Web Audio API pure, 0 Ko d'asset réseau,
 * création paresseuse de l'AudioContext au premier geste utilisateur, isolation totale sans AudioContext (Node/SSR).
 */
export class StudioAudio {
  private enabled = false;
  private ctx: AudioContext | null = null;
  private source: AudioBufferSourceNode | null = null;
  private filter: BiquadFilterNode | null = null;
  private gain: GainNode | null = null;
  private idleTimer: ReturnType<typeof setTimeout> | null = null;
  private onVisibility: (() => void) | null = null;

  constructor(private readonly audioCtor: AudioCtor | null = resolveAudioContext()) {
    if (typeof document !== 'undefined') {
      this.onVisibility = () => {
        if (document.hidden) this.suspend();
      };
      document.addEventListener('visibilitychange', this.onVisibility);
    }
  }

  isAvailable(): boolean {
    return this.audioCtor !== null;
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  hasContext(): boolean {
    return this.ctx !== null;
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) this.suspend();
  }

  private suspend(): void {
    this.silence();
    if (this.ctx && this.ctx.state === 'running' && typeof this.ctx.suspend === 'function') {
      void this.ctx.suspend().catch(() => {});
    }
  }

  /** Démarre paresseusement le graphe Web Audio sur un geste utilisateur explicite. */
  unlock(): boolean {
    if (!this.enabled || !this.audioCtor) return false;
    if (!this.ctx) {
      try {
        const ctx = new this.audioCtor();
        const source = ctx.createBufferSource();
        source.buffer = createPinkNoiseBuffer(ctx);
        source.loop = true;
        const filter = ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.value = 1200;
        filter.Q.value = 1;
        const gain = ctx.createGain();
        gain.gain.value = 0;
        source.connect(filter);
        filter.connect(gain);
        gain.connect(ctx.destination);
        source.start();
        this.ctx = ctx;
        this.source = source;
        this.filter = filter;
        this.gain = gain;
      } catch {
        return false;
      }
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return true;
  }

  handleEvent(event: StudioAudioEvent): void {
    if (!this.enabled) return;
    if (event.type === 'end') {
      this.silence();
      return;
    }
    if (!this.unlock() || !this.ctx || !this.filter || !this.gain) return;
    const texture = event.texture ?? resolveAudioTexture(event.tool, event.product);
    const [type, baseHz, speedHz, q, baseGain] = TEXTURE_VOICES[texture];
    const now = this.ctx.currentTime;
    const speed = Math.min(1, Math.max(0.05, event.speed));
    const pressure = Math.min(1, Math.max(0.08, event.pressure));
    const saturation = Math.min(1, Math.max(0, event.saturation));
    const hz = Math.max(180, baseHz + speedHz * speed - (texture === 'cotton' ? 520 * saturation : 0));
    const targetGain = baseGain * (0.25 + 0.75 * speed) * (0.3 + 0.7 * pressure);
    if (this.filter.type !== type) this.filter.type = type;
    this.filter.frequency.setTargetAtTime(hz, now, 0.025);
    this.filter.Q.setTargetAtTime(q, now, 0.025);
    this.gain.gain.setTargetAtTime(targetGain, now, 0.02);
    this.scheduleSilence();
  }

  /** Clic doux synthétique (changement d'outil, ouverture boîtier/palette, nouveau coton). */
  playClick(kind: StudioClickKind = 'tool'): void {
    if (!this.enabled || !this.unlock() || !this.ctx) return;
    try {
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const env = this.ctx.createGain();
      osc.type = kind === 'cotton' ? 'sine' : 'triangle';
      const startHz = kind === 'case' ? 520 : kind === 'cotton' ? 380 : 680;
      const endHz = kind === 'case' ? 240 : kind === 'cotton' ? 210 : 320;
      const duration = kind === 'case' ? 0.028 : 0.018;
      osc.frequency.setValueAtTime(startHz, now);
      osc.frequency.exponentialRampToValueAtTime(endHz, now + duration);
      env.gain.setValueAtTime(0.0001, now);
      env.gain.linearRampToValueAtTime(kind === 'cotton' ? 0.028 : 0.036, now + 0.003);
      env.gain.exponentialRampToValueAtTime(0.0001, now + duration);
      osc.connect(env);
      env.connect(this.ctx.destination);
      osc.onended = () => {
        osc.disconnect();
        env.disconnect();
      };
      osc.start(now);
      osc.stop(now + duration + 0.004);
    } catch {
      /* AudioContext fermé ou bloqué */
    }
  }

  silence(): void {
    if (this.idleTimer !== null) {
      clearTimeout(this.idleTimer);
      this.idleTimer = null;
    }
    if (this.ctx && this.gain) {
      this.gain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.03);
    }
  }

  private scheduleSilence(): void {
    if (this.idleTimer !== null) clearTimeout(this.idleTimer);
    this.idleTimer = setTimeout(() => {
      this.idleTimer = null;
      if (this.ctx && this.gain) this.gain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.035);
    }, 110);
  }

  dispose(): void {
    if (this.onVisibility && typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.onVisibility);
      this.onVisibility = null;
    }
    this.silence();
    try {
      this.source?.stop();
    } catch {
      /* source déjà arrêtée */
    }
    this.source?.disconnect();
    this.filter?.disconnect();
    this.gain?.disconnect();
    const ctx = this.ctx;
    this.source = null;
    this.filter = null;
    this.gain = null;
    this.ctx = null;
    if (ctx && typeof ctx.close === 'function') {
      void ctx.close().catch(() => {});
    }
  }
}

export const createStudioAudio = () => new StudioAudio();

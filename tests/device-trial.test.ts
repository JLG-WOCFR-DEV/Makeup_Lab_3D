import { describe, expect, it } from 'vitest';
import {
  DEVICE_TRIAL,
  TRIAL_SWAY,
  createDeviceTrial,
  swayAngle,
  trialDrift,
  trialSummary,
  trialVerdict,
} from '../apps/web-studio/src/device-trial';

const now = { resolution: '780 × 1688', detail: 3 },
  device = { model: '', heat: '', backend: 'WebGPU', painting: 'WebGPU compute', readyMs: 6_420 };
/** Joue `minutes` d'images espacées de `gapAt(minute)` ms, à partir de `from`. */
const play = (
  trial: ReturnType<typeof createDeviceTrial>,
  minutes: number,
  gapAt: (minute: number) => number,
  busy = true,
  from = 1_000,
) => {
  let time = from,
    ended = trial.frame(time, busy, now);
  const until = from + minutes * 60_000 + 0.5;
  while (!ended && time < until) {
    time += gapAt(Math.floor((time - from) / 60_000));
    ended = trial.frame(time, busy, now);
  }
  return { time, ended };
};

describe('essai de dix minutes (device-trial-v1)', () => {
  it('s’arrête à dix minutes et range une ligne par minute', () => {
    const trial = createDeviceTrial(),
      { ended } = play(trial, 11, () => 20);
    expect(ended).toBe(true);
    const report = trial.report(7);
    expect(report).toMatchObject({ completed: true, seconds: 600, strokes: 7, interruptions: 0, error: null });
    expect(report.minutes.map(row => row.minute)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(report.minutes.every(row => row.fps === 50 && row.p95Ms === 20)).toBe(true);
    expect(report.minutes.reduce((sum, row) => sum + row.frames, 0)).toBe(30_000);
    expect(trialVerdict(report).tone).toBe('held');
    expect(trialDrift(report)).toBe(0);
    for (const mark of DEVICE_TRIAL.marks) expect(report.minutes[mark - 1]).toBeDefined();
  });
  it('voit un appareil qui ralentit en chauffant', () => {
    const trial = createDeviceTrial();
    play(trial, 11, minute => (minute < 6 ? 20 : 40));
    const report = trial.report(0);
    expect(trialVerdict(report)).toEqual({
      tone: 'missed',
      text: 'Moins de 30 images par seconde dès la minute 7.',
    });
    expect(trialDrift(report)).toBe(-50);
  });
  it('ne compte ni l’arrière-plan ni les images au repos', () => {
    const trial = createDeviceTrial(1),
      first = play(trial, 0.5, () => 20);
    trial.pause();
    // Dix minutes en arrière-plan, puis au repos : rien de cela n'est une image lente.
    const second = play(trial, 0.4, () => 100, false, first.time + 600_000);
    expect(trial.seconds).toBeCloseTo(54, 0);
    play(trial, 0.2, () => 20, true, second.time);
    const report = trial.report(0);
    expect(report).toMatchObject({ completed: true, seconds: 60, interruptions: 1 });
    expect(report.minutes[0]!.fps).toBe(50);
    expect(report.minutes[0]!.worstMs).toBe(20);
  });
  it('garde une image longue : c’est un vrai arrêt pour la main', () => {
    const trial = createDeviceTrial(1);
    let time = 0;
    for (let i = 0; i < 200; i++) trial.frame((time += i === 100 ? 900 : 20), true, now);
    expect(trial.report(0).minutes[0]!.worstMs).toBe(900);
  });
  it('ne conclut pas sans mesure suffisante, ni sur un essai arrêté', () => {
    const still = createDeviceTrial(1);
    play(still, 2, () => 20, false);
    expect(still.report(0).minutes[0]!.fps).toBeNull();
    expect(trialVerdict(still.report(0)).tone).toBe('unknown');
    const stopped = createDeviceTrial();
    play(stopped, 2.5, () => 20);
    const report = stopped.report(0);
    expect(report.minutes).toHaveLength(3);
    expect(report.completed).toBe(false);
    expect(trialVerdict(report).tone).toBe('unknown');
    expect(trialVerdict(stopped.report(0, 'Carte graphique perdue')).tone).toBe('missed');
  });
  it('résume les appuis et l’appareil sans rien d’identifiant', () => {
    const trial = createDeviceTrial(1);
    for (const ms of [18, 22, 90]) trial.touch(ms);
    for (const ms of [12, 14, 80]) trial.gpu(ms);
    play(trial, 2, () => 25);
    const report = trial.report(3);
    expect(report.minutes[0]).toMatchObject({
      touches: 3,
      touchP95Ms: 90,
      gpuMs: 14,
      resolution: '780 × 1688',
      detail: 3,
    });
    const text = trialSummary(report, { ...device, model: ' iPhone 15 ', heat: 'tiède' });
    expect(text).toContain('Appareil : iPhone 15\n');
    expect(text).toContain('Pinceau prêt en : 6,4 s');
    expect(text).toContain('Chauffe ressentie : tiède');
    expect(text).toContain('1 | 40 | 25 ms | 25 ms | 90 ms (3) | 14 ms | 780 × 1688 | 3');
    expect(text).not.toMatch(/Mozilla|AppleWebKit|https?:/);
    expect(trialSummary(report, device)).toContain('Appareil : non précisé');
  });
  it('balance le visage doucement, sans saut ni dérive', () => {
    expect(swayAngle(0)).toBe(0);
    expect(swayAngle(TRIAL_SWAY.seconds)).toBeCloseTo(0, 12);
    let most = 0;
    for (let t = 0; t < TRIAL_SWAY.seconds; t += 1 / 60)
      most = Math.max(most, Math.abs(swayAngle(t + 1 / 60) - swayAngle(t)));
    // Moins d'un tiers de degré par image.
    expect((most * 180) / Math.PI).toBeLessThan(1 / 3);
  });
});

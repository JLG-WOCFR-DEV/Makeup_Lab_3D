/**
 * Essai de dix minutes sur un appareil (device-trial-v1, OP-11) : cadence minute par minute, réponse au doigt et bilan lisible.
 * Aucun accès au rendu ici : la carte (`DeviceTrial.tsx`) apporte les images, les appuis et les relevés.
 * Seul le temps passé au premier plan compte ; un passage en arrière-plan suspend l'essai.
 */
export const DEVICE_TRIAL = {
  id: 'device-trial-v1',
  minutes: 10,
  /** Cible d'OP-11, en images par seconde. */
  targetFps: 30,
  /** Minutes mises en avant : au début, à mi-parcours, à la fin. */
  marks: [1, 5, 10],
  /** Au-delà, ce n'est plus une image en retard mais une pause : page masquée, étude qui se prépare. */
  pauseMs: 2_000,
  /** Il faut assez d'images pour parler d'une cadence. */
  fewest: 60,
} as const;

/** Balancement du visage quand personne n'y touche : la carte graphique travaille sans arrêt, comme pendant une séance. */
export const TRIAL_SWAY = { degrees: 32, seconds: 12, restMs: 3_000 } as const;
/** Angle du balancement, en radians, après `seconds` de mouvement. Part de zéro. */
export const swayAngle = (seconds: number) =>
  ((TRIAL_SWAY.degrees * Math.PI) / 180) * Math.sin((seconds / TRIAL_SWAY.seconds) * 2 * Math.PI);

export interface TrialMinute {
  /** 1 pour la première minute. */
  minute: number;
  frames: number;
  /** Cadence médiane ; `null` s'il y a eu trop peu d'images. */
  fps: number | null;
  p95Ms: number | null;
  worstMs: number;
  touches: number;
  /** Du contact à la deuxième image qui suit, au 95e centile. */
  touchP95Ms: number | null;
  /** Retard médian de la carte graphique : du moment demandé à la fin du travail déjà envoyé. */
  gpuMs: number | null;
  /** Définition et niveau de détail en fin de minute : la qualité Auto peut baisser. */
  resolution: string;
  detail: number | null;
}
export interface TrialReading {
  resolution: string;
  detail: number | null;
}
export interface TrialReport {
  format: typeof DEVICE_TRIAL.id;
  completed: boolean;
  /** Secondes passées au premier plan. */
  seconds: number;
  interruptions: number;
  strokes: number;
  minutes: TrialMinute[];
  error: string | null;
}

const centile = (values: number[], part: number) => {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * part))]!;
};
const tenth = (value: number | null) => (value === null ? null : Math.round(value * 10) / 10);

export function createDeviceTrial(minutes: number = DEVICE_TRIAL.minutes) {
  const total = minutes * 60_000,
    done: TrialMinute[] = [];
  let shown = 0,
    previous = 0,
    interruptions = 0,
    frames: number[] = [],
    touches: number[] = [],
    waits: number[] = [],
    reading: TrialReading = { resolution: '', detail: null };
  const close = () => {
    const middle = frames.length >= DEVICE_TRIAL.fewest ? centile(frames, 0.5) : null;
    done.push({
      minute: done.length + 1,
      frames: frames.length,
      fps: middle ? tenth(1000 / middle) : null,
      p95Ms: middle ? tenth(centile(frames, 0.95)) : null,
      worstMs: Math.round(frames.reduce((most, ms) => Math.max(most, ms), 0)),
      touches: touches.length,
      touchP95Ms: tenth(centile(touches, 0.95)),
      gpuMs: tenth(centile(waits, 0.5)),
      ...reading,
    });
    frames = [];
    touches = [];
    waits = [];
  };
  return {
    /**
     * Une image vient de passer. `busy` : le studio affiche en continu ; au repos, l'écart entre deux images ne mesure rien.
     * Rend vrai quand l'essai est fini.
     */
    frame(time: number, busy: boolean, now: TrialReading) {
      if (shown >= total) return true;
      const gap = previous ? time - previous : 0;
      previous = time;
      if (gap <= 0 || gap > DEVICE_TRIAL.pauseMs) return false;
      reading = now;
      if (busy) frames.push(gap);
      shown += gap;
      if (shown >= (done.length + 1) * 60_000 || shown >= total) close();
      return shown >= total;
    },
    /** Page masquée : le temps s'arrête et la prochaine image repart de zéro. */
    pause() {
      previous = 0;
      interruptions++;
    },
    touch(ms: number) {
      if (shown < total) touches.push(ms);
    },
    gpu(ms: number) {
      if (shown < total) waits.push(ms);
    },
    get seconds() {
      return Math.min(total, shown) / 1000;
    },
    /** La minute commencée compte aussi si elle a assez d'images. */
    report(strokes: number, error: string | null = null): TrialReport {
      if (shown < total && frames.length >= DEVICE_TRIAL.fewest) close();
      return {
        format: DEVICE_TRIAL.id,
        completed: shown >= total && !error,
        seconds: Math.round(Math.min(total, shown) / 1000),
        interruptions,
        strokes,
        minutes: [...done],
        error,
      };
    },
  };
}
export type DeviceTrialRun = ReturnType<typeof createDeviceTrial>;

export interface TrialVerdict {
  tone: 'held' | 'missed' | 'unknown';
  text: string;
}
/** 30 images par seconde tenues chaque minute, ou non. Une minute sans mesure suffisante empêche de conclure. */
export function trialVerdict({ minutes, completed, error }: TrialReport): TrialVerdict {
  if (error) return { tone: 'missed', text: 'Le studio s’est arrêté pendant l’essai.' };
  const measured = minutes.filter(row => row.fps !== null),
    slow = measured.filter(row => row.fps! < DEVICE_TRIAL.targetFps);
  if (slow.length)
    return {
      tone: 'missed',
      text: `Moins de ${DEVICE_TRIAL.targetFps} images par seconde dès la minute ${slow[0]!.minute}.`,
    };
  if (!completed || !measured.length || measured.length < minutes.length)
    return { tone: 'unknown', text: 'Essai incomplet : pas de conclusion.' };
  return { tone: 'held', text: `Au moins ${DEVICE_TRIAL.targetFps} images par seconde pendant tout l’essai.` };
}

/** Écart de cadence entre la première et la dernière minute mesurées, en pour cent : une chauffe ralentit l'appareil. */
export function trialDrift({ minutes }: TrialReport) {
  const measured = minutes.filter(row => row.fps !== null);
  if (measured.length < 2) return null;
  return Math.round((measured.at(-1)!.fps! / measured[0]!.fps! - 1) * 100);
}

export interface TrialDevice {
  model: string;
  heat: string;
  backend: string;
  painting: string;
  /** Du lancement au pinceau prêt, en millisecondes. */
  readyMs: number | null;
}
const number = (value: number | null, unit = '') =>
  value === null ? 'non mesuré' : `${value.toLocaleString('fr-FR')}${unit}`;
/** Résumé à coller dans un message : ni look, ni portrait, ni identité du navigateur. */
export function trialSummary(report: TrialReport, device: TrialDevice) {
  const drift = trialDrift(report),
    lines = [
      `Essai Makeup Lab (${report.format})`,
      `Appareil : ${device.model.trim() || 'non précisé'}`,
      `Rendu : ${device.backend} · ${device.painting}`,
      `Pinceau prêt en : ${device.readyMs === null ? 'non mesuré' : number(Math.round(device.readyMs / 100) / 10, ' s')}`,
      `Durée : ${Math.floor(report.seconds / 60)} min ${String(report.seconds % 60).padStart(2, '0')} s, ${report.interruptions} interruption(s), ${report.strokes} trait(s)`,
      `Bilan : ${trialVerdict(report).text}`,
      `Du début à la fin : ${drift === null ? 'non mesuré' : `${drift > 0 ? '+' : ''}${drift} %`}`,
      `Chauffe ressentie : ${device.heat || 'non précisée'}`,
    ];
  if (report.error) lines.push(`Erreur : ${report.error}`);
  lines.push('Minute | images/s | 95 % sous | pire | doigt | carte | définition | détail');
  for (const row of report.minutes)
    lines.push(
      [
        row.minute,
        number(row.fps),
        number(row.p95Ms, ' ms'),
        number(row.worstMs, ' ms'),
        row.touches ? `${number(row.touchP95Ms, ' ms')} (${row.touches})` : '–',
        number(row.gpuMs, ' ms'),
        row.resolution,
        row.detail ?? '–',
      ].join(' | '),
    );
  return lines.join('\n');
}

import { ArrowDownToLine, Check, Copy, Square, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { IconButton } from './controls';
import {
  DEVICE_TRIAL,
  TRIAL_SWAY,
  createDeviceTrial,
  swayAngle,
  trialDrift,
  trialSummary,
  trialVerdict,
  type DeviceTrialRun,
  type TrialReport,
} from './device-trial';
import type { Studio } from './studio';
import type { StudioReadings } from './studio-readings';
import './device-trial.css';

const HEAT = ['froid', 'tiède', 'chaud', 'trop chaud pour le tenir'],
  clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`,
  shown = (value: number | null, unit = '') => (value === null ? '–' : `${value.toLocaleString('fr-FR')}${unit}`);

/** Essai de dix minutes sur cet appareil (device-trial-v1) : une petite carte pendant l'essai, puis le bilan à copier. */
export default function DeviceTrial({
  studio,
  readings,
  onClose,
  onDownload,
}: {
  studio: Studio;
  readings: StudioReadings;
  onClose: () => void;
  onDownload: (name: string, content: string, type: string) => void;
}) {
  const [seconds, setSeconds] = useState(0),
    [awake, setAwake] = useState(true),
    [report, setReport] = useState<TrialReport | null>(null),
    [model, setModel] = useState(''),
    [heat, setHeat] = useState(''),
    [copied, setCopied] = useState<'no' | 'yes' | 'refused'>('no'),
    stop = useRef<() => void>(() => {}),
    title = useRef<HTMLHeadingElement>(null),
    text = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const trial: DeviceTrialRun = createDeviceTrial(),
      off = new AbortController(),
      { signal } = off,
      firstStrokes = readings.read().strokes,
      held = new Set<number>();
    let request = 0,
      swayed = 0,
      turned = 0,
      last = 0,
      quietFrom = 0,
      second = -1,
      lock: WakeLockSentinel | null = null;
    // Sans ce verrou, l'écran s'éteint et l'essai se met en pause ; certaines pages intégrées le refusent.
    const keepAwake = async () => {
      try {
        lock = (await navigator.wakeLock?.request('screen')) ?? null;
      } catch {
        lock = null;
      }
      if (signal.aborted) void lock?.release();
      else setAwake(!!lock);
    };
    const end = (error: string | null = null) => {
      if (signal.aborted) return;
      off.abort();
      cancelAnimationFrame(request);
      void lock?.release().catch(() => {});
      // La vue revient là où elle était ; ce que la personne a tourné elle-même est gardé.
      studio.turnBy(-turned);
      setReport(trial.report(Math.max(0, readings.read().strokes - firstStrokes), error));
    };
    const step = (time: number) => {
      if (signal.aborted) return;
      const { renderIdle, resolution, autoQuality, error } = readings.read();
      if (error) return end(error);
      if (!document.hidden) {
        const dt = last ? Math.min(0.1, (time - last) / 1000) : 0;
        if (!held.size && time >= quietFrom && dt) {
          const angle = swayAngle(swayed + dt) - swayAngle(swayed);
          swayed += dt;
          turned += angle;
          studio.turnBy(angle);
        }
        last = time;
        if (trial.frame(time, !renderIdle, { resolution, detail: autoQuality ?? null })) return end();
        if (Math.floor(trial.seconds) !== second) {
          setSeconds((second = Math.floor(trial.seconds)));
          const asked = performance.now();
          void studio.gpuDone()?.then(
            () => signal.aborted || document.hidden || trial.gpu(performance.now() - asked),
            () => {},
          );
        }
      }
      request = requestAnimationFrame(step);
    };
    const listen = { capture: true, passive: true, signal };
    document.addEventListener(
      'pointerdown',
      event => {
        if (!(event.target instanceof HTMLCanvasElement)) return;
        held.add(event.pointerId);
        const begin = event.timeStamp;
        requestAnimationFrame(() =>
          requestAnimationFrame(time => {
            if (!signal.aborted && !document.hidden) trial.touch(Math.max(0, time - begin));
          }),
        );
      },
      listen,
    );
    for (const name of ['pointerup', 'pointercancel'] as const)
      document.addEventListener(
        name,
        event => {
          if (held.delete(event.pointerId)) quietFrom = performance.now() + TRIAL_SWAY.restMs;
        },
        listen,
      );
    document.addEventListener(
      'visibilitychange',
      () => {
        last = 0;
        held.clear();
        if (document.hidden) trial.pause();
        else void keepAwake();
      },
      { signal },
    );
    stop.current = () => end();
    void keepAwake();
    request = requestAnimationFrame(step);
    return () => {
      if (signal.aborted) return;
      off.abort();
      cancelAnimationFrame(request);
      void lock?.release().catch(() => {});
      studio.turnBy(-turned);
    };
  }, [studio, readings]);
  useEffect(() => {
    if (report) title.current?.focus({ preventScroll: true });
  }, [report]);

  if (!report)
    return (
      <section className="diagnostics-panel device-trial" aria-label="Essai de dix minutes en cours">
        <p className="device-trial-clock">
          <span role="timer">
            {clock(seconds)} / {DEVICE_TRIAL.minutes}:00
          </span>
          <button type="button" className="secondary-button" onClick={() => stop.current()}>
            <Square size={14} />
            Arrêter
          </button>
        </p>
        <progress max={DEVICE_TRIAL.minutes * 60} value={seconds} aria-label="Avancement de l’essai" />
        <p>
          Peignez quand vous voulez. Sinon, le visage tourne tout seul.
          {!awake && ' Touchez l’écran de temps en temps pour qu’il ne s’éteigne pas.'}
        </p>
      </section>
    );
  const verdict = trialVerdict(report),
    drift = trialDrift(report),
    { startupTimings, backend } = studio.diagnostics(),
    summary = trialSummary(report, {
      model,
      heat,
      backend,
      painting: readings.read().paintingBackend,
      readyMs: startupTimings.interactiveShadersMs ?? null,
    }),
    marks = report.minutes.filter(row => (DEVICE_TRIAL.marks as readonly number[]).includes(row.minute));
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(summary);
      setCopied('yes');
    } catch {
      // Copie refusée par la page : le texte est sélectionné, prêt à copier à la main.
      setCopied('refused');
      requestAnimationFrame(() => {
        text.current?.focus();
        text.current?.select();
      });
    }
  };
  return (
    <section className="diagnostics-panel device-trial is-done" aria-label="Bilan de l’essai">
      <div className="section-heading">
        <h2 ref={title} tabIndex={-1}>
          {report.completed ? 'Essai terminé' : 'Essai arrêté'}
        </h2>
        <IconButton label="Fermer le bilan" onClick={onClose}>
          <X size={17} />
        </IconButton>
      </div>
      <p className="device-trial-verdict" data-tone={verdict.tone}>
        {verdict.text}
        {drift !== null && drift <= -10 && ` L’appareil a ralenti de ${-drift} % entre le début et la fin.`}
      </p>
      {marks.length > 0 && (
        <table>
          <thead>
            <tr>
              <th scope="col">Minute</th>
              <th scope="col">Images par seconde</th>
              <th scope="col">Image la plus longue</th>
            </tr>
          </thead>
          <tbody>
            {marks.map(row => (
              <tr key={row.minute}>
                <th scope="row">{row.minute}</th>
                <td>{shown(row.fps)}</td>
                <td>{shown(row.worstMs, ' ms')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <label>
        Modèle de l’appareil
        <input
          value={model}
          maxLength={60}
          placeholder="iPhone 15, Pixel 8…"
          onChange={e => setModel(e.target.value)}
        />
      </label>
      <label>
        L’appareil est-il chaud ?
        <select value={heat} onChange={e => setHeat(e.target.value)}>
          <option value="">Choisir</option>
          {HEAT.map(name => (
            <option key={name}>{name}</option>
          ))}
        </select>
      </label>
      <div className="device-trial-actions">
        <button type="button" className="primary-button" onClick={() => void copy()}>
          {copied === 'yes' ? <Check size={16} /> : <Copy size={16} />}
          {copied === 'yes' ? 'Bilan copié' : 'Copier le bilan'}
        </button>
        <button
          type="button"
          className="secondary-button"
          onClick={() => onDownload('essai-makeup-lab.txt', summary, 'text/plain')}
        >
          <ArrowDownToLine size={16} />
          Enregistrer
        </button>
      </div>
      <p role="status">
        {copied === 'refused' ? 'La copie automatique est refusée ici. Le texte est sélectionné : copiez-le.' : ''}
      </p>
      <textarea ref={text} readOnly rows={6} value={summary} aria-label="Texte du bilan" />
      <p className="microcopy">Rien n’est envoyé. Le bilan ne contient ni votre maquillage, ni votre portrait.</p>
    </section>
  );
}

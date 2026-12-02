import { Flame, Timer, Trophy, Upload, X } from 'lucide-react';
import { useEffect, useRef, useState, type RefObject } from 'react';
import {
  CHALLENGE_AXES,
  CHALLENGE_AXIS_LABELS,
  challengeAdvice,
  scoreChallenge,
  type ChallengeGrid,
  type ChallengeScore,
} from '../../../packages/paint-engine/src/challenge-score';
import { CARNATION_NAMES, CARNATION_SUBSTITUTES, faceCarnation } from './carnation-advice';
import { challengeSample, fileTarget, styleTarget } from './challenge-sample';
import { CHALLENGE_HEATMAP } from './challenge-heatmap';
import { addChallengeAttempt, readChallengeRecords, rememberChallengeRecords } from './challenge-records';
import { STYLE_EXAMPLES, styleExampleUrl } from './style-examples';
import { STYLE_REFERENCES } from './style-references';
import type { Studio } from './studio';
import './challenge.css';

/** Cibles déjà composées pendant la session (LRU borné à 8 entrées) : réévaluer ne rejoue pas la cible. */
const MAX_TARGET_CACHE = 8;
const targets = new Map<string, Promise<{ grid: ChallengeGrid; title?: string }>>();
function cacheTarget(key: string, job: Promise<{ grid: ChallengeGrid; title?: string }>) {
  targets.delete(key);
  while (targets.size >= MAX_TARGET_CACHE) {
    const oldest = targets.keys().next().value;
    if (oldest === undefined) break;
    targets.delete(oldest);
  }
  targets.set(key, job);
  job.catch(() => {
    if (targets.get(key) === job) targets.delete(key);
  });
}

type Target = { kind: 'style'; id: string } | { kind: 'file'; name: string; key: string; bytes: Uint8Array };
interface Result {
  score: ChallengeScore;
  advice: Record<(typeof CHALLENGE_AXES)[number], string>;
  label: string;
  elapsedMs: number | null;
  record: boolean;
  first: boolean;
}
interface Props {
  studio: RefObject<Studio | null>;
  ready: boolean;
  /** Visage ouvert : les teintes de la cible suivent sa carnation. */
  face?: string;
  /** La carte thermique est affichée (le studio l'éteint dès que le pinceau reprend). */
  heatmapVisible: boolean;
  initialStyle?: string;
  onClose: () => void;
}

const minutes = (ms: number) => {
  const seconds = Math.floor(ms / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
};
const points = (value: number) => value.toLocaleString('fr-FR', { maximumFractionDigits: 1 });

/**
 * Mode Défi (lot 29) : reproduire un style (adapté à la carnation du visage) ou un `.makeup` de référence, puis obtenir
 * un score sur 100 en quatre axes avec un conseil par axe, une carte thermique d'affichage et des records locaux.
 * Panneau non modal : le pinceau reste utilisable. Rien n'est écrit dans l'étude ni dans le projet.
 */
export default function ChallengeMode({ studio, ready, face, heatmapVisible, initialStyle, onClose }: Props) {
  const panel = useRef<HTMLElement>(null);
  // Recréé à chaque montage (StrictMode monte deux fois) : la fermeture abandonne le rejeu en cours.
  const abort = useRef<AbortController | null>(null);
  const evalSerial = useRef(0);
  const fileSerial = useRef(0);
  const heatmapVisibleRef = useRef(heatmapVisible);
  const onCloseRef = useRef(onClose);
  const prevFace = useRef(face);
  useEffect(() => {
    heatmapVisibleRef.current = heatmapVisible;
    onCloseRef.current = onClose;
  }, [heatmapVisible, onClose]);
  const [target, setTarget] = useState<Target>({
    kind: 'style',
    id: STYLE_EXAMPLES.some(style => style.id === initialStyle) ? initialStyle! : STYLE_EXAMPLES[0]!.id,
  });
  const [timer, setTimer] = useState(false),
    [startedAt, setStartedAt] = useState(() => performance.now()),
    [now, setNow] = useState(() => performance.now());
  const [busy, setBusy] = useState(''),
    [error, setError] = useState(''),
    [result, setResult] = useState<Result | null>(null);
  const [records, setRecords] = useState(readChallengeRecords);
  const carnation = faceCarnation(face);
  const targetKey = target.kind === 'style' ? `style:${target.id}:${carnation}` : `file:${target.key}`;
  const targetLabel =
    target.kind === 'style'
      ? `${STYLE_EXAMPLES.find(style => style.id === target.id)?.label ?? target.id} · ${CARNATION_NAMES[carnation]}`
      : target.name;

  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    panel.current?.querySelector<HTMLElement>('[aria-pressed="true"]')?.focus({ preventScroll: true });
    // Le studio ne change pas pendant la vie du panneau : la carte s'éteint avec lui.
    const instance = studio.current,
      controller = new AbortController();
    abort.current = controller;
    const onEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented || document.querySelector('dialog[open], :popover-open'))
        return;
      event.preventDefault();
      onCloseRef.current();
    };
    document.addEventListener('keydown', onEscape);
    return () => {
      document.removeEventListener('keydown', onEscape);
      controller.abort(new DOMException('Défi fermé.', 'AbortError'));
      void instance?.showChallengeHeatmap(null);
      if (opener?.isConnected) opener.focus({ preventScroll: true });
    };
  }, [studio]);
  useEffect(() => {
    if (prevFace.current === face) return;
    prevFace.current = face;
    evalSerial.current++;
    setResult(null);
    setError('');
    void studio.current?.showChallengeHeatmap(null);
  }, [face, studio]);
  useEffect(() => {
    if (!timer) return;
    const id = window.setInterval(() => setNow(performance.now()), 1000);
    return () => window.clearInterval(id);
  }, [timer]);

  const choose = (next: Target) => {
    evalSerial.current++;
    setTarget(next);
    setResult(null);
    setError('');
    setStartedAt(performance.now());
    setNow(performance.now());
    void studio.current?.showChallengeHeatmap(null);
  };
  const targetGrid = (instance: Studio) => {
    let job = targets.get(targetKey);
    if (job) {
      // Rafraîchit la récence dans le cache LRU.
      targets.delete(targetKey);
      targets.set(targetKey, job);
      return job;
    }
    const source = { regions: instance.challengeRegions(), signal: abort.current?.signal };
    if (target.kind === 'style') {
      const url = styleExampleUrl(target.id);
      if (!url) return Promise.reject(new Error('Le journal de ce style est introuvable.'));
      job = styleTarget(new URL(url, location.href).href, CARNATION_SUBSTITUTES[carnation] ?? {}, source);
    } else job = fileTarget(target.bytes, source);
    cacheTarget(targetKey, job);
    return job;
  };
  const evaluate = async () => {
    const instance = studio.current;
    if (!instance) return;
    const serial = ++evalSerial.current;
    const stale = () => serial !== evalSerial.current || !!abort.current?.signal.aborted;
    const elapsedMs = timer ? performance.now() - startedAt : null;
    setError('');
    try {
      setBusy(targets.has(targetKey) ? 'Lecture de votre étude…' : 'Préparation de la cible (quelques secondes)…');
      const goal = await targetGrid(instance);
      if (stale()) return;
      setBusy('Calcul du score…');
      const study = await instance.captureChallenge();
      if (stale()) return;
      const current = await challengeSample(study.look, study.checkpoint, {
        regions: instance.challengeRegions(),
        signal: abort.current?.signal,
      });
      if (stale()) return;
      const score = scoreChallenge(current, goal.grid);
      const label = target.kind === 'file' && goal.title ? goal.title : targetLabel;
      const attempt = addChallengeAttempt(records, targetKey, label, score.total, elapsedMs);
      setRecords(attempt.records);
      rememberChallengeRecords(attempt.records);
      setResult({
        score,
        advice: challengeAdvice(score),
        label,
        elapsedMs,
        record: attempt.record,
        first: attempt.first,
      });
      if (heatmapVisibleRef.current && !stale()) await instance.showChallengeHeatmap(score.heatmap);
    } catch (cause) {
      if (stale()) return;
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      if (!stale()) setBusy('');
    }
  };
  const best = records[targetKey];
  const others = Object.entries(records)
    .filter(([key]) => key !== targetKey)
    .slice(0, 5);
  const reference = target.kind === 'style' ? STYLE_REFERENCES[target.id] : undefined;

  return (
    <section ref={panel} className="challenge-card" aria-labelledby="challenge-title">
      <header>
        <h2 id="challenge-title">
          <Flame size={16} aria-hidden="true" /> Défi maquillage
        </h2>
        <button type="button" className="close-button" aria-label="Fermer le défi" onClick={onClose}>
          <X size={18} />
        </button>
      </header>
      <p className="microcopy">
        Reproduisez la cible sur votre étude, puis évaluez-la. Le score compare les champs de maquillage dans l’atlas du
        visage : il ne dépend ni de la caméra ni de l’éclairage.
      </p>
      <fieldset className="challenge-targets">
        <legend>Cible ({CARNATION_NAMES[carnation]})</legend>
        {STYLE_EXAMPLES.map(style => (
          <button
            key={style.id}
            type="button"
            className="secondary-button"
            aria-pressed={target.kind === 'style' && target.id === style.id}
            disabled={!!busy}
            onClick={() => choose({ kind: 'style', id: style.id })}
          >
            {style.label}
          </button>
        ))}
        <label className={`secondary-button challenge-file${busy ? ' is-disabled' : ''}`}>
          <Upload size={15} aria-hidden="true" />
          {target.kind === 'file' ? target.name : 'Fichier .makeup de référence'}
          <input
            type="file"
            accept=".makeup,.json,application/zip,application/json"
            disabled={!!busy}
            onChange={async event => {
              const file = event.target.files?.[0];
              event.target.value = '';
              if (!file) return;
              const serial = ++fileSerial.current;
              try {
                const { MAX_PROJECT_BYTES, sha256 } = await import('../../../packages/project-io/src/archive');
                if (serial !== fileSerial.current || abort.current?.signal.aborted) return;
                if (file.size > MAX_PROJECT_BYTES) {
                  setError(`Le fichier dépasse ${Math.round(MAX_PROJECT_BYTES / 1024 / 1024)} Mio.`);
                  return;
                }
                const bytes = new Uint8Array(await file.arrayBuffer());
                if (serial !== fileSerial.current || abort.current?.signal.aborted) return;
                const hash = await sha256(bytes);
                if (serial !== fileSerial.current || abort.current?.signal.aborted) return;
                choose({ kind: 'file', name: file.name, key: hash, bytes });
              } catch (cause) {
                if (serial !== fileSerial.current || abort.current?.signal.aborted) return;
                setError(`Lecture du fichier impossible : ${cause instanceof Error ? cause.message : String(cause)}`);
              }
            }}
          />
        </label>
      </fieldset>
      {reference && (
        <figure className="challenge-reference">
          <img src={reference.src} alt={reference.alt} width="864" height="648" loading="lazy" />
          <figcaption>Illustration de référence ; la cible notée est l’exemple rejouable du style.</figcaption>
        </figure>
      )}
      <div className="challenge-row">
        <label className="challenge-timer">
          <input
            type="checkbox"
            checked={timer}
            onChange={event => {
              setTimer(event.target.checked);
              setStartedAt(performance.now());
              setNow(performance.now());
            }}
          />
          <Timer size={15} aria-hidden="true" />
          Chronomètre
        </label>
        <span className="challenge-clock" aria-live="off">
          {timer ? minutes(now - startedAt) : 'mode zen'}
        </span>
      </div>
      <button type="button" className="primary-button" disabled={!ready || !!busy} onClick={() => void evaluate()}>
        {busy || 'Évaluer mon look'}
      </button>
      <div role="status" aria-live="polite" className="challenge-status">
        {error && <p className="challenge-error">{error}</p>}
        {result && (
          <p className="challenge-total">
            <strong>{points(result.score.total)}</strong> / 100
            {result.record && (
              <span className="challenge-badge">
                <Trophy size={14} aria-hidden="true" /> Nouveau record
              </span>
            )}
            {result.elapsedMs !== null && <span className="microcopy"> en {minutes(result.elapsedMs)}</span>}
          </p>
        )}
      </div>
      {result && (
        <>
          <ul className="challenge-axes">
            {CHALLENGE_AXES.map(name => {
              const entry = result.score.axes[name];
              return (
                <li key={name}>
                  <div className="challenge-axis">
                    <span>{CHALLENGE_AXIS_LABELS[name]}</span>
                    <span>
                      {points(entry.points)} / {entry.max}
                    </span>
                  </div>
                  <meter
                    min={0}
                    max={entry.max}
                    low={entry.max * 0.5}
                    high={entry.max * 0.85}
                    optimum={entry.max}
                    value={entry.points}
                    aria-label={`${CHALLENGE_AXIS_LABELS[name]} : ${points(entry.points)} sur ${entry.max}`}
                  />
                  <p className="microcopy">{result.advice[name]}</p>
                </li>
              );
            })}
          </ul>
          <button
            type="button"
            className="secondary-button"
            aria-pressed={heatmapVisible}
            onClick={() => void studio.current?.showChallengeHeatmap(heatmapVisible ? null : result.score.heatmap)}
          >
            {heatmapVisible ? 'Masquer la carte thermique' : 'Afficher la carte thermique'}
          </button>
          <ul className="challenge-legend" aria-label="Légende de la carte thermique">
            <li>
              <span style={{ background: swatch(CHALLENGE_HEATMAP.good) }} aria-hidden="true" /> réussi
            </li>
            <li>
              <span style={{ background: swatch(CHALLENGE_HEATMAP.light) }} aria-hidden="true" /> trop léger ou décalé
            </li>
            <li>
              <span style={{ background: swatch(CHALLENGE_HEATMAP.heavy) }} aria-hidden="true" /> trop chargé ou bord
              dur
            </li>
          </ul>
          <p className="microcopy">La carte s’efface dès que vous reprenez le pinceau.</p>
        </>
      )}
      <section className="challenge-records" aria-label="Records">
        <h3>
          <Trophy size={14} aria-hidden="true" /> Records
        </h3>
        {best ? (
          <p className="microcopy">
            Cette cible : {points(best.best)} / 100
            {best.bestTimeMs !== undefined ? ` en ${minutes(best.bestTimeMs)}` : ''} · {best.attempts} essai
            {best.attempts > 1 ? 's' : ''}
          </p>
        ) : (
          <p className="microcopy">Aucun essai sur cette cible.</p>
        )}
        {others.length > 0 && (
          <ul>
            {others.map(([key, entry]) => (
              <li key={key} className="microcopy">
                {entry.label} : {points(entry.best)} / 100
              </li>
            ))}
          </ul>
        )}
      </section>
    </section>
  );
}
/** Couleur sRGB d'affichage d'une couleur linéaire de la carte. */
function swatch(linear: readonly number[]) {
  const encode = (v: number) => Math.round(255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055));
  return `rgb(${linear.map(encode).join(' ')})`;
}

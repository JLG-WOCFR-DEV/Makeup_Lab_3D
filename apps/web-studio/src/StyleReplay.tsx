import { useId, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, RotateCcw, Sparkles, X } from 'lucide-react';
import type { MakeupLook } from '../../../packages/domain/src';
import { replayChapters } from './style-replay';
import { stepTutorial } from './step-tutorials';
import type { WorkflowStepId } from './workflow-steps';
import './guidance.css';

/**
 * Lecteur pédagogique d'un exemple de style, non modal : chapitre par chapitre (Teint → Sculpter → Yeux → Lèvres…),
 * avec une pause explicative. Chaque position recharge un préfixe validé du journal de l'exemple ; rien n'est ajouté
 * à l'étude. Ouvert seulement dans l'onglet d'un exemple, qui n'est pas l'étude enregistrée de l'utilisateur.
 */
export function StyleReplay({
  look,
  label,
  ready,
  onShow,
  onStep,
  compact = false,
}: {
  look: MakeupLook;
  label: string;
  ready: boolean;
  onShow: (count: number) => Promise<void>;
  onStep: (step: WorkflowStepId) => void;
  /** Layout mobile : barre compacte en bas de la scène, détails repliés, pour ne pas couvrir le visage pendant la retouche. */
  compact?: boolean;
}) {
  const detailsId = useId();
  const [details, setDetails] = useState(false);
  const chapters = useMemo(() => replayChapters(look), [look]);
  const [position, setPosition] = useState(chapters.length),
    [busy, setBusy] = useState(false),
    [open, setOpen] = useState(false);
  const [failure, setFailure] = useState('');
  const go = async (next: number) => {
    if (busy || !ready || next < 0 || next > chapters.length) return;
    setBusy(true);
    setFailure('');
    try {
      await onShow(next ? chapters[next - 1]!.to : 0);
      setPosition(next);
      const chapter = chapters[Math.max(0, next - 1)];
      if (chapter) onStep(chapter.step);
    } catch (error) {
      setFailure(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  };
  const shown = position ? chapters[position - 1]! : null,
    upcoming = chapters[position] ?? null;
  const why = shown ? stepTutorial(shown.step).pages[0]?.text[0] : null;
  if (!open)
    return (
      <button type="button" className="guidance-reopen style-replay-reopen" onClick={() => setOpen(true)}>
        <Sparkles size={16} aria-hidden="true" />
        Rejouer pas à pas
      </button>
    );
  const status = busy
    ? 'Rejeu en cours…'
    : shown
      ? `Étape ${position} sur ${chapters.length} · ${shown.label} : ${shown.to - shown.from} geste${shown.to - shown.from > 1 ? 's' : ''}.`
      : `Visage nu. Première étape : ${upcoming?.label ?? '—'}.`;
  const chapterList = (
    <ol className="replay-chapters" aria-label="Étapes du style">
      {chapters.map((chapter, index) => (
        <li
          key={chapter.from}
          aria-current={index === position - 1 ? 'step' : undefined}
          className={index < position ? 'is-done' : undefined}
        >
          <button
            type="button"
            aria-label={`Aller au chapitre ${index + 1} · ${chapter.label}`}
            disabled={!ready || busy || index === position - 1}
            onClick={() => {
              void go(index + 1);
            }}
          >
            {chapter.label}
          </button>
        </li>
      ))}
    </ol>
  );
  if (compact)
    return (
      <aside className="guidance-card style-replay is-compact" aria-label={`Rejeu pas à pas : ${label}`}>
        <div className="replay-compact-row">
          <button
            type="button"
            className="secondary-button"
            aria-label="Étape précédente"
            disabled={!ready || busy || position === 0}
            onClick={() => {
              void go(position - 1);
            }}
          >
            <ChevronLeft size={18} aria-hidden="true" />
          </button>
          <p className="replay-status" aria-live="polite">
            <strong>{label}</strong> ·{' '}
            {busy ? 'rejeu…' : shown ? `${position}/${chapters.length} · ${shown.label}` : 'visage nu'}
            <span className="sr-only">. {status}</span>
          </p>
          <button
            type="button"
            className="primary-button"
            aria-label="Étape suivante"
            disabled={!ready || busy || position === chapters.length}
            onClick={() => {
              void go(position + 1);
            }}
          >
            <ChevronRight size={18} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="text-button"
            aria-expanded={details}
            aria-controls={detailsId}
            onClick={() => setDetails(value => !value)}
          >
            {details ? 'Moins' : 'Détails'}
          </button>
          <button type="button" className="text-button" aria-label="Masquer le rejeu" onClick={() => setOpen(false)}>
            <X size={18} aria-hidden="true" />
          </button>
        </div>
        <div id={detailsId} hidden={!details}>
          {chapterList}
          {why && <p className="microcopy">{why}</p>}
          <div className="replay-controls">
            <button
              type="button"
              className="secondary-button"
              disabled={!ready || busy || position === 0}
              onClick={() => {
                void go(0);
              }}
            >
              <RotateCcw size={16} aria-hidden="true" />
              Visage nu
            </button>
          </div>
        </div>
        {failure && (
          <p className="microcopy is-error" role="alert">
            {failure}
          </p>
        )}
      </aside>
    );
  return (
    <aside className="guidance-card style-replay" aria-label={`Rejeu pas à pas : ${label}`}>
      <header>
        <h2>Rejouer {label}</h2>
        <button type="button" className="text-button" onClick={() => setOpen(false)}>
          Masquer
        </button>
      </header>
      <ol className="replay-chapters" aria-label="Étapes du style">
        {chapters.map((chapter, index) => (
          <li
            key={chapter.from}
            aria-current={index === position - 1 ? 'step' : undefined}
            className={index < position ? 'is-done' : undefined}
          >
            <button
              type="button"
              aria-label={`Aller au chapitre ${index + 1} · ${chapter.label}`}
              disabled={!ready || busy || index === position - 1}
              onClick={() => {
                void go(index + 1);
              }}
            >
              {chapter.label}
            </button>
          </li>
        ))}
      </ol>
      <p className="replay-status" aria-live="polite">
        {busy
          ? 'Rejeu en cours…'
          : shown
            ? `Étape ${position} sur ${chapters.length} · ${shown.label} : ${shown.to - shown.from} geste${shown.to - shown.from > 1 ? 's' : ''}.`
            : `Visage nu. Première étape : ${upcoming?.label ?? '—'}.`}
      </p>
      {why && <p className="microcopy">{why}</p>}
      {upcoming && shown && <p className="microcopy">Ensuite : {upcoming.label}.</p>}
      {failure && (
        <p className="microcopy is-error" role="alert">
          {failure}
        </p>
      )}
      <div className="replay-controls">
        <button
          type="button"
          className="secondary-button"
          disabled={!ready || busy || position === 0}
          onClick={() => {
            void go(0);
          }}
          aria-label="Recommencer depuis le visage nu"
        >
          <RotateCcw size={16} aria-hidden="true" />
        </button>
        <button
          type="button"
          className="secondary-button"
          disabled={!ready || busy || position === 0}
          onClick={() => {
            void go(position - 1);
          }}
        >
          <ChevronLeft size={16} aria-hidden="true" />
          Précédente
        </button>
        <button
          type="button"
          className="primary-button"
          disabled={!ready || busy || position === chapters.length}
          onClick={() => {
            void go(position + 1);
          }}
        >
          Suivante
          <ChevronRight size={16} aria-hidden="true" />
        </button>
      </div>
      <p className="microcopy">
        Chaque étape rejoue les gestes de l’exemple jusqu’à ce point. Vous pouvez retoucher à tout moment ; l’étape
        suivante repart de l’exemple.
      </p>
    </aside>
  );
}
export default StyleReplay;

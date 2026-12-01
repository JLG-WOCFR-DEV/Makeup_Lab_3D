import { lazy, Suspense, useRef, useState } from 'react';
import { BookOpen } from 'lucide-react';
import type { TutorialAction } from './step-tutorials';
import { rememberTutorial, seenTutorials } from './tutorial-preferences';
import { workflowStep, type WorkflowStepId } from './workflow-steps';
import './tutorials.css';

const TutorialDialog = lazy(() => import('./TutorialDialog'));

/**
 * Bouton « Tutoriel » d'une étape. Aucun tutoriel ne s'ouvre seul : à la première visite d'une étape, le bouton
 * porte seulement une pastille « nouveau », retirée dès qu'on l'ouvre (`makeup-lab.tutorials.v1`).
 */
export function TutorialButton({
  step,
  ready = true,
  compact = false,
  onAction,
  onStep,
}: {
  step: WorkflowStepId;
  ready?: boolean;
  /** Icône seule, pour l'en-tête mobile. */ compact?: boolean;
  /** Prépare l'interface (cadrage, outil Rotation). Absent : le pas n'affiche pas de bouton de préparation. */
  onAction?: (action: TutorialAction) => void;
  onStep?: (id: WorkflowStepId) => void;
}) {
  const [open, setOpen] = useState<WorkflowStepId | null>(null),
    [seen, setSeen] = useState(seenTutorials);
  const opener = useRef<HTMLButtonElement>(null),
    fresh = !seen.has(step),
    { label } = workflowStep(step);
  const show = () => {
    rememberTutorial(step);
    setSeen(seenTutorials());
    setOpen(step);
  };
  return (
    <>
      <button
        ref={opener}
        type="button"
        className={compact ? 'tutorial-button is-compact' : 'tutorial-button'}
        data-new={fresh || undefined}
        aria-label={`Tutoriel de l’étape ${label}${fresh ? ' (pas encore ouvert)' : ''}`}
        title={compact ? `Tutoriel : ${label}` : undefined}
        aria-haspopup="dialog"
        onClick={show}
      >
        <BookOpen size={compact ? 20 : 16} aria-hidden="true" />
        {!compact && <span>Tutoriel pas à pas</span>}
      </button>
      {/* L'étape est figée à l'ouverture : « Aller à » change l'étape pendant que le dialogue se ferme. */}
      {open && (
        <Suspense fallback={null}>
          <TutorialDialog
            step={open}
            ready={ready}
            opener={opener}
            onAction={onAction}
            onStep={onStep}
            onClose={() => setOpen(null)}
          />
        </Suspense>
      )}
    </>
  );
}

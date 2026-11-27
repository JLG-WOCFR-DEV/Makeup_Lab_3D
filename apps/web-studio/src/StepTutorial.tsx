import { useEffect, useRef, useState, type RefObject } from 'react';
import { ArrowRight, BookOpen, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { nextTutorialStep, rememberTutorial, seenTutorials, stepTutorial, type TutorialAction } from './step-tutorials';
import { workflowStep, type WorkflowStepId } from './workflow-steps';
import './tutorials.css';

/**
 * Bouton « Tutoriel » d'une étape. Aucun tutoriel ne s'ouvre seul : à la première visite d'une étape, le bouton
 * porte seulement une pastille « nouveau », retirée dès qu'on l'ouvre (`makeup-lab.tutorials.v1`).
 */
export function TutorialButton({ step, ready = true, compact = false, onAction, onStep }: {
  step: WorkflowStepId; ready?: boolean; /** Icône seule, pour l'en-tête mobile. */ compact?: boolean;
  /** Prépare l'interface (cadrage, outil Rotation). Absent : le pas n'affiche pas de bouton de préparation. */
  onAction?: (action: TutorialAction) => void; onStep?: (id: WorkflowStepId) => void;
}) {
  const [open, setOpen] = useState<WorkflowStepId | null>(null), [seen, setSeen] = useState(seenTutorials);
  const opener = useRef<HTMLButtonElement>(null), fresh = !seen.has(step), { label } = workflowStep(step);
  const show = () => { rememberTutorial(step); setSeen(seenTutorials()); setOpen(step); };
  return <>
    <button ref={opener} type="button" className={compact ? 'tutorial-button is-compact' : 'tutorial-button'} data-new={fresh || undefined}
      aria-label={`Tutoriel de l’étape ${label}${fresh ? ' (pas encore ouvert)' : ''}`} title={compact ? `Tutoriel : ${label}` : undefined} aria-haspopup="dialog" onClick={show}>
      <BookOpen size={compact ? 20 : 16} aria-hidden="true" />{!compact && <span>Tutoriel pas à pas</span>}
    </button>
    {/* L'étape est figée à l'ouverture : « Aller à » change l'étape pendant que le dialogue se ferme. */}
    {open && <TutorialDialog step={open} ready={ready} opener={opener} onAction={onAction}
      onStep={onStep} onClose={() => setOpen(null)} />}
  </>;
}

/** Dialogue modal natif : pas numérotés, Précédent/Suivant, flèches du clavier ; Échap, la croix ou le fond ferment. */
export function TutorialDialog({ step, ready, opener, onAction, onStep, onClose }: {
  step: WorkflowStepId; ready: boolean; opener: RefObject<HTMLElement | null>;
  onAction?: (action: TutorialAction) => void; onStep?: (id: WorkflowStepId) => void; onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null), next = useRef<HTMLButtonElement>(null);
  const [index, setIndex] = useState(0), [done, setDone] = useState<string | null>(null);
  const { pages } = stepTutorial(step), page = pages[index]!, last = index === pages.length - 1, { label } = workflowStep(step);
  const following = nextTutorialStep(step);
  // Pas de close() au nettoyage (StrictMode) ; le focus initial se pose après showModal(), qui sinon le donne à la croix.
  useEffect(() => { const element = dialog.current; if (element && !element.open) element.showModal(); next.current?.focus(); }, []);
  // Fermer d'abord le dialogue natif : tant qu'il est modal, la page est inerte et ne peut pas reprendre le focus.
  const finish = () => { opener.current?.focus(); onClose(); };
  const close = () => { const element = dialog.current; if (element?.open) element.close(); else finish(); };
  const go = (offset: number) => { setIndex(value => Math.max(0, Math.min(pages.length - 1, value + offset))); setDone(null); };
  useEffect(() => { if (index === 0 && document.activeElement?.classList.contains('tutorial-previous')) next.current?.focus(); }, [index]);
  return <dialog ref={dialog} className="tutorial-dialog" aria-labelledby="tutorial-title" aria-describedby="tutorial-text" onClose={finish}
    onClick={event => { if (event.target === event.currentTarget) close(); }}
    onKeyDown={event => {
      event.stopPropagation();
      // Les raccourcis du studio écoutent la fenêtre et ignorent un événement déjà traité.
      if (event.key === 'Escape') { event.preventDefault(); close(); return; }
      if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') { event.preventDefault(); go(event.key === 'ArrowRight' ? 1 : -1); return; }
      if (event.key.length === 1 && event.key !== ' ' && !event.metaKey && !event.ctrlKey) event.preventDefault();
    }}>
    <div className="tutorial-heading">
      <div><p className="tutorial-kicker">Tutoriel · {label}</p><h3 id="tutorial-title">{page.title}</h3></div>
      <button type="button" className="icon-button" aria-label="Fermer le tutoriel" onClick={close}><X size={17} /></button>
    </div>
    <ol className="tutorial-dots" aria-hidden="true">{pages.map((entry, at) => <li key={entry.title} data-current={at === index || undefined} />)}</ol>
    <p className="tutorial-progress" aria-live="polite">Pas {index + 1} sur {pages.length}</p>
    <div id="tutorial-text" className="tutorial-text">{page.text.map(paragraph => <p key={paragraph}>{paragraph}</p>)}</div>
    {page.action && onAction && <div className="tutorial-prepare">
      <button type="button" className="secondary-button" disabled={!ready} onClick={() => { onAction(page.action!); setDone(page.action!.label); }}>{page.action.label}</button>
      <span role="status">{done === page.action.label ? 'C’est prêt : fermez le tutoriel pour essayer.' : 'Prépare seulement l’affichage, sans rien poser.'}</span>
    </div>}
    {last && following && onStep && <p className="tutorial-next">Étape suivante conseillée : <strong>{workflowStep(following).label}</strong>.</p>}
    <div className="tutorial-actions">
      <button type="button" className="secondary-button tutorial-previous" disabled={index === 0} onClick={() => go(-1)}><ChevronLeft size={16} aria-hidden="true" />Précédent</button>
      {last && following && onStep && <button type="button" className="secondary-button" onClick={() => { close(); onStep(following); }}>Aller à {workflowStep(following).label}<ArrowRight size={16} aria-hidden="true" /></button>}
      <button ref={next} type="button" className="primary-button" onClick={() => last ? close() : go(1)}>{last ? 'Terminer' : <>Suivant<ChevronRight size={16} aria-hidden="true" /></>}</button>
    </div>
  </dialog>;
}

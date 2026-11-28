import { useEffect, useRef, useState } from 'react';
import { CircleCheck, GraduationCap } from 'lucide-react';
import type { MakeupLook } from '../../../packages/domain/src';
import { coachGoal, strokeMeetsGoal } from './coach-goals';
import type { ViewAngle } from './shortcuts';
import type { WorkflowStepId } from './workflow-steps';
import './guidance.css';

/**
 * Coaching guidé, non modal (évolution du tutoriel d'étape) : il cadre la zone, montre les pointillés du produit et
 * valide le premier geste réussi. Aucun dépôt automatique ; il se ferme sans rien changer à l'étude.
 */
export function CoachCard({ step, strokes, readLook, onView, onOutlines }: {
  step: WorkflowStepId; strokes: number; readLook: () => MakeupLook | undefined;
  onView: (view: ViewAngle) => void; /** Pointillés temporaires : vrai à l'ouverture, faux à la fermeture. */ onOutlines: (show: boolean) => void;
}) {
  const goal = coachGoal(step), [open, setOpen] = useState(false), [done, setDone] = useState(false);
  const baseline = useRef(0);
  const outlines = useRef(onOutlines); outlines.current = onOutlines;
  useEffect(() => { setOpen(false); setDone(false); }, [step]);
  useEffect(() => {
    if (!open) return;
    outlines.current(true);
    return () => outlines.current(false);
  }, [open]);
  useEffect(() => {
    if (!open || done || !goal || strokes <= baseline.current) return;
    const look = readLook();
    if (look) for (let index = baseline.current; index < look.strokes.length; index++) if (strokeMeetsGoal(look, index, goal)) { setDone(true); break; }
    baseline.current = strokes;
  }, [open, done, goal, strokes, readLook]);
  if (!goal) return null;
  const start = () => { baseline.current = strokes; setDone(false); setOpen(true); onView(goal.view); };
  if (!open) return <button type="button" className="guidance-reopen coach-open" onClick={start}><GraduationCap size={16} aria-hidden="true" />Coaching : {goal.title.toLowerCase()}</button>;
  return <aside className="guidance-card coach-card" aria-label={`Coaching : ${goal.title}`}>
    <header><h2>{goal.title}</h2><button type="button" className="text-button" onClick={() => setOpen(false)}>Fermer</button></header>
    <p>{goal.instruction}</p>
    <p className="microcopy">{goal.tip}</p>
    <p className={done ? 'coach-status is-done' : 'coach-status'} role="status">{done ? <><CircleCheck size={16} aria-hidden="true" />Geste réussi. Continuez, ou passez à l’étape suivante.</> : 'Les pointillés montrent où ce produit se pose. À vous.'}</p>
    <div className="replay-controls"><button type="button" className="secondary-button" onClick={() => onView(goal.view)}>Recadrer la zone</button>{done && <button type="button" className="secondary-button" onClick={() => { baseline.current = strokes; setDone(false); }}>Recommencer l’exercice</button>}</div>
  </aside>;
}
export default CoachCard;

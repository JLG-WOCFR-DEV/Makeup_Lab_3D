import { useEffect, useRef, useState } from 'react';
import { CircleCheck, GraduationCap } from 'lucide-react';
import type { MakeupLook } from '../../../packages/domain/src';
import { coachPlan, objectiveMet } from './coach-goals';
import type { ViewAngle } from './shortcuts';
import type { WorkflowStepId } from './workflow-steps';
import './guidance.css';

/**
 * Coaching guidé, non modal (`coach-goals-v2`) : il cadre la zone, montre les pointillés du produit et valide les
 * objectifs de l'étape dans l'ordre (poser, puis estomper…). Aucun dépôt automatique ; il se ferme sans rien changer
 * à l'étude.
 */
export function CoachCard({ step, strokes, readLook, onView, onOutlines }: {
  step: WorkflowStepId; strokes: number; readLook: () => MakeupLook | undefined;
  onView: (view: ViewAngle) => void; /** Pointillés temporaires : vrai à l'ouverture, faux à la fermeture. */ onOutlines: (show: boolean) => void;
}) {
  const plan = coachPlan(step), [open, setOpen] = useState(false), [reached, setReached] = useState(0);
  // Premier geste compté pour l'objectif en cours : un objectif ne réutilise pas les gestes du précédent.
  const baseline = useRef(0);
  const outlines = useRef(onOutlines); outlines.current = onOutlines;
  useEffect(() => { setOpen(false); setReached(0); }, [step]);
  useEffect(() => {
    if (!open) return;
    outlines.current(true);
    return () => outlines.current(false);
  }, [open]);
  useEffect(() => {
    if (!open || !plan || reached >= plan.objectives.length || strokes <= baseline.current) return;
    const look = readLook(); if (!look) return;
    if (objectiveMet(look, baseline.current, look.strokes.length, plan.objectives[reached]!, plan.step)) {
      baseline.current = look.strokes.length; setReached(reached + 1);
    }
  }, [open, plan, reached, strokes, readLook]);
  if (!plan) return null;
  const restart = () => { baseline.current = strokes; setReached(0); };
  const start = () => { restart(); setOpen(true); onView(plan.view); };
  if (!open) return <button type="button" className="guidance-reopen coach-open" onClick={start}><GraduationCap size={16} aria-hidden="true" />Coaching : {plan.title.toLowerCase()}</button>;
  const total = plan.objectives.length, current = plan.objectives[reached], done = reached >= total;
  return <aside className="guidance-card coach-card" aria-label={`Coaching : ${plan.title}`}>
    <header><h2>{plan.title}</h2><button type="button" className="text-button" onClick={() => setOpen(false)}>Fermer</button></header>
    <ol className="coach-objectives">{plan.objectives.map((objective, index) => <li key={objective.title} className={index < reached ? 'is-done' : index === reached ? 'is-current' : undefined}
      aria-current={index === reached ? 'step' : undefined}>{index < reached && <CircleCheck size={14} aria-hidden="true" />}{objective.title}</li>)}</ol>
    {current && <p>{current.instruction}</p>}
    <p className="microcopy">{plan.tip}</p>
    <p className={done ? 'coach-status is-done' : 'coach-status'} role="status">{done
      ? <><CircleCheck size={16} aria-hidden="true" />Étape réussie. Continuez, ou passez à l’étape suivante.</>
      : `Objectif ${reached + 1} sur ${total}. Les pointillés montrent où ce produit se pose.`}</p>
    <div className="replay-controls"><button type="button" className="secondary-button" onClick={() => onView(plan.view)}>Recadrer la zone</button>{reached > 0 && <button type="button" className="secondary-button" onClick={restart}>Recommencer l’exercice</button>}</div>
  </aside>;
}
export default CoachCard;

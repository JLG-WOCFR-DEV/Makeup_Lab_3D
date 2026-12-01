import { Check } from 'lucide-react';
import type { StudioSnapshot } from './studio';

export type StartupStage = 'done' | 'active' | 'waiting';
export interface StartupStep {
  id: 'face' | 'character' | 'render';
  label: string;
  detail?: string;
  stage: StartupStage;
}
type Phase = Pick<
  StudioSnapshot,
  'ready' | 'completingStartup' | 'preparingShaders' | 'retainingFrame' | 'interactive'
>;

/**
 * startup-progress-v1 (lot 6) : étapes réelles du démarrage progressif (`startup-progressive-v1`), lues dans
 * l'instantané du studio. Le visage s'affiche d'abord ; `completeStartup()` charge ensuite coiffure, sourcils et
 * préchauffage morphologique en une seule tâche (aucun état intermédiaire n'est publié : ils forment une seule étape),
 * puis une préparation des shaders rend le pinceau disponible.
 */
export function startupSteps(phase: Phase, hair: string | null, brows: string | null): StartupStep[] {
  const character = !!phase.completingStartup;
  const rendering = !character && (!!phase.preparingShaders || !!phase.retainingFrame || !phase.interactive);
  const parts = [hair && `coiffure ${hair}`, brows && `sourcils ${brows}`].filter(Boolean);
  return [
    { id: 'face', label: 'Visage', stage: phase.ready ? 'done' : 'active' },
    {
      id: 'character',
      label: hair && brows ? 'Coiffure et sourcils' : hair ? 'Coiffure' : brows ? 'Sourcils' : 'Traits du visage',
      detail: parts.length ? parts.join(' · ') : 'préchauffage des formes',
      stage: !phase.ready ? 'waiting' : character ? 'active' : 'done',
    },
    {
      id: 'render',
      label: 'Rendu et pinceau',
      stage: !phase.ready || character ? 'waiting' : rendering ? 'active' : 'done',
    },
  ];
}
export const startupProgress = (steps: readonly StartupStep[]) =>
  steps.reduce((sum, step) => sum + (step.stage === 'done' ? 1 : step.stage === 'active' ? 0.5 : 0), 0) / steps.length;

/** Carte de préparation posée sur la scène : elle ne prend aucun geste ; étapes et teintes restent choisissables. */
export function StartupProgress({ steps, canChoose }: { steps: readonly StartupStep[]; canChoose: boolean }) {
  const current = steps.find(step => step.stage === 'active') ?? steps.at(-1)!;
  const value = startupProgress(steps);
  return (
    <section className="startup-progress" aria-label="Préparation du pinceau">
      <p className="startup-progress-title">
        <span className="loading-dot" aria-hidden="true" />
        <strong>Le pinceau se prépare</strong>
        <span>{current.stage === 'active' && current.detail ? current.detail : current.label}…</span>
      </p>
      <progress
        max={1}
        value={value}
        aria-label="Préparation du pinceau"
        aria-valuetext={`${Math.round(value * 100)} %, ${current.label.toLowerCase()} en cours`}
      />
      <ol>
        {steps.map(step => (
          <li key={step.id} data-stage={step.stage}>
            {step.stage === 'done' ? (
              <Check size={13} aria-hidden="true" />
            ) : (
              <span className="startup-step-dot" aria-hidden="true" />
            )}
            {step.label}
            <span className="sr-only">
              {step.stage === 'done' ? ' : prêt' : step.stage === 'active' ? ' : en cours' : ' : à venir'}
            </span>
          </li>
        ))}
      </ol>
      {canChoose && (
        <p className="startup-progress-hint">Choisissez déjà une étape ou une teinte : elle sera prête au pinceau.</p>
      )}
    </section>
  );
}

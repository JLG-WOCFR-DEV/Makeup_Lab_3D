import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Droplet,
  Gem,
  Eye,
  EyeClosed,
  Heart,
  Palette,
  PenLine,
  Rainbow,
  ScanFace,
  Scissors,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Wand,
  type LucideIcon,
} from 'lucide-react';
import { Fragment } from 'react';
import { Toolbar, ToolbarButton } from '@ui-sdk/react/toolbar';
import { HelpTooltip } from './HelpTooltip';
import { STEP_HELP } from './novice-help';
import { TutorialButton } from './StepTutorial';
import type { TutorialAction } from './step-tutorials';
import { GUIDED_STEPS, WORKFLOW_STEP_GROUPS, neighbourStep, workflowStep, type WorkflowStepId } from './workflow-steps';

export const STEP_ICONS: Record<WorkflowStepId, LucideIcon> = {
  face: ScanFace,
  hair: Scissors,
  lashes: Eye,
  brows: Rainbow,
  jewelry: Gem,
  styles: BookOpen,
  complexion: Droplet,
  sculpt: Sparkles,
  'brow-makeup': PenLine,
  eyes: EyeClosed,
  mascara: Wand,
  lips: Heart,
  makeup: Palette,
  lighting: Sun,
  render: SlidersHorizontal,
};

/** Rail du parcours : chaque étape reste accessible à tout moment, changer d'étape n'efface rien. */
export function StepRail({
  step,
  onStep,
  fx,
  onFx,
}: {
  step: WorkflowStepId;
  onStep: (id: WorkflowStepId) => void;
  /** Atelier FX (néons UV, paillettes, duochromes, strass, pochoirs) : bouton en fin de rail, pas une étape. */
  fx?: boolean;
  onFx?: () => void;
}) {
  // Pas de numéro sur les icônes : les touches 1 à 9 choisissent un produit de la trousse, pas une étape.
  const button = (id: WorkflowStepId) => {
    const Icon = STEP_ICONS[id],
      { label } = workflowStep(id);
    return (
      <HelpTooltip beside label={label} text={STEP_HELP[id]}>
        {descriptionId => (
          <ToolbarButton
            aria-describedby={descriptionId}
            className="step-button"
            aria-current={id === step ? 'step' : undefined}
            onClick={() => onStep(id)}
          >
            <span className="step-icon">
              <Icon size={19} aria-hidden="true" />
            </span>
            <span className="step-label">{label}</span>
          </ToolbarButton>
        )}
      </HelpTooltip>
    );
  };
  return (
    <nav className="step-rail" aria-label="Étapes du studio">
      <Toolbar className="step-controls" orientation="vertical" aria-label="Choisir une étape">
        <div className="step-list">
          {GUIDED_STEPS.map((entry, index) => {
            const firstOfGroup = index === 0 || GUIDED_STEPS[index - 1]!.group !== entry.group;
            return (
              <Fragment key={entry.id}>
                {firstOfGroup && index > 0 && <hr aria-hidden="true" />}
                {firstOfGroup && (
                  <span className="step-group-label" aria-hidden="true">
                    {WORKFLOW_STEP_GROUPS[entry.group].shortLabel}
                  </span>
                )}
                {button(entry.id)}
              </Fragment>
            );
          })}
        </div>
        <div className="step-aside">
          {button('render')}
          {onFx && (
            <HelpTooltip
              beside
              label="FX"
              text="Atelier FX : néons UV, paillettes, duochromes, strass et pochoirs. Les néons brillent sous l'ambiance « Club UV »."
            >
              {descriptionId => (
                <ToolbarButton
                  aria-describedby={descriptionId}
                  className="step-button step-fx"
                  aria-pressed={!!fx}
                  onClick={onFx}
                >
                  <span className="step-icon">
                    <Gem size={19} aria-hidden="true" />
                  </span>
                  <span className="step-label">FX</span>
                </ToolbarButton>
              )}
            </HelpTooltip>
          )}
        </div>
      </Toolbar>
    </nav>
  );
}

/** En-tête du panneau de droite : où l'on est dans le parcours, et les étapes voisines. */
export function StepHeader({
  step,
  onStep,
  ready,
  onTutorialAction,
}: {
  step: WorkflowStepId;
  onStep: (id: WorkflowStepId) => void;
  ready?: boolean;
  /** Préparation d'interface proposée par le tutoriel. */ onTutorialAction?: (action: TutorialAction) => void;
}) {
  const { title, hint } = workflowStep(step),
    index = GUIDED_STEPS.findIndex(entry => entry.id === step);
  const previous = neighbourStep(step, -1),
    next = neighbourStep(step, 1);
  return (
    <header className="step-header">
      <div>
        <p>{index < 0 ? 'Hors parcours' : `Étape ${index + 1} sur ${GUIDED_STEPS.length}`}</p>
        <div className="help-heading">
          <h2>{title}</h2>
          <HelpTooltip label={title} text={STEP_HELP[step]} />
        </div>
      </div>
      {index >= 0 && (
        <div className="step-nav">
          <button
            aria-label={previous ? `Étape précédente : ${workflowStep(previous).label}` : 'Étape précédente'}
            title={previous ? workflowStep(previous).label : undefined}
            disabled={!previous}
            onClick={() => previous && onStep(previous)}
          >
            <ChevronLeft size={17} />
          </button>
          <button
            aria-label={next ? `Étape suivante : ${workflowStep(next).label}` : 'Étape suivante'}
            title={next ? workflowStep(next).label : undefined}
            disabled={!next}
            onClick={() => next && onStep(next)}
          >
            <ChevronRight size={17} />
          </button>
        </div>
      )}
      <p className="step-hint">{hint}</p>
      <TutorialButton step={step} ready={ready} onAction={onTutorialAction} onStep={onStep} />
    </header>
  );
}

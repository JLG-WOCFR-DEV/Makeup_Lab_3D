import { useEffect, useEffectEvent, useLayoutEffect, useRef } from 'react';
import { Toolbar, ToolbarButton } from '@ui-sdk/react/toolbar';
import { Brush, Layers, SlidersHorizontal, UserRound, X } from 'lucide-react';
import { WORKFLOW_STEPS, WORKFLOW_STEP_GROUPS, workflowStep, type WorkflowStepId } from './workflow-steps';
import { HelpTooltip } from './HelpTooltip';
import { TutorialButton } from './StepTutorial';
import type { TutorialAction } from './step-tutorials';
import { STEP_HELP } from './novice-help';
import { mobileTabFor, type MobileTab, type MobilePanel } from './mobile-layout';

export function MobileNavigation({
  tab,
  panel,
  onSelect,
}: {
  tab: MobileTab;
  panel: MobilePanel;
  onSelect: (tab: MobileTab, trigger: HTMLButtonElement) => void;
}) {
  return (
    <nav className="mobile-nav" aria-label="Studio mobile">
      <Toolbar aria-label="Panneaux du studio">
        {(
          [
            { id: 'character', label: 'Personnage', icon: UserRound },
            { id: 'makeup', label: 'Maquillage', icon: Brush },
            { id: 'layers', label: 'Calques', icon: Layers },
            { id: 'render', label: 'Rendu', icon: SlidersHorizontal },
          ] as const
        ).map(({ id, label, icon: Icon }) => (
          <ToolbarButton
            key={id}
            aria-pressed={tab === id}
            aria-expanded={!!panel && tab === id}
            aria-controls={tab === id && panel === 'tools' ? 'studio-tools' : 'studio-inspector'}
            onClick={event => onSelect(id, event.currentTarget)}
          >
            <Icon size={20} aria-hidden="true" />
            <span>{label}</span>
          </ToolbarButton>
        ))}
      </Toolbar>
    </nav>
  );
}
export function MobilePanelHeading({
  tab,
  step,
  panel,
  hasProducts,
  ready,
  onStep,
  onPanel,
  onClose,
  onTutorialAction,
}: {
  tab: MobileTab;
  step: WorkflowStepId;
  panel: MobilePanel;
  hasProducts: boolean;
  ready?: boolean;
  onStep: (step: WorkflowStepId) => void;
  onPanel: (panel: MobilePanel) => void;
  onClose: () => void;
  onTutorialAction?: (action: TutorialAction) => void;
}) {
  const closePanel = useEffectEvent(onClose);
  const heading = useRef<HTMLDivElement>(null);
  const open = !!panel;
  useLayoutEffect(() => {
    if (open) heading.current?.focus({ preventScroll: true });
  }, [open, tab]);
  useEffect(() => {
    if (!panel) return;
    const close = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented && !document.querySelector(':popover-open, dialog[open]')) {
        event.preventDefault();
        closePanel();
      }
    };
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, [panel]);
  if (!panel) return null;
  const steps = WORKFLOW_STEPS.filter(s => mobileTabFor(s.id) === tab && !('hidden' in s));
  const groups = [...new Set(steps.map(s => s.group))];
  return (
    <div
      className="mobile-panel-heading"
      ref={heading}
      tabIndex={-1}
      role="group"
      aria-label={tab === 'layers' ? 'Calques de maquillage' : workflowStep(step).title}
    >
      {tab === 'layers' ? (
        <strong>Calques de maquillage</strong>
      ) : (
        <select
          aria-label={
            tab === 'character'
              ? 'Partie du personnage'
              : tab === 'render'
                ? 'Éclairage et rendu'
                : 'Étape du maquillage'
          }
          value={step}
          onChange={e => onStep(e.target.value as WorkflowStepId)}
        >
          {groups.length > 1
            ? groups.map(group => (
                <optgroup key={group} label={WORKFLOW_STEP_GROUPS[group].label}>
                  {steps
                    .filter(s => s.group === group)
                    .map(s => (
                      <option key={s.id} value={s.id}>
                        {s.label}
                      </option>
                    ))}
                </optgroup>
              ))
            : steps.map(s => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
          {step === 'makeup' && <option value="makeup">Tous les produits</option>}
        </select>
      )}
      <HelpTooltip
        label={tab === 'layers' ? 'les calques' : workflowStep(step).label}
        text={
          tab === 'layers'
            ? 'Les calques regroupent les produits posés sur le visage. Ils permettent de retrouver ce qui compose votre maquillage et d’en observer les effets.'
            : STEP_HELP[step]
        }
      />
      {tab !== 'layers' && (
        <TutorialButton compact step={step} ready={ready} onAction={onTutorialAction} onStep={onStep} />
      )}
      {tab === 'makeup' && hasProducts && (
        <button
          aria-controls={panel === 'tools' ? 'studio-inspector' : 'studio-tools'}
          onClick={() => onPanel(panel === 'tools' ? 'inspector' : 'tools')}
        >
          {panel === 'tools' ? 'Teintes' : 'Outils'}
        </button>
      )}
      <button aria-label="Fermer les réglages" onClick={onClose}>
        <X size={20} />
      </button>
    </div>
  );
}

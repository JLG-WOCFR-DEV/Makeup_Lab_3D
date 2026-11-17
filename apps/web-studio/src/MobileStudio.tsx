import { useEffect, useEffectEvent } from 'react';
import { Brush, Layers, SlidersHorizontal, UserRound, X } from 'lucide-react';
import { WORKFLOW_STEPS, paintsAt, type WorkflowStepId } from './workflow-steps';
import { HelpTooltip } from './HelpTooltip';
import { STEP_HELP } from './novice-help';
import { workflowStep } from './workflow-steps';
import { mobileTabFor, type MobileTab, type MobilePanel } from './mobile-layout';

export function MobileNavigation({ tab, open, onSelect }: { tab: MobileTab; open: boolean; onSelect: (tab: MobileTab) => void }) {
  return <nav className="mobile-nav" aria-label="Studio mobile">
    {([{ id: 'character', label: 'Personnage', icon: UserRound }, { id: 'makeup', label: 'Maquillage', icon: Brush }, { id: 'layers', label: 'Calques', icon: Layers }, { id: 'render', label: 'Rendu', icon: SlidersHorizontal }] as const).map(({ id, label, icon: Icon }) =>
      <button key={id} aria-pressed={tab === id} aria-expanded={open && tab === id} aria-controls="studio-inspector" onClick={() => onSelect(id)}><Icon size={20} aria-hidden="true" /><span>{label}</span></button>)}
  </nav>;
}
export function MobilePanelHeading({ tab, step, panel, onStep, onPanel, onClose }: { tab: MobileTab; step: WorkflowStepId; panel: MobilePanel; onStep: (step: WorkflowStepId) => void; onPanel: (panel: MobilePanel) => void; onClose: () => void }) {
  const closePanel = useEffectEvent(onClose);
  useEffect(() => {
    if (!panel) return;
    const close = (event: KeyboardEvent) => { if (event.key === 'Escape' && !document.querySelector(':popover-open, dialog[open]')) { event.preventDefault(); closePanel(); } };
    window.addEventListener('keydown', close); return () => window.removeEventListener('keydown', close);
  }, [panel]);
  if (!panel) return null;
  const steps = WORKFLOW_STEPS.filter(s => mobileTabFor(s.id) === tab && !('hidden' in s));
  return <div className="mobile-panel-heading">
    {tab === 'layers' ? <strong>Calques de maquillage</strong> : <select aria-label={tab === 'character' ? 'Partie du personnage' : 'Étape du maquillage'} value={step} onChange={e => onStep(e.target.value as WorkflowStepId)}>{steps.map(s => <option key={s.id} value={s.id}>{s.label}</option>)}{step === 'makeup' && <option value="makeup">Tous les produits</option>}</select>}
    <HelpTooltip label={tab === 'layers' ? 'les calques' : workflowStep(step).label} text={tab === 'layers' ? 'Les calques regroupent les produits posés sur le visage. Ils permettent de retrouver ce qui compose votre maquillage et d’en observer les effets.' : STEP_HELP[step]} />
    {tab === 'makeup' && paintsAt(step) && <button aria-pressed={panel === 'tools'} onClick={() => onPanel(panel === 'tools' ? 'inspector' : 'tools')}>{panel === 'tools' ? 'Teintes' : 'Outils'}</button>}
    <button aria-label="Fermer les réglages" onClick={onClose}><X size={20} /></button>
  </div>;
}

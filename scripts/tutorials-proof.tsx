import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { StepRail, StepHeader } from '../apps/web-studio/src/StepRail';
import { MobilePanelHeading } from '../apps/web-studio/src/MobileStudio';
import type { WorkflowStepId } from '../apps/web-studio/src/workflow-steps';
import type { TutorialAction } from '../apps/web-studio/src/step-tutorials';
import '../apps/web-studio/src/style.css';
import '../apps/web-studio/src/shelf.css';
import '../apps/web-studio/src/mobile-studio.css';
// Banc isolé : vrais composants du rail, de l'en-tête et du tutoriel, sans moteur 3D ni étude.
// Les préparations demandées sont seulement consignées, pour vérifier qu'aucune ne peint.
function Proof() {
  const [step, setStep] = useState<WorkflowStepId>('face'),
    [actions, setActions] = useState<TutorialAction[]>([]);
  const record = (action: TutorialAction) => setActions(list => [...list, action]);
  return (
    <>
      <div className="proof-mobile">
        <MobilePanelHeading
          tab="makeup"
          step={step}
          panel="inspector"
          hasProducts={false}
          ready
          onStep={setStep}
          onPanel={() => {}}
          onTutorialAction={record}
          onClose={() => {
            throw Error('Le tutoriel ne doit pas fermer le panneau');
          }}
        />
      </div>
      <div className="proof-layout">
        <StepRail step={step} onStep={setStep} />
        <main className="inspector-panel">
          <StepHeader step={step} onStep={setStep} ready onTutorialAction={record} />
          <output id="proof-state" data-step={step} data-actions={JSON.stringify(actions)}>
            {step} · {actions.length} préparation(s)
          </output>
          <button id="outside">Zone extérieure</button>
        </main>
      </div>
    </>
  );
}
createRoot(document.getElementById('root')!).render(<Proof />);

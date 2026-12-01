import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { StepRail, StepHeader } from '../apps/web-studio/src/StepRail';
import { MobilePanelHeading } from '../apps/web-studio/src/MobileStudio';
import { StylesPanel } from '../apps/web-studio/src/StylesPanel';
import { ProductCollections } from '../apps/web-studio/src/ProductCollections';
import type { WorkflowStepId } from '../apps/web-studio/src/workflow-steps';
import { CATALOG } from '../packages/domain/src';
import '../apps/web-studio/src/style.css';
import '../apps/web-studio/src/shelf.css';
import '../apps/web-studio/src/mobile-studio.css';
function Proof() {
  const [step, setStep] = useState<WorkflowStepId>('complexion'),
    [prepared, setPrepared] = useState(0);
  return (
    <>
      <div className="proof-mobile">
        <MobilePanelHeading
          tab="makeup"
          step={step}
          panel="inspector"
          onStep={setStep}
          onPanel={() => {}}
          onClose={() => {
            throw Error('L’aide ne doit pas fermer le panneau');
          }}
        />
      </div>
      <div className="proof-layout">
        <StepRail step={step} onStep={setStep} />
        <main>
          <StepHeader step={step} onStep={setStep} />
          <output id="proof-state">
            {step} · {prepared}
          </output>
          <ProductCollections
            compact
            products={[]}
            activeId=""
            ready
            canChangeKit
            canAddProducts
            onProduct={() => {}}
            onAdd={async () => {}}
            onCompose={() => {}}
            onLashes={() => {}}
          />
          <StylesPanel products={[]} ready canAdd onPrepare={async () => setPrepared(value => value + 1)} />
          <button id="outside">Zone extérieure</button>
        </main>
      </div>
    </>
  );
}
createRoot(document.getElementById('root')!).render(<Proof />);
// Exposé uniquement dans cette preuve isolée, sans étude ni stockage utilisateur.
window.document.documentElement.dataset.catalogCount = String(CATALOG.entries.length);

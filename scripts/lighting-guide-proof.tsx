import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { LightingGuide } from '../apps/web-studio/src/LightingGuide';
import { LIGHTING_PRESETS, lightingPreset, type LightingPreset } from '../apps/web-studio/src/lighting';
import { lightingPortraitURL } from '../apps/web-studio/src/lighting-guide';
import type { CaptureLightingPreviews } from '../apps/web-studio/src/lighting-previews';
import '../apps/web-studio/src/tokens.css';
import '../apps/web-studio/src/style.css';
import { verifyLightingZoom } from './lighting-zoom-checks';
import { verifyLightingExport } from './lighting-export-checks';
import { verifyLightingGridExport } from './lighting-grid-export-checks';

/** Vérification visuelle isolée du composant de production, sans Studio ni stockage. */
const fixturePreviews: CaptureLightingPreviews = async ({ signal, onPreview, onFraming, presets }) => {
  document.documentElement.dataset.captureCount = String(
    Number(document.documentElement.dataset.captureCount ?? 0) + 1,
  );
  onFraming?.({ eyes: { x: 0.5, y: 0.48 }, lips: { x: 0.5, y: 0.7 } });
  if (new URLSearchParams(location.search).has('gridExportProof'))
    await new Promise(resolve => setTimeout(resolve, 250));
  if (presets && new URLSearchParams(location.search).has('exportProof'))
    await new Promise(resolve => setTimeout(resolve, 250));
  for (const preset of LIGHTING_PRESETS.filter(item => !presets || presets.includes(item.id))) {
    signal.throwIfAborted();
    onPreview(preset.id, lightingPortraitURL(preset.id));
  }
};
function Proof() {
  const [open, setOpen] = useState(false),
    [current, setCurrent] = useState<LightingPreset>('softbox');
  return (
    <main style={{ padding: 32 }}>
      <h1>Guide des éclairages</h1>
      <p>Contrôle isolé du guide. Aucun accès à l’étude enregistrée.</p>
      <button className="secondary-button" onClick={() => setOpen(true)}>
        Voir les 15 éclairages
      </button>
      <p role="status">Ambiance choisie : {lightingPreset(current).label}</p>
      {open && (
        <LightingGuide
          current={current}
          capturePreviews={fixturePreviews}
          onChoose={setCurrent}
          onClose={() => setOpen(false)}
        />
      )}
    </main>
  );
}
createRoot(document.getElementById('root')!).render(<Proof />);
if (new URLSearchParams(location.search).has('zoomProof')) void verifyLightingZoom();
if (new URLSearchParams(location.search).has('exportProof')) void verifyLightingExport();
if (new URLSearchParams(location.search).has('gridExportProof')) void verifyLightingGridExport();

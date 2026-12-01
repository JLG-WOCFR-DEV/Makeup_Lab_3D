import { useEffect, useRef, useState, type RefObject } from 'react';
import { Download } from 'lucide-react';
import { lightingPreset, type LightingPreset } from './lighting';
import type { LightingPortraits } from './lighting-previews';
import type { ZoomFrame, ZoomView } from './lighting-zoom';
import { comparisonViewport, downloadLightingComparison, renderLightingComparison } from './lighting-export';

export function LightingComparisonExport({
  pair,
  portraits,
  view,
  frame,
  container,
  disabled,
}: {
  pair: readonly LightingPreset[];
  portraits: LightingPortraits;
  view: ZoomView;
  frame: ZoomFrame;
  disabled: boolean;
  container: RefObject<HTMLElement | null>;
}) {
  const pending = useRef<AbortController | null>(null);
  const [busy, setBusy] = useState(false),
    [status, setStatus] = useState('');
  useEffect(
    () => () => {
      pending.current?.abort();
    },
    [],
  );
  const ready =
    !disabled && pair.length === 2 && pair.every(id => !!portraits[id]) && frame.width > 0 && frame.height > 0;
  const save = async () => {
    if (!ready || pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    setStatus('Préparation du PNG…');
    const [a, b] = pair as readonly [LightingPreset, LightingPreset];
    try {
      const viewport = container.current?.querySelector<HTMLElement>('.lighting-zoom-viewport');
      if (!viewport) throw new Error('Comparaison indisponible');
      const blob = await renderLightingComparison(
        {
          images: [
            { label: lightingPreset(a).label, image: portraits[a]! },
            { label: lightingPreset(b).label, image: portraits[b]! },
          ],
          view: { ...view },
          ...comparisonViewport(viewport),
        },
        controller.signal,
      );
      downloadLightingComparison(blob, `makeup-lab-comparaison-${a}-${b}-${Math.round(view.scale * 100)}pct.png`);
      setStatus('Téléchargement du PNG lancé.');
    } catch {
      if (!controller.signal.aborted) setStatus('Export impossible. Actualisez les aperçus puis réessayez.');
    } finally {
      pending.current = null;
      setBusy(false);
    }
  };
  return (
    <footer className="lighting-guide-footer lighting-comparison-export">
      <div>
        <p>
          L’ambiance actuelle garde vos réglages. Les autres utilisent leur température et leur exposition de départ.
        </p>
        <p role="status">{status || 'PNG · cadrage et zoom actuels, noms des deux éclairages.'}</p>
      </div>
      <button type="button" className="primary-button" disabled={!ready || busy} onClick={() => void save()}>
        <Download size={16} aria-hidden="true" />
        {busy ? 'Export en cours…' : 'Exporter la comparaison'}
      </button>
    </footer>
  );
}

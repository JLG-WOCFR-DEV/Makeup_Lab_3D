import { useEffect, useRef, useState } from 'react';
import { Download } from 'lucide-react';
import { LIGHTING_PRESETS } from './lighting';
import type { LightingPortraits } from './lighting-previews';
import { downloadLightingComparison as downloadPNG, renderLightingGrid } from './lighting-export';

export function LightingGridExport({ portraits, disabled }: { portraits: LightingPortraits; disabled: boolean }) {
  const pending = useRef<AbortController | null>(null);
  const [busy, setBusy] = useState(false),
    [status, setStatus] = useState('');
  useEffect(() => () => pending.current?.abort(), []);
  const ready = !disabled && LIGHTING_PRESETS.every(preset => !!portraits[preset.id]);
  const save = async () => {
    if (!ready || pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    setStatus('Préparation de la grille…');
    try {
      const blob = await renderLightingGrid({ ...portraits }, controller.signal);
      downloadPNG(blob, 'makeup-lab-grille-15-eclairages.png');
      setStatus('Téléchargement du PNG lancé.');
    } catch {
      if (!controller.signal.aborted) setStatus('Export impossible. Actualisez les aperçus puis réessayez.');
    } finally {
      pending.current = null;
      setBusy(false);
    }
  };
  return (
    <div className="lighting-grid-export">
      <button type="button" className="secondary-button" disabled={!ready || busy} onClick={() => void save()}>
        <Download size={16} aria-hidden="true" />
        {busy ? 'Export en cours…' : 'Exporter la grille'}
      </button>
      <span role="status">{status}</span>
    </div>
  );
}

import { useEffect, useRef, useState, type ChangeEvent, type RefObject } from 'react';
import { SHOOTING_EXPRESSIONS, type ShootingExpressionId } from './face-motion';
import {
  SHOOTING_BACKDROPS,
  applyShootingPhotoFinish,
  createShootingBackdropTexture,
  type ShootingBackdropId,
} from './shooting-backdrop';
import { encodeLookPNG } from './look-images';
import type { ReelResolutionId } from './reel-plan';
import type { ReelExportOptions } from './timelapse-render';
import { extractPaletteFromPhotoFile, generateSurpriseProposal, type PaletteProposal } from './inspire-palette';
import { catalogEntry } from '../../../packages/domain/src';
import type { LightingPreset } from './lighting';
import type { Studio } from './studio';
import './shooting-studio.css';

export type ShootingStudioTab = 'shooting' | 'inspire';

/** Mode Shooting & « Inspire-moi » (lot 32) : panneau paresseux, 100 % local, cibles >= 44 px. */
export default function ShootingStudio({
  tab,
  onTab,
  studio,
  ready,
  canAdd,
  face,
  onLighting,
  onPrepareKit,
  onExportReel,
  onNotice,
  onClose,
}: {
  tab: ShootingStudioTab;
  onTab: (next: ShootingStudioTab) => void;
  studio: RefObject<Studio | null>;
  ready: boolean;
  canAdd: boolean;
  face?: string;
  onLighting: (preset: LightingPreset) => void;
  onPrepareKit: (label: string, ids: readonly string[], selectId?: string) => Promise<void>;
  onExportReel: (options: ReelExportOptions) => void;
  onNotice: (text: string) => void;
  onClose: () => void;
}) {
  const panel = useRef<HTMLElement>(null),
    photoInput = useRef<HTMLInputElement>(null),
    closeRef = useRef(onClose);
  const [expr, setExpr] = useState<ShootingExpressionId | null>(null);
  const [backdrop, setBackdrop] = useState<ShootingBackdropId>('none');
  const [flashOn, setFlashOn] = useState(true);
  const [flashPulse, setFlashPulse] = useState(false);
  const [shotUrl, setShotUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [reelRes, setReelRes] = useState<ReelResolutionId>('720p');
  const [palette, setPalette] = useState<PaletteProposal | null>(null);
  const [error, setError] = useState('');
  const [seed, setSeed] = useState(0);
  const surprise = generateSurpriseProposal(face, seed);

  useEffect(() => {
    closeRef.current = onClose;
  }, [onClose]);

  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const readStudio = () => studio.current;
    panel.current?.querySelector<HTMLElement>('button')?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || document.querySelector('dialog[open], :popover-open')) return;
      e.preventDefault();
      closeRef.current();
    };
    document.addEventListener('keydown', onKey);
    return () => {
      mounted.current = false;
      document.removeEventListener('keydown', onKey);
      const current = readStudio();
      current?.setShootingBackdrop(null);
      current?.triggerFlash(0);
      current?.clearExpression();
      if (opener?.isConnected) opener.focus({ preventScroll: true });
    };
  }, [studio]);

  useEffect(
    () => () => {
      if (shotUrl) URL.revokeObjectURL(shotUrl);
    },
    [shotUrl],
  );

  const chooseBackdrop = (id: ShootingBackdropId) => {
    setBackdrop(id);
    const s = studio.current,
      spec = SHOOTING_BACKDROPS.find(b => b.id === id);
    if (!s || !spec) return;
    s.setShootingBackdrop(id === 'none' ? null : createShootingBackdropTexture(id), spec.blur);
    if (spec.suggestedLighting) onLighting(spec.suggestedLighting);
  };

  const takePhoto = async () => {
    const s = studio.current;
    if (!s || busy) return;
    setBusy(true);
    try {
      if (flashOn) {
        s.triggerFlash(0.85);
        setFlashPulse(true);
        setTimeout(() => setFlashPulse(false), 260);
      }
      const canvas = await s.captureLookImages('photo');
      if (flashOn) applyShootingPhotoFinish(canvas, { flash: true });
      const blob = await encodeLookPNG(canvas);
      canvas.width = canvas.height = 0;
      if (!mounted.current) return;
      const url = URL.createObjectURL(blob),
        a = document.createElement('a');
      a.href = url;
      a.download = 'makeup-lab-shooting.png';
      a.click();
      setShotUrl(prev => {
        if (prev) URL.revokeObjectURL(prev);
        return url;
      });
      onNotice(flashOn ? 'Photo Shooting avec flash exportée.' : 'Photo Shooting exportée.');
    } catch (err) {
      if (mounted.current) onNotice(err instanceof Error ? err.message : String(err));
    } finally {
      if (mounted.current) setBusy(false);
    }
  };

  const onPhoto = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 25 * 1024 * 1024) {
      setError('Cette image dépasse 25 Mio.');
      return;
    }
    if (file.type && !file.type.startsWith('image/')) {
      setError('Choisissez un fichier image (PNG, JPEG ou WebP).');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const p = await extractPaletteFromPhotoFile(file, face);
      if (!mounted.current) return;
      setPalette(p);
      if (!p.matches.length) setError('Aucune couleur détectée.');
    } catch {
      if (mounted.current) setError('Cette image ne peut pas être lue.');
    } finally {
      if (mounted.current) setBusy(false);
    }
  };

  const applyKit = async (label: string, ids: readonly string[], selectId?: string, light?: LightingPreset) => {
    if (!ids.length || busy) return;
    setBusy(true);
    try {
      if (light) onLighting(light);
      await onPrepareKit(label, ids, selectId);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      {flashPulse && <div className="shooting-flash-veil" aria-hidden="true" />}
      <section ref={panel} className="shooting-card" aria-labelledby="shooting-title">
        <header>
          <h2 id="shooting-title">{tab === 'shooting' ? 'Shooting & Catwalk' : 'Inspire-moi'}</h2>
          <button type="button" className="close-button" aria-label="Fermer" onClick={onClose}>
            ×
          </button>
        </header>
        <div className="shooting-tabs" role="group" aria-label="Modes créatifs">
          <button type="button" aria-pressed={tab === 'shooting'} onClick={() => onTab('shooting')}>
            Shooting & Reel
          </button>
          <button type="button" aria-pressed={tab === 'inspire'} onClick={() => onTab('inspire')}>
            Inspire-moi
          </button>
        </div>
        {tab === 'shooting' ? (
          <>
            <h3>Expressions</h3>
            <div className="shooting-grid" role="group" aria-label="Expressions">
              {SHOOTING_EXPRESSIONS.map(e => (
                <button
                  key={e.id}
                  type="button"
                  disabled={!ready}
                  aria-pressed={expr === e.id}
                  onClick={() => {
                    setExpr(e.id);
                    studio.current?.playExpression(e.id);
                  }}
                >
                  {e.label}
                </button>
              ))}
              <button
                type="button"
                disabled={!ready}
                onClick={() => {
                  setExpr(null);
                  studio.current?.clearExpression();
                }}
              >
                Pose neutre
              </button>
            </div>
            <h3>Décors bokeh</h3>
            <div className="shooting-grid" role="group" aria-label="Décors">
              {SHOOTING_BACKDROPS.map(b => (
                <button
                  key={b.id}
                  type="button"
                  disabled={!ready}
                  aria-pressed={backdrop === b.id}
                  onClick={() => chooseBackdrop(b.id)}
                >
                  {b.label}
                </button>
              ))}
            </div>
            <h3>Capture & Flash</h3>
            <div className="shooting-grid">
              <button type="button" aria-pressed={flashOn} disabled={!ready} onClick={() => setFlashOn(v => !v)}>
                Flash : {flashOn ? 'Actif' : 'Coupé'}
              </button>
              <button
                type="button"
                className="primary-button"
                disabled={!ready || busy}
                onClick={() => void takePhoto()}
              >
                {busy ? 'Capture…' : 'Déclencher photo'}
              </button>
            </div>
            {shotUrl && <img className="shooting-preview" src={shotUrl} alt="Capture Shooting" />}
            <h3>Export Reel 9:16</h3>
            <select
              aria-label="Résolution Reel 9:16"
              value={reelRes}
              onChange={e => setReelRes(e.target.value as ReelResolutionId)}
            >
              <option value="720p">720 × 1280 · Story HD</option>
              <option value="1080p">1080 × 1920 · Reel Full HD</option>
            </select>
            <button
              type="button"
              className="primary-button"
              disabled={!ready}
              onClick={() => onExportReel({ resolution: reelRes, backdrop, flash: flashOn })}
            >
              Exporter Reel 9:16 WebM
            </button>
          </>
        ) : (
          <>
            <h3>Palette depuis photo</h3>
            <input
              ref={photoInput}
              className="sr-only"
              type="file"
              accept="image/*"
              aria-label="Importer une photo locale"
              onChange={e => void onPhoto(e)}
            />
            <button
              type="button"
              className="primary-button"
              disabled={!ready || busy}
              onClick={() => photoInput.current?.click()}
            >
              {busy ? 'Analyse…' : 'Importer une photo locale'}
            </button>
            {error && (
              <p className="microcopy" role="alert">
                {error}
              </p>
            )}
            {palette && palette.matches.length > 0 && (
              <>
                <p className="microcopy" role="status">
                  {palette.matches.length} couleur{palette.matches.length > 1 ? 's' : ''} ({palette.carnationLabel} ·{' '}
                  {palette.durationMs} ms).
                </p>
                <ul className="shooting-palette">
                  {palette.matches.map(m => (
                    <li key={m.productId}>
                      <span className="shooting-swatches" aria-hidden="true">
                        <span className="shooting-dot" style={{ background: m.color.hex }} />
                        <span className="shooting-dot" style={{ background: m.swatch }} />
                      </span>
                      <span>
                        <strong>{m.label}</strong>
                        <small>
                          {m.group} · ΔE {m.deltaE}
                        </small>
                      </span>
                    </li>
                  ))}
                </ul>
                <button
                  type="button"
                  className="primary-button"
                  disabled={!ready || !canAdd || busy}
                  onClick={() => void applyKit('Palette photo', palette.kitIds, palette.kitIds[0])}
                >
                  Préparer cette trousse
                </button>
              </>
            )}
            <h3>Roulette créative</h3>
            <button type="button" disabled={!ready} onClick={() => setSeed(s => s + 1)}>
              Surprends-moi
            </button>
            <div className="shooting-surprise" role="status">
              <strong>{surprise.title}</strong>
              <p className="microcopy">{surprise.summary}</p>
              <p className="microcopy">
                {surprise.lightingLabel} · {surprise.accentLabel} ({surprise.carnationLabel})
              </p>
              <p className="microcopy">
                {surprise.products.map(id => catalogEntry(id)?.product.label ?? id).join(', ')}
              </p>
              <button
                type="button"
                className="primary-button"
                disabled={!ready || !canAdd || busy}
                onClick={() =>
                  void applyKit(surprise.title, surprise.products, surprise.accentProductId, surprise.lighting)
                }
              >
                Appliquer en 1 clic
              </button>
            </div>
          </>
        )}
      </section>
    </>
  );
}

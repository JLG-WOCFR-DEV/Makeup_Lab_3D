import { useEffect, useRef, useState, type ChangeEvent, type RefObject } from 'react';
import { SHOOTING_EXPRESSIONS, type ShootingExpressionId } from './face-motion';
import {
  FACE_SCENE_LIST,
  FaceHold,
  FaceScene,
  REST_POSE,
  isRestPose,
  needsOpenSmile,
  type FaceSceneId,
  type HeldPose,
} from './face-scenes';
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

/** Pose tenue : curseurs en pourcentage ; le regard va de gauche à droite de l'écran, et de bas en haut. */
const POSE_SLIDERS: readonly { key: keyof HeldPose; label: string; ends?: readonly [string, string] }[] = [
  { key: 'smile', label: 'Sourire' },
  { key: 'teeth', label: 'Dents visibles' },
  { key: 'brows', label: 'Sourcils levés' },
  { key: 'squint', label: 'Yeux plissés' },
  { key: 'gazeX', label: 'Regard de côté', ends: ['gauche', 'droite'] },
  { key: 'gazeY', label: 'Regard vertical', ends: ['bas', 'haut'] },
];
const poseText = (value: number, ends?: readonly [string, string]) => {
  const amount = Math.round(Math.abs(value) * 100);
  return `${amount} %${ends && amount ? ` ${ends[value < 0 ? 0 : 1]}` : ''}`;
};

export type ShootingStudioTab = 'shooting' | 'inspire';

/** Mode Shooting & « Inspire-moi » (lot 32) : panneau paresseux, 100 % local, cibles >= 44 px. */
export default function ShootingStudio({
  tab,
  onTab,
  studio,
  ready,
  canAdd,
  face,
  animated,
  openSmile,
  painting,
  onFreeHand,
  onShown,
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
  /** Le visage a ses mouvements cuits. */
  animated: boolean;
  /** Il a aussi un sourire à dents visibles. */
  openSmile: boolean;
  /** Un pinceau est en main : la pose tenue a cédé. */
  painting: boolean;
  /** Pose le pinceau (outil Rotation) : une scène ou une pose ne se joue que main libre. */
  onFreeHand: () => void;
  /** Panneau posé ou retiré : la vue se recadre dans la zone libre. */
  onShown: (shown: boolean) => void;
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
  const [scene, setScene] = useState<FaceSceneId | null>(null);
  const [pose, setPose] = useState<HeldPose>({ ...REST_POSE });
  const hold = useRef<FaceHold | null>(null);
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
    onShown(true);
    return () => onShown(false);
  }, [onShown]);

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

  const neutral = () => {
    hold.current = null;
    setPose({ ...REST_POSE });
    setExpr(null);
    studio.current?.clearExpression();
  };
  const playScene = (id: FaceSceneId) => {
    if (scene === id) return neutral();
    const spec = FACE_SCENE_LIST.find(entry => entry.id === id)!;
    hold.current = null;
    setPose({ ...REST_POSE });
    setExpr(null);
    onFreeHand();
    const played = studio.current?.performFace(
      head =>
        new FaceScene(spec, head, () => mounted.current && setScene(current => (current === id ? null : current))),
    );
    setScene(played ? id : null);
    if (!played) onNotice('Ce visage ne s’anime pas pour le moment.');
  };
  const holdPose = (patch: Partial<HeldPose>) => {
    const next = { ...pose, ...patch };
    setPose(next);
    onFreeHand();
    if (!hold.current) {
      const made = new FaceHold();
      if (!studio.current?.performFace(() => made)) return onNotice('Ce visage ne s’anime pas pour le moment.');
      hold.current = made;
    }
    hold.current.set(next);
  };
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
              <button type="button" disabled={!ready} onClick={neutral}>
                Pose neutre
              </button>
            </div>
            <h3>Scènes</h3>
            <div className="shooting-grid" role="group" aria-label="Scènes">
              {FACE_SCENE_LIST.filter(entry => openSmile || !needsOpenSmile(entry)).map(entry => (
                <button
                  key={entry.id}
                  type="button"
                  disabled={!ready || !animated}
                  aria-pressed={scene === entry.id}
                  title={scene === entry.id ? 'Arrêter la scène' : `Jouer la scène (${Math.round(entry.duration)} s)`}
                  onClick={() => playScene(entry.id)}
                >
                  {entry.label}
                </button>
              ))}
            </div>
            <h3>Tenir une pose</h3>
            <div className="shooting-pose" role="group" aria-label="Tenir une pose">
              {POSE_SLIDERS.filter(({ key }) => openSmile || key !== 'teeth').map(({ key, label, ends }) => (
                // `htmlFor` : sans lui, c'est le pourcentage (`output`) qui porterait le nom du curseur.
                <label key={key} htmlFor={`shooting-pose-${key}`}>
                  <span>
                    {label} <output>{poseText(pose[key], ends)}</output>
                  </span>
                  <input
                    id={`shooting-pose-${key}`}
                    type="range"
                    min={ends ? -1 : 0}
                    max={1}
                    step={0.05}
                    value={pose[key]}
                    disabled={!ready || !animated}
                    aria-valuetext={poseText(pose[key], ends)}
                    onChange={event => holdPose({ [key]: Number(event.target.value) })}
                  />
                </label>
              ))}
              {painting && !isRestPose(pose) && (
                <p className="microcopy" role="status">
                  Un pinceau est en main : le visage revient au repos. La pose reprend avec l’outil Rotation.
                </p>
              )}
              <button type="button" disabled={!ready || isRestPose(pose)} onClick={() => holdPose({ ...REST_POSE })}>
                Relâcher la pose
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

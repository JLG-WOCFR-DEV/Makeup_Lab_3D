import { useEffect, useRef, useState } from 'react';
import { Download, ImageUp, X } from 'lucide-react';
import { parseCanonicalOBJ, type CanonicalFace } from '../../../packages/face-canonical/src/model';
import {
  applyMakeupToPhoto,
  type Landmark,
  type MakeupOverlay,
  type PhotoTryOnModel,
  type TryOnStats,
} from './photo-tryon';
import './guidance.css';

const BASE = '/assets/photo-tryon';
const MAX_EDGE = 1600;
type Detector = {
  detect(image: HTMLCanvasElement): { faceLandmarks: { x: number; y: number; z: number }[][] };
  close(): void;
};

/**
 * Essayage photo (`photo-tryon-v1` / `photo-tryon-v2`) : dialogue modal natif. La photo choisie est lue, analysée et maquillée dans ce
 * navigateur ; elle n'est ni envoyée, ni enregistrée dans l'étude, ni gardée après fermeture. Seul « Enregistrer
 * l'image » crée un fichier, à la demande. Modèle et wasm locaux, préparés par `scripts/prepare-photo-tryon.mjs`.
 * « Adapter à la lumière de la photo » (coché par défaut) choisit `photo-tryon-v2` ; décoché, `photo-tryon-v1`.
 */
export function PhotoTryOn({ getOverlay, onClose }: { getOverlay: () => Promise<MakeupOverlay>; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null),
    opener = useRef<Element | null>(null),
    canvas = useRef<HTMLCanvasElement>(null),
    input = useRef<HTMLInputElement>(null);
  const images = useRef<{ before: ImageData; after: ImageData } | null>(null);
  const inputs = useRef<{ landmarks: Landmark[]; face: CanonicalFace; overlay: MakeupOverlay } | null>(null);
  const [adapt, setAdapt] = useState(true);
  const [state, setState] = useState<'idle' | 'working' | 'done' | 'error'>('idle'),
    [message, setMessage] = useState('');
  const [showBefore, setShowBefore] = useState(false),
    [stats, setStats] = useState<TryOnStats | null>(null);
  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) {
      opener.current = document.activeElement;
      element.showModal();
    }
    input.current?.focus();
  }, []);
  useEffect(() => {
    const pair = images.current,
      context = canvas.current?.getContext('2d');
    if (pair && context) context.putImageData(showBefore ? pair.before : pair.after, 0, 0);
  }, [showBefore, state, adapt]);
  const finish = () => {
    images.current = null;
    inputs.current = null;
    (opener.current as HTMLElement | null)?.focus?.();
    onClose();
  };
  const close = () => {
    const element = dialog.current;
    if (element?.open) element.close();
    else finish();
  };

  const run = async (file: File) => {
    setState('working');
    setMessage('Analyse du visage…');
    setStats(null);
    setShowBefore(false);
    let bitmap: ImageBitmap | null = null,
      detector: Detector | null = null;
    try {
      bitmap = await createImageBitmap(file);
      const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
      const target = canvas.current!;
      target.width = Math.round(bitmap.width * scale);
      target.height = Math.round(bitmap.height * scale);
      const context = target.getContext('2d', { willReadFrequently: true })!;
      context.drawImage(bitmap, 0, 0, target.width, target.height);
      const [{ FaceLandmarker, FilesetResolver }, overlay, face] = await Promise.all([
        import('@mediapipe/tasks-vision'),
        getOverlay(),
        canonicalFace(),
      ]);
      const wasm = await FilesetResolver.forVisionTasks(`${BASE}/wasm`);
      detector = (await FaceLandmarker.createFromOptions(wasm, {
        baseOptions: { modelAssetPath: `${BASE}/face_landmarker.task`, delegate: 'CPU' },
        runningMode: 'IMAGE',
        numFaces: 2,
      })) as unknown as Detector;
      const found = detector.detect(target).faceLandmarks;
      if (found.length !== 1)
        throw new Error(
          found.length
            ? 'Plusieurs visages détectés : choisissez une photo avec un seul visage.'
            : 'Aucun visage détecté. Essayez une photo de face, bien éclairée.',
        );
      const before = context.getImageData(0, 0, target.width, target.height);
      setMessage('Pose du maquillage…');
      inputs.current = { landmarks: found[0]!, face, overlay };
      compose(before, adapt ? 'photo-tryon-v2' : 'photo-tryon-v1');
    } catch (error) {
      setState('error');
      const text = error instanceof Error ? error.message : String(error);
      setMessage(
        /fetch|404|Failed to load|wasm/i.test(text)
          ? 'Modèle d’analyse absent sur ce poste : lancez « node scripts/prepare-photo-tryon.mjs ».'
          : text,
      );
    } finally {
      detector?.close();
      bitmap?.close();
    }
  };
  const compose = (before: ImageData, model: PhotoTryOnModel) => {
    const source = inputs.current;
    if (!source) return;
    const after = new ImageData(new Uint8ClampedArray(before.data), before.width, before.height);
    const result = applyMakeupToPhoto(after, source.landmarks, source.face, source.overlay, model);
    images.current = { before, after };
    setStats(result);
    setState('done');
    setShowBefore(false);
    setMessage(
      result.changed
        ? 'Maquillage posé sur la photo.'
        : 'Le visage est détecté, mais l’étude ne contient pas encore de maquillage visible sur ces zones.',
    );
  };
  const toggleAdapt = (value: boolean) => {
    setAdapt(value);
    const pair = images.current;
    if (pair) compose(pair.before, value ? 'photo-tryon-v2' : 'photo-tryon-v1');
  };
  const save = () => {
    canvas.current?.toBlob(blob => {
      if (!blob) return;
      const url = URL.createObjectURL(blob),
        link = document.createElement('a');
      link.href = url;
      link.download = 'makeup-lab-essayage.png';
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }, 'image/png');
  };
  return (
    <dialog
      ref={dialog}
      className="tutorial-dialog photo-tryon"
      aria-labelledby="photo-tryon-title"
      onClose={finish}
      onKeyDown={event => event.stopPropagation()}
      onClick={event => {
        if (event.target === event.currentTarget) close();
      }}
    >
      <div className="reset-heading">
        <h3 id="photo-tryon-title">Essayer sur une photo</h3>
        <button type="button" className="icon-button" aria-label="Fermer" onClick={close}>
          <X size={17} />
        </button>
      </div>
      <p className="microcopy">
        La photo reste sur cet appareil : elle n’est ni envoyée, ni enregistrée dans l’étude. Choisissez un portrait de
        face, un seul visage.
      </p>
      <label className="secondary-button photo-tryon-pick">
        <ImageUp size={16} aria-hidden="true" />
        Choisir une photo
        <input
          ref={input}
          className="sr-only"
          type="file"
          accept="image/*"
          disabled={state === 'working'}
          onChange={event => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (file) void run(file);
          }}
        />
      </label>
      <p className="microcopy" role="status">
        {message}
      </p>
      <canvas
        ref={canvas}
        className="photo-tryon-canvas"
        hidden={state !== 'done'}
        aria-label={showBefore ? 'Photo sans maquillage' : 'Photo maquillée'}
        role="img"
      />
      {state === 'done' && (
        <div className="replay-controls">
          <button
            type="button"
            className="secondary-button"
            aria-pressed={showBefore}
            onClick={() => setShowBefore(value => !value)}
          >
            {showBefore ? 'Voir le maquillage' : 'Avant'}
          </button>
          <button type="button" className="secondary-button" onClick={save}>
            <Download size={16} aria-hidden="true" />
            Enregistrer l’image
          </button>
        </div>
      )}
      <label className="photo-tryon-adapt">
        <input
          type="checkbox"
          checked={adapt}
          disabled={state === 'working'}
          onChange={event => toggleAdapt(event.target.checked)}
        />
        Adapter à la lumière de la photo
      </label>
      {stats && (
        <p className="microcopy">
          {stats.light
            ? 'Lumière estimée simplement (blanc des yeux, ombres de la peau). '
            : 'Lumière de la photo non estimée. '}
          Prototype : le cou et les cils ne sont pas couverts ({stats.pixels.toLocaleString('fr-FR')} pixels du visage).
        </p>
      )}
    </dialog>
  );
}

let faceRequest: Promise<CanonicalFace> | null = null;
function canonicalFace() {
  faceRequest ??= fetch('/assets/canonical/canonical_face_model.obj')
    .then(response => {
      if (!response.ok) throw new Error(`Maillage indisponible (${response.status}).`);
      return response.text();
    })
    .then(parseCanonicalOBJ);
  faceRequest.catch(() => {
    faceRequest = null;
  });
  return faceRequest;
}
export default PhotoTryOn;

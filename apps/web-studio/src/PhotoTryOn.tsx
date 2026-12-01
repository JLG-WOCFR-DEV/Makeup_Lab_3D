import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Columns2, Download, ImageUp, X } from 'lucide-react';
import { ComparisonCurtain } from './ComparisonCurtain';
import { saveTryOnPng } from './try-on-export';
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
const PHOTO_EXPORT_NAMES = {
  portrait: 'makeup-lab-essayage.png',
  curtain: 'makeup-lab-essayage-comparaison.png',
  pair: 'makeup-lab-essayage-avant-apres.png',
};
type Detector = {
  detect(image: HTMLCanvasElement): { faceLandmarks: { x: number; y: number; z: number }[][] };
  close(): void;
};

/**
 * Essayage photo (`photo-tryon-v1` / `photo-tryon-v2`) : dialogue modal natif. La photo choisie est lue, analysée et maquillée dans ce
 * navigateur ; elle n'est ni envoyée, ni enregistrée dans l'étude, ni gardée après fermeture. Les exports
 * créent un PNG à la demande. Modèle et wasm locaux, préparés par `scripts/prepare-photo-tryon.mjs`.
 * « Adapter à la lumière de la photo » (coché par défaut) choisit `photo-tryon-v2` ; décoché, `photo-tryon-v1`.
 */
export function PhotoTryOn({ getOverlay, onClose }: { getOverlay: () => Promise<MakeupOverlay>; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null),
    opener = useRef<Element | null>(null),
    canvas = useRef<HTMLCanvasElement>(null),
    input = useRef<HTMLInputElement>(null);
  const preview = useRef<ImageData | null>(null);
  const [intensity, setIntensity] = useState(100);
  const [images, setImages] = useState<{ before: ImageData; after: ImageData } | null>(null);
  const inputs = useRef<{ landmarks: Landmark[]; face: CanonicalFace; overlay: MakeupOverlay } | null>(null);
  const analysis = useRef<AbortController | null>(null);
  const original = useRef<HTMLCanvasElement>(null),
    slider = useRef<HTMLInputElement>(null);
  const [adapt, setAdapt] = useState(true);
  const [state, setState] = useState<'idle' | 'working' | 'done' | 'error'>('idle'),
    [message, setMessage] = useState('');
  const [view, setView] = useState<'before' | 'after' | 'compare'>('after'),
    [stats, setStats] = useState<TryOnStats | null>(null);
  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) {
      opener.current = document.activeElement;
      element.showModal();
    }
    input.current?.focus();
    return () => analysis.current?.abort();
  }, []);
  const before = images?.before;
  useLayoutEffect(() => {
    if (state !== 'done' || !images) return;
    const context = canvas.current?.getContext('2d');
    if (!context) return;
    const { before, after } = images;
    if (view === 'before' || intensity === 0) {
      context.putImageData(before, 0, 0);
    } else if (intensity === 100) {
      context.putImageData(after, 0, 0);
    } else {
      const mixed = (preview.current ??= new ImageData(before.width, before.height));
      const amount = intensity / 100;
      // Les deux rendus ont le même alpha. Le mélange n’altère que la couleur affichée.
      for (let i = 0; i < mixed.data.length; i++)
        mixed.data[i] = before.data[i]! + (after.data[i]! - before.data[i]!) * amount;
      context.putImageData(mixed, 0, 0);
    }
  }, [view, state, images, intensity]);
  useLayoutEffect(() => {
    if (view === 'compare' && before) original.current?.getContext('2d')?.putImageData(before, 0, 0);
  }, [view, before]);
  useEffect(() => {
    if (view === 'compare') slider.current?.focus({ preventScroll: true });
  }, [view]);
  const finish = () => {
    analysis.current?.abort();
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
    analysis.current?.abort();
    const request = new AbortController();
    analysis.current = request;
    preview.current = null;
    setImages(null);
    inputs.current = null;
    const target = canvas.current!;
    target.width = target.height = 1;
    setState('working');
    setMessage('Analyse du visage…');
    setStats(null);
    setView('after');
    let bitmap: ImageBitmap | null = null,
      detector: Detector | null = null;
    try {
      bitmap = await createImageBitmap(file);
      if (request.signal.aborted) return;
      const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
      target.width = Math.max(1, Math.round(bitmap.width * scale));
      target.height = Math.max(1, Math.round(bitmap.height * scale));
      const context = target.getContext('2d', { willReadFrequently: true })!;
      context.drawImage(bitmap, 0, 0, target.width, target.height);
      const [{ FaceLandmarker, FilesetResolver }, overlay, face] = await Promise.all([
        import('@mediapipe/tasks-vision'),
        getOverlay(),
        canonicalFace(),
      ]);
      if (request.signal.aborted) return;
      const wasm = await FilesetResolver.forVisionTasks(`${BASE}/wasm`);
      if (request.signal.aborted) return;
      detector = (await FaceLandmarker.createFromOptions(wasm, {
        baseOptions: { modelAssetPath: `${BASE}/face_landmarker.task`, delegate: 'CPU' },
        runningMode: 'IMAGE',
        numFaces: 2,
      })) as unknown as Detector;
      if (request.signal.aborted) return;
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
      if (request.signal.aborted) return;
      setState('error');
      const text = error instanceof Error ? error.message : String(error);
      setMessage(
        /fetch|404|Failed to load|wasm/i.test(text)
          ? 'Le suivi du visage n’a pas pu être chargé. Vérifiez la connexion, puis réessayez.'
          : error instanceof DOMException && error.name === 'InvalidStateError'
            ? 'Cette image est illisible. Choisissez un autre portrait.'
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
    setImages({ before, after });
    setStats(result);
    setState('done');
    setMessage(
      result.changed
        ? 'Maquillage posé sur la photo.'
        : 'Le visage est détecté, mais l’étude ne contient pas encore de maquillage visible sur ces zones.',
    );
  };
  const toggleAdapt = (value: boolean) => {
    setAdapt(value);
    if (images) compose(images.before, value ? 'photo-tryon-v2' : 'photo-tryon-v1');
  };
  const save = (format: keyof typeof PHOTO_EXPORT_NAMES) => {
    const frame = canvas.current;
    if (state !== 'done' || !frame) return;
    if (format === 'portrait') {
      saveTryOnPng(frame, PHOTO_EXPORT_NAMES.portrait);
    } else if (view === 'compare' && original.current && slider.current) {
      saveTryOnPng(frame, PHOTO_EXPORT_NAMES[format], {
        comparison: { before: original.current, curtain: format === 'curtain' ? slider.current : undefined },
      });
    }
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
      <div className="photo-tryon-viewport" hidden={state !== 'done'}>
        <canvas
          ref={canvas}
          className="photo-tryon-canvas"
          hidden={state !== 'done'}
          aria-label={view === 'before' || intensity === 0 ? 'Photo sans maquillage' : 'Photo maquillée'}
          role="img"
        />
        {view === 'compare' && images && (
          <ComparisonCurtain slider={slider}>
            <div className="comparison-image comparison-before" aria-hidden="true">
              <canvas ref={original} width={images.before.width} height={images.before.height} />
            </div>
          </ComparisonCurtain>
        )}
      </div>
      {state === 'done' && (
        <div className="replay-controls">
          <button
            type="button"
            className="secondary-button"
            aria-pressed={view === 'before'}
            onClick={() => setView(value => (value === 'before' ? 'after' : 'before'))}
          >
            {view === 'before' ? 'Voir le maquillage' : 'Avant'}
          </button>
          <button
            type="button"
            className="secondary-button"
            aria-pressed={view === 'compare'}
            onClick={() => setView(value => (value === 'compare' ? 'after' : 'compare'))}
          >
            <Columns2 size={16} aria-hidden="true" />
            Comparer
          </button>
          <button type="button" className="secondary-button" onClick={() => save('portrait')}>
            <Download size={16} aria-hidden="true" />
            {view === 'compare' ? 'Enregistrer le maquillage' : 'Enregistrer l’image'}
          </button>
          {view === 'compare' && (
            <>
              <button type="button" className="secondary-button" onClick={() => save('curtain')}>
                <Download size={16} aria-hidden="true" />
                Enregistrer la comparaison
              </button>
              <button type="button" className="secondary-button" onClick={() => save('pair')}>
                <Download size={16} aria-hidden="true" />
                Enregistrer côte à côte
              </button>
            </>
          )}
        </div>
      )}
      {state === 'done' && (
        <label className="photo-tryon-intensity">
          <span>Intensité du maquillage</span>
          <input
            type="range"
            min={0}
            max={100}
            value={intensity}
            aria-valuetext={`${intensity} %`}
            onChange={event => {
              setIntensity(event.currentTarget.valueAsNumber);
              if (view === 'before') setView('after');
            }}
          />
          <span aria-hidden="true">{intensity} %</span>
        </label>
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

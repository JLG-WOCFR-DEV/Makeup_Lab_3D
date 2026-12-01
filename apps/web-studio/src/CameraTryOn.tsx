import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Camera, CameraOff, Columns2, Download, X } from 'lucide-react';
import { parseCanonicalOBJ, type CanonicalFace } from '../../../packages/face-canonical/src/model';
import { CameraFrameComposer, cameraErrorMessage, processingSize } from './camera-tryon';
import type { Landmark, MakeupOverlay } from './photo-tryon';
import { ComparisonCurtain } from './ComparisonCurtain';
import { saveTryOnPng, type TryOnExportFormat } from './try-on-export';
import { TryOnExportMenu } from './TryOnExportMenu';
import { TryOnIntensity } from './TryOnIntensity';
import { drawTryOnIntensity, mixTryOnIntensity, type TryOnFrames } from './try-on-intensity';
import './guidance.css';

const BASE = '/assets/photo-tryon';
type Detector = {
  detectForVideo(image: HTMLCanvasElement, timestamp: number): { faceLandmarks: Landmark[][] };
  close(): void;
};
type CameraView = 'before' | 'after' | 'compare';
type DisplayedFrame = { view: CameraView; intensity: number };
const CAMERA_EXPORT_NAMES: Record<TryOnExportFormat, string> = {
  portrait: 'makeup-lab-camera.png',
  curtain: 'makeup-lab-camera-comparaison.png',
  pair: 'makeup-lab-camera-avant-apres.png',
};
type Phase = 'idle' | 'starting' | 'live' | 'frozen' | 'error';
type VideoWithCallback = HTMLVideoElement & {
  requestVideoFrameCallback?(callback: () => void): number;
  cancelVideoFrameCallback?(handle: number): void;
};

/**
 * Essayage à la caméra en direct (`camera-tryon-v1`) : dialogue modal natif chargé à la demande. La caméra n'est demandée
 * qu'au clic sur « Activer la caméra » ; « Arrêter la caméra », la fermeture du dialogue ou le masquage de l'onglet
 * arrêtent la piste. Les images restent dans ce navigateur : ni envoi, ni enregistrement, hormis « Enregistrer l'image »
 * (PNG créé à la demande). Le maquillage est composé une fois à l'activation puis réutilisé à chaque image.
 */
export function CameraTryOn({
  getOverlay,
  onClose,
}: {
  getOverlay: () => Promise<MakeupOverlay>;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null),
    opener = useRef<Element | null>(null),
    startButton = useRef<HTMLButtonElement>(null);
  const video = useRef<HTMLVideoElement>(null),
    canvas = useRef<HTMLCanvasElement>(null),
    original = useRef<HTMLCanvasElement>(null),
    slider = useRef<HTMLInputElement>(null);
  const captureNextFrame = useRef(false);
  const frozenFrames = useRef<TryOnFrames | null>(null),
    frozenPreview = useRef<ImageData | null>(null),
    liveFullFrame = useRef<ImageData | null>(null);
  const stream = useRef<MediaStream | null>(null),
    detector = useRef<Detector | null>(null),
    composer = useRef<CameraFrameComposer | null>(null);
  const overlay = useRef<Promise<MakeupOverlay> | null>(null),
    loop = useRef<{ frame: number; video: boolean } | null>(null);
  const session = useRef<symbol | null>(null),
    lastTimestamp = useRef(0);
  const settings = useRef<DisplayedFrame & { adapt: boolean }>({ adapt: true, view: 'after', intensity: 100 });
  const [phase, setPhase] = useState<Phase>('idle'),
    [message, setMessage] = useState('');
  const [adapt, setAdapt] = useState(true),
    [view, setView] = useState<CameraView>('after'),
    [displayedFrame, setDisplayedFrame] = useState<DisplayedFrame | null>(null),
    [mirror, setMirror] = useState(true);
  const [intensity, setIntensity] = useState(100);
  const [split, setSplit] = useState(50);
  const [faceFound, setFaceFound] = useState(true),
    [fps, setFps] = useState(0);
  useLayoutEffect(() => {
    settings.current = { adapt, view, intensity };
  }, [adapt, view, intensity]);
  useLayoutEffect(() => {
    const target = canvas.current;
    if (phase !== 'frozen' || !target || !frozenFrames.current) return;
    frozenPreview.current = drawTryOnIntensity(
      target,
      frozenFrames.current,
      view === 'before' ? 0 : intensity,
      frozenPreview.current,
    );
  }, [phase, view, intensity]);
  useLayoutEffect(() => {
    const raw = original.current;
    const frame = frozenFrames.current?.before;
    if (phase !== 'frozen' || !raw || !frame) return;
    if (raw.width !== frame.width || raw.height !== frame.height) {
      raw.width = frame.width;
      raw.height = frame.height;
    }
    raw.getContext('2d')?.putImageData(frame, 0, 0);
    const focus = settings.current.view === 'compare' ? slider.current : startButton.current;
    focus?.focus({ preventScroll: true });
  }, [phase]);
  useEffect(() => {
    if (view === 'compare') slider.current?.focus({ preventScroll: true });
  }, [view]);

  const cancelLoop = () => {
    const handle = loop.current,
      element = video.current as VideoWithCallback | null;
    loop.current = null;
    if (!handle) return;
    if (handle.video) element?.cancelVideoFrameCallback?.(handle.frame);
    else cancelAnimationFrame(handle.frame);
  };
  /** Arrête la caméra et libère la piste ; le modèle et le calque restent prêts pour une reprise. */
  const releaseCamera = () => {
    session.current = null;
    captureNextFrame.current = false;
    cancelLoop();
    stream.current?.getTracks().forEach(track => {
      track.onended = null;
      track.stop();
    });
    stream.current = null;
    if (video.current) {
      video.current.pause();
      video.current.srcObject = null;
    }
    composer.current?.reset();
    liveFullFrame.current = null;
    setFps(0);
  };
  const stopCamera = (next?: string) => {
    releaseCamera();
    frozenFrames.current = frozenPreview.current = null;
    if (canvas.current) canvas.current.width = 1;
    setView('after');
    setDisplayedFrame(null);
    setPhase(current => (current === 'error' ? current : 'idle'));
    if (next !== undefined) setMessage(next);
  };

  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) {
      opener.current = document.activeElement;
      element.showModal();
    }
    startButton.current?.focus();
    const onVisibility = () => {
      if (document.hidden && session.current) stopCamera('Caméra arrêtée : l’onglet a été masqué.');
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      stopCamera();
      detector.current?.close();
      detector.current = null;
    };
    // stopCamera ne lit que des références.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const finish = () => {
    stopCamera();
    (opener.current as HTMLElement | null)?.focus?.();
    onClose();
  };
  const close = () => {
    const element = dialog.current;
    if (element?.open) element.close();
    else finish();
  };

  const start = async () => {
    if (phase === 'frozen') stopCamera();
    const id = Symbol();
    session.current = id;
    setFaceFound(true);

    if (!navigator.mediaDevices?.getUserMedia) {
      session.current = null;
      setPhase('error');
      setMessage(
        'Ce navigateur ne donne pas accès à la caméra sur cette page (connexion non sécurisée ou navigateur trop ancien).',
      );
      return;
    }
    setPhase('starting');
    setMessage('Autorisez la caméra dans la fenêtre du navigateur…');
    let media: MediaStream;
    try {
      media = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
      });
    } catch (error) {
      if (id === session.current) {
        session.current = null;
        setPhase('error');
        setMessage(cameraErrorMessage(error));
      }
      return;
    }
    if (id !== session.current) {
      media.getTracks().forEach(track => track.stop());
      return;
    }
    stream.current = media;
    if (document.hidden) {
      stopCamera('Caméra arrêtée : l’onglet a été masqué.');
      return;
    }
    const disconnected = () => {
      if (id !== session.current) return;
      stopCamera('La caméra a été déconnectée. Rebranchez-la, puis réessayez.');
      setPhase('error');
    };
    for (const track of media.getVideoTracks()) {
      if (track.readyState === 'ended') {
        disconnected();
        return;
      }
      track.onended = disconnected;
    }
    try {
      const element = video.current!;
      element.srcObject = media;
      await element.play();
      if (id !== session.current) return;
      setMessage('Préparation du suivi du visage…');
      overlay.current ??= getOverlay();
      overlay.current.catch(() => {
        overlay.current = null;
      });
      const [layer, face] = await Promise.all([overlay.current, canonicalFace()]);
      if (id !== session.current) return;
      if (!detector.current) {
        const tracker = await createDetector();
        if (id !== session.current) {
          tracker.close();
          return;
        }
        detector.current = tracker;
      }
      composer.current ??= new CameraFrameComposer(face, layer);
      composer.current.reset();
      run(id);
    } catch (error) {
      if (id !== session.current) return;
      const text = error instanceof Error ? error.message : String(error);
      stopCamera();
      setPhase('error');
      setMessage(
        /fetch|404|Failed to load|wasm/i.test(text)
          ? 'Le suivi du visage n’a pas pu être chargé. Vérifiez la connexion, puis réessayez.'
          : text,
      );
    }
  };

  const run = (id: symbol) => {
    const element = video.current as VideoWithCallback,
      target = canvas.current!,
      context = target.getContext('2d', { willReadFrequently: true })!;
    const host = dialog.current!,
      recent: { time: number; detect: number; compose: number }[] = [];
    let lastFrame: DisplayedFrame | null = null;
    let preview: ImageData | null = null;
    let found = true,
      shown = 0,
      frames = 0,
      faceFrames = 0,
      changed = 0,
      pixels = 0;
    const schedule = () => {
      loop.current = element.requestVideoFrameCallback
        ? { frame: element.requestVideoFrameCallback(tick), video: true }
        : { frame: requestAnimationFrame(tick), video: false };
    };
    const tick = () => {
      if (id !== session.current) return;
      try {
        drawFrame();
      } catch {
        stopCamera('Le traitement de l’image a été interrompu. Réessayez pour reprendre l’essayage.');
        detector.current?.close();
        detector.current = null;
        setPhase('error');
      }
    };
    const drawFrame = () => {
      if (!detector.current || !composer.current) return;
      if (element.readyState < 2 || !element.videoWidth) {
        schedule();
        return;
      }
      const { width, height } = processingSize(element.videoWidth, element.videoHeight);
      if (target.width !== width || target.height !== height) {
        target.width = width;
        target.height = height;
      }
      context.drawImage(element, 0, 0, width, height);
      const { view: frameView, adapt: adaptLight, intensity: amount } = settings.current;
      // Copier cette trame avant la pose pour que les deux côtés suivent exactement le même mouvement.
      const raw = original.current;
      if (frameView === 'compare' && raw) {
        if (raw.width !== width || raw.height !== height) {
          raw.width = width;
          raw.height = height;
        }
        raw.getContext('2d')!.drawImage(target, 0, 0);
      }
      const now = performance.now(),
        timestamp = Math.max(lastTimestamp.current + 1, Math.round(now));
      lastTimestamp.current = timestamp;
      const landmarks = detector.current.detectForVideo(target, timestamp).faceLandmarks[0] ?? null;
      if (captureNextFrame.current) {
        const before = context.getImageData(0, 0, width, height);
        if (!landmarks) {
          keepFrame({ before, after: before });
        } else {
          const after = new ImageData(before.data.slice(), width, height, { colorSpace: before.colorSpace });
          composer.current.process(after, landmarks, now / 1000, adaptLight);
          keepFrame({ before, after });
        }
        return;
      }
      const detected = performance.now();
      changed = 0;
      pixels = 0;
      liveFullFrame.current = null;
      if (landmarks && frameView !== 'before') {
        const image = context.getImageData(0, 0, width, height);
        if (amount > 0 && amount < 100) {
          if (!preview || preview.width !== width || preview.height !== height)
            preview = context.createImageData(image);
          preview.data.set(image.data);
        }
        ({ changed, pixels } = composer.current.process(image, landmarks, now / 1000, adaptLight));
        if (amount === 100) {
          context.putImageData(image, 0, 0);
        } else {
          // Figer doit pouvoir retrouver l’effet complet de cette trame, quel que soit le dosage affiché.
          if (frameView === 'compare') liveFullFrame.current = image;
          if (amount === 0) changed = 0;
          else if (preview) {
            mixTryOnIntensity({ before: preview, after: image }, amount, preview);
            context.putImageData(preview, 0, 0);
          }
        }
      }
      const done = performance.now();
      if (!frames) {
        setPhase('live');
        setMessage('Caméra active. Le maquillage suit votre visage.');
      }
      if (lastFrame?.view !== frameView || lastFrame.intensity !== amount) {
        lastFrame = { view: frameView, intensity: amount };
        setDisplayedFrame(lastFrame);
      }
      frames++;
      if (landmarks) faceFrames++;
      recent.push({ time: done, detect: detected - now, compose: done - detected });
      while (recent.length && done - recent[0]!.time > 1000) recent.shift();
      if (!!landmarks !== found) {
        found = !!landmarks;
        setFaceFound(found);
      }
      if (done - shown > 500) {
        shown = done;
        const rate = recent.length > 1 ? ((recent.length - 1) * 1000) / (done - recent[0]!.time) : 0;
        setFps(Math.round(rate));
        const mean = (key: 'detect' | 'compose') =>
          (recent.reduce((sum, entry) => sum + entry[key], 0) / recent.length).toFixed(1);
        // Mesures sur la dernière seconde, pour les bancs de preuve (aucune donnée d'image).
        Object.assign(host.dataset, {
          fps: rate.toFixed(1),
          frames: String(frames),
          faceFrames: String(faceFrames),
          detectMs: mean('detect'),
          composeMs: mean('compose'),
          changed: String(changed),
          pixels: String(pixels),
          size: `${width}x${height}`,
        });
      }
      schedule();
    };
    schedule();
  };

  const keepFrame = (frames: TryOnFrames) => {
    frozenFrames.current = frames;
    releaseCamera();
    setPhase('frozen');
    setMessage('Image figée. La caméra est arrêtée.');
  };

  const freeze = () => {
    if (!comparing) {
      captureNextFrame.current = true;
      return;
    }
    const target = canvas.current;
    const raw = original.current;
    const after = target?.getContext('2d');
    const before = raw?.getContext('2d');
    if (!target || !raw || !after || !before || raw.width !== target.width || raw.height !== target.height) return;
    const { width, height } = target;
    keepFrame({
      before: before.getImageData(0, 0, width, height),
      after: liveFullFrame.current ?? after.getImageData(0, 0, width, height),
    });
  };

  const save = (format: TryOnExportFormat) => {
    const source = canvas.current;
    if (!source || !canExport) return;
    const filename = CAMERA_EXPORT_NAMES[format];
    if (format === 'portrait') {
      saveTryOnPng(source, filename, { mirror });
      return;
    }
    const before = original.current;
    const range = slider.current;
    if (!comparing || !before || !range || before.width !== source.width || before.height !== source.height) return;
    saveTryOnPng(source, filename, {
      mirror,
      comparison: { before, curtain: format === 'curtain' ? range : undefined },
    });
  };

  const live = phase === 'live';
  const frozen = phase === 'frozen';
  const comparing = view === 'compare';
  const currentFrame = displayedFrame?.view === view && displayedFrame.intensity === intensity;
  const canExport = frozen || (live && currentFrame);
  return (
    <dialog
      ref={dialog}
      className="tutorial-dialog photo-tryon camera-tryon"
      aria-labelledby="camera-tryon-title"
      onClose={finish}
      onKeyDown={event => event.stopPropagation()}
      onClick={event => {
        if (event.target === event.currentTarget) close();
      }}
    >
      <div className="reset-heading">
        <h3 id="camera-tryon-title">Essayer en direct avec la caméra</h3>
        <button type="button" className="icon-button" aria-label="Fermer" onClick={close}>
          <X size={17} />
        </button>
      </div>
      <p className="microcopy">
        L’image de la caméra reste sur cet appareil : elle n’est ni envoyée, ni enregistrée. La caméra ne s’allume
        qu’après « Activer la caméra » et s’éteint à l’arrêt ou à la fermeture.
      </p>
      <div className="replay-controls">
        {live || phase === 'starting' ? (
          <button type="button" className="secondary-button" onClick={() => stopCamera('Caméra arrêtée.')}>
            <CameraOff size={16} aria-hidden="true" />
            Arrêter la caméra
          </button>
        ) : (
          <button
            ref={startButton}
            type="button"
            className="primary-button camera-tryon-start"
            onClick={() => {
              void start();
            }}
          >
            <Camera size={16} aria-hidden="true" />
            {phase === 'error' ? 'Réessayer' : frozen ? 'Reprendre le direct' : 'Activer la caméra'}
          </button>
        )}
        {(live || frozen) && (
          <>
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
              aria-pressed={comparing}
              onClick={() => setView(value => (value === 'compare' ? 'after' : 'compare'))}
            >
              <Columns2 size={16} aria-hidden="true" />
              Comparer
            </button>
            {live && (
              <button type="button" className="secondary-button" disabled={!currentFrame} onClick={freeze}>
                Figer l’image
              </button>
            )}
          </>
        )}
        {(live || frozen) &&
          (comparing ? (
            <TryOnExportMenu disabled={!canExport} save={save} />
          ) : (
            <button type="button" className="secondary-button" disabled={!canExport} onClick={() => save('portrait')}>
              <Download size={16} aria-hidden="true" />
              Enregistrer l’image
            </button>
          ))}
      </div>
      <p className="microcopy" role="status">
        {live && !faceFound ? 'Visage non détecté : placez-vous de face, bien éclairé.' : message}
      </p>
      <video ref={video} className="camera-tryon-video" playsInline muted aria-hidden="true" />
      <div className="photo-tryon-viewport camera-tryon-viewport" hidden={!live && !frozen}>
        <canvas
          ref={canvas}
          className={`photo-tryon-canvas camera-tryon-canvas ${mirror ? 'is-mirrored' : ''}`}
          hidden={!live && !frozen}
          role="img"
          aria-label={
            view === 'before' || intensity === 0 ? 'Image de la caméra sans maquillage' : 'Image de la caméra maquillée'
          }
        />
        {(comparing || frozen) && (
          <ComparisonCurtain slider={slider} position={{ value: split, onChange: setSplit }} hidden={!comparing}>
            <div className="comparison-image comparison-before" aria-hidden="true">
              <canvas ref={original} className={mirror ? 'is-mirrored' : undefined} />
            </div>
          </ComparisonCurtain>
        )}
      </div>
      {(live || frozen) && (
        <TryOnIntensity
          value={intensity}
          onChange={value => {
            setIntensity(value);
            if (view === 'before') setView('after');
          }}
        />
      )}
      <div className="photo-tryon-options">
        <label className="photo-tryon-adapt">
          <input type="checkbox" disabled={frozen} checked={adapt} onChange={event => setAdapt(event.target.checked)} />
          Adapter à la lumière de la pièce
        </label>
        <label className="photo-tryon-adapt">
          <input type="checkbox" checked={mirror} onChange={event => setMirror(event.target.checked)} />
          Effet miroir
        </label>
      </div>
      {live && (
        <p className="microcopy camera-tryon-rate">
          Cadence : {fps} images/s. Prototype : le cou et les cils ne sont pas couverts.
        </p>
      )}
    </dialog>
  );
}

async function createDetector() {
  const { FaceLandmarker, FilesetResolver } = await import('@mediapipe/tasks-vision');
  const wasm = await FilesetResolver.forVisionTasks(`${BASE}/wasm`);
  return (await FaceLandmarker.createFromOptions(wasm, {
    baseOptions: { modelAssetPath: `${BASE}/face_landmarker.task`, delegate: 'CPU' },
    runningMode: 'VIDEO',
    numFaces: 1,
  })) as unknown as Detector;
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
export default CameraTryOn;

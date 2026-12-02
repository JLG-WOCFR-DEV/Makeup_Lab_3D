// oxlint-disable-next-line import/default -- Vite exporte l’URL compilée pour ?worker&url.
import cameraWorkerUrl from './camera-landmarker-worker?worker&url';
import type { Landmark } from './photo-tryon';

export type CameraLandmarkerRequest = { kind: 'init' } | { kind: 'frame'; frame: ImageBitmap; timestamp: number };
export type CameraLandmarkerReply =
  | { kind: 'ready' }
  | { kind: 'frame'; landmarks: Landmark[] | null }
  | { kind: 'error'; message: string };

export function createCameraTracker() {
  let worker: Worker | undefined;
  let main: Awaited<ReturnType<(typeof import('./camera-landmarker'))['openCameraLandmarker']>> | undefined;
  let abort: (() => void) | undefined;
  let closed = false;

  // Une seule requête à la fois. La caméra attend la réponse avant de demander une nouvelle trame.
  const call = (target: Worker, message: CameraLandmarkerRequest) =>
    new Promise<Exclude<CameraLandmarkerReply, { kind: 'error' }>>((resolve, reject) => {
      const finish = () => {
        clearTimeout(timer);
        target.onmessage = target.onerror = target.onmessageerror = null;
        abort = undefined;
      };
      const fail = (error: Error) => {
        finish();
        reject(error);
      };
      const timer = setTimeout(() => fail(new Error('Le suivi du visage ne répond pas.')), 15000);
      abort = () => fail(new DOMException('Suivi du visage arrêté.', 'AbortError'));
      target.onmessage = (event: MessageEvent<CameraLandmarkerReply>) => {
        if (event.data.kind === 'error') {
          fail(new Error(event.data.message));
        } else {
          finish();
          resolve(event.data);
        }
      };
      target.onerror = target.onmessageerror = () => fail(new Error('Le suivi du visage a été interrompu.'));
      try {
        target.postMessage(message, message.kind === 'frame' ? [message.frame] : []);
      } catch (error) {
        if (message.kind === 'frame') message.frame.close();
        fail(error instanceof Error ? error : new Error(String(error)));
      }
    });

  const releaseWorker = () => {
    abort?.();
    worker?.terminate();
    worker = undefined;
  };
  const requireOpen = () => {
    if (closed) throw new DOMException('Suivi du visage arrêté.', 'AbortError');
  };
  const openMain = async () => {
    requireOpen();
    const { openCameraLandmarker } = await import('./camera-landmarker');
    requireOpen();
    const detector = await openCameraLandmarker();
    if (closed) detector.close();
    requireOpen();
    main = detector;
  };

  return {
    get backend() {
      return worker ? 'worker' : 'main';
    },
    async init() {
      if (
        typeof Worker === 'function' &&
        typeof OffscreenCanvas === 'function' &&
        typeof createImageBitmap === 'function'
      ) {
        // Un worker blob hérite de connect-src du document, y compris au chargement du modèle.
        const moduleUrl = new URL(cameraWorkerUrl, location.href).href;
        const entry = URL.createObjectURL(
          new Blob([`import ${JSON.stringify(moduleUrl)};`], { type: 'text/javascript' }),
        );
        try {
          worker = new Worker(entry, { type: 'module' });
          const response = await call(worker, { kind: 'init' });
          if (response.kind !== 'ready') throw new Error('Initialisation du suivi invalide.');
          return;
        } catch {
          releaseWorker();
        } finally {
          URL.revokeObjectURL(entry);
        }
      }
      await openMain();
    },
    async detect(canvas: HTMLCanvasElement, timestamp: number) {
      if (worker) {
        try {
          const frame = await createImageBitmap(canvas);
          if (!worker) {
            frame.close();
            throw new DOMException('Suivi du visage arrêté.', 'AbortError');
          }
          const response = await call(worker, { kind: 'frame', frame, timestamp });
          if (response.kind !== 'frame') throw new Error('Réponse de suivi invalide.');
          return response.landmarks;
        } catch {
          releaseWorker();
        }
      }
      if (!main) await openMain();
      return main!.detectForVideo(canvas, timestamp).faceLandmarks[0] ?? null;
    },
    close() {
      closed = true;
      releaseWorker();
      main?.close();
      main = undefined;
    },
  };
}

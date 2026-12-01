// Point d’entrée du cadre d’export. Ce Studio possède sa scène, ses uniformes et son historique.
import { Studio } from './studio';
import { DEFAULT_FACE_MOTION } from './face-motion';

type Source = Awaited<ReturnType<Studio['captureTimelapseSource']>>;
type Report = (message: string) => void;
export type RenderTimelapse = (source: Source, signal: AbortSignal, report: Report) => Promise<Blob>;
/** Historique visuel (lot 6) : vignette de l'étude après `count` gestes, livrée dès qu'elle est prête. */
export type RenderThumbnails = (
  source: Source,
  counts: readonly number[],
  signal: AbortSignal,
  deliver: (count: number, image: string) => void,
) => Promise<void>;
const wait = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

function recordFrames(frames: HTMLCanvasElement[], mimeType: string, signal: AbortSignal) {
  const canvas = document.createElement('canvas');
  canvas.width = 576;
  canvas.height = 720;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canevas vidéo indisponible.');
  context.drawImage(frames[0]!, 0, 0, canvas.width, canvas.height);
  const stream = canvas.captureStream(12);
  return new Promise<Blob>((resolve, reject) => {
    let recorder: MediaRecorder | undefined, timer: number | undefined;
    const chunks: Blob[] = [];
    const cleanup = () => {
      clearInterval(timer);
      signal.removeEventListener('abort', cancel);
      if (recorder?.state === 'recording') recorder.stop();
      stream.getTracks().forEach(track => track.stop());
    };
    const cancel = () => {
      cleanup();
      reject(new DOMException('Export annulé.', 'AbortError'));
    };
    try {
      signal.throwIfAborted();
      recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 2500000 });
      signal.addEventListener('abort', cancel, { once: true });
      recorder.ondataavailable = event => {
        if (event.data.size) chunks.push(event.data);
      };
      recorder.onerror = () => {
        cleanup();
        reject(new Error('L’encodage WebM a échoué.'));
      };
      recorder.onstop = () => {
        cleanup();
        if (chunks.length) resolve(new Blob(chunks, { type: 'video/webm' }));
        else reject(new Error('Le navigateur a produit une vidéo vide.'));
      };
      recorder.start();
      // Maintenir les deux extrémités, même pour une étude à un seul geste.
      let tick = 0;
      timer = window.setInterval(() => {
        const index = Math.min(frames.length - 1, Math.max(0, Math.floor((tick - 3) / 3)));
        context.drawImage(frames[index]!, 0, 0, canvas.width, canvas.height);
        if (++tick >= 3 * frames.length + 9) {
          clearInterval(timer);
          recorder!.stop();
        }
      }, 1000 / 12);
    } catch (error) {
      cleanup();
      reject(error);
    }
  });
}

/** Studio de portrait du cadre : sa propre scène et son historique, de face, sans mouvement ; le visage de la source. */
async function openPortrait(source: Source, signal: AbortSignal) {
  const { project, options, avatar } = structuredClone(source);
  const studio = new Studio(
    document.querySelector<HTMLDivElement>('#portrait')!,
    document.createElement('canvas'),
    {
      ...options,
      tool: 'orbit',
      view: 'material',
      before: false,
      zoneOutlines: 'off',
      hairMotion: false,
      jewelryMotion: false,
      faceMotion: { ...DEFAULT_FACE_MOTION, enabled: false, eyes: 'open' },
    },
    () => {},
  );
  const ready = async () => {
    for (;;) {
      signal.throwIfAborted();
      const { error, hairError, browError, hairLoading, browLoading } = studio.diagnostics();
      const problem = error || hairError || browError;
      if (problem) throw new Error(problem);
      if (studio.canMutate() && !hairLoading && !browLoading) return;
      await wait(25);
    }
  };
  try {
    signal.throwIfAborted();
    await studio.init();
    await ready();
    if (avatar === 'canonical') {
      const problem = await studio.switchAvatar('canonical');
      if (problem) throw new Error(problem);
      await ready();
    }
    if (project.faceProfile) studio.setFaceProfile(project.faceProfile);
    studio.view('front');
  } catch (error) {
    studio.dispose();
    throw error;
  }
  return { studio, ready, project };
}

const render: RenderTimelapse = async (source, signal, report) => {
  const mimeType =
    typeof MediaRecorder !== 'undefined' &&
    ['video/webm;codecs=vp8', 'video/webm;codecs=vp9', 'video/webm'].find(type => MediaRecorder.isTypeSupported(type));
  if (!mimeType || !HTMLCanvasElement.prototype.captureStream)
    throw new Error('Ce navigateur ne peut pas exporter de vidéo WebM.');
  const frames: HTMLCanvasElement[] = [];
  const { studio, ready, project } = await openPortrait(source, signal);
  const { look } = project,
    total = look.strokes.length;
  try {
    const steps = Math.max(1, Math.min(15, total));
    for (let i = 0; i <= steps; i++) {
      const count = Math.round((total * i) / steps);
      report(`Image ${i + 1} sur ${steps + 1} · ${count} gestes`);
      if (i === steps) await studio.loadProject(project);
      else await studio.showStyleChapter(look, count);
      await ready();
      frames.push(await studio.captureLookImages('video'));
      await wait(0);
    }
    report('Encodage WebM…');
    return await recordFrames(frames, mimeType, signal);
  } finally {
    for (const frame of frames) frame.width = frame.height = 0;
    studio.dispose();
  }
};
const renderThumbnails: RenderThumbnails = async (source, counts, signal, deliver) => {
  const { studio, ready, project } = await openPortrait(source, signal);
  const { look } = project,
    total = look.strokes.length,
    thumb = document.createElement('canvas');
  thumb.width = 96;
  thumb.height = 120;
  try {
    for (const count of counts) {
      signal.throwIfAborted();
      if (count >= total) await studio.loadProject(project);
      else await studio.showStyleChapter(look, count);
      await ready();
      const frame = await studio.captureLookImages('video');
      const context = thumb.getContext('2d');
      if (!context) throw new Error('Canevas de vignette indisponible.');
      context.drawImage(frame, 0, 0, thumb.width, thumb.height);
      frame.width = frame.height = 0;
      signal.throwIfAborted();
      deliver(count, thumb.toDataURL('image/jpeg', 0.82));
      await wait(0);
    }
  } finally {
    studio.dispose();
  }
};
Object.assign(window, { renderMakeupTimelapse: render, renderMakeupThumbnails: renderThumbnails });

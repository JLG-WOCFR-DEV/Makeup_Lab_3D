// Point d’entrée du cadre d’export. Ce Studio possède sa scène, ses uniformes et son historique.
import { Studio } from './studio';
import { DEFAULT_FACE_MOTION } from './face-motion';
import { drawReelFrame, planReelTimeline, reelShadeItems, type ReelResolutionId } from './reel-plan';
import { SHOOTING_BACKDROPS, createShootingBackdropTexture, type ShootingBackdropId } from './shooting-backdrop';

type Source = Awaited<ReturnType<Studio['captureTimelapseSource']>>;
type Report = (message: string) => void;
export interface ReelExportOptions {
  resolution?: ReelResolutionId;
  backdrop?: ShootingBackdropId;
  flash?: boolean;
}
export type RenderTimelapse = (source: Source, signal: AbortSignal, report: Report) => Promise<Blob>;
export type RenderReel = (
  source: Source,
  options: ReelExportOptions,
  signal: AbortSignal,
  report: Report,
) => Promise<Blob>;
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
    await studio.dressed;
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

function recordReelFrames(
  plan: ReturnType<typeof planReelTimeline>,
  stepFrames: HTMLCanvasElement[],
  revealFrames: HTMLCanvasElement[],
  title: string,
  shades: ReturnType<typeof reelShadeItems>,
  flash: boolean,
  mimeType: string,
  signal: AbortSignal,
) {
  const { width, height, fps, bitrate } = plan.preset;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canevas vidéo 9:16 indisponible.');
  const first = plan.frames[0]!;
  drawReelFrame(context, stepFrames[first.stepIndex]!, width, height, {
    title,
    shades,
    flashAlpha: 0,
    bannerAlpha: 0,
  });
  const stream = canvas.captureStream(fps);
  return new Promise<Blob>((resolve, reject) => {
    let recorder: MediaRecorder | undefined, timer: number | undefined;
    const chunks: Blob[] = [];
    const cleanup = () => {
      clearInterval(timer);
      signal.removeEventListener('abort', cancel);
      if (recorder?.state === 'recording') recorder.stop();
      stream.getTracks().forEach(track => track.stop());
      canvas.width = canvas.height = 0;
    };
    const cancel = () => {
      cleanup();
      reject(new DOMException('Export annulé.', 'AbortError'));
    };
    try {
      signal.throwIfAborted();
      recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: bitrate });
      signal.addEventListener('abort', cancel, { once: true });
      recorder.ondataavailable = event => {
        if (event.data.size) chunks.push(event.data);
      };
      recorder.onerror = () => {
        cleanup();
        reject(new Error('L’encodage Reel 9:16 WebM a échoué.'));
      };
      recorder.onstop = () => {
        cleanup();
        if (chunks.length) resolve(new Blob(chunks, { type: 'video/webm' }));
        else reject(new Error('Le navigateur a produit une vidéo vide.'));
      };
      recorder.start();
      let cursor = 0;
      timer = window.setInterval(() => {
        try {
          const spec = plan.frames[Math.min(cursor, plan.frames.length - 1)]!;
          const frame =
            spec.segment === 'reveal' && spec.revealIndex >= 0
              ? revealFrames[spec.revealIndex]!
              : stepFrames[spec.stepIndex]!;
          drawReelFrame(context, frame, width, height, {
            title,
            shades,
            flashAlpha: flash ? spec.flashAlpha : 0,
            bannerAlpha: spec.bannerAlpha,
          });
          if (++cursor >= plan.frames.length) {
            clearInterval(timer);
            timer = 0;
            if (recorder && recorder.state === 'recording') recorder.stop();
          }
        } catch (error) {
          cleanup();
          reject(error);
        }
      }, 1000 / fps);
    } catch (error) {
      cleanup();
      reject(error);
    }
  });
}

const renderReel: RenderReel = async (source, options, signal, report) => {
  const mimeType =
    typeof MediaRecorder !== 'undefined' &&
    ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'].find(type => MediaRecorder.isTypeSupported(type));
  if (!mimeType || !HTMLCanvasElement.prototype.captureStream)
    throw new Error('Ce navigateur ne peut pas exporter de vidéo WebM.');
  const resolution = options.resolution ?? '720p',
    flash = options.flash ?? true;
  const stepFrames: HTMLCanvasElement[] = [],
    revealFrames: HTMLCanvasElement[] = [];
  const { studio, ready, project } = await openPortrait(source, signal);
  const { look } = project;
  const plan = planReelTimeline(look.strokes.length, resolution);
  const shades = reelShadeItems(look);
  try {
    const backdropSpec = SHOOTING_BACKDROPS.find(b => b.id === (options.backdrop ?? 'none'));
    if (backdropSpec && backdropSpec.id !== 'none') {
      const texture = createShootingBackdropTexture(backdropSpec.id);
      if (texture) studio.setShootingBackdrop(texture, backdropSpec.blur);
    }
    // Capture haute définition ('photo') dans les deux résolutions : évite l'étirement 405 × 720 → 720 × 1280 en 9:16.
    const captureMode = 'photo';
    for (let i = 0; i < plan.captureCounts.length; i++) {
      signal.throwIfAborted();
      const count = plan.captureCounts[i]!;
      report(`Timelapse ${i + 1}/${plan.captureCounts.length} · ${count} gestes`);
      if (i === plan.captureCounts.length - 1) await studio.loadProject(project);
      else await studio.showStyleChapter(look, count);
      await ready();
      stepFrames.push(await studio.captureLookImages(captureMode));
      await wait(0);
    }
    for (let i = 0; i < plan.revealPoses.length; i++) {
      signal.throwIfAborted();
      const pose = plan.revealPoses[i]!;
      report(`Tour de tête Catwalk ${i + 1}/${plan.revealPoses.length}`);
      studio.setHeadPose(pose.yaw, pose.pitch);
      if (flash && i === 0) studio.triggerFlash(0.8);
      else studio.triggerFlash(0);
      revealFrames.push(await studio.captureLookImages(captureMode));
      await wait(0);
    }
    studio.triggerFlash(0);
    studio.setHeadPose(0, 0);
    report(`Encodage Reel 9:16 (${plan.preset.width} × ${plan.preset.height})…`);
    return await recordReelFrames(plan, stepFrames, revealFrames, look.title, shades, flash, mimeType, signal);
  } finally {
    for (const frame of stepFrames) frame.width = frame.height = 0;
    for (const frame of revealFrames) frame.width = frame.height = 0;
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
Object.assign(window, {
  renderMakeupTimelapse: render,
  renderMakeupReel: renderReel,
  renderMakeupThumbnails: renderThumbnails,
});

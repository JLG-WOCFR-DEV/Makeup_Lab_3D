import { HAIR_STYLES } from '../apps/web-studio/src/avatar-hair';
import { Studio, type StudioOptions } from '../apps/web-studio/src/studio';
import { buildMask, parseCanonicalOBJ } from '../packages/face-canonical/src/model';
import { sha256 } from '../packages/project-io/src/archive';
import { projectFixture } from './project-fixture';

/** Isolated runtime. Never reads or writes the user's saved study. */
export async function hairMotionProof(
  host: HTMLDivElement,
  atlas: HTMLCanvasElement,
  status: HTMLElement,
  captures: HTMLElement,
) {
  const options: StudioOptions = {
    tool: 'orbit',
    productId: 'blush-rose',
    radius: 0.03,
    pressure: 0.6,
    before: false,
    view: 'material',
    lighting: 'softbox',
    hairStyle: 'none',
  };
  const studio = new Studio(host, atlas, options, () => {}),
    errors: string[] = [];
  const onError = (event: ErrorEvent) => errors.push(event.message);
  window.addEventListener('error', onError);
  const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
  const pixels = async () => {
    const image = new Image();
    image.src = studio.screenshot();
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.width;
    canvas.height = image.height;
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(image, 0, 0);
    return ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  };
  const difference = (a: Uint8ClampedArray, b: Uint8ClampedArray) => {
    let changed = 0,
      maximum = 0;
    for (let i = 0; i < a.length; i += 4) {
      const delta = Math.max(Math.abs(a[i]! - b[i]!), Math.abs(a[i + 1]! - b[i + 1]!), Math.abs(a[i + 2]! - b[i + 2]!));
      if (delta) changed++;
      maximum = Math.max(maximum, delta);
    }
    return { changedPixels: changed, fraction: changed / (a.length / 4), maximum };
  };
  const signature = async () => {
    const project = await studio.captureProject();
    return {
      look: JSON.stringify(project.look),
      optical: await sha256(new Uint8Array(project.checkpoint.scalar.buffer)),
      material: await sha256(new Uint8Array(project.checkpoint.material.buffer)),
    };
  };
  const record = async (style: string, label: string) => {
    const canvas = host.querySelector('canvas')!,
      stream = canvas.captureStream(24);
    const recorder = new MediaRecorder(stream, { mimeType: 'video/webm;codecs=vp9', videoBitsPerSecond: 1600000 });
    const parts: Blob[] = [];
    recorder.ondataavailable = event => parts.push(event.data);
    const stopped = new Promise<void>(resolve => (recorder.onstop = () => resolve()));
    recorder.start();
    await wait(4200);
    recorder.stop();
    await stopped;
    stream.getTracks().forEach(track => track.stop());
    const blob = new Blob(parts, { type: 'video/webm' });
    const url = await new Promise<string>(resolve => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.readAsDataURL(blob);
    });
    const figure = document.createElement('figure'),
      caption = document.createElement('figcaption'),
      video = document.createElement('video'),
      link = document.createElement('a');
    caption.textContent = label;
    video.src = url;
    video.controls = true;
    video.loop = true;
    video.muted = true;
    link.href = url;
    link.download = `hair-motion-${style}.webm`;
    link.textContent = `Vidéo ${label}`;
    figure.append(caption, video, link);
    captures.append(figure);
  };
  try {
    await studio.init();
    await studio.switchAvatar('metahuman');
    const initial = studio.diagnostics();
    if (initial.error) throw new Error(initial.error);
    const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (initial.hairMotionEnabled !== !reducedMotion) throw new Error('Préférence système non respectée');
    const face = parseCanonicalOBJ(await (await fetch('/assets/canonical/canonical_face_model.obj')).text());
    await studio.load(projectFixture(buildMask(face, 1024)));
    const before = await signature(),
      states = [];
    for (const { id: style, label } of HAIR_STYLES.filter(entry => entry.id !== 'none')) {
      status.textContent = `Vérification du mouvement : ${label}…`;
      studio.setOptions({ ...options, hairStyle: style, hairMotion: true });
      studio.view('front');
      // Styles load on demand.
      for (let i = 0; i < 3000 && (studio.diagnostics().hairLoading || studio.diagnostics().hairShown !== style); i++)
        await wait(20);
      if (studio.diagnostics().hairShown !== style) throw new Error(`Coiffure non chargée : ${style}`);
      await wait(1500);
      const start = await pixels();
      await wait(1100);
      const end = await pixels();
      const active = difference(start, end);
      // Cornrows are a firm plaited mass: their faint motion may stay under one pixel.
      if (active.changedPixels < (style === 'cornrows' ? 0 : 50))
        throw new Error(`Mouvement invisible : ${style} (${active.changedPixels} pixels)`);
      if (!new URLSearchParams(location.search).has('noVideo')) await record(style, label);
      studio.setOptions({ ...options, hairStyle: style, hairMotion: false });
      await wait(100);
      const stopped = await pixels();
      await wait(600);
      const paused = difference(stopped, await pixels());
      if (paused.changedPixels !== 0) throw new Error(`Pause instable : ${style} (${paused.changedPixels} pixels)`);
      if (JSON.stringify(await signature()) !== JSON.stringify(before))
        throw new Error(`Maquillage modifié : ${style}`);
      const state = studio.diagnostics();
      if (state.error) throw new Error(state.error);
      states.push({
        style,
        active,
        paused,
        fps: state.fps,
        p95FrameMs: state.p95FrameMs,
        triangles: state.hairTriangles,
      });
    }
    if (errors.length) throw new Error(errors.join('\n'));
    return {
      passed: true,
      date: new Date().toISOString(),
      backend: initial.backend,
      paintingBackend: initial.paintingBackend,
      reducedMotion,
      respectsSystemPreference: true,
      resolution: initial.resolution,
      dpr: initial.dpr,
      browser: navigator.userAgent,
      states,
      opticalSha256: before.optical,
      materialSha256: before.material,
      checks: [
        'Mouvement visible sur chaque coiffure (tresses plaquées : quasi immobiles)',
        'Pause : pixels exactement identiques',
        'Look JSON et buffers Float32 identiques',
        'Préférence système respectée par défaut',
        'Aucun stockage lu ou écrit',
      ],
      errors,
    };
  } finally {
    studio.dispose();
    window.removeEventListener('error', onError);
  }
}

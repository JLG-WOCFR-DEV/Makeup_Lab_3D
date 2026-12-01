import * as THREE from 'three/webgpu';
import { Studio, type StudioOptions } from '../apps/web-studio/src/studio';
import type { AvatarSurface } from '../apps/web-studio/src/avatar-surface';
import { FACE_MOTION_CHANNELS, faceMotionSettings, type FaceMotionChannel } from '../apps/web-studio/src/face-motion';
import { METAHUMAN_FACES, type MetaHumanFaceId } from '../apps/web-studio/src/metahuman-faces';
import { applicationKit } from '../apps/web-studio/src/kit';
import { createStudyLook, setLookFlow } from '../packages/domain/src';
import { neutralFaceProfile, withFaceParameter } from '../packages/domain/src/face-profile';

const params = new URLSearchParams(location.search),
  sink = params.get('sink');
const host = document.querySelector<HTMLDivElement>('#stage')!,
  status = document.querySelector<HTMLElement>('#status')!;
let options: StudioOptions = {
  tool: 'orbit',
  productId: 'blush-rose',
  radius: 0.03,
  pressure: 0.6,
  before: false,
  view: 'material',
  lighting: 'softbox',
  hairStyle: (params.get('hair') as StudioOptions['hairStyle']) ?? 'none',
  hairMotion: false,
  brows: 'natural',
  metahumanFace: (params.get('face') as MetaHumanFaceId) ?? 'makeup-neutral',
  ...(params.has('live') ? { faceMotion: faceMotionSettings({ enabled: true }) } : {}),
};
const studio = new Studio(host, document.querySelector<HTMLCanvasElement>('#atlas')!, options, () => {});
const runtime = studio as unknown as {
  surface: AvatarSurface;
  camera: THREE.PerspectiveCamera;
  controls: { target: THREE.Vector3; update(): void };
  faceDirector: { weights: Float32Array };
  dirty: boolean;
};
const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
const weights = (pose: Partial<Record<FaceMotionChannel, number>>) =>
  Float32Array.from(FACE_MOTION_CHANNELS, id => pose[id] ?? 0);
const CLOSED = { blinkLeftOpen: 1, blinkLeftClosed: 1, blinkRightOpen: 1, blinkRightClosed: 1 };
const frames = async () => {
  await wait(120);
  studio.screenshot();
  await wait(120);
};
const save = async (name: string, body: Blob | string) => {
  if (sink) await fetch(`http://127.0.0.1:${sink}/save?name=${name}`, { method: 'POST', body });
};
const shot = async (name: string) => {
  await frames();
  await save(`${name}.png`, await (await fetch(studio.screenshot())).blob());
};
const landmark = (id: number) =>
  runtime.surface.root.localToWorld(
    (runtime.surface as unknown as { shapeAnchor(id: number): THREE.Vector3 }).shapeAnchor(id),
  );
function frame(view: 'face' | 'eyes' | 'lips' | 'eye-side') {
  const eye = landmark(33).lerp(landmark(133), 0.5),
    lips = landmark(61).lerp(landmark(291), 0.5);
  const target =
    view === 'lips' ? lips : view === 'face' ? new THREE.Vector3(0, 0, 2) : view === 'eyes' ? eye.clone().setX(0) : eye;
  const reach = view === 'face' ? 26 : view === 'lips' ? 11 : view === 'eyes' ? 13 : 8;
  runtime.controls.target.copy(target);
  runtime.camera.position
    .copy(target)
    .add(view === 'eye-side' ? new THREE.Vector3(-reach * 0.75, 0.4, reach * 0.65) : new THREE.Vector3(0, 0, reach));
  runtime.controls.update();
}
const pose = (values: Partial<Record<FaceMotionChannel, number>> | null) =>
  studio.pinFaceMotion(values ? weights(values) : null);
Object.assign(window, { __proof: { studio, runtime, wait, weights, CLOSED, pose, frame, shot, options } });
if (!params.has('auto'))
  studio
    .init()
    .then(() => {
      status.textContent = 'prêt';
    })
    .catch(error => {
      status.textContent = String(error);
    });

const PRESS = { lipsPress: 1 },
  POUT = { lipsPout: 0.85 };
async function gallery() {
  const report: Record<string, unknown> = {};
  await wait(1500);
  frame('face');
  pose({});
  await shot('face-neutral');
  pose(CLOSED);
  await shot('face-closed');
  pose(PRESS);
  await shot('face-press');
  pose(POUT);
  await shot('face-pout');
  frame('eyes');
  pose({});
  await shot('eyes-neutral');
  pose({ blinkLeftOpen: 0.5, blinkRightOpen: 0.5 });
  await shot('eyes-quarter');
  pose({ blinkLeftOpen: 1, blinkRightOpen: 1 });
  await shot('eyes-half');
  pose(CLOSED);
  await shot('eyes-closed');
  pose({ lookUp: 0.9 });
  await shot('eyes-up');
  frame('eye-side');
  pose({});
  await shot('side-neutral');
  pose(CLOSED);
  await shot('side-closed');
  frame('lips');
  pose({});
  await shot('lips-neutral');
  pose(PRESS);
  await shot('lips-press');
  pose({ lipsPress: 0.85, lipsRub: 0.55 });
  await shot('lips-rub');
  pose(POUT);
  await shot('lips-pout');
  pose({ softSmile: 0.4, jawRelax: 0.3 });
  await shot('lips-smile');
  report.errors = (window as unknown as { __errors: string[] }).__errors;
  report.error = studio.diagnostics().error;
  await save('gallery.json', JSON.stringify(report, null, 2));
  Object.assign(window, { __report: report, __done: 'gallery' });
}

const at = (id: FaceMotionChannel) => runtime.faceDirector.weights[FACE_MOTION_CHANNELS.indexOf(id)]!;
const set = (patch: Partial<StudioOptions>) => {
  options = { ...options, ...patch };
  studio.setOptions(options);
};
const canvas = () => host.querySelector('canvas')!;
const pointer = (type: string, x: number, y: number, buttons = 0) =>
  canvas().dispatchEvent(
    new PointerEvent(type, {
      pointerId: 7,
      pointerType: 'mouse',
      button: 0,
      buttons,
      clientX: x,
      clientY: y,
      bubbles: true,
    }),
  );
const project = (point: THREE.Vector3) => {
  const p = point.clone().project(runtime.camera),
    r = canvas().getBoundingClientRect();
  return { x: r.left + ((p.x + 1) / 2) * r.width, y: r.top + ((1 - p.y) / 2) * r.height };
};
async function sampleWeights(ms: number, ids: readonly FaceMotionChannel[]) {
  const peak = Object.fromEntries(ids.map(id => [id, 0])) as Record<string, number>;
  let blinks = 0,
    closed = false;
  const end = performance.now() + ms;
  while (performance.now() < end) {
    for (const id of ids) peak[id] = Math.max(peak[id]!, Math.abs(at(id)));
    const shut = at('blinkLeftClosed') > 0.5;
    if (shut && !closed) blinks++;
    closed = shut;
    await wait(12);
  }
  return { peak, blinks };
}
/** Temps réel jusqu'à une condition : WebGL2 compile ses shaders à chaque nouveau matériau et ralentit l'horloge. */
async function until(condition: () => boolean, ms: number) {
  const start = performance.now();
  while (!condition() && performance.now() - start < ms) await wait(16);
  return condition() ? Math.round(performance.now() - start) : null;
}
async function digest() {
  const project = await studio.captureProject(),
    hashes: string[] = [];
  for (const [name, value] of Object.entries(project)) {
    if (!ArrayBuffer.isView(value)) continue;
    const view = new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
    hashes.push(
      name +
        [...new Uint8Array(await crypto.subtle.digest('SHA-256', view))]
          .slice(0, 8)
          .map(n => n.toString(16).padStart(2, '0'))
          .join(''),
    );
  }
  return hashes.join(' ');
}

async function qualify() {
  const report: Record<string, unknown> = {},
    failures: string[] = [];
  const check = (ok: boolean, message: string) => {
    if (!ok) failures.push(message);
  };
  await wait(800);
  const kit = applicationKit(['fard-or-rose', 'lipstick-carmin', 'gloss-clear', 'blush-rose']),
    [fard, rouge, , blush] = kit.map(product => product.id) as [string, string, string, string];
  await studio.load(setLookFlow(createStudyLook(kit), false));
  canvas().setPointerCapture = () => {};
  canvas().releasePointerCapture = () => {};
  const live = faceMotionSettings({ enabled: true });
  set({ tool: 'orbit', faceMotion: live, radius: 0.016, brush: undefined, productId: blush });
  // 1. Micro-vie : clignements et regard, sans toucher au look ni au projet.
  frame('face');
  const look = JSON.stringify(studio.exportLook()),
    project0 = await digest();
  const idle = await sampleWeights(Number(params.get('idle') ?? 14000), [
    'blinkLeftClosed',
    'lookLeft',
    'lookRight',
    'lookUp',
    'lookDown',
    'breath',
    'softSmile',
    'browRaise',
    'softSquint',
    'jawRelax',
  ]);
  report.idle = idle;
  check(idle.blinks >= 1, 'Aucun clignement en 14 s');
  check(idle.peak.breath! > 0.1, 'Respiration absente');
  check(idle.peak.lookLeft! <= 0.46 && idle.peak.softSmile! < 0.5, 'Micro-vie trop ample');
  check(JSON.stringify(studio.exportLook()) === look, 'La micro-vie modifie le look');
  check((await digest()) === project0, 'La micro-vie modifie le projet');
  // 2. Étape paupières : les yeux se ferment, le geste atteint la paupière close.
  set({ tool: 'deposit', productId: fard });
  report.closedOnSelect = await until(() => at('blinkLeftClosed') > 0.99, 6000);
  check(report.closedOnSelect !== null, 'Yeux non fermés à la sélection du fard');
  frame('eye-side');
  await frames();
  await shot('q-fard-avant');
  const eye = landmark(33).lerp(landmark(133), 0.5),
    up = runtime.camera.up.clone().multiplyScalar(0.75);
  const from = project(
      eye
        .clone()
        .add(up)
        .add(new THREE.Vector3(0.9, 0, 0)),
    ),
    to = project(
      eye
        .clone()
        .add(up)
        .add(new THREE.Vector3(-1, 0, 0)),
    );
  const strokes = () => studio.exportLook().strokes.length,
    regions = new Set<string>();
  let first = strokes(),
    closedDuringStroke = 1;
  pointer('pointermove', from.x, from.y);
  report.closedOnArrival = await until(() => at('blinkLeftClosed') > 0.99, 6000);
  for (let pass = 0; pass < 6; pass++) {
    const y = pass * 6 - 15;
    pointer('pointermove', from.x, from.y + y);
    pointer('pointerdown', from.x, from.y + y, 1);
    for (let i = 1; i <= 14; i++) {
      pointer('pointermove', from.x + ((to.x - from.x) * i) / 14, from.y + y + ((to.y - from.y) * i) / 14, 1);
      regions.add(String(studio.diagnostics().region));
      closedDuringStroke = Math.min(closedDuringStroke, at('blinkLeftClosed'));
      await wait(8);
    }
    pointer('pointerup', to.x, to.y + y);
  }
  report.fardStrokes = strokes() - first;
  report.fardRegions = [...regions];
  check(strokes() > first, 'Aucun geste sur la paupière fermée');
  report.closedDuringStroke = closedDuringStroke;
  check(closedDuringStroke > 0.99, 'Yeux rouverts pendant le geste');
  await frames();
  await shot('q-fard-ferme');
  // 3. Pinceau parti : le regard revient et le fard reste sur la paupière.
  canvas().dispatchEvent(new PointerEvent('pointerleave', { pointerId: 7 }));
  await wait(2400);
  report.reopened = at('blinkLeftClosed');
  check(at('blinkLeftClosed') < 0.01, 'Yeux non rouverts après le départ du pinceau');
  await shot('q-fard-ouvert');
  // 4. Pinceau tout près de l'œil, hors étape paupières : aucun clignement sous la pointe.
  set({ productId: blush });
  frame('eyes');
  await frames();
  const near = project(
    landmark(33)
      .lerp(landmark(133), 0.5)
      .add(new THREE.Vector3(0, -0.9, 0)),
  );
  pointer('pointermove', near.x, near.y);
  await wait(200);
  const held = await sampleWeights(7000, ['blinkLeftOpen', 'blinkLeftClosed']);
  report.heldNearEye = held;
  check(held.peak.blinkLeftOpen! < 0.35, 'Clignement sous le pinceau');
  canvas().dispatchEvent(new PointerEvent('pointerleave', { pointerId: 7 }));
  // 5. Rouge puis départ : moue une seule fois, sans modifier le maquillage.
  set({ productId: rouge, radius: 0.018 });
  frame('lips');
  await frames();
  const left = project(landmark(61)),
    right = project(landmark(291)),
    middle = project(
      landmark(61)
        .lerp(landmark(291), 0.5)
        .add(new THREE.Vector3(0, -0.28, 0)),
    );
  first = strokes();
  pointer('pointermove', left.x + 30, middle.y);
  pointer('pointerdown', left.x + 30, middle.y, 1);
  for (let i = 1; i <= 16; i++) {
    pointer('pointermove', left.x + 30 + ((right.x - left.x - 60) * i) / 16, middle.y, 1);
    await wait(8);
  }
  pointer('pointerup', right.x - 30, middle.y);
  report.rougeStrokes = strokes() - first;
  check(strokes() > first, 'Aucun geste sur les lèvres');
  const quiet = await sampleWeights(900, ['lipsPress']);
  report.lipsWhileHovering = quiet.peak;
  check(quiet.peak.lipsPress! < 0.01, 'Moue sous le pinceau');
  canvas().dispatchEvent(new PointerEvent('pointerleave', { pointerId: 7 }));
  const painted = JSON.stringify(studio.exportLook());
  const lips = sampleWeights(3600, ['lipsPress', 'lipsPout', 'lipsRub']);
  await wait(1900);
  await shot('q-moue');
  const finish = await lips;
  report.lipFinish = finish.peak;
  check(finish.peak.lipsPress! > 0.8 && finish.peak.lipsPout! > 0.5, 'Moue absente après le rouge');
  report.lipRest = await until(() => at('lipsPress') === 0 && at('lipsPout') === 0, 5000);
  check(report.lipRest !== null, 'Lèvres non revenues au repos');
  check(JSON.stringify(studio.exportLook()) === painted, 'La moue modifie le look');
  await shot('q-rouge-repos');
  // 6. Interruption : un retour sur la bouche coupe la moue en moins de 300 ms.
  studio.playLipFinish();
  await wait(420);
  const hover = project(landmark(61).lerp(landmark(291), 0.5));
  set({ productId: rouge });
  pointer('pointermove', hover.x, hover.y);
  const abortStart = performance.now(),
    abortPeak = at('lipsPress');
  while (at('lipsPress') > 0.05 && performance.now() - abortStart < 1200) await wait(8);
  report.lipAbort = { peak: abortPeak, ms: Math.round(performance.now() - abortStart), left: at('lipsPress') };
  check(at('lipsPress') < 0.05, 'Moue non interrompue');
  canvas().dispatchEvent(new PointerEvent('pointerleave', { pointerId: 7 }));
  // 7. Animation coupée : plus de clignement, mais la pose fonctionnelle reste.
  set({ tool: 'orbit', faceMotion: { ...live, enabled: false } });
  await wait(900);
  const off = await sampleWeights(4500, ['blinkLeftClosed', 'lookLeft', 'breath']);
  report.off = off;
  check(off.blinks === 0 && off.peak.lookLeft! < 0.02, 'Micro-vie encore active');
  set({ tool: 'deposit', productId: fard });
  report.closedWithoutLife = await until(() => at('blinkLeftClosed') > 0.99, 6000);
  check(report.closedWithoutLife !== null, 'Pose des yeux perdue sans micro-vie');
  set({ tool: 'orbit', faceMotion: undefined });
  studio.pinFaceMotion(null);
  await frames();
  report.triangles = studio.diagnostics().triangles;
  report.fps = studio.diagnostics().fps;
  report.morphBytes = runtime.surface.faceRig?.bytes;
  report.failures = failures;
  report.errors = (window as unknown as { __errors: string[] }).__errors;
  report.error = studio.diagnostics().error;
  const tag = params.get('backend') === 'webgl' ? 'webgl' : params.get('paint') === 'cpu' ? 'cpu' : 'gpu';
  await save(`report-${tag}.json`, JSON.stringify(report, null, 2));
  Object.assign(window, { __report: report, __done: 'qualify' });
}
async function performanceRun() {
  await wait(1500);
  frame('face');
  const pick = (count: number) => {
    const ray = new THREE.Raycaster(),
      times: number[] = [];
    for (let i = 0; i < count; i++) {
      ray.setFromCamera(new THREE.Vector2(((i % 7) - 3) * 0.03, ((i % 5) - 2) * 0.05), runtime.camera);
      const start = performance.now();
      ray.intersectObject(runtime.surface.root, true);
      times.push(performance.now() - start);
    }
    times.sort((a, b) => a - b);
    return { median: +times[count >> 1]!.toFixed(2), p95: +times[Math.floor(count * 0.95)]!.toFixed(2) };
  };
  const cache = () =>
    (runtime as unknown as { lighting: { shadowCache: { updates: number; hits: number } } }).lighting.shadowCache;
  const measure = async () => {
    await wait(1800);
    const a = studio.diagnostics(),
      u = cache().updates,
      h = cache().hits;
    await wait(4200);
    const b = studio.diagnostics();
    return {
      fps: +b.fps.toFixed(1),
      p95FrameMs: +b.p95FrameMs.toFixed(1),
      resolution: a.resolution,
      shadowUpdates: cache().updates - u,
      shadowHits: cache().hits - h,
    };
  };
  const report: Record<string, unknown> = {};
  await wait(20000); // Les fibres de cheveux se construisent en tâche de fond : mesurer après stabilisation.
  report.pickingRest = pick(60);
  report.staticFrames = await measure();
  const live = faceMotionSettings({ enabled: true });
  set({ faceMotion: live });
  report.liveFrames = await measure();
  report.pickingLive = pick(60);
  set({ faceMotion: undefined });
  studio.pinFaceMotion(null);
  report.staticAgain = await measure();
  set({ faceMotion: live });
  studio.pinFaceMotion(null);
  report.liveAgain = await measure();
  pose({ ...CLOSED, breath: 0.4, softSmile: 0.1, softSquint: 0.1, jawRelax: 0.14 });
  await wait(200);
  report.pickingClosed = pick(60);
  report.shadow = (runtime as unknown as { shadowCache?: { updates: number; hits: number } }).shadowCache ?? null;
  report.memory = { morphFileBytes: runtime.surface.faceRig?.bytes, avatarBytes: studio.diagnostics().avatarBytes };
  report.errors = (window as unknown as { __errors: string[] }).__errors;
  await save('performance.json', JSON.stringify(report, null, 2));
  Object.assign(window, { __report: report, __done: 'performance' });
}
async function faces() {
  const report: Record<string, unknown> = {};
  await wait(800);
  frame('face');
  for (const { id } of METAHUMAN_FACES) {
    await studio.switchAvatar('metahuman', id);
    await wait(1200);
    frame('face');
    pose(CLOSED);
    await shot(`f-${id}-closed`);
    pose({ lipsPress: 1 });
    await frames();
    pose({ lipsPout: 0.85 });
    await shot(`f-${id}-pout`);
    pose({});
    await frames();
  }
  await studio.switchAvatar('metahuman', 'makeup-neutral');
  await wait(1000);
  frame('eyes');
  const extremes: [string, number][] = [
    ['eyeSize', 1],
    ['eyeSize', -1],
    ['eyeRoundness', 1],
    ['upperLidDrop', 1],
    ['lidHood', 1],
    ['eyeProjection', 1],
    ['eyeTilt', 1],
  ];
  for (const [control, value] of extremes) {
    studio.setFaceProfile(withFaceParameter(neutralFaceProfile(), control as never, value));
    pose({});
    await shot(`m-${control}-${value}-open`);
    pose(CLOSED);
    await shot(`m-${control}-${value}`);
  }
  studio.setFaceProfile(neutralFaceProfile());
  report.errors = (window as unknown as { __errors: string[] }).__errors;
  report.error = studio.diagnostics().error;
  await save('faces.json', JSON.stringify(report));
  Object.assign(window, { __report: report, __done: 'faces' });
}
if (params.has('auto'))
  studio.init().then(async () => {
    try {
      while (!studio.diagnostics().ready && !studio.diagnostics().error) await wait(100);
      await (params.has('qualify')
        ? qualify()
        : params.has('faces')
          ? faces()
          : params.has('performance')
            ? performanceRun()
            : gallery());
    } catch (error) {
      await save('failure.json', JSON.stringify({ error: String(error) }));
      Object.assign(window, {
        __report: String((error as Error).stack ?? error),
        __done: params.has('qualify')
          ? 'qualify'
          : params.has('faces')
            ? 'faces'
            : params.has('performance')
              ? 'performance'
              : 'gallery',
      });
    }
  });

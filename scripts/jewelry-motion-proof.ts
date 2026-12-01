import * as THREE from 'three/webgpu';
import { Studio, type StudioOptions } from '../apps/web-studio/src/studio';
import type { AvatarSurface } from '../apps/web-studio/src/avatar-surface';
import { jewelrySettings } from '../apps/web-studio/src/jewelry';
import { JEWELRY_MOTION } from '../apps/web-studio/src/jewelry-motion';
import { neutralFaceProfile, withFaceParameter } from '../packages/domain/src/face-profile';
import { METAHUMAN_FACES } from '../apps/web-studio/src/metahuman-faces';
import { historyFixture } from './history-proof';

// Le navigateur intégré suspend rAF quand son panneau est replié. L'horloge de
// visibilité du harness est explicite ; le gestionnaire réel du Studio est exercé.
let hidden = false;
Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
const visibility = (value: boolean) => {
  hidden = value;
  document.dispatchEvent(new Event('visibilitychange'));
};
const params = new URLSearchParams(location.search),
  sink = params.get('sink');
const tag = params.get('backend') === 'webgl' ? 'webgl' : params.get('paint') === 'cpu' ? 'gpu-cpu' : 'gpu';
const host = document.querySelector<HTMLDivElement>('#stage')!,
  status = document.querySelector<HTMLElement>('#status')!;
const settings = jewelrySettings({
  ...jewelrySettings(),
  slots: {
    leftLobe1: 'drop',
    rightLobe1: 'bar-drop',
    leftLobe2: 'stud',
    rightLobe2: 'stud',
    leftNostril: 'stud',
    septum: 'horseshoe',
  },
  individual: { leftLobe1: { metal: 'gold', size: 1.2 }, rightLobe1: { metal: 'silver', size: 1.1 } },
});
const options: StudioOptions = {
  tool: 'orbit',
  productId: 'blush-rose',
  radius: 0.03,
  pressure: 0.6,
  before: false,
  view: 'material',
  lighting: 'softbox',
  hairStyle: 'none',
  hairMotion: false,
  brows: 'none',
  jewelry: settings,
};
const studio = new Studio(host, document.querySelector<HTMLCanvasElement>('#atlas')!, options, () => {});
const runtime = studio as unknown as {
  surface: AvatarSurface;
  camera: THREE.PerspectiveCamera;
  controls: { target: THREE.Vector3; update(): void };
};
const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
function play(value: boolean) {
  options.jewelryMotion = value;
  studio.setOptions({ ...options });
}
function focus(side: 'left' | 'right') {
  const target = runtime.surface
    .jewelry!.anchors.get(side === 'left' ? 'leftLobe1' : 'rightLobe1')!
    .sample()
    .position.clone();
  target.y -= 0.008;
  runtime.controls.target.copy(runtime.surface.root.localToWorld(target.clone()));
  runtime.camera.position.copy(
    runtime.surface.root.localToWorld(target.add(new THREE.Vector3(side === 'left' ? 0.075 : -0.075, 0, 0.1))),
  );
  runtime.controls.update();
}
const pieces = () => runtime.surface.jewelry!.root.children as THREE.Mesh[];
const pendants = () => pieces().flatMap(mesh => mesh.children as THREE.Mesh[]);
const matrices = () => JSON.stringify(pendants().map(mesh => mesh.matrixWorld.toArray()));
const attachments = () => JSON.stringify(pieces().map(mesh => mesh.matrixWorld.toArray()));
const post = async (name: string, body: Blob | string) => {
  if (sink && /^\d{4,5}$/.test(sink))
    await fetch(`http://127.0.0.1:${sink}/save?name=${tag}-${name}`, { method: 'POST', body });
};
const settle = async () => {
  await wait(150);
  studio.screenshot();
  await wait(200);
  studio.screenshot();
};
const shot = async (name: string) => {
  const data = studio.screenshot();
  await post(name + '.png', await (await fetch(data)).blob());
  return data;
};
function sameBits(a: Float32Array, b: Float32Array) {
  const aa = new Uint32Array(a.buffer, a.byteOffset, a.length),
    bb = new Uint32Array(b.buffer, b.byteOffset, b.length);
  return aa.length === bb.length && aa.every((value, i) => value === bb[i]);
}
async function record(name: string) {
  const canvas = host.querySelector('canvas')!,
    stream = canvas.captureStream(30);
  const recorder = new MediaRecorder(stream, { mimeType: 'video/webm;codecs=vp9', videoBitsPerSecond: 3000000 });
  const parts: Blob[] = [];
  recorder.ondataavailable = event => parts.push(event.data);
  const stopped = new Promise<void>(resolve => {
    recorder.onstop = () => resolve();
  });
  recorder.start();
  await wait(5000);
  recorder.stop();
  await stopped;
  stream.getTracks().forEach(track => track.stop());
  const data = await new Promise<string>(resolve => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.readAsDataURL(new Blob(parts, { type: 'video/webm' }));
  });
  await post(name + '-video.json', JSON.stringify({ data }));
  const video = document.createElement('video');
  video.src = data;
  video.controls = true;
  video.muted = true;
  video.loop = true;
  document.querySelector('#captures')!.append(video);
}
async function qualify() {
  const failures: string[] = [],
    rows: unknown[] = [];
  const check = (condition: boolean, message: string) => {
    if (!condition) failures.push(message);
  };
  try {
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    check(studio.diagnostics().jewelryMotionEnabled === !reduced, 'Préférence système non respectée par défaut');
    await studio.load(historyFixture(2));
    const before = await studio.captureProject(),
      look = JSON.stringify(studio.exportLook());
    play(true);
    focus('left');
    await wait(1800);
    const fixed = attachments(),
      first = await shot('goutte-debut'),
      pose = matrices();
    await wait(650);
    const second = await shot('goutte-fin');
    check(first !== second && pose !== matrices(), 'Mouvement goutte absent');
    check(fixed === attachments(), 'Attaches mobiles au repos');
    if (tag === 'gpu') await record('goutte');
    focus('right');
    await settle();
    const barStart = await shot('barrette-debut');
    await wait(650);
    const barEnd = await shot('barrette-fin');
    check(barStart !== barEnd, 'Mouvement barrette absent');
    if (tag === 'gpu') await record('barrette');
    play(false);
    await settle();
    const frozen = await shot('pause'),
      frozenMatrices = matrices();
    await wait(700);
    check(frozen === studio.screenshot() && frozenMatrices === matrices(), 'Pause non pixel-identique');
    play(true);
    await wait(300);
    check(matrices() !== frozenMatrices, 'Reprise immobile');
    visibility(true);
    await settle();
    const background = studio.screenshot(),
      backgroundPose = matrices();
    await wait(700);
    check(
      background === studio.screenshot() && backgroundPose === matrices(),
      'Animation active en arrière-plan simulé',
    );
    visibility(false);
    await wait(300);
    check(matrices() !== backgroundPose, 'Retour de visibilité immobile');
    play(false);
    await settle();
    for (const face of METAHUMAN_FACES) {
      status.textContent = `Attaches et mouvement : ${face.label}`;
      if (runtime.surface.metahumanFace !== face.id) await studio.switchAvatar('metahuman', face.id);
      const profile = withFaceParameter(withFaceParameter(neutralFaceProfile(), 'faceLength', -0.9), 'faceWidth', 1);
      studio.setFaceProfile(profile);
      focus('left');
      play(true);
      await wait(300);
      const fixedBefore = attachments();
      await wait(300);
      check(fixedBefore === attachments(), `${face.id}: attaches animées`);
      play(false);
      await settle();
      const bentPose = matrices();
      studio.undoFace();
      studio.redoFace();
      await settle();
      check(bentPose === matrices(), `${face.id}: historique de forme change le balancement`);
      let pivotError = 0;
      for (const mesh of pendants()) {
        const carrier = mesh.parent!,
          id = carrier.name.replace('jewelry_', '') as 'leftLobe1' | 'rightLobe1';
        pivotError = Math.max(
          pivotError,
          carrier.position.distanceTo(runtime.surface.jewelry!.anchors.get(id)!.sample().position),
        );
        pivotError = Math.max(
          pivotError,
          mesh.position
            .clone()
            .applyMatrix4(carrier.matrixWorld)
            .distanceTo(mesh.getWorldPosition(new THREE.Vector3())),
        );
      }
      check(pivotError < 1e-12, `${face.id}: dérive d'attache`);
      rows.push({
        face: face.id,
        pendants: runtime.surface.jewelry!.pendantCount,
        pivotError,
        fixed: fixedBefore === attachments(),
      });
      if (face.id === 'makeup-neutral' || face.id === 'asha') await shot(face.id + '-forme');
      studio.setFaceProfile(neutralFaceProfile());
    }
    await studio.switchAvatar('metahuman', 'makeup-neutral');
    focus('left');
    // Changements de taille et de métal pendant le mouvement : la pose reste continue.
    play(true);
    await wait(1600);
    play(false);
    await settle();
    const rotations = pendants().map(mesh => mesh.quaternion.clone());
    options.jewelry = jewelrySettings({
      ...settings,
      individual: { ...settings.individual, leftLobe1: { metal: 'rose', size: 1.5 } },
    });
    studio.setOptions({ ...options });
    check(
      pendants().every((mesh, i) => mesh.quaternion.equals(rotations[i]!)),
      'Changer taille/métal réinitialise le balancement',
    );
    await settle();
    await shot('taille-150');
    const after = await studio.captureProject();
    const unchangedFields =
      sameBits(before.checkpoint.scalar, after.checkpoint.scalar) &&
      sameBits(before.checkpoint.material, after.checkpoint.material) &&
      sameBits(before.checkpoint.brush!.values, after.checkpoint.brush!.values);
    check(unchangedFields, 'Champs ou réserves modifiés');
    check(look === JSON.stringify(studio.exportLook()), 'Look modifié');
    check(!studio.diagnostics().error, studio.diagnostics().error ?? 'Erreur moteur');
    const report = {
      model: JEWELRY_MOTION,
      checkedAt: new Date().toISOString(),
      passed: !failures.length,
      backend: studio.diagnostics().backend,
      painting: studio.diagnostics().paintingBackend,
      reducedMotion: reduced,
      visibilityTest: 'document.hidden simulé + événement visibilitychange réel',
      pausePixelIdentical: frozen === background || !failures.includes('Pause non pixel-identique'),
      unchangedFields,
      unchangedLook: look === JSON.stringify(studio.exportLook()),
      rows,
      failures,
    };
    document.querySelector('#report')!.textContent = JSON.stringify(report, null, 2);
    await post('report.json', JSON.stringify(report, null, 2));
    status.textContent = report.passed ? 'Contrôles réussis.' : 'Échec des contrôles.';
  } catch (error) {
    status.textContent = String(error);
    await post(
      'error.json',
      JSON.stringify({ error: String(error), stack: error instanceof Error ? error.stack : null }),
    );
  }
}
function button(label: string, action: () => void) {
  const b = document.createElement('button');
  b.textContent = label;
  b.onclick = action;
  document.querySelector('#controls')!.append(b);
}
try {
  await studio.init();
  if (studio.diagnostics().error) throw new Error(studio.diagnostics().error!);
  button('Goutte', () => focus('left'));
  button('Barrette', () => focus('right'));
  button('Animer', () => play(true));
  button('Pause', () => play(false));
  button('Qualifier', () => {
    void qualify();
  });
  focus('left');
  status.textContent = 'Prêt';
  if (params.has('audit')) await qualify();
} catch (error) {
  status.textContent = String(error);
}
if (import.meta.hot) import.meta.hot.dispose(() => studio.dispose());

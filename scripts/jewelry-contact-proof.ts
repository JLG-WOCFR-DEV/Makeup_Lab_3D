import * as THREE from 'three/webgpu';
import { Studio, type StudioOptions } from '../apps/web-studio/src/studio';
import type { AvatarSurface } from '../apps/web-studio/src/avatar-surface';
import { jewelrySettings } from '../apps/web-studio/src/jewelry';
import {
  JEWELRY_CONTACT,
  JewelryCollision,
  type ContactProbe,
  type PendantFit,
} from '../apps/web-studio/src/jewelry-collision';
import { IMPORTED_JEWELRY, modeledJewelry, loadAllJewelry } from '../apps/web-studio/src/jewelry-import';
import type { HairStyleId } from '../apps/web-studio/src/avatar-hair';
import { neutralFaceProfile, withFaceParameter } from '../packages/domain/src/face-profile';
import { METAHUMAN_FACES } from '../apps/web-studio/src/metahuman-faces';
import { historyFixture } from './history-proof';
// Parcours synchrones : toutes les géométries sont lues d'abord.
await loadAllJewelry();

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
const blender = params.has('blender');
if (blender) {
  document.title = 'Bijoux Blender — contacts';
  document.querySelector('h1')!.textContent = document.title;
}
const tag = params.get('backend') === 'webgl' ? 'webgl' : params.get('paint') === 'cpu' ? 'gpu-cpu' : 'gpu';
const host = document.querySelector<HTMLDivElement>('#stage')!,
  status = document.querySelector<HTMLElement>('#status')!;
const settings = jewelrySettings({
  ...jewelrySettings(),
  slots: {
    leftLobe1: blender ? 'atelier-pear' : 'grab3d-drop',
    rightLobe1: blender ? 'atelier-crossover' : 'bar-drop',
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
    await studio.load(historyFixture(2));
    const before = await studio.captureProject(),
      look = JSON.stringify(studio.exportLook());
    play(true);
    focus('left');
    await wait(1800);
    const fixed = attachments(),
      first = await shot('importe-debut'),
      pose = matrices();
    const rigid = JSON.stringify(pendants().at(-1)!.quaternion.toArray());
    await wait(650);
    const second = await shot('importe-fin');
    check(first !== second && pose !== matrices(), 'Mouvement du modèle importé absent');
    check(fixed === attachments(), 'Attaches mobiles au repos');
    if (blender) check(rigid === JSON.stringify(pendants().at(-1)!.quaternion.toArray()), 'Créole rigide animée');
    if (tag === 'gpu') await record('importe');
    play(false);
    await settle();
    const frozen = await shot('pause');
    await wait(650);
    const pausePixelIdentical = frozen === studio.screenshot();
    check(pausePixelIdentical, 'Pause non pixel-identique');
    if (blender) {
      focus('right');
      await settle();
      await shot('croisee-argent');
      focus('left');
    }
    for (const face of METAHUMAN_FACES) {
      status.textContent = `Contacts : ${face.label}`;
      if (runtime.surface.metahumanFace !== face.id) await studio.switchAvatar('metahuman', face.id);
      // Cinq coiffures réelles sur le neutre ; tous les visages en cheveux libres.
      const styles: HairStyleId[] =
        face.id === 'makeup-neutral' ? ['none', 'pixie', 'bun', 'bob', 'waves', 'long-straight'] : ['none'];
      for (const hair of styles) {
        options.hairStyle = hair;
        options.hairMotion = true;
        studio.setOptions({ ...options });
        await runtime.surface.setHair(hair);
        await settle();
        const profile = withFaceParameter(
          withFaceParameter(withFaceParameter(neutralFaceProfile(), 'faceLength', -0.9), 'faceWidth', 1),
          'headWidth',
          -0.7,
        );
        studio.setFaceProfile(profile);
        focus('left');
        play(true);
        await wait(350);
        const fixedBefore = attachments();
        await wait(350);
        check(fixedBefore === attachments(), `${face.id}/${hair}: attaches animées`);
        play(false);
        options.hairMotion = false;
        studio.setOptions({ ...options });
        await settle();
        const bentPose = matrices();
        studio.undoFace();
        studio.redoFace();
        await settle();
        check(bentPose === matrices(), `${face.id}/${hair}: historique instable`);
        let pivotError = 0;
        const jewelry = runtime.surface.jewelry!;
        const state = jewelry as unknown as {
          collision: JewelryCollision;
          pieces: Map<string, { mesh: THREE.Mesh; pendant?: THREE.Mesh; probes?: ContactProbe[]; fit?: PendantFit }>;
        };
        let certified = 0;
        for (const piece of state.pieces.values())
          if (piece.pendant) {
            const carrier = piece.mesh,
              mesh = piece.pendant,
              id = carrier.name.replace('jewelry_', '') as 'leftLobe1' | 'rightLobe1';
            pivotError = Math.max(pivotError, carrier.position.distanceTo(jewelry.anchors.get(id)!.sample().position));
            pivotError = Math.max(
              pivotError,
              mesh.position
                .clone()
                .applyMatrix4(carrier.matrixWorld)
                .distanceTo(mesh.getWorldPosition(new THREE.Vector3())),
            );
            const matrix = runtime.surface.root.matrixWorld.clone().invert().multiply(carrier.matrixWorld),
              fit = piece.fit!;
            const safe = state.collision.clear(
              piece.probes!,
              matrix,
              mesh.position,
              matrix.getMaxScaleOnAxis(),
              fit.rotation,
              fit.gain,
            );
            check(mesh.visible, `${face.id}/${hair}: corps masqué`);
            check(
              state.collision.measure(piece.probes!, matrix, mesh.position, matrix.getMaxScaleOnAxis(), mesh.quaternion)
                .skin < 1e-7,
              `${face.id}/${hair}: contact peau`,
            );
            if (safe && mesh.visible) certified++;
          }
        check(pivotError < 1e-12, `${face.id}/${hair}: dérive d’attache`);
        check(!runtime.surface.hairError, `${face.id}/${hair}: ${runtime.surface.hairError}`);
        rows.push({ face: face.id, hair, pivotError, certified, ...jewelry.contactStats });
        await shot(face.id + '-' + hair);
        studio.setFaceProfile(neutralFaceProfile());
      }
    }
    options.hairStyle = 'none';
    studio.setOptions({ ...options });
    await studio.switchAvatar('metahuman', 'makeup-neutral');
    await runtime.surface.setHair('none');
    focus('left');
    options.jewelry = jewelrySettings({
      ...settings,
      individual: { ...settings.individual, leftLobe1: { metal: 'rose', size: 1.5 } },
    });
    studio.setOptions({ ...options });
    await settle();
    await shot('importe-rose-150');
    const after = await studio.captureProject();
    const unchangedFields =
      sameBits(before.checkpoint.scalar, after.checkpoint.scalar) &&
      sameBits(before.checkpoint.material, after.checkpoint.material) &&
      sameBits(before.checkpoint.brush!.values, after.checkpoint.brush!.values);
    check(unchangedFields, 'Champs ou réserves modifiés');
    check(look === JSON.stringify(studio.exportLook()), 'Look modifié');
    check(!studio.diagnostics().error, studio.diagnostics().error ?? 'Erreur moteur');
    if (blender) {
      options.jewelry = jewelrySettings({
        ...settings,
        individual: { leftLobe1: { metal: 'black', size: 0.6 }, rightLobe1: { metal: 'gold', size: 1.5 } },
      });
      studio.setOptions({ ...options });
      focus('right');
      await settle();
      await shot('croisee-or-150');
    }
    const report = {
      model: JEWELRY_CONTACT,
      imported: blender
        ? modeledJewelry().filter(model => Object.values(settings.slots).some(style => model.model === `${style}-v1`))
        : IMPORTED_JEWELRY,
      checkedAt: new Date().toISOString(),
      passed: !failures.length,
      backend: studio.diagnostics().backend,
      painting: studio.diagnostics().paintingBackend,
      pausePixelIdentical,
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
  button(blender ? 'Cristal poire' : 'Perle et pierre', () => focus('left'));
  button(blender ? 'Créole croisée' : 'Barrette', () => focus('right'));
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

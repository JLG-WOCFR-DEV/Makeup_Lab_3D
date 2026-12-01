import * as THREE from 'three/webgpu';
import { Studio, type StudioOptions } from '../apps/web-studio/src/studio';
import type { AvatarSurface } from '../apps/web-studio/src/avatar-surface';
import { FACE_PORTRAITS, FACE_PORTRAITS_V1, facePortrait } from '../packages/domain/src/face-portraits';
import { completeFaceProfile, neutralFaceProfile, withFaceParameter } from '../packages/domain/src/face-profile';
import { buildMask, parseCanonicalOBJ } from '../packages/face-canonical/src/model';
import { decodeProject, encodeProject, sha256 } from '../packages/project-io/src/archive';
import { projectFixture } from './project-fixture';

const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
const check = (ok: unknown, message: string) => {
  if (!ok) throw new Error(message);
};
export async function run() {
  const params = new URLSearchParams(location.search),
    sink = params.get('sink'),
    tag = params.get('tag') ?? 'gpu';
  const host = document.querySelector<HTMLDivElement>('#stage')!;
  let options: StudioOptions = {
    tool: 'orbit',
    productId: 'blush-rose',
    radius: 0.03,
    pressure: 0.6,
    before: params.has('compare'),
    view: 'material',
    lighting: 'softbox',
    hairStyle: 'none',
    hairMotion: false,
    brows: 'natural',
    skinShading: true,
    eyeShading: true,
    eyeColor: 'blue',
  };
  const studio = new Studio(host, document.querySelector<HTMLCanvasElement>('#atlas')!, options, () => {});
  const runtime = studio as unknown as {
    surface: AvatarSurface;
    renderer: THREE.WebGPURenderer;
    camera: THREE.PerspectiveCamera;
    controls: { target: THREE.Vector3; minAzimuthAngle: number; maxAzimuthAngle: number; update(): void };
  };
  const errors: string[] = [],
    shots: { label: string; image: HTMLImageElement; group: string }[] = [];
  const post = async (name: string, body: Blob | string) => {
    if (sink)
      check(
        (await fetch(`http://127.0.0.1:${sink}/save?name=${tag}-${name}`, { method: 'POST', body })).ok,
        'Capture non enregistrée',
      );
  };
  const signature = async () => {
    const p = await studio.captureProject();
    return JSON.stringify({
      look: p.look,
      scalar: await sha256(new Uint8Array(p.checkpoint.scalar.buffer)),
      material: await sha256(new Uint8Array(p.checkpoint.material.buffer)),
      brush: p.checkpoint.brush ? await sha256(new Uint8Array(p.checkpoint.brush.values.buffer)) : null,
    });
  };
  const view = (angle: number) => {
    studio.view('front');
    const distance =
      runtime.camera.position.distanceTo(runtime.controls.target) * (Math.abs(angle) > Math.PI * 0.75 ? 0.95 : 0.68);
    runtime.camera.position
      .copy(runtime.controls.target)
      .add(new THREE.Vector3(Math.sin(angle) * distance, 0, Math.cos(angle) * distance));
    runtime.controls.update();
  };
  const shot = async (label: string, group: string) => {
    document.querySelector('#status')!.textContent = label;
    studio.screenshot();
    await wait(120);
    studio.screenshot();
    await wait(120);
    const image = new Image();
    image.src = studio.screenshot();
    await image.decode();
    image.alt = label;
    const figure = document.createElement('figure'),
      caption = document.createElement('figcaption');
    caption.textContent = label;
    figure.append(image, caption);
    document.querySelector('#captures')!.append(figure);
    shots.push({ label, image, group });
    check(!studio.diagnostics().error, studio.diagnostics().error ?? 'Erreur rendu');
  };
  const hair = async (style: StudioOptions['hairStyle']) => {
    options = { ...options, hairStyle: style };
    studio.setOptions(options);
    await runtime.surface.setHair(style!);
    for (let i = 0; i < 100 && studio.diagnostics().hairLoading; i++) await wait(100);
    check(!runtime.surface.hairError, runtime.surface.hairError ?? 'Coiffure');
  };
  try {
    await studio.init();
    check(studio.diagnostics().ready, studio.diagnostics().error ?? 'Studio indisponible');
    (runtime.renderer.backend as unknown as { device?: GPUDevice }).device?.addEventListener('uncapturederror', e =>
      errors.push(e.error.message),
    );
    check(runtime.controls.maxAzimuthAngle === Infinity, 'Rotation arrière bloquée');
    const canonical = parseCanonicalOBJ(await (await fetch('/assets/canonical/canonical_face_model.obj')).text());
    await studio.load(projectFixture(buildMask(canonical, 1024)));
    studio.toggleSimulation();
    if (studio.diagnostics().simulationPlaying) studio.toggleSimulation();
    for (let i = 0; i < 100 && studio.diagnostics().browLoading; i++) await wait(100);
    const baseline = await signature();
    view(0);
    await shot('Forme d’origine', 'portraits');
    if (params.has('compare')) {
      for (const preset of FACE_PORTRAITS_V1) {
        const profile = completeFaceProfile(neutralFaceProfile());
        Object.assign(profile.parameters, preset.values);
        studio.setFaceProfile(profile);
        await shot(preset.label + ' · initiale', 'comparison');
      }
      for (const preset of FACE_PORTRAITS) {
        studio.setFaceProfile(facePortrait(preset.id));
        await shot(preset.label + ' · courante', 'comparison');
      }
      check((await signature()) === baseline, 'Maquillage modifié par la comparaison');
    }
    const timings: number[] = [];
    for (const preset of FACE_PORTRAITS) {
      const start = performance.now();
      studio.setFaceProfile(facePortrait(preset.id));
      timings.push(performance.now() - start);
      await shot(preset.label, 'portraits');
      check((await signature()) === baseline, 'Maquillage modifié par ' + preset.id);
    }
    for (const preset of ['neutral', 'elise', 'clara']) {
      studio.setFaceProfile(preset === 'neutral' ? neutralFaceProfile() : facePortrait(preset));
      view(-Math.PI * 0.4);
      await shot(
        preset === 'neutral' ? 'Profil d’origine' : preset === 'elise' ? 'Élise · profil' : 'Clara · profil',
        'profiles',
      );
    }
    for (const value of [0, -1, 1]) {
      studio.setFaceProfile(withFaceParameter(neutralFaceProfile(), 'headWidth', value));
      view(Math.PI);
      await shot('Arrière · largeur ' + value * 100, 'rear');
    }
    studio.setFaceProfile(neutralFaceProfile());
    await hair('bob');
    const bob = runtime.surface.visibleHair!;
    const restMatrix = bob.root.matrix.clone(),
      auto = bob.root.matrixAutoUpdate,
      revision = bob.shadowRevision;
    view(0);
    await shot('Coiffure · origine', 'hair');
    const global = completeFaceProfile(neutralFaceProfile());
    Object.assign(global.parameters, { headWidth: 0.8, headHeight: -0.6, headDepth: 0.7 });
    studio.setFaceProfile(global);
    check(!bob.root.matrix.equals(restMatrix) && bob.shadowRevision > revision, 'Coiffure immobile');
    const changed = bob.root.matrix.clone();
    await shot('Coiffure · tête élargie', 'hair');
    await hair('bun');
    check(runtime.surface.visibleHair!.root.matrixAutoUpdate === false, 'Coiffure tardive sans transformation');
    await hair('bob');
    check(bob.root.matrix.equals(changed), 'Coiffure en cache transformée deux fois');
    studio.setFaceProfile(neutralFaceProfile());
    check(bob.root.matrix.equals(restMatrix) && bob.root.matrixAutoUpdate === auto, 'Retour coiffure inexact');
    await hair('none');
    studio.setFaceProfile(facePortrait('clara'));
    studio.undoFace();
    check(
      JSON.stringify(studio.diagnostics().faceProfile) === JSON.stringify(neutralFaceProfile()),
      'Annulation incorrecte',
    );
    studio.redoFace();
    check(
      JSON.stringify(studio.diagnostics().faceProfile) === JSON.stringify(facePortrait('clara')),
      'Rétablissement incorrect',
    );
    const archive = await encodeProject(await studio.captureProject()),
      decoded = await decodeProject(archive);
    studio.setFaceProfile(neutralFaceProfile());
    await studio.loadProject(decoded);
    check(
      JSON.stringify(studio.diagnostics().faceProfile) === JSON.stringify(facePortrait('clara')),
      'Profil perdu dans le projet',
    );
    check((await signature()) === baseline, 'Maquillage modifié après import');
    check(!(await studio.switchAvatar('metahuman', 'asha')), 'Asha indisponible');
    await hair('bob');
    check(runtime.surface.visibleHair!.root.matrixAutoUpdate === false, 'Coiffure ajustée sans transformation de tête');
    view(0);
    await shot('Clara sur Asha', 'hair');
    check((await signature()) === baseline, 'Maquillage modifié sur Asha');
    check(!(await studio.switchAvatar('canonical')), 'Canonique indisponible');
    check(runtime.controls.maxAzimuthAngle < Math.PI && (await signature()) === baseline, 'Canonique incompatible');
    for (const group of ['portraits', 'profiles', 'rear', 'hair', ...(params.has('compare') ? ['comparison'] : [])]) {
      const frames = shots.filter(s => s.group === group),
        canvas = document.createElement('canvas');
      const columns = group === 'portraits' ? 5 : group === 'comparison' ? 4 : 3;
      canvas.width = columns * 320;
      canvas.height = Math.ceil(frames.length / columns) * 348;
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = '#e7e7e3';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      frames.forEach((p, i) => {
        const x = (i % columns) * 320,
          y = Math.floor(i / columns) * 348;
        ctx.drawImage(p.image, x, y + 28, 320, 320);
        ctx.fillStyle = '#292b26';
        ctx.font = '15px system-ui';
        ctx.fillText(p.label, x + 8, y + 20);
      });
      await post(
        group + '.png',
        await new Promise<Blob>(resolve => canvas.toBlob(blob => resolve(blob!), 'image/png')),
      );
    }
    check(!errors.length, errors.join('\n'));
    const report = {
      passed: true,
      model: 'local-face-shape-v3',
      checkedAt: new Date().toISOString(),
      backend: studio.diagnostics().backend,
      painting: studio.diagnostics().paintingBackend,
      portraits: FACE_PORTRAITS.map(p => p.id),
      fieldsUnchanged: true,
      undoRedo: true,
      archiveRoundtrip: true,
      fullOrbit: true,
      hair: { moved: true, lateStyle: true, cachedStyle: true, exactReset: true, fittedAvatar: 'asha' },
      updateMs: timings,
      errors,
    };
    await post('report.json', JSON.stringify(report, null, 2));
    return report;
  } finally {
    studio.dispose();
  }
}

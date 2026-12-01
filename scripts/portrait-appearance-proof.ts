import * as THREE from 'three/webgpu';
import { Studio, type StudioOptions } from '../apps/web-studio/src/studio';
import {
  FACE_PORTRAITS_V3 as FACE_PORTRAITS,
  FACE_PORTRAITS_V2,
  FACE_PORTRAIT_PALETTE,
  facePortrait,
} from '../packages/domain/src/face-portraits';
import { completeFaceProfile, neutralFaceProfile, withFaceParameter } from '../packages/domain/src/face-profile';
import { PORTRAIT_APPEARANCE, portraitAppearancePatch } from '../apps/web-studio/src/portrait-appearance';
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
  let options: StudioOptions = {
    tool: 'orbit',
    productId: 'blush-rose',
    radius: 0.03,
    pressure: 0.6,
    before: true,
    view: 'material',
    lighting: 'softbox',
    hairStyle: 'none',
    hairMotion: false,
    brows: 'natural',
    hairShading: 'hair-shading-v5',
    eyeColor: 'blue',
  };
  const studio = new Studio(
    document.querySelector<HTMLDivElement>('#stage')!,
    document.querySelector<HTMLCanvasElement>('#atlas')!,
    options,
    () => {},
  );
  const runtime = studio as unknown as {
    renderer: THREE.WebGPURenderer;
    camera: THREE.PerspectiveCamera;
    controls: { target: THREE.Vector3; update(): void };
  };
  const errors: string[] = [],
    images: { label: string; image: HTMLImageElement; group: string }[] = [];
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
  const settle = async () => {
    for (let i = 0; i < 150; i++) {
      studio.screenshot();
      const s = studio.diagnostics();
      check(!s.error && !s.hairError && !s.browError, s.error ?? s.hairError ?? s.browError ?? 'Erreur de rendu');
      if (!s.hairLoading && !s.browLoading && s.hairShown === options.hairStyle && s.browStyle === options.brows)
        return;
      await wait(100);
    }
    throw new Error('Chargement de l’apparence inachevé');
  };
  const appearance = (id: string) => {
    options = { ...options, ...portraitAppearancePatch(id, options) };
    studio.setOptions(options);
  };
  const choose = (id: string) => {
    studio.setFaceProfile(facePortrait(id));
    appearance(id);
  };
  const view = (angle = 0) => {
    studio.view('front');
    const distance = runtime.camera.position.distanceTo(runtime.controls.target) * 0.82;
    runtime.camera.position
      .copy(runtime.controls.target)
      .add(new THREE.Vector3(Math.sin(angle) * distance, 0, Math.cos(angle) * distance));
    runtime.controls.update();
  };
  const shot = async (label: string, group: string) => {
    document.querySelector('#status')!.textContent = label;
    studio.screenshot();
    await wait(160);
    studio.screenshot();
    await wait(160);
    const image = new Image();
    image.src = studio.screenshot();
    await image.decode();
    image.alt = label;
    const figure = document.createElement('figure'),
      caption = document.createElement('figcaption');
    caption.textContent = label;
    figure.append(caption, image);
    document.querySelector('#captures')!.append(figure);
    images.push({ label, image, group });
  };
  try {
    await studio.init();
    check(studio.diagnostics().interactive, 'Studio indisponible');
    (runtime.renderer.backend as unknown as { device?: GPUDevice }).device?.addEventListener('uncapturederror', e =>
      errors.push(e.error.message),
    );
    const canonical = parseCanonicalOBJ(await (await fetch('/assets/canonical/canonical_face_model.obj')).text());
    await studio.load(projectFixture(buildMask(canonical, 1024)));
    studio.toggleSimulation();
    if (studio.diagnostics().simulationPlaying) studio.toggleSimulation();
    const baseline = await signature();
    for (const { id, label } of FACE_PORTRAITS) {
      const previous = completeFaceProfile(neutralFaceProfile());
      Object.assign(previous.parameters, FACE_PORTRAITS_V2.find(p => p.id === id)!.values);
      studio.setFaceProfile(previous);
      appearance(id);
      await settle();
      view();
      await shot(label + ' · ancienne forme', 'comparison');
      studio.setFaceProfile(facePortrait(id));
      await settle();
      await shot(label + ' · proportions adoucies', 'comparison');
      await shot(label, 'portraits');
      view(-Math.PI * 0.4);
      await shot(label + ' · profil', 'profiles');
      const expected = PORTRAIT_APPEARANCE.portraits[id].options;
      const s = studio.diagnostics();
      check(s.eyeColor === expected.eyeColor && s.hairTint === expected.hairTint, 'Teintes non appliquées');
      check((await signature()) === baseline, 'Maquillage modifié');
    }
    // Choix rapides pendant un chargement : la dernière intention doit rester visible.
    for (const { id } of FACE_PORTRAITS) choose(id);
    await settle();
    check(studio.diagnostics().hairShown === 'bob-curly', 'Ancienne coiffure revenue');
    options = { ...options, hairStyle: 'bob', brows: 'fine', eyeColor: 'brown', browTint: 'chestnut' };
    studio.setOptions(options);
    await settle();
    studio.setFaceProfile(withFaceParameter(facePortrait('clara'), 'chinWidth', -0.7));
    studio.undoFace();
    studio.redoFace();
    const saved = await studio.captureProject();
    await studio.loadProject(await decodeProject(await encodeProject(saved)));
    check(
      studio.diagnostics().eyeColor === 'brown' &&
        studio.diagnostics().hairShown === 'bob' &&
        studio.diagnostics().browStyle === 'fine',
      'Les détails manuels ont été écrasés par la forme ou l’import',
    );
    const profile = JSON.stringify(studio.diagnostics().faceProfile);
    appearance('ines');
    await settle();
    check(JSON.stringify(studio.diagnostics().faceProfile) === profile, 'Réappliquer les détails a changé la forme');
    check((await signature()) === baseline, 'Champs modifiés après les parcours');
    check(!errors.length, errors.join('\n'));
    for (const group of ['comparison', 'portraits', 'profiles']) {
      const shots = images.filter(image => image.group === group);
      const canvas = document.createElement('canvas');
      canvas.width = 1280;
      canvas.height = group === 'comparison' ? 880 : 440;
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = '#e7e7e3';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      shots.forEach(({ label, image }, i) => {
        const column = group === 'comparison' ? Math.floor(i / 2) : i,
          row = group === 'comparison' ? i % 2 : 0,
          x = column * 320,
          y = row * 440;
        ctx.drawImage(image, x, y + 28, 320, 400);
        ctx.fillStyle = '#292b26';
        ctx.font = '14px system-ui';
        ctx.fillText(label, x + 8, y + 20);
      });
      await post(
        group + '.png',
        await new Promise<Blob>(resolve => canvas.toBlob(blob => resolve(blob!), 'image/png')),
      );
    }
    const report = {
      passed: true,
      model: PORTRAIT_APPEARANCE.model,
      palette: FACE_PORTRAIT_PALETTE,
      hairShading: options.hairShading,
      portraits: FACE_PORTRAITS.map(p => p.id),
      backend: studio.diagnostics().backend,
      painting: studio.diagnostics().paintingBackend,
      fieldsUnchanged: true,
      lastSelectionWins: true,
      manualChoicesSurviveShapeAndImport: true,
      reapplyKeepsShape: true,
      errors,
      checkedAt: new Date().toISOString(),
    };
    await post('report.json', JSON.stringify(report, null, 2));
    return report;
  } finally {
    studio.dispose();
  }
}

import * as THREE from 'three/webgpu';
import { Studio, type StudioOptions } from '../apps/web-studio/src/studio';
import { FACE_INSPIRATIONS_V2 } from '../packages/domain/src/face-inspirations';
import { selectedFacePortrait } from '../packages/domain/src/face-portraits';
import { applyPortrait } from '../apps/web-studio/src/portrait-selection';
import { withFaceParameter } from '../packages/domain/src/face-profile';
import { portraitAppearancePatch } from '../apps/web-studio/src/portrait-appearance';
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
    metahumanFace: 'vivian',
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
    images: { label: string; image: HTMLImageElement }[] = [];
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
  const choose = async (id: string) => {
    const selection = await applyPortrait(studio, id, () => options);
    options = { ...options, ...selection.patch };
    studio.setOptions(options);
  };
  const view = (angle: number) => {
    studio.view('front');
    const distance = runtime.camera.position.distanceTo(runtime.controls.target) * 0.82;
    runtime.camera.position
      .copy(runtime.controls.target)
      .add(new THREE.Vector3(Math.sin(angle) * distance, 0, Math.cos(angle) * distance));
    runtime.controls.update();
  };
  const shot = async (label: string) => {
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
    images.push({ label, image });
  };
  try {
    await studio.init();
    check(studio.diagnostics().interactive, 'Studio indisponible');
    (runtime.renderer.backend as unknown as { device?: GPUDevice }).device?.addEventListener('uncapturederror', e =>
      errors.push(e.error.message),
    );
    const canonical = parseCanonicalOBJ(await (await fetch('/assets/canonical/canonical_face_model.obj')).text());
    await studio.load(projectFixture(buildMask(canonical, 1024)));
    // load() fige la matière mais son snapshot peut précéder la mutation : publier
    // d’abord l’état courant, puis figer avant de prendre la signature de référence.
    studio.toggleSimulation();
    if (studio.diagnostics().simulationPlaying) studio.toggleSimulation();
    const baseline = await signature();
    for (const { id, label } of FACE_INSPIRATIONS_V2) {
      await choose(id);
      await settle();
      for (const angle of [0, -0.55]) {
        view(angle);
        await shot(label.replace(' — inspiration', '') + (angle ? ' · trois quarts' : ' · face'));
      }
      const expected = portraitAppearancePatch(id, options)!,
        s = studio.diagnostics();
      check(s.eyeColor === expected.eyeColor && s.hairTint === expected.hairTint, 'Teintes non appliquées');
      const profile = JSON.stringify(s.faceProfile);
      studio.setFaceProfile(withFaceParameter(s.faceProfile, 'chinWidth', 0.81));
      studio.undoFace();
      check(JSON.stringify(studio.diagnostics().faceProfile) === profile, 'Annulation de forme incorrecte');
      studio.redoFace();
      studio.undoFace();
      const saved = await studio.captureProject(),
        decoded = await decodeProject(await encodeProject(saved));
      await studio.loadProject(decoded);
      check(
        JSON.stringify(studio.diagnostics().faceProfile) === profile &&
          selectedFacePortrait(decoded.faceProfile!) === id,
        'Profil perdu à la réouverture',
      );
      check((await signature()) === baseline, 'Maquillage modifié');
    }
    await choose('scarlett-2010');
    await choose('sydney-2026');
    await settle();
    check(
      studio.diagnostics().hairTint === 'beige-blond' && studio.diagnostics().browStyle === 'full',
      'Ancienne apparence revenue',
    );
    options = { ...options, hairStyle: 'bob', eyeColor: 'brown' };
    studio.setOptions(options);
    await settle();
    studio.undoFace();
    studio.redoFace();
    await studio.loadProject(await decodeProject(await encodeProject(await studio.captureProject())));
    check(
      studio.diagnostics().eyeColor === 'brown' && studio.diagnostics().hairShown === 'bob',
      'Réglage manuel écrasé',
    );
    const profile = JSON.stringify(studio.diagnostics().faceProfile);
    appearance('scarlett-2010');
    await settle();
    check(JSON.stringify(studio.diagnostics().faceProfile) === profile, 'Réappliquer l’apparence a changé la forme');
    check((await signature()) === baseline, 'Champs modifiés');
    check(!errors.length, errors.join('\n'));
    const canvas = document.createElement('canvas');
    canvas.width = 1280;
    canvas.height = 864;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#e7e7e3';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    images.forEach(({ label, image }, i) => {
      const x = (i % 2) * 640,
        y = Math.floor(i / 2) * 432;
      ctx.drawImage(image, x + 160, y + 28, 320, 400);
      ctx.fillStyle = '#292b26';
      ctx.font = '16px system-ui';
      ctx.fillText(label, x + 100, y + 21);
    });
    await post('portraits.png', await new Promise<Blob>(resolve => canvas.toBlob(blob => resolve(blob!), 'image/png')));
    const report = {
      passed: true,
      portraits: FACE_INSPIRATIONS_V2.map(p => p.id),
      base: 'vivian',
      backend: studio.diagnostics().backend,
      painting: studio.diagnostics().paintingBackend,
      fieldsUnchanged: true,
      shapeHistory: true,
      archiveRoundtrip: true,
      lastSelectionWins: true,
      manualChoicesSurviveShapeAndImport: true,
      reapplyKeepsShape: true,
      errors,
    };
    await post('report.json', JSON.stringify(report, null, 2));
    return report;
  } finally {
    studio.dispose();
  }
}

import * as THREE from 'three/webgpu';
import { Studio, type StudioOptions } from '../apps/web-studio/src/studio';
import { FACE_INSPIRATIONS_V1 } from '../packages/domain/src/face-inspirations';
import { completeFaceProfile, neutralFaceProfile, withFaceParameter } from '../packages/domain/src/face-profile';
import { applyPortrait } from '../apps/web-studio/src/portrait-selection';
import { portraitAppearancePatch } from '../apps/web-studio/src/portrait-appearance';
import { buildMask, parseCanonicalOBJ } from '../packages/face-canonical/src/model';
import { decodeProject, encodeProject, sha256 } from '../packages/project-io/src/archive';
import { projectFixture } from './project-fixture';
import type { MetaHumanFaceId } from '../apps/web-studio/src/metahuman-faces';

const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
const check = (ok: unknown, message: string) => {
  if (!ok) throw new Error(message);
};
export async function run() {
  const params = new URLSearchParams(location.search),
    sink = params.get('sink') ?? '5221',
    tag = params.get('tag') ?? 'gpu';
  let options: StudioOptions = {
    tool: 'orbit',
    productId: 'blush-rose',
    radius: 0.03,
    pressure: 0.6,
    before: true,
    view: 'material',
    lighting: 'softbox',
    hairStyle: 'waves',
    hairTint: 'blond',
    hairMotion: false,
    brows: 'natural',
    hairShading: 'hair-shading-v8',
    eyeColor: 'blue',
    metahumanFace: 'tuya',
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
    controls: { target: THREE.Vector3; maxDistance: number; update(): void };
  };
  const errors: string[] = [],
    images: { label: string; image: HTMLImageElement }[] = [];
  const post = async (name: string, body: Blob | string) =>
    check(
      (await fetch(`http://127.0.0.1:${sink}/save?name=${tag}-${name}`, { method: 'POST', body })).ok,
      'Capture non enregistrée',
    );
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
    for (let i = 0; i < 200; i++) {
      studio.screenshot();
      const s = studio.diagnostics();
      check(!s.error && !s.hairError && !s.browError, s.error ?? s.hairError ?? s.browError ?? 'Erreur de rendu');
      if (!s.hairLoading && !s.browLoading && s.hairShown === options.hairStyle && s.browStyle === options.brows)
        return;
      await wait(100);
    }
    throw new Error('Chargement de l’apparence inachevé');
  };
  const view = (angle: number, wide = false) => {
    studio.view('front');
    const distance = runtime.camera.position.distanceTo(runtime.controls.target) * (wide ? 1.55 : 0.82);
    runtime.controls.maxDistance = wide ? 110 : 65;
    if (wide) runtime.controls.target.y -= 8;
    runtime.camera.position
      .copy(runtime.controls.target)
      .add(new THREE.Vector3(Math.sin(angle) * distance, 0, Math.cos(angle) * distance));
    runtime.controls.update();
  };
  const shot = async (name: string, label: string) => {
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
    await post(name + '.png', await (await fetch(image.src)).blob());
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
    if (params.has('candidates')) {
      const fits = (await (await fetch('./fit-results.json')).json()) as {
        base: MetaHumanFaceId;
        parameters: Record<string, number>;
      }[];
      for (const base of ['makeup-neutral', 'vivian', 'ada'] as const) {
        check(!(await studio.switchAvatar('metahuman', base)), 'Chargement candidat');
        const profile = completeFaceProfile(neutralFaceProfile());
        Object.assign(profile.parameters, fits.find(f => f.base === base)!.parameters);
        studio.setFaceProfile(profile);
        options = { ...options, ...portraitAppearancePatch('sydney-2026', options), metahumanFace: base };
        studio.setOptions(options);
        await settle();
        view(0.3);
        await shot('candidate-' + base, 'Projection sur ' + base);
      }
      return { candidates: true };
    }
    const previous = completeFaceProfile(neutralFaceProfile());
    Object.assign(previous.parameters, FACE_INSPIRATIONS_V1[0].values);
    studio.setFaceProfile(previous);
    await settle();
    view(0);
    await shot('before', 'Avant · préréglage V1 sur Tuya');
    const selected = await applyPortrait(studio, 'sydney-2026', () => options);
    options = { ...options, ...selected.patch };
    studio.setOptions(options);
    await settle();
    check(studio.diagnostics().metahumanFace === 'vivian', 'La sélection est restée sur Tuya');
    check(
      studio.diagnostics().hairShown === 'long-side-waves' && studio.diagnostics().hairTint === 'beige-blond',
      'Coiffure dédiée absente',
    );
    view(0);
    await shot('after', 'Après · base Vivian et proportions ajustées');
    view(0.3);
    await shot('angle', 'Après · trois quarts léger');
    view(0.3, true);
    await shot('hair', 'Longues ondulations · raie de côté');
    const profile = JSON.stringify(studio.diagnostics().faceProfile);
    studio.setFaceProfile(withFaceParameter(studio.diagnostics().faceProfile, 'chinWidth', 0.81));
    studio.undoFace();
    check(JSON.stringify(studio.diagnostics().faceProfile) === profile, 'Annulation incorrecte');
    studio.redoFace();
    studio.undoFace();
    const saved = await studio.captureProject(),
      decoded = await decodeProject(await encodeProject(saved));
    await studio.loadProject(decoded);
    check(JSON.stringify(studio.diagnostics().faceProfile) === profile, 'Profil perdu à la réouverture');
    check((await signature()) === baseline, 'Maquillage modifié');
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
    options = { ...options, ...portraitAppearancePatch('sydney-2026', options) };
    studio.setOptions(options);
    await settle();
    check(JSON.stringify(studio.diagnostics().faceProfile) === profile, 'Réappliquer a changé la forme');
    check((await signature()) === baseline, 'Champs modifiés');
    check(!errors.length, errors.join('\n'));
    const canvas = document.createElement('canvas');
    canvas.width = 1280;
    canvas.height = 832;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#e7e7e3';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    for (const [i, { image, label }] of images.slice(0, 2).entries()) {
      ctx.drawImage(image, i * 640, 32);
      ctx.fillStyle = '#292b26';
      ctx.font = '17px system-ui';
      ctx.fillText(label, i * 640 + 20, 23);
    }
    await post(
      'comparison.png',
      await new Promise<Blob>(resolve => canvas.toBlob(blob => resolve(blob!), 'image/png')),
    );
    const report = {
      passed: true,
      baseBefore: 'tuya',
      baseAfter: studio.diagnostics().metahumanFace,
      hair: studio.diagnostics().hairShown,
      backend: studio.diagnostics().backend,
      painting: studio.diagnostics().paintingBackend,
      fieldsUnchanged: true,
      shapeHistory: true,
      archiveRoundtrip: true,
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

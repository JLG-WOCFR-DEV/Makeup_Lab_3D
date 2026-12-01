import * as THREE from 'three/webgpu';
import { Studio, type StudioOptions } from '../apps/web-studio/src/studio';
import { FACE_PORTRAITS_V3, facePortrait } from '../packages/domain/src/face-portraits';
import {
  applyPortrait,
  PORTRAIT_BASES,
  portraitBase,
  selectedStudioPortrait,
} from '../apps/web-studio/src/portrait-selection';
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
    metahumanFace: 'makeup-neutral',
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
    images: { label: string; image: HTMLImageElement; group: string }[] = [],
    faces: object[] = [];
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
  const choose = async (id: string) => {
    document.querySelector('#status')!.textContent = `Préparation de ${id}…`;
    const selected = await applyPortrait(studio, id, () => options);
    options = { ...options, ...selected.patch };
    studio.setOptions(options);
    await settle();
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
    for (const { id, label } of FACE_PORTRAITS_V3) {
      studio.setFaceProfile(facePortrait(id));
      options = { ...options, ...portraitAppearancePatch(id, options) };
      studio.setOptions(options);
      await settle();
      view();
      await shot(label + ' · même base', 'comparison');
    }
    for (const { id, label } of FACE_PORTRAITS_V3) {
      await choose(id);
      const s = studio.diagnostics();
      check(s.avatar === 'metahuman' && s.metahumanFace === portraitBase(id), 'Mauvaise base');
      check(selectedStudioPortrait(s.faceProfile, s) === id, 'Portrait non reconnu');
      view();
      await shot(label + ' · base propre', 'comparison');
      await shot(label, 'portraits');
      view(-Math.PI * 0.4);
      await shot(label + ' · profil', 'profiles');
      check((await signature()) === baseline, 'Maquillage modifié');
      faces.push({ id, base: s.metahumanFace, hair: s.hairShown, brows: s.browStyle, eyeColor: s.eyeColor });
    }
    // Une forme importée ou une apparence réappliquée ne change pas implicitement la base.
    const archive = await encodeProject(await studio.captureProject());
    check(!(await studio.switchAvatar('metahuman', 'vivian')), 'Changement manuel impossible');
    options = { ...options, metahumanFace: 'vivian' };
    studio.setOptions(options);
    check(
      selectedStudioPortrait(studio.diagnostics().faceProfile, studio.diagnostics()) === 'custom',
      'Ancien nom affiché sur une autre base',
    );
    const unchangedProfile = JSON.stringify(studio.diagnostics().faceProfile);
    options = { ...options, ...portraitAppearancePatch('ines', options) };
    studio.setOptions(options);
    await settle();
    check(
      studio.diagnostics().metahumanFace === 'vivian' &&
        JSON.stringify(studio.diagnostics().faceProfile) === unchangedProfile,
      'La seule apparence a changé la base ou la forme',
    );
    await studio.loadProject(await decodeProject(archive));
    check(studio.diagnostics().metahumanFace === 'vivian', 'Import ayant remplacé la base');
    // Échec réel du manifeste sur une origine de test : aucun choix partiellement appliqué.
    const fetchBefore = globalThis.fetch,
      stateBefore = JSON.stringify({
        face: studio.diagnostics().metahumanFace,
        profile: studio.diagnostics().faceProfile,
        options,
      });
    let rejected = false;
    try {
      globalThis.fetch = (input, init) =>
        String(input).includes('/aera/manifest.json')
          ? Promise.resolve(new Response('', { status: 503 }))
          : fetchBefore(input, init);
      await choose('maelle');
    } catch {
      rejected = true;
    } finally {
      globalThis.fetch = fetchBefore;
    }
    check(rejected, 'Erreur de chargement non remontée');
    check(
      JSON.stringify({
        face: studio.diagnostics().metahumanFace,
        profile: studio.diagnostics().faceProfile,
        options,
      }) === stateBefore,
      'État modifié malgré l’échec',
    );
    await choose('ines');
    check(studio.diagnostics().metahumanFace === 'asha', 'Base non restaurée sur sélection explicite');
    await choose('neutral');
    check(studio.diagnostics().metahumanFace === 'asha', 'Forme d’origine ayant remplacé la base');
    check((await signature()) === baseline, 'Champs modifiés après les parcours');
    check(!errors.length, errors.join('\n'));
    for (const group of ['comparison', 'portraits', 'profiles']) {
      const shots = images.filter(image => image.group === group),
        canvas = document.createElement('canvas');
      canvas.width = 1280;
      canvas.height = group === 'comparison' ? 880 : 440;
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = '#e7e7e3';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      shots.forEach(({ label, image }, i) => {
        const x = (i % 4) * 320,
          y = Math.floor(i / 4) * 440;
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
      model: PORTRAIT_BASES.model,
      faces,
      backend: studio.diagnostics().backend,
      painting: studio.diagnostics().paintingBackend,
      fieldsUnchanged: true,
      customOnOtherBase: true,
      appearancePreservesBaseAndShape: true,
      archivePreservesCurrentBase: true,
      failedLoadPreservesState: true,
      explicitSelectionRestoresBase: true,
      errors,
      checkedAt: new Date().toISOString(),
    };
    await post('report.json', JSON.stringify(report, null, 2));
    return report;
  } finally {
    studio.dispose();
  }
}

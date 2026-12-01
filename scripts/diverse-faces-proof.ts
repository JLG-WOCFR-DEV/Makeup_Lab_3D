/** Qualification isolée de nouveaux assets : aucune lecture/écriture de l’étude courante. */
import * as THREE from 'three/webgpu';
import { Studio, type StudioOptions } from '../apps/web-studio/src/studio';
import type { AvatarSurface } from '../apps/web-studio/src/avatar-surface';
import { isMetaHumanFace, metaHumanFaceLabel } from '../apps/web-studio/src/metahuman-faces';
import { buildMask, parseCanonicalOBJ } from '../packages/face-canonical/src/model';
import { sha256 } from '../packages/project-io/src/archive';
import { projectFixture } from './project-fixture';

const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
const assert = (condition: unknown, message: string) => {
  if (!condition) throw new Error(message);
};

export async function run() {
  const params = new URLSearchParams(location.search),
    sink = params.get('sink');
  const ids = (params.get('faces') ?? 'aera,asha,ada,tuya').split(',');
  const options: StudioOptions = {
    tool: 'orbit',
    productId: 'blush-rose',
    radius: 0.03,
    pressure: 0.6,
    before: false,
    view: 'material',
    lighting: 'softbox',
    hairStyle: 'bob',
    hairMotion: false,
    hairShading: 'hair-shading-v3',
    hairTint: 'black',
    brows: 'natural',
    browTint: 'black',
    eyeShading: true,
    eyeColor: 'brown',
    skinShading: true,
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
    surface: AvatarSurface;
    camera: THREE.PerspectiveCamera;
    controls: { target: THREE.Vector3; update(): void };
  };
  const errors: string[] = [],
    results: object[] = [],
    portraits: { label: string; source: string }[] = [];
  const backend = params.get('backend') === 'webgl' ? 'webgl' : params.get('paint') === 'cpu' ? 'webgpu-cpu' : 'webgpu';
  const post = async (name: string, body: string | Blob) => {
    if (!sink) return;
    const response = await fetch(
      `http://127.0.0.1:${sink}/save?name=${encodeURIComponent(`faces-${backend}-${name}`)}`,
      { method: 'POST', body },
    );
    assert(response.ok, 'Enregistrement local de la preuve refusé.');
  };
  const signature = async () => {
    const project = await studio.captureProject();
    return JSON.stringify({
      look: project.look,
      profile: project.faceProfile,
      scalar: await sha256(new Uint8Array(project.checkpoint.scalar.buffer)),
      material: await sha256(new Uint8Array(project.checkpoint.material.buffer)),
      tools: project.checkpoint.brush ? await sha256(new Uint8Array(project.checkpoint.brush.values.buffer)) : null,
    });
  };
  const settle = async () => {
    for (let i = 0; i < 200 && (studio.diagnostics().hairLoading || studio.diagnostics().browLoading); i++)
      await wait(100);
    const diagnostics = studio.diagnostics();
    assert(
      !diagnostics.hairLoading && !diagnostics.hairError && !diagnostics.browLoading && !diagnostics.browError,
      'Coiffure ou sourcils indisponibles.',
    );
    await runtime.surface.scalpPending;
    studio.screenshot();
    await wait(180);
    studio.screenshot();
    await wait(180);
    assert(!studio.diagnostics().error && !errors.length, studio.diagnostics().error ?? errors.join('\n'));
  };
  const frame = (view: 'front' | 'right') => {
    studio.view(view);
    runtime.camera.position.sub(runtime.controls.target).multiplyScalar(0.82).add(runtime.controls.target);
    runtime.camera.position.y += 1.4;
    runtime.controls.target.y += 1.4;
    runtime.controls.update();
  };
  const shot = async (name: string, label: string) => {
    await settle();
    const image = new Image();
    image.src = studio.screenshot();
    await image.decode();
    image.alt = label;
    const figure = document.createElement('figure'),
      caption = document.createElement('figcaption');
    caption.textContent = label;
    figure.append(image, caption);
    document.querySelector('#captures')!.append(figure);
    const blob = await (await fetch(image.src)).blob();
    await post(name + '.png', blob);
    return image.src;
  };
  try {
    await studio.init();
    assert(
      studio.diagnostics().ready && !studio.diagnostics().error,
      studio.diagnostics().error ?? 'Studio indisponible.',
    );
    (runtime.renderer.backend as unknown as { device?: GPUDevice }).device?.addEventListener('uncapturederror', event =>
      errors.push(event.error.message),
    );
    const canonical = parseCanonicalOBJ(await (await fetch('/assets/canonical/canonical_face_model.obj')).text());
    await studio.load(projectFixture(buildMask(canonical, 1024)));
    studio.toggleSimulation();
    if (studio.diagnostics().simulationPlaying) studio.toggleSimulation();
    assert(!studio.diagnostics().simulationPlaying, 'Matière non suspendue.');
    const baseline = await signature();
    for (const id of ids) {
      assert(isMetaHumanFace(id), `Visage non publié : ${id}`);
      if (!isMetaHumanFace(id)) throw new Error(id);
      document.querySelector('#status')!.textContent = `Vérification de ${metaHumanFaceLabel(id)}…`;
      const error = await studio.switchAvatar('metahuman', id);
      assert(!error, error ?? '');
      options.metahumanFace = id;
      studio.setOptions({ ...options, before: true });
      frame('front');
      const bare = await shot(`${id}-peau`, `${metaHumanFaceLabel(id)} · peau nue`);
      portraits.push({ label: metaHumanFaceLabel(id), source: bare });
      studio.setOptions(options);
      const painted = await shot(`${id}-maquillage`, `${metaHumanFaceLabel(id)} · même maquillage`);
      assert(bare !== painted, `${id} : maquillage invisible.`);
      const conserved = baseline === (await signature());
      assert(conserved, `${id} : état de maquillage modifié.`);
      frame('right');
      await shot(`${id}-trois-quarts`, `${metaHumanFaceLabel(id)} · trois quarts`);
      studio.setOptions({ ...options, view: 'regions' });
      frame('front');
      await shot(`${id}-regions`, `${metaHumanFaceLabel(id)} · régions`);
      studio.setOptions(options);
      results.push({
        id,
        fieldsAndLookUnchanged: conserved,
        triangles: runtime.surface.triangles,
        skin: runtime.surface.skinDetailsAvailable,
        eyes: runtime.surface.eyeSurroundAvailable,
        neck: !!runtime.surface.paintMesh.geometry.getAttribute('neckUV'),
        brows: studio.diagnostics().browTriangles,
        hair: studio.diagnostics().hairTriangles,
      });
    }
    assert(!(await studio.switchAvatar('metahuman', 'makeup-neutral')), 'Retour au neutre impossible.');
    assert((await signature()) === baseline, 'État modifié au retour au neutre.');
    const sheet = document.createElement('canvas');
    sheet.width = 320 * portraits.length;
    sheet.height = 392;
    const ctx = sheet.getContext('2d')!;
    ctx.fillStyle = '#e7e7e3';
    ctx.fillRect(0, 0, sheet.width, sheet.height);
    for (let i = 0; i < portraits.length; i++) {
      const portrait = portraits[i]!,
        image = new Image();
      image.src = portrait.source;
      await image.decode();
      ctx.drawImage(image, i * 320, 32, 320, 360);
      ctx.fillStyle = '#292b26';
      ctx.font = '16px system-ui';
      ctx.fillText(portrait.label, i * 320 + 16, 23);
    }
    await post('selection.png', await new Promise<Blob>(resolve => sheet.toBlob(blob => resolve(blob!), 'image/png')));
    const report = {
      passed: !errors.length,
      checkedAt: new Date().toISOString(),
      backend: studio.diagnostics().backend,
      painting: studio.diagnostics().paintingBackend,
      results,
      errors,
      returnToNeutral: true,
      limitations: 'Mapping frontal expérimental ; aucune équivalence avec les matériaux Unreal ni mesure de VRAM.',
    };
    await post('report.json', JSON.stringify(report, null, 2));
    return report;
  } finally {
    studio.dispose();
  }
}

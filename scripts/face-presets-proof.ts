import * as THREE from 'three/webgpu';
import { Studio } from '../apps/web-studio/src/studio';
import type { AvatarSurface } from '../apps/web-studio/src/avatar-surface';
import { FACE_PRESETS, applyFacePreset } from '../packages/domain/src/face-presets';
import { neutralFaceProfile } from '../packages/domain/src/face-profile';
import { buildMask, parseCanonicalOBJ } from '../packages/face-canonical/src/model';
import { decodeProject, encodeProject, sha256 } from '../packages/project-io/src/archive';
import { projectFixture } from './project-fixture';

const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
const check = (ok: unknown, message: string) => {
  if (!ok) throw new Error(message);
};
export async function run() {
  const params = new URLSearchParams(location.search),
    sink = params.get('sink');
  const groups = params.get('features') === 'face-nose' ? ['Visage', 'Nez'] : ['Yeux', 'Bouche'];
  const filenames: Record<string, string> = { Visage: 'face', Nez: 'nose', Yeux: 'eyes', Bouche: 'mouth' };
  const backend = params.get('backend') === 'webgl' ? 'webgl' : params.get('paint') === 'cpu' ? 'webgpu-cpu' : 'webgpu';
  const studio = new Studio(
    document.querySelector<HTMLDivElement>('#stage')!,
    document.querySelector<HTMLCanvasElement>('#atlas')!,
    {
      tool: 'orbit',
      productId: 'blush-rose',
      radius: 0.03,
      pressure: 0.6,
      before: false,
      view: 'material',
      lighting: 'softbox',
      hairStyle: 'none',
      hairMotion: false,
      brows: 'natural',
      browTint: 'black',
      skinShading: true,
      eyeShading: true,
      eyeColor: 'native',
    },
    () => {},
  );
  const runtime = studio as unknown as {
    surface: AvatarSurface;
    renderer: THREE.WebGPURenderer;
    camera: THREE.PerspectiveCamera;
    controls: { target: THREE.Vector3; update(): void };
  };
  const errors: string[] = [],
    portraits: { label: string; image: HTMLImageElement; group: string }[] = [];
  const post = async (name: string, body: Blob | string) => {
    if (sink)
      check(
        (await fetch(`http://127.0.0.1:${sink}/save?name=shapes-${backend}-${name}`, { method: 'POST', body })).ok,
        'Capture non enregistrée.',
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
  const shot = async (name: string, label: string, group: string) => {
    studio.screenshot();
    await wait(80);
    studio.screenshot();
    await wait(80);
    const image = new Image();
    image.src = studio.screenshot();
    await image.decode();
    image.alt = label;
    const figure = document.createElement('figure'),
      caption = document.createElement('figcaption');
    caption.textContent = label;
    figure.append(image, caption);
    document.querySelector('#captures')!.append(figure);
    portraits.push({ label, image, group });
    await post(name + '.png', await (await fetch(image.src)).blob());
  };
  try {
    await studio.init();
    check(studio.diagnostics().ready && !studio.diagnostics().error, 'Studio indisponible.');
    (runtime.renderer.backend as unknown as { device?: GPUDevice }).device?.addEventListener('uncapturederror', event =>
      errors.push(event.error.message),
    );
    const canonical = parseCanonicalOBJ(await (await fetch('/assets/canonical/canonical_face_model.obj')).text());
    await studio.load(projectFixture(buildMask(canonical, 1024)));
    studio.toggleSimulation();
    if (studio.diagnostics().simulationPlaying) studio.toggleSimulation();
    for (let i = 0; i < 100 && studio.diagnostics().browLoading; i++) await wait(100);
    const baseline = await signature();
    for (const group of groups) {
      studio.setFaceProfile(neutralFaceProfile());
      studio.view(group === 'Yeux' ? 'eyes' : group === 'Bouche' ? 'lips' : group === 'Nez' ? 'right' : 'front');
      if (group === 'Yeux') {
        runtime.camera.position.sub(runtime.controls.target).multiplyScalar(0.7).add(runtime.controls.target);
        runtime.controls.update();
      }
      if (group === 'Visage') {
        runtime.camera.position.sub(runtime.controls.target).multiplyScalar(0.8).add(runtime.controls.target);
        runtime.controls.update();
      }
      if (group === 'Nez') {
        runtime.controls.target.y -= 3;
        runtime.camera.position.sub(runtime.controls.target).multiplyScalar(0.5).add(runtime.controls.target);
        runtime.controls.update();
      }
      await shot(filenames[group] + '-neutral', 'Forme d’origine', group);
      for (const category of FACE_PRESETS.filter(category => category.group === group))
        for (const choice of category.choices.filter(choice => choice.id !== 'neutral')) {
          document.querySelector('#status')!.textContent = 'Vérification : ' + choice.label;
          studio.setFaceProfile(applyFacePreset(neutralFaceProfile(), category.id, choice.id));
          await shot(category.id + '-' + choice.id, choice.label, group);
          check((await signature()) === baseline, 'Maquillage modifié par ' + choice.label);
        }
    }
    let combined = neutralFaceProfile() as ReturnType<typeof applyFacePreset>;
    for (const category of FACE_PRESETS) combined = applyFacePreset(combined, category.id, category.choices[1]!.id);
    studio.setFaceProfile(neutralFaceProfile());
    studio.setFaceProfile(combined);
    studio.undoFace();
    check(
      JSON.stringify(studio.diagnostics().faceProfile) === JSON.stringify(neutralFaceProfile()),
      'Annulation incorrecte.',
    );
    studio.redoFace();
    check(JSON.stringify(studio.diagnostics().faceProfile) === JSON.stringify(combined), 'Rétablissement incorrect.');
    const archive = await encodeProject(await studio.captureProject()),
      decoded = await decodeProject(archive);
    studio.setFaceProfile(neutralFaceProfile());
    await studio.loadProject(decoded);
    check(JSON.stringify(studio.diagnostics().faceProfile) === JSON.stringify(combined), 'Projet : forme perdue.');
    check((await signature()) === baseline, 'Projet : champs modifiés.');
    check(!(await studio.switchAvatar('metahuman', 'asha')), 'Changement de visage impossible.');
    check(JSON.stringify(studio.diagnostics().faceProfile) === JSON.stringify(combined), 'Profil perdu sur Asha.');
    check((await signature()) === baseline, 'Maquillage modifié sur Asha.');
    check(!(await studio.switchAvatar('canonical')), 'Canonique indisponible.');
    check((await signature()) === baseline, 'Maquillage modifié sur le canonique.');
    for (const group of groups) {
      const frames = portraits.filter(p => p.group === group),
        canvas = document.createElement('canvas');
      canvas.width = 960;
      canvas.height = Math.ceil(frames.length / 3) * 232;
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = '#e7e7e3';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      frames.forEach((p, i) => {
        const x = (i % 3) * 320,
          y = Math.floor(i / 3) * 232;
        ctx.drawImage(p.image, x, y + 32, 320, 200);
        ctx.fillStyle = '#292b26';
        ctx.font = '15px system-ui';
        ctx.fillText(p.label, x + 10, y + 23);
      });
      await post(
        filenames[group] + '.png',
        await new Promise<Blob>(resolve => canvas.toBlob(blob => resolve(blob!), 'image/png')),
      );
    }
    check(!errors.length, errors.join('\n'));
    const report = {
      passed: true,
      checkedAt: new Date().toISOString(),
      backend: studio.diagnostics().backend,
      painting: studio.diagnostics().paintingBackend,
      groups,
      presets: portraits.length - groups.length,
      fieldsUnchanged: true,
      undoRedo: true,
      archiveRoundtrip: true,
      changedAvatar: ['makeup-neutral', 'asha', 'canonical'],
      errors,
    };
    await post('report.json', JSON.stringify(report, null, 2));
    return report;
  } finally {
    studio.dispose();
  }
}

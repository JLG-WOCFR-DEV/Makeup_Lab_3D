import * as THREE from 'three/webgpu';
import { Studio, type StudioOptions } from '../apps/web-studio/src/studio';
import { DEFAULT_FRECKLES, FRECKLES } from '../apps/web-studio/src/freckles';
import { buildMask, parseCanonicalOBJ } from '../packages/face-canonical/src/model';
import { METAHUMAN_FACES } from '../apps/web-studio/src/metahuman-faces';
import { projectFixture } from './project-fixture';

const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
const check = (condition: boolean, message: string) => {
  if (!condition) throw new Error(message);
};
const same = (a: ArrayBufferView, b: ArrayBufferView) => {
  const x = new Uint8Array(a.buffer, a.byteOffset, a.byteLength),
    y = new Uint8Array(b.buffer, b.byteOffset, b.byteLength);
  return x.length === y.length && x.every((value, i) => value === y[i]);
};
export async function run(
  host: HTMLDivElement,
  atlas: HTMLCanvasElement,
  status: HTMLElement,
  capture: (label: string, data: string) => void,
) {
  const params = new URLSearchParams(location.search),
    sink = params.get('sink'),
    tag = params.get('tag') ?? 'gpu';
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
    freckles: { ...DEFAULT_FRECKLES },
  };
  const studio = new Studio(host, atlas, options, () => {});
  const runtime = studio as unknown as {
    camera: THREE.PerspectiveCamera;
    controls: { target: THREE.Vector3; update(): void };
  };
  const post = async (name: string, body: Blob | string) => {
    if (!sink) return;
    const response = await fetch(`http://127.0.0.1:${sink}/save?name=${tag}-${name}`, { method: 'POST', body });
    if (!response.ok) throw new Error('Capture non enregistrée');
  };
  const shots: { label: string; image: HTMLImageElement }[] = [];
  const shot = async (label: string, save = true) => {
    status.textContent = label;
    studio.screenshot();
    await wait(180);
    studio.screenshot();
    await wait(180);
    const image = new Image();
    image.src = studio.screenshot();
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.width;
    canvas.height = image.height;
    const context = canvas.getContext('2d')!;
    context.drawImage(image, 0, 0);
    if (save) {
      capture(label, image.src);
      shots.push({ label, image });
    }
    check(!studio.diagnostics().error, studio.diagnostics().error ?? 'Erreur de rendu');
    return context.getImageData(0, 0, canvas.width, canvas.height).data;
  };
  const difference = (a: Uint8ClampedArray, b: Uint8ClampedArray) => {
    let changed = 0,
      total = 0,
      maximum = 0;
    for (let i = 0; i < a.length; i++)
      if (i % 4 !== 3) {
        const d = Math.abs(a[i]! - b[i]!);
        if (d > 1) changed++;
        total += d;
        maximum = Math.max(maximum, d);
      }
    return { changed, mean: total / (a.length * 0.75), maximum };
  };
  try {
    await studio.init();
    check(studio.diagnostics().ready, studio.diagnostics().error ?? 'Initialisation impossible');
    const face = parseCanonicalOBJ(await (await fetch('/assets/canonical/canonical_face_model.obj')).text());
    await studio.load(projectFixture(buildMask(face, 1024)));
    const baseline = await studio.captureProject();
    studio.view('front');
    runtime.camera.position.sub(runtime.controls.target).multiplyScalar(0.7).add(runtime.controls.target);
    runtime.controls.update();
    const off = await shot('Sans ajout');
    const enabled = { ...DEFAULT_FRECKLES, enabled: true };
    studio.setOptions({ ...options, freckles: enabled });
    const on = await shot('Taches naturelles');
    const visible = difference(off, on);
    check(visible.changed > 300, 'Taches invisibles après activation');
    studio.setOptions({ ...options, freckles: { ...enabled, intensity: 0 } });
    const zero = difference(off, await shot('Intensité nulle', false));
    check(zero.maximum === 0, 'Intensité zéro différente de la peau native');
    studio.setOptions({ ...options, freckles: { ...enabled, density: 0.85, intensity: 0.9, size: 0.6, spread: 0.8 } });
    await shot('Taches intenses');
    studio.setOptions({ ...options, freckles: { ...enabled, seed: enabled.seed + 1 } });
    const shuffled = difference(on, await shot('Nouvelle disposition', false));
    check(shuffled.changed > 300, 'Disposition inchangée');
    studio.setOptions({ ...options, freckles: enabled });
    const repeat = difference(on, await shot('Motif restauré', false));
    check(repeat.maximum === 0, 'Motif instable');
    studio.setOptions(options);
    const disabled = difference(off, await shot('Désactivation', false));
    check(disabled.maximum === 0, 'Désactivation inexacte');
    const after = await studio.captureProject();
    check(JSON.stringify(baseline.look) === JSON.stringify(after.look), 'Look modifié');
    check(
      same(baseline.checkpoint.scalar, after.checkpoint.scalar) &&
        same(baseline.checkpoint.material, after.checkpoint.material),
      'Champs modifiés',
    );
    const faces: string[] = [];
    if (params.has('faces'))
      for (const face of METAHUMAN_FACES) {
        check((await studio.switchAvatar('metahuman', face.id)) === null, 'Visage non chargé');
        studio.setOptions({ ...options, freckles: enabled });
        await shot(face.label);
        faces.push(face.id);
      }
    const report = {
      passed: true,
      model: FRECKLES.model,
      backend: studio.diagnostics().backend,
      painting: studio.diagnostics().paintingBackend,
      visible,
      zero,
      shuffled,
      repeat,
      disabled,
      unchangedLookAndFields: true,
      faces,
      browser: navigator.userAgent,
    };
    const sheet = document.createElement('canvas');
    sheet.width = 1200;
    sheet.height = Math.ceil(shots.length / 3) * 420;
    const context = sheet.getContext('2d')!;
    context.fillStyle = '#e7e7e3';
    context.fillRect(0, 0, sheet.width, sheet.height);
    shots.forEach(({ label, image }, i) => {
      const x = (i % 3) * 400,
        y = Math.floor(i / 3) * 420;
      context.drawImage(image, x, y + 20, 400, 400);
      context.fillStyle = '#292b26';
      context.font = '15px system-ui';
      context.fillText(label, x + 8, y + 17);
    });
    await post('sheet.png', await new Promise<Blob>(resolve => sheet.toBlob(blob => resolve(blob!), 'image/png')));
    await post('report.json', JSON.stringify(report, null, 2));
    return report;
  } finally {
    studio.dispose();
  }
}

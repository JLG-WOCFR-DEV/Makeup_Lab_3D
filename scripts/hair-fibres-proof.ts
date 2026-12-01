/** Studio isolé : aucun accès au stockage de l'étude ou aux préférences. */
import * as THREE from 'three/webgpu';
import { Studio, type StudioOptions } from '../apps/web-studio/src/studio';
import type { AvatarSurface } from '../apps/web-studio/src/avatar-surface';
import type { HairStyleId } from '../apps/web-studio/src/avatar-hair';
import { type HairDeepShadow } from '../apps/web-studio/src/hair-shading';
import { buildMask, parseCanonicalOBJ } from '../packages/face-canonical/src/model';
import { sha256 } from '../packages/project-io/src/archive';
import { projectFixture } from './project-fixture';

const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
const assert = (value: unknown, message: string) => {
  if (!value) throw Error(message);
};
export async function run() {
  const params = new URLSearchParams(location.search),
    sink = params.get('sink'),
    backend = params.get('backend') === 'webgl' ? 'webgl' : params.get('paint') === 'cpu' ? 'webgpu-cpu' : 'webgpu';
  const host = document.querySelector<HTMLDivElement>('#stage')!,
    status = document.querySelector('#status')!;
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
    hairDensity: 1.35,
    hairRoughness: 0.36,
    hairFibreMode: 'edges',
  };
  const studio = new Studio(host, document.querySelector<HTMLCanvasElement>('#atlas')!, options, () => {});
  const internal = studio as unknown as {
    surface: AvatarSurface;
    renderer: THREE.WebGPURenderer;
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    controls: { target: THREE.Vector3; update(): void };
    hairShadow: HairDeepShadow;
    hairClock: { seconds: number };
    resize(): void;
    renderHairShadow(): void;
    lighting: { render(): void };
  };
  const errors: string[] = [],
    pauses: object[] = [],
    sheets: string[] = [];
  const post = async (name: string, body: Blob | string) => {
    if (!sink) return;
    const response = await fetch(`http://127.0.0.1:${sink}/save?name=${encodeURIComponent(name)}`, {
      method: 'POST',
      body,
    });
    assert(response.ok, `Écriture locale refusée : ${name}`);
  };
  const signature = async () => {
    const p = await studio.captureProject();
    return JSON.stringify({
      look: p.look,
      scalar: await sha256(new Uint8Array(p.checkpoint.scalar.buffer)),
      material: await sha256(new Uint8Array(p.checkpoint.material.buffer)),
    });
  };
  const image = async () => {
    const img = new Image(),
      url = studio.screenshot();
    await new Promise((resolve, reject) => {
      img.onload = resolve;
      img.onerror = reject;
      img.src = url;
    });
    return img;
  };
  const pixels = (img: HTMLImageElement) => {
    const canvas = document.createElement('canvas');
    canvas.width = img.width;
    canvas.height = img.height;
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(img, 0, 0);
    return ctx.getImageData(0, 0, img.width, img.height).data;
  };
  const difference = (a: HTMLImageElement, b: HTMLImageElement) => {
    const x = pixels(a),
      y = pixels(b);
    let changed = 0;
    for (let i = 0; i < x.length; i += 4)
      if (x[i] !== y[i] || x[i + 1] !== y[i + 1] || x[i + 2] !== y[i + 2]) changed++;
    return changed;
  };
  const settle = async () => {
    for (let i = 0; studio.diagnostics().hairLoading && i < 120; i++) await wait(100);
    assert(!studio.diagnostics().hairLoading && !studio.diagnostics().hairError, 'Chargement de coiffure en échec.');
    await internal.surface.scalpPending;
    assert(!internal.surface.lastScalp?.error, internal.surface.lastScalp?.error ?? 'Cuir chevelu');
    await image();
    await wait(160);
    await image();
    await wait(160);
    assert(!studio.diagnostics().error && !errors.length, studio.diagnostics().error ?? errors.join('\n'));
  };
  const frame = (view: 'front' | 'right') => {
    studio.view(view);
    internal.camera.position.sub(internal.controls.target).multiplyScalar(0.82).add(internal.controls.target);
    internal.camera.position.y += 1.4;
    internal.controls.target.y += 1.4;
    internal.controls.update();
  };
  const sheet = async (name: string, images: HTMLImageElement[], labels: string[]) => {
    const cellW = 480,
      cellH = 550,
      canvas = document.createElement('canvas');
    canvas.width = cellW * images.length;
    canvas.height = cellH;
    const ctx = canvas.getContext('2d')!;
    images.forEach((img, i) => {
      ctx.drawImage(img, img.width * 0.2, 0, img.width * 0.6, img.height * 0.825, i * cellW, 0, cellW, cellH);
      ctx.fillStyle = '#f6f6f4';
      ctx.fillRect(i * cellW, 0, cellW, 34);
      ctx.fillStyle = '#292b26';
      ctx.font = '18px system-ui';
      ctx.fillText(labels[i]!, i * cellW + 12, 24);
    });
    const blob = await new Promise<Blob>(resolve => canvas.toBlob(b => resolve(b!), 'image/png'));
    await post(name, blob);
    const out = new Image();
    out.src = canvas.toDataURL();
    out.alt = name;
    document.querySelector('#captures')!.append(out);
    sheets.push(name);
  };
  try {
    status.textContent = 'Initialisation du moteur';
    await studio.init();
    assert(!studio.diagnostics().error, studio.diagnostics().error ?? 'Initialisation');
    (internal.renderer.backend as unknown as { device?: GPUDevice }).device?.addEventListener('uncapturederror', e =>
      errors.push(e.error.message),
    );
    status.textContent = 'Chargement de l’avatar';
    await studio.switchAvatar('metahuman');
    const face = parseCanonicalOBJ(await (await fetch('/assets/canonical/canonical_face_model.obj')).text());
    status.textContent = 'Chargement du look de preuve';
    await studio.load(projectFixture(buildMask(face, 1024)));
    // load() fige la lecture mais son snapshot peut encore indiquer l'état précédent.
    // Le premier toggle rafraîchit ce snapshot ; le second fige la matière si nécessaire.
    studio.toggleSimulation();
    if (studio.diagnostics().simulationPlaying) studio.toggleSimulation();
    assert(!studio.diagnostics().simulationPlaying, 'Matière non suspendue');
    const before = await signature();
    const styles = (params.get('styles')?.split(',') ?? ['bob', 'coils', 'bun']) as HairStyleId[];
    const measurements: object[] = [];
    for (const style of styles) {
      for (const lighting of ['softbox', 'evening'] as const)
        for (const view of ['front', 'right'] as const) {
          const images: HTMLImageElement[] = [];
          for (const amount of [0, 1]) {
            status.textContent = `${style} · ${lighting} · ${view} · fibres ${amount}`;
            studio.setOptions({ ...options, hairStyle: style, lighting, hairFibres: amount });
            frame(view);
            await settle();
            images.push(await image());
          }
          const changed = difference(images[0]!, images[1]!);
          assert(changed > 40, `Fibres sans effet : ${style} ${changed}`);
          const hair = internal.surface.visibleHair!;
          measurements.push({
            style,
            lighting,
            view,
            changed,
            count: hair.fibreCount,
            hairline: hair.fibreHairlineCount,
            triangles: hair.triangles,
          });
          await sheet(`hair-fibres-${backend}-${style}-${lighting}-${view}.png`, images, [
            'Cartes seules',
            'Cartes + fibres en volume',
          ]);
        }
      studio.setOptions({ ...options, hairStyle: style, hairFibres: 1 });
      await settle();
      await internal.renderer.compileAsync(internal.scene, internal.camera);
      await wait(1500);
      const initial = await image();
      await wait(350);
      const paused = difference(initial, await image());
      assert(paused === 0, `Pause instable : ${style} ${paused}`);
      studio.setOptions({ ...options, hairStyle: style, hairFibres: 0 });
      await settle();
      studio.setOptions({ ...options, hairStyle: style, hairFibres: 1 });
      await settle();
      const restored = difference(initial, await image());
      assert(restored === 0, `Retour non identique : ${style} ${restored}`);
      // Même horloge et mêmes morphs sur cartes et fibres ; contrôle déterministe de deux phases.
      internal.hairClock.seconds = 3;
      internal.surface.animateHair(3);
      await settle();
      const moved = difference(initial, await image());
      assert(moved > 20, 'Animation absente');
      internal.hairClock.seconds = 0;
      internal.surface.animateHair(0);
      await settle();
      pauses.push({ style, paused, restored, moved });
    }
    studio.setOptions({ ...options, hairStyle: 'none' });
    await settle();
    studio.setOptions({ ...options, hairStyle: styles[0]!, hairFibres: 1 });
    await settle();
    // Visage secondaire : même raccordement et conservation de la physique du look.
    if (params.has('face')) {
      await studio.switchAvatar('metahuman', 'aoi');
      frame('front');
      await settle();
      await sheet(`hair-fibres-${backend}-aoi.png`, [await image()], ['Aoi · fibres en volume']);
    }
    assert((await signature()) === before, 'Look ou champs modifiés par le rendu');
    assert(errors.length === 0, errors.join('\n'));
    const result = {
      passed: true,
      checkedAt: new Date().toISOString(),
      backend: studio.diagnostics().backend,
      adapter: studio.diagnostics().adapter,
      paintingBackend: studio.diagnostics().paintingBackend,
      model: 'hair-fibres-v1',
      browser: navigator.userAgent,
      sheets,
      measurements,
      pauses,
      unchangedLookAndFields: true,
      gpuErrors: errors,
    };
    await post(`hair-fibres-${backend}.json`, JSON.stringify(result, null, 2));
    return result;
  } finally {
    studio.dispose();
  }
}

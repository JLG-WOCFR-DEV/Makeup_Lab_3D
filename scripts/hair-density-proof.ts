/** Studio isolé : aucun accès au stockage de l'étude ou aux préférences. */
import * as THREE from 'three/webgpu';
import { Studio, type StudioOptions } from '../apps/web-studio/src/studio';
import type { AvatarSurface } from '../apps/web-studio/src/avatar-surface';
import type { HairStyleId } from '../apps/web-studio/src/avatar-hair';
import { HAIR_LAYER, type HairDeepShadow } from '../apps/web-studio/src/hair-shading';
import { buildMask, parseCanonicalOBJ } from '../packages/face-canonical/src/model';
import { sha256 } from '../packages/project-io/src/archive';
import { projectFixture } from './project-fixture';

const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
const assert = (value: unknown, message: string) => {
  if (!value) throw Error(message);
};
const variants: { label: string; options: Partial<StudioOptions> }[] = [
  { label: 'Avant · v1', options: { hairShading: 'hair-shading-v1' } },
  { label: 'Fin · 65 %', options: { hairShading: 'hair-shading-v3', hairDensity: 0.65 } },
  { label: 'Densité · 135 %', options: { hairShading: 'hair-shading-v3', hairDensity: 1.35 } },
  { label: 'Densité · 200 %', options: { hairShading: 'hair-shading-v3', hairDensity: 2 } },
];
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
    hairFibres: 0,
  };
  const studio = new Studio(host, document.querySelector<HTMLCanvasElement>('#atlas')!, options, () => {});
  const internal = studio as unknown as {
    surface: AvatarSurface;
    renderer: THREE.WebGPURenderer;
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    controls: { target: THREE.Vector3; update(): void };
    hairShadow: HairDeepShadow;
    resize(): void;
    renderHairShadow(): void;
    lighting: { render(): void };
  };
  const errors: string[] = [],
    pauses: object[] = [],
    coverage: object[] = [],
    effects: object[] = [],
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
    await studio.init();
    (internal.renderer.backend as unknown as { device?: GPUDevice }).device?.addEventListener('uncapturederror', e =>
      errors.push(e.error.message),
    );
    await studio.switchAvatar('metahuman');
    const face = parseCanonicalOBJ(await (await fetch('/assets/canonical/canonical_face_model.obj')).text());
    await studio.load(projectFixture(buildMask(face, 1024)));
    // load() fige la lecture mais son snapshot peut encore indiquer l'état précédent.
    // Le premier toggle rafraîchit ce snapshot ; le second fige la matière si nécessaire.
    studio.toggleSimulation();
    if (studio.diagnostics().simulationPlaying) studio.toggleSimulation();
    assert(!studio.diagnostics().simulationPlaying, 'Matière non suspendue');
    const before = await signature();
    const styles = (params.get('styles')?.split(',') ?? ['bob', 'bob-bangs', 'coils']) as HairStyleId[];
    for (const style of styles) {
      for (const lighting of ['softbox', 'evening'] as const)
        for (const view of ['front', 'right'] as const) {
          const images: HTMLImageElement[] = [];
          for (const variant of variants) {
            status.textContent = `${style} · ${lighting} · ${view} · ${variant.label}`;
            studio.setOptions({ ...options, hairStyle: style, lighting, ...variant.options });
            frame(view);
            await settle();
            images.push(await image());
          }
          assert(difference(images[1]!, images[3]!) > 200, `Densité sans effet : ${style}`);
          await sheet(
            `hair-density-${backend}-${style}-${lighting}-${view}.png`,
            images,
            variants.map(v => v.label),
          );
        }
      // Couverture seule : masques noirs sur blanc, géométrie et seuils identiques à la caméra.
      // La silhouette doit se densifier avec le réglage ; pas seulement devenir plus sombre.
      studio.setOptions({ ...options, hairStyle: style });
      frame('front');
      await settle();
      const scene = internal.scene,
        visibility: [THREE.Object3D, boolean][] = [];
      scene.traverse(object => {
        if (object instanceof THREE.Mesh && !object.layers.isEnabled(HAIR_LAYER)) {
          visibility.push([object, object.visible]);
          object.visible = false;
        }
      });
      const original = scene.overrideMaterial,
        background = scene.background,
        backgroundNode = scene.backgroundNode;
      const card = internal.surface.visibleHair!.cards[0]!.material as THREE.MeshStandardNodeMaterial;
      const mask = new THREE.MeshBasicNodeMaterial({ color: 0, side: THREE.DoubleSide, alphaToCoverage: true });
      mask.opacityNode = card.opacityNode;
      scene.overrideMaterial = mask;
      scene.backgroundNode = null;
      scene.background = new THREE.Color(1, 1, 1);
      const totals: number[] = [];
      try {
        for (const density of [0.65, 1, 1.35, 2]) {
          studio.setOptions({ ...options, hairStyle: style, hairDensity: density });
          // Direct render avoids the studio's post-process; its MSAA target is unchanged.
          internal.renderer.setRenderTarget(null);
          internal.renderer.setMRT(null);
          internal.renderer.render(scene, internal.camera);
          await wait(160);
          internal.renderer.render(scene, internal.camera);
          const img = new Image();
          await new Promise((resolve, reject) => {
            img.onload = resolve;
            img.onerror = reject;
            img.src = internal.renderer.domElement.toDataURL();
          });
          const p = pixels(img);
          let total = 0;
          for (let i = 0; i < p.length; i += 4) total += 1 - p[i]! / 255;
          totals.push(total);
        }
      } finally {
        scene.overrideMaterial = original;
        scene.background = background;
        scene.backgroundNode = backgroundNode;
        visibility.forEach(([o, visible]) => {
          o.visible = visible;
        });
        mask.dispose();
      }
      assert(
        totals.every((value, i) => i === 0 || value > totals[i - 1]!),
        `Couverture non croissante : ${style} ${totals}`,
      );
      coverage.push({ style, densities: [0.65, 1, 1.35, 2], coveredPixelEquivalents: totals });
      // Pause et réversibilité exactes, y compris les ombres.
      studio.setOptions({ ...options, hairStyle: style });
      await settle();
      await internal.renderer.compileAsync(internal.scene, internal.camera);
      await wait(1500);
      const initial = await image();
      await wait(350);
      const paused = difference(initial, await image());
      assert(paused === 0, `Pause instable : ${style} ${paused}`);
      studio.setOptions({ ...options, hairStyle: style, hairDensity: 2 });
      await settle();
      studio.setOptions({ ...options, hairStyle: style });
      await settle();
      const restored = difference(initial, await image());
      assert(restored === 0, `Densité non réversible : ${style} ${restored}`);
      pauses.push({ style, pausedChangedPixels: paused, restoredChangedPixels: restored });
      // Reflets réglables et ombres profondes : les deux commandes atteignent le vrai shader.
      studio.setOptions({ ...options, hairStyle: style, hairRoughness: 0.22 });
      await settle();
      const crisp = await image();
      studio.setOptions({ ...options, hairStyle: style, hairRoughness: 0.55 });
      await settle();
      const soft = await image();
      const roughnessEffect = difference(crisp, soft);
      assert(roughnessEffect > 200, 'Douceur sans effet');
      internal.hairShadow.bypass = true;
      await settle();
      const unshadowed = await image();
      internal.hairShadow.bypass = false;
      const shadowEffect = difference(soft, unshadowed);
      assert(shadowEffect > 200, 'Ombres sans effet');
      effects.push({
        style,
        roughnessChangedPixels: roughnessEffect,
        shadowChangedPixels: shadowEffect,
        scalp: internal.surface.lastScalp,
      });
    }
    studio.setOptions({ ...options, hairStyle: 'none' });
    await settle();
    studio.setOptions({ ...options, hairStyle: styles[0]! });
    await settle();
    const costs: object[] = [];
    if (params.has('perf')) {
      host.style.width = '1920px';
      host.style.height = '1080px';
      internal.renderer.setPixelRatio(1);
      internal.resize();
      const backend = internal.renderer.backend as unknown as { device?: GPUDevice; gl?: WebGL2RenderingContext };
      for (const model of ['hair-shading-v1', 'hair-shading-v3'] as const) {
        studio.setOptions({ ...options, hairStyle: 'bob', hairShading: model });
        studio.view('front');
        await settle();
        const samples: number[] = [],
          pixel = new Uint8Array(4);
        for (let i = 0; i < 35; i++) {
          const started = performance.now();
          internal.renderHairShadow();
          internal.lighting.render();
          if (backend.device) await backend.device.queue.onSubmittedWorkDone();
          else backend.gl!.readPixels(0, 0, 1, 1, backend.gl!.RGBA, backend.gl!.UNSIGNED_BYTE, pixel);
          if (i >= 5) samples.push(performance.now() - started);
        }
        samples.sort((a, b) => a - b);
        costs.push({
          model,
          resolution: [internal.renderer.domElement.width, internal.renderer.domElement.height],
          medianMs: samples[15],
          p90Ms: samples[27],
          samples: samples.length,
        });
      }
    }
    assert((await signature()) === before, 'Look ou champs modifiés par le rendu');
    assert(errors.length === 0, errors.join('\n'));
    const result = {
      passed: true,
      checkedAt: new Date().toISOString(),
      backend: studio.diagnostics().backend,
      adapter: studio.diagnostics().adapter,
      paintingBackend: studio.diagnostics().paintingBackend,
      comparisonCanvas: [960, 800],
      dpr: devicePixelRatio,
      model: 'hair-shading-v3',
      browser: navigator.userAgent,
      sheets,
      coverage,
      pauses,
      effects,
      costs,
      costNote:
        'Soumission + attente de la file, panneau masqué, autres studios actifs : mesure indicative, pas un timestamp GPU ni un FPS garanti.',
      unchangedLookAndFields: true,
      gpuErrors: errors,
    };
    await post(`hair-density-${backend}.json`, JSON.stringify(result, null, 2));
    return result;
  } finally {
    studio.dispose();
  }
}

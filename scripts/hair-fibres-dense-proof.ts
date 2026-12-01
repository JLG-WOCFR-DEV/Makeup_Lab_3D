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
    hairFibreMode: 'full',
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
    sheets: string[] = [],
    shadowSampling: object[] = [];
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
    const measurements: object[] = [],
      lod: object[] = [],
      costs: object[] = [];
    for (const style of styles) {
      for (const view of ['front', 'right'] as const) {
        const images: HTMLImageElement[] = [],
          counts: number[] = [];
        for (const mode of ['edges', 'full'] as const) {
          status.textContent = `${style} · ${view} · ${mode}`;
          studio.setOptions({ ...options, hairStyle: style, hairFibreMode: mode });
          frame(view);
          await settle();
          images.push(await image());
          counts.push(internal.surface.visibleHair!.fibreCount);
        }
        const changed = difference(images[0]!, images[1]!);
        assert(changed > 100, 'Densification invisible');
        const hair = internal.surface.visibleHair!;
        assert(counts[1]! > counts[0]! * 2, 'Densification insuffisante en portrait');
        measurements.push({
          style,
          view,
          counts,
          changed,
          denseCapacity: hair.denseCapacity,
          interior: hair.fibreInteriorCount,
          triangles: hair.triangles,
          cpuBufferBytes: hair.fibreBufferBytes,
          buildMs: hair.denseBuildMs,
        });
        await sheet(`hair-dense-${backend}-${style}-${view}.png`, images, [
          `Lisière · ${counts[0]} fibres`,
          `Chevelure · ${counts[1]} fibres`,
        ]);
      }
      await settle();
      const initial = await image(),
        passes = internal.hairShadow.renderedPasses;
      await wait(250);
      const paused = difference(initial, await image());
      assert(paused === 0, `Pause instable ${paused}`);
      assert(internal.hairShadow.renderedPasses === passes, 'Ombre statique recalculée');
      internal.hairShadow.forceUpdate = true;
      await settle();
      const forced = difference(initial, await image());
      assert(forced === 0, `Cache différent du recalcul ${forced}`);
      internal.hairShadow.forceUpdate = false;
      internal.hairShadow.fullFibres = true;
      await settle();
      const reference = pixels(await image()),
        sampled = pixels(initial);
      let squared = 0,
        max = 0,
        changedShadow = 0;
      for (let i = 0; i < sampled.length; i++)
        if (i % 4 !== 3) {
          const d = Math.abs(reference[i]! - sampled[i]!);
          squared += d * d;
          max = Math.max(max, d);
          if (d) changedShadow++;
        }
      shadowSampling.push({
        style,
        rms255: Math.sqrt(squared / (sampled.length * 0.75)),
        max255: max,
        changedChannels: changedShadow,
      });
      internal.hairShadow.fullFibres = false;
      await settle();
      assert(difference(initial, await image()) === 0, 'Échantillon ombre non restauré');
      studio.setOptions({ ...options, hairStyle: style, hairFibreMode: 'edges' });
      await settle();
      studio.setOptions({ ...options, hairStyle: style });
      await settle();
      const restored = difference(initial, await image());
      assert(restored === 0, `Retour non identique ${restored}`);
      internal.hairClock.seconds = 3;
      internal.surface.animateHair(3);
      await settle();
      const moved = difference(initial, await image());
      assert(moved > 20, 'Animation absente');
      internal.hairClock.seconds = 0;
      internal.surface.animateHair(0);
      await settle();
      pauses.push({ style, paused, forced, restored, moved });
      const base = internal.camera.position.clone(),
        target = internal.controls.target;
      const detailCounts: number[] = [];
      for (const scale of [1, 2.6, 0.65, 1]) {
        internal.camera.position.copy(base).sub(target).multiplyScalar(scale).add(target);
        internal.camera.lookAt(target);
        await settle();
        detailCounts.push(internal.surface.visibleHair!.fibreCount);
      }
      assert(
        detailCounts[1]! < detailCounts[0]! && detailCounts[2]! > detailCounts[0]!,
        `Détail non adapté au zoom : ${detailCounts}`,
      );
      assert(detailCounts[3] === detailCounts[0], 'Détail non restauré');
      lod.push({ style, detailCounts });
    }
    if (params.has('perf')) {
      status.textContent = 'Mesures 1080p';
      host.style.width = '1920px';
      host.style.height = '1080px';
      internal.renderer.setPixelRatio(1);
      internal.resize();
      studio.setOptions({ ...options, hairStyle: 'bob' });
      studio.view('front');
      await settle();
      // Mesure sans deuxième boucle concurrente ; attente explicite du GPU, hors chargement et compilation.
      internal.renderer.setAnimationLoop(null);
      const gpu = internal.renderer.backend as unknown as { device?: GPUDevice; gl?: WebGL2RenderingContext },
        pixel = new Uint8Array(4);
      const sync = async () => {
        if (gpu.device) await gpu.device.queue.onSubmittedWorkDone();
        else gpu.gl!.readPixels(0, 0, 1, 1, gpu.gl!.RGBA, gpu.gl!.UNSIGNED_BYTE, pixel);
      };
      const ray = new THREE.Raycaster(),
        screen = new THREE.Vector2();
      const variants = [
        { name: 'v1 précédent', mode: 'edges', force: true, moving: false },
        { name: 'v2 immobile', mode: 'full', force: false, moving: false },
        { name: 'v1 animé', mode: 'edges', force: true, moving: true },
        { name: 'v2 animé', mode: 'full', force: false, moving: true },
      ] as const;
      for (const variant of variants) {
        studio.setOptions({ ...options, hairStyle: 'bob', hairFibreMode: variant.mode });
        internal.hairShadow.forceUpdate = variant.force;
        await settle();
        const times: number[] = [],
          picking: number[] = [],
          firstPass = internal.hairShadow.renderedPasses;
        for (let i = 0; i < 35; i++) {
          // PassNode réutilise la scène si deux appels appartiennent à la même frame Three.
          await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
          internal.surface.animateHair(variant.moving ? i / 30 + 2 : 0);
          const start = performance.now();
          internal.renderHairShadow();
          internal.lighting.render();
          await sync();
          if (i >= 5) times.push(performance.now() - start);
        }
        for (let i = 0; i < 30; i++) {
          screen.set(((i % 5) - 2) * 0.11, 0.1 + Math.floor(i / 5) * 0.08);
          ray.setFromCamera(screen, internal.camera);
          const start = performance.now();
          ray.intersectObject(internal.surface.root, true);
          picking.push(performance.now() - start);
        }
        times.sort((a, b) => a - b);
        picking.sort((a, b) => a - b);
        costs.push({
          variant: variant.name,
          count: internal.surface.visibleHair!.fibreCount,
          triangles: internal.surface.visibleHair!.triangles,
          resolution: [internal.renderer.domElement.width, internal.renderer.domElement.height],
          medianMs: times[15],
          p95Ms: times[28],
          pickingMedianMs: picking[15],
          pickingP95Ms: picking[28],
          shadowPasses: internal.hairShadow.renderedPasses - firstPass,
        });
      }
      internal.hairShadow.forceUpdate = false;
      internal.surface.animateHair(0);
    }
    studio.setOptions({ ...options, hairStyle: 'none' });
    await settle();
    studio.setOptions({ ...options, hairStyle: styles[0]! });
    await settle();
    if (params.has('face')) {
      await studio.switchAvatar('metahuman', 'aoi');
      frame('front');
      await settle();
      await sheet(`hair-dense-${backend}-aoi.png`, [await image()], ['Aoi · fibres sur toute la chevelure']);
    }
    assert((await signature()) === before, 'Look ou champs modifiés');
    assert(errors.length === 0, errors.join('\n'));
    const result = {
      passed: true,
      checkedAt: new Date().toISOString(),
      backend: studio.diagnostics().backend,
      paintingBackend: studio.diagnostics().paintingBackend,
      adapter: studio.diagnostics().adapter,
      browser: navigator.userAgent,
      model: 'hair-fibres-v2',
      sheets,
      measurements,
      pauses,
      shadowSampling,
      lod,
      costs,
      costNote:
        'Soumission CPU et attente de fin GPU ; médiane/p95 de 30 rendus chauds à 1080p. Pas une mesure de FPS du studio entier. Autres applications actives.',
      unchangedLookAndFields: true,
      gpuErrors: errors,
    };
    await post(`hair-dense-${backend}.json`, JSON.stringify(result, null, 2));
    return result;
  } finally {
    studio.dispose();
  }
}

/** Studio isolé : aucun accès au stockage de l'étude ou aux préférences. */
import * as THREE from 'three/webgpu';
import { Studio, type StudioOptions } from '../apps/web-studio/src/studio';
import type { AvatarSurface } from '../apps/web-studio/src/avatar-surface';
import type { HairStyleId } from '../apps/web-studio/src/avatar-hair';
import { setHairShadingModel, type HairDeepShadow } from '../apps/web-studio/src/hair-shading';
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
    lighting: params.has('raking') ? 'raking' : 'softbox',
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
    // Les PassNode sont évalués une fois par frame Three, même sans animation utilisateur.
    await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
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
    const styles = (
      params.has('timingOnly') ? [] : (params.get('styles')?.split(',') ?? ['bob', 'coils', 'bun'])
    ) as HairStyleId[];
    const measurements: object[] = [],
      costs: object[] = [];
    internal.renderer.setPixelRatio(1);
    internal.resize();
    for (const style of styles) {
      for (const view of ['front', 'right'] as const) {
        const images: HTMLImageElement[] = [],
          stats: {
            model: string;
            grain: number;
            cameraShimmer: number;
            motionShimmer: number;
            mean: number;
            count: number;
            returnedChangedPixels: number;
          }[] = [];
        for (const model of ['hair-shading-v3', 'hair-shading-v4'] as const) {
          status.textContent = `${style} · ${view} · ${model}`;
          studio.setOptions({ ...options, hairStyle: style, hairShading: model });
          frame(view);
          await settle();
          internal.renderer.setAnimationLoop(null);
          internal.hairClock.seconds = 0;
          internal.surface.animateHair(0);
          const initial = await image();
          images.push(initial);
          assert(difference(initial, await image()) === 0, 'Pause non identique');
          const width = initial.width,
            height = initial.height;
          // Même rectangle de couronne pour les deux modèles et toutes les phases (aucun choix selon le résultat).
          const bounds = [
            Math.floor(width * 0.31),
            Math.floor(height * 0.1),
            Math.floor(width * 0.69),
            Math.floor(height * 0.3),
          ];
          const roi = (img: HTMLImageElement) => {
            const p = pixels(img),
              values: number[] = [];
            for (let y = bounds[1]!; y < bounds[3]!; y++)
              for (let x = bounds[0]!; x < bounds[2]!; x++) {
                const at = (y * width + x) * 4;
                values.push(p[at]! * 0.2126 + p[at + 1]! * 0.7152 + p[at + 2]! * 0.0722);
              }
            return Float32Array.from(values);
          };
          const base = roi(initial),
            row = bounds[2]! - bounds[0]!;
          let grain = 0,
            n = 0,
            mean = 0;
          for (let i = row + 1; i < base.length - row - 1; i++) {
            const lap = base[i]! - (base[i - 1]! + base[i + 1]! + base[i - row]! + base[i + row]!) / 4;
            grain += lap * lap;
            mean += base[i]!;
            n++;
          }
          const acceleration = (frames: Float32Array[]) => {
            let sum = 0,
              count = 0;
            for (let f = 1; f < frames.length - 1; f++)
              for (let i = 0; i < frames[f]!.length; i++) {
                const d = frames[f + 1]![i]! - 2 * frames[f]![i]! + frames[f - 1]![i]!;
                sum += d * d;
                count++;
              }
            return Math.sqrt(sum / count);
          };
          const cameraFrames: Float32Array[] = [],
            movingFrames: Float32Array[] = [];
          const projection = internal.camera.projectionMatrix.clone(),
            inverseProjection = internal.camera.projectionMatrixInverse.clone(),
            aspect = internal.camera.aspect;
          for (let i = 0; i < 16; i++) {
            internal.camera.setViewOffset(width, height, i / 8, 0, width, height);
            cameraFrames.push(roi(await image()));
          }
          internal.camera.clearViewOffset();
          internal.camera.aspect = aspect;
          internal.camera.projectionMatrix.copy(projection);
          internal.camera.projectionMatrixInverse.copy(inverseProjection);
          for (let i = 0; i < 16; i++) {
            internal.hairClock.seconds = i / 30;
            internal.surface.animateHair(i / 30);
            movingFrames.push(roi(await image()));
          }
          internal.hairClock.seconds = 0;
          internal.surface.animateHair(0);
          await image();
          const restored = difference(initial, await image());
          // La v3 tramée peut changer quelques pixels au seuil après un aller-retour : on conserve ce constat.
          if (model === 'hair-shading-v4')
            assert(restored === 0, `Retour mouvement non identique ${style}/${view}/${model}: ${restored}`);
          stats.push({
            model,
            grain: Math.sqrt(grain / n),
            cameraShimmer: acceleration(cameraFrames),
            motionShimmer: acceleration(movingFrames),
            mean: mean / n,
            count: internal.surface.visibleHair!.fibreCount,
            returnedChangedPixels: restored,
          });
        }
        const [previous, stable] = stats;
        assert(stable!.count === previous!.count, 'Nombre de fibres modifié');
        assert(stable!.grain < previous!.grain, `Grain non réduit : ${style}/${view}`);
        assert(
          stable!.cameraShimmer < previous!.cameraShimmer * 0.9,
          `Scintillement caméra non réduit : ${style}/${view}`,
        );
        assert(
          stable!.motionShimmer < previous!.motionShimmer * 0.5,
          `Scintillement animation non réduit : ${style}/${view}`,
        );
        measurements.push({
          style,
          view,
          stats,
          ratios: {
            grain: stable!.grain / previous!.grain,
            camera: stable!.cameraShimmer / previous!.cameraShimmer,
            motion: stable!.motionShimmer / previous!.motionShimmer,
          },
        });
        await post(`hair-stable-${backend}-partial.json`, JSON.stringify(measurements, null, 2));
        await sheet(`hair-stable-${backend}-${style}-${view}.png`, images, [
          'Avant · masque tramé',
          'Après · couverture stable',
        ]);
      }
    }
    if (params.has('perf')) {
      internal.renderer.setAnimationLoop(null);
      host.style.width = '1920px';
      host.style.height = '1080px';
      internal.renderer.setPixelRatio(1);
      internal.resize();
      const gpu = internal.renderer.backend as unknown as { device?: GPUDevice; gl?: WebGL2RenderingContext },
        pixel = new Uint8Array(4);
      const sync = async () => {
        if (gpu.device) await gpu.device.queue.onSubmittedWorkDone();
        else gpu.gl!.readPixels(0, 0, 1, 1, gpu.gl!.RGBA, gpu.gl!.UNSIGNED_BYTE, pixel);
      };
      const models = ['hair-shading-v3', 'hair-shading-v4'] as const;
      for (const close of [false, true])
        for (const moving of [false, true]) {
          status.textContent = `1080p · proche ${close} · mouvement ${moving}`;
          studio.setOptions({ ...options, hairStyle: 'bob', hairShading: 'hair-shading-v4' });
          if (close) frame('front');
          else studio.view('front');
          await settle();
          const times = { 'hair-shading-v3': [] as number[], 'hair-shading-v4': [] as number[] };
          const drawCounts = { 'hair-shading-v3': [] as number[], 'hair-shading-v4': [] as number[] };
          for (let i = 0; i < 40; i++) {
            // Ordre alterné et même pose pour les deux shaders, avec le même recalcul d'ombre si animé.
            for (const model of i % 2 ? models : [...models].reverse()) {
              await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
              setHairShadingModel(model);
              internal.surface.setHairShading(model);
              internal.surface.animateHair(moving ? i / 30 + 2 : 0);
              if (moving) internal.hairShadow.invalidate();
              const firstDraw = internal.renderer.info.render.drawCalls;
              const start = performance.now();
              internal.renderHairShadow();
              internal.lighting.render();
              const draws = internal.renderer.info.render.drawCalls - firstDraw;
              assert(draws > 5, `Passe de scène réutilisée : ${draws} appels`);
              await sync();
              if (i >= 10) {
                times[model].push(performance.now() - start);
                drawCounts[model].push(draws);
              }
            }
          }
          for (const model of models) {
            const values = times[model];
            values.sort((a, b) => a - b);
            costs.push({
              model,
              moving,
              close,
              count: internal.surface.visibleHair!.fibreCount,
              resolution: [1920, 1080],
              medianMs: values[15],
              p95Ms: values[28],
              drawCalls: [Math.min(...drawCounts[model]), Math.max(...drawCounts[model])],
            });
          }
        }
      internal.surface.animateHair(0);
    }
    studio.setOptions({ ...options, hairShading: 'hair-shading-v4', hairStyle: 'none' });
    await settle();
    studio.setOptions({ ...options, hairShading: 'hair-shading-v4', hairStyle: styles[0] ?? 'bob' });
    await settle();
    assert((await signature()) === before, 'Look ou champs modifiés');
    assert(errors.length === 0, errors.join('\n'));
    const result = {
      passed: true,
      checkedAt: new Date().toISOString(),
      backend: studio.diagnostics().backend,
      paintingBackend: studio.diagnostics().paintingBackend,
      adapter: studio.diagnostics().adapter,
      browser: navigator.userAgent,
      model: 'hair-shading-v4',
      lighting: options.lighting,
      sheets,
      measurements,
      costs,
      unchangedLookAndFields: true,
      gpuErrors: errors,
    };
    await post(
      `hair-stable-${backend}${params.has('raking') ? '-raking' : ''}${params.has('timingOnly') ? '-timing' : ''}.json`,
      JSON.stringify(result, null, 2),
    );
    return result;
  } finally {
    studio.dispose();
  }
}

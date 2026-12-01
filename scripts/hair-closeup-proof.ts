/** Studio isolé : aucun accès au stockage de l'étude ou aux préférences. */
import * as THREE from 'three/webgpu';
import { Studio, type StudioOptions } from '../apps/web-studio/src/studio';
import type { AvatarSurface } from '../apps/web-studio/src/avatar-surface';
import { HEAD_CENTRE } from '../apps/web-studio/src/hair-motion';
import type { HairStyleId } from '../apps/web-studio/src/avatar-hair';
import { setHairShadingModel, type HairShadingModel, type HairDeepShadow } from '../apps/web-studio/src/hair-shading';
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
    hairShading: 'hair-shading-v4',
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
  let lastFrame = -1;
  const nextFrame = async () => {
    // L'identifiant interne garantit une nouvelle scène, même si les timers sont retardés sous charge.
    const nodes = (internal.renderer as unknown as { _nodes: { nodeFrame: { frameId: number } } })._nodes;
    for (let i = 0; i < 120; i++) {
      await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
      if (nodes.nodeFrame.frameId > lastFrame) {
        lastFrame = nodes.nodeFrame.frameId;
        return;
      }
    }
    throw Error('Horloge Three suspendue');
  };
  const image = async () => {
    await nextFrame();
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
  const frame = (view: string) => {
    studio.view('right');
    const zoom = view === 'macro' ? 0.33 : view === 'roots' ? 0.52 : view === 'lengths' ? 0.6 : 0.95;
    const y = view === 'macro' ? 8 : view === 'roots' ? 7 : view === 'lengths' ? -8 : -3;
    internal.camera.position.sub(internal.controls.target).multiplyScalar(zoom).add(internal.controls.target);
    internal.camera.position.y += y;
    internal.controls.target.y += y;
    internal.controls.update();
  };
  const sheet = async (name: string, images: HTMLImageElement[], labels: string[]) => {
    const cellW = 480,
      cellH = 434,
      canvas = document.createElement('canvas');
    canvas.width = cellW * images.length;
    canvas.height = cellH;
    const ctx = canvas.getContext('2d')!;
    images.forEach((img, i) => {
      ctx.drawImage(img, i * cellW, 34, cellW, 400);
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
    internal.renderer.setAnimationLoop(null);
    const styles = (
      params.has('timingOnly')
        ? []
        : (params.get('styles')?.split(',') ?? ['long-straight', 'long-bangs', 'long-messy', 'long-afro'])
    ) as HairStyleId[];
    const measurements: object[] = [],
      costs: object[] = [],
      zoomChecks: object[] = [];
    const zoomTo = (pixels: number) => {
      const root = internal.surface.visibleHair!.root;
      root.updateWorldMatrix(true, false);
      const centre = HEAD_CENTRE.clone().applyMatrix4(root.matrixWorld);
      const distance =
        (0.1 * root.matrixWorld.getMaxScaleOnAxis() * host.clientHeight) /
        (pixels * Math.tan((internal.camera.fov * Math.PI) / 360));
      internal.controls.target.copy(centre);
      internal.camera.position.copy(centre).addScaledVector(new THREE.Vector3(-0.6, 0.04, 0.8).normalize(), distance);
      internal.camera.lookAt(centre);
    };
    internal.renderer.setPixelRatio(Number(params.get('dpr') ?? 1));
    internal.resize();
    for (const style of styles) {
      for (const view of params.get('views')?.split(',') ?? ['roots', 'lengths', 'macro']) {
        const images: HTMLImageElement[] = [],
          stats: {
            model: string;
            grain: number;
            cameraShimmer: number;
            motionShimmer: number;
            orbitShimmer: number;
            mean: number;
            count: number;
            returnedChangedPixels: number;
          }[] = [];
        for (const model of ['hair-shading-v4', 'hair-shading-v5'] as HairShadingModel[]) {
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
            Math.floor(width * 0.06),
            Math.floor(height * 0.12),
            Math.floor(width * 0.48),
            Math.floor(height * 0.88),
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
            movingFrames: Float32Array[] = [],
            orbitFrames: Float32Array[] = [];
          const projection = internal.camera.projectionMatrix.clone(),
            inverseProjection = internal.camera.projectionMatrixInverse.clone(),
            aspect = internal.camera.aspect;
          for (let i = 0; i < (params.has('inspect') ? 0 : 20); i++) {
            internal.camera.setViewOffset(width, height, i / 8, 0, width, height);
            cameraFrames.push(roi(await image()));
          }
          internal.camera.clearViewOffset();
          internal.camera.aspect = aspect;
          internal.camera.projectionMatrix.copy(projection);
          internal.camera.projectionMatrixInverse.copy(inverseProjection);
          const startPosition = internal.camera.position.clone(),
            startQuaternion = internal.camera.quaternion.clone();
          for (let i = 0; i < (params.has('inspect') ? 0 : 20); i++) {
            internal.camera.position
              .copy(startPosition)
              .sub(internal.controls.target)
              .applyAxisAngle(new THREE.Vector3(0, 1, 0), (i * Math.PI) / 3600)
              .add(internal.controls.target);
            internal.camera.lookAt(internal.controls.target);
            orbitFrames.push(roi(await image()));
          }
          internal.camera.position.copy(startPosition);
          internal.camera.quaternion.copy(startQuaternion);
          for (let i = 0; i < (params.has('inspect') ? 0 : 20); i++) {
            internal.hairClock.seconds = i / 30;
            internal.surface.animateHair(i / 30);
            movingFrames.push(roi(await image()));
          }
          internal.hairClock.seconds = 0;
          internal.surface.animateHair(0);
          await image();
          const restored = difference(initial, await image());
          // La v3 tramée peut changer quelques pixels au seuil après un aller-retour : on conserve ce constat.
          if (model === 'hair-shading-v5' && !params.has('inspect'))
            assert(restored === 0, `Retour mouvement non identique ${style}/${view}/${model}: ${restored}`);
          stats.push({
            model,
            grain: Math.sqrt(grain / n),
            cameraShimmer: acceleration(cameraFrames),
            motionShimmer: acceleration(movingFrames),
            orbitShimmer: acceleration(orbitFrames),
            mean: mean / n,
            count: internal.surface.visibleHair!.fibreCount,
            returnedChangedPixels: restored,
          });
        }
        const [a, b] = stats;
        measurements.push({
          style,
          view,
          stats,
          ratios: Object.fromEntries(
            ['grain', 'cameraShimmer', 'motionShimmer', 'orbitShimmer'].map(key => [
              key,
              b![key as 'grain'] / a![key as 'grain'],
            ]),
          ),
        });
        await post(`hair-closeup-${backend}-partial.json`, JSON.stringify(measurements, null, 2));
        await sheet(`hair-closeup-${backend}-${style}-${view}.png`, images, ['Avant · v4', 'Après · gros plans']);
      }
    }
    if (!params.has('inspect')) {
      studio.setOptions({ ...options, hairStyle: styles[0] ?? 'long-straight' });
      await settle();
      const hair = internal.surface.visibleHair!;
      const buffers = hair.fibreMeshes.map(m => m.geometry.getAttribute('position').array);
      for (const model of ['hair-shading-v4', 'hair-shading-v5'] as const) {
        setHairShadingModel(model);
        internal.surface.setHairShading(model);
        const counts: number[] = [],
          transitionFrames: HTMLImageElement[][] = [[], []];
        zoomTo(330);
        await image();
        const passes = internal.hairShadow.renderedPasses;
        for (let px = 330; px <= 562; px++) {
          zoomTo(px);
          hair.updateDetail(internal.camera, host.clientHeight);
          counts.push(hair.fibreCount);
          if (px >= 380 && px <= 382) transitionFrames[0]!.push(await image());
          else if (px >= 550 && px <= 552) transitionFrames[1]!.push(await image());
          else if (px % 16 === 0) await image();
        }
        await image();
        const deepPassesDuringZoom = internal.hairShadow.renderedPasses - passes;
        if (model === 'hair-shading-v5') assert(deepPassesDuringZoom === 0, 'Recalcul des ombres pendant un zoom seul');
        let maxJump = 0;
        for (let i = 1; i < counts.length; i++) maxJump = Math.max(maxJump, counts[i]! - counts[i - 1]!);
        assert(
          hair.fibreMeshes.every((m, i) => m.geometry.getAttribute('position').array === buffers[i]),
          'Buffers reconstruits au zoom',
        );
        if (model === 'hair-shading-v5') assert(maxJump <= 64, `Saut au zoom : ${maxJump}`);
        const revision = hair.shadowRevision;
        hair.updateDetail(internal.camera, host.clientHeight);
        assert(hair.shadowRevision === revision, 'Ombre invalidée au repos');
        const transitionResidual = transitionFrames.map(frames => {
          const p = frames.map(pixels),
            w = frames[0]!.width,
            h = frames[0]!.height;
          let total = 0,
            n = 0;
          for (let y = Math.floor(h * 0.12); y < h * 0.88; y++)
            for (let x = Math.floor(w * 0.06); x < w * 0.48; x++)
              for (let c = 0; c < 3; c++) {
                const at = (y * w + x) * 4 + c,
                  v = p[2]![at]! - 2 * p[1]![at]! + p[0]![at]!;
                total += v * v;
                n++;
              }
          return Math.sqrt(total / n);
        });
        zoomChecks.push({
          model,
          transitionResidual,
          maxJumpPerHeadPixel: maxJump,
          first: counts[0],
          last: counts.at(-1),
          buffersUnchanged: true,
          deepPassesDuringZoom,
        });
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
      const models = ['hair-shading-v4', 'hair-shading-v5'] as const;
      for (const style of ['long-straight', 'long-afro'] as const)
        for (const state of ['still', 'motion', 'zoom'] as const) {
          status.textContent = `1080p · ${style} · ${state}`;
          studio.setOptions({ ...options, hairStyle: style, hairShading: 'hair-shading-v5' });
          frame('macro');
          await settle();
          const times = models.map(() => [] as number[]),
            calls = models.map(() => [] as number[]);
          const order =
            state === 'zoom'
              ? [0, 1].flatMap(which => Array.from({ length: 40 }, (_, i) => ({ which, i })))
              : Array.from({ length: 40 }, (_, i) => (i % 2 ? [0, 1] : [1, 0]).map(which => ({ which, i }))).flat();
          for (const { i, which } of order) {
            await nextFrame();
            const model = models[which]!;
            setHairShadingModel(model);
            internal.surface.setHairShading(model);
            if (state === 'zoom') zoomTo(330 + i * 1.5);
            internal.surface.animateHair(state === 'motion' ? i / 30 + 2 : 0);
            if (state === 'motion') internal.hairShadow.invalidate();
            const beforeDraws = internal.renderer.info.render.drawCalls,
              start = performance.now();
            internal.renderHairShadow();
            internal.lighting.render();
            const draws = internal.renderer.info.render.drawCalls - beforeDraws;
            assert(draws > 5, `Passe réutilisée : ${draws}`);
            await sync();
            if (i >= 10) {
              times[which]!.push(performance.now() - start);
              calls[which]!.push(draws);
            }
          }
          for (const [which, model] of models.entries()) {
            const values = times[which]!.sort((a, b) => a - b);
            costs.push({
              style,
              model,
              state,
              resolution: [1920, 1080],
              medianMs: values[15],
              p95Ms: values[28],
              drawCalls: [Math.min(...calls[which]!), Math.max(...calls[which]!)],
            });
          }
        }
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
      model: 'hair-shading-v5',
      dpr: Number(params.get('dpr') ?? 1),
      lighting: options.lighting,
      sheets,
      measurements,
      zoomChecks,
      costs,
      unchangedLookAndFields: true,
      gpuErrors: errors,
    };
    await post(
      `hair-closeup-${backend}${params.has('raking') ? '-raking' : ''}${params.has('timingOnly') ? '-timing' : ''}.json`,
      JSON.stringify(result, null, 2),
    );
    return result;
  } finally {
    studio.dispose();
  }
}

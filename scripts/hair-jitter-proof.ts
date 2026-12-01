/** Studio isolé : aucun accès au stockage de l'étude ou aux préférences. */
import * as THREE from 'three/webgpu';
import { Studio, type StudioOptions } from '../apps/web-studio/src/studio';
import type { AvatarSurface } from '../apps/web-studio/src/avatar-surface';
import type { HairStyleId } from '../apps/web-studio/src/avatar-hair';
import { type HairShadingModel, type HairDeepShadow } from '../apps/web-studio/src/hair-shading';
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
    hairShading: (params.get('model') ?? 'hair-shading-v5') as HairShadingModel,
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
    status.textContent = 'Initialisation';
    await studio.init();
    assert(!studio.diagnostics().error, studio.diagnostics().error ?? 'Initialisation');
    (internal.renderer.backend as unknown as { device?: GPUDevice }).device?.addEventListener('uncapturederror', e =>
      errors.push(e.error.message),
    );
    await studio.switchAvatar('metahuman');
    const face = parseCanonicalOBJ(await (await fetch('/assets/canonical/canonical_face_model.obj')).text());
    await studio.load(projectFixture(buildMask(face, 1024)));
    studio.toggleSimulation();
    if (studio.diagnostics().simulationPlaying) studio.toggleSimulation();
    internal.renderer.setAnimationLoop(null);
    const before = await signature();
    const style = (params.get('style') ?? 'long-straight') as HairStyleId;
    studio.setOptions({ ...options, hairStyle: style });
    internal.renderer.setPixelRatio(1);
    internal.resize();
    studio.view('right');
    internal.camera.position
      .sub(internal.controls.target)
      .multiplyScalar(params.get('view') === 'roots' ? 0.33 : 0.42)
      .add(internal.controls.target);
    const offset = params.get('view') === 'roots' ? new THREE.Vector3(0, 8, 0) : new THREE.Vector3(-4.7, -5, -3.8);
    internal.camera.position.add(offset);
    internal.controls.target.add(offset);
    internal.controls.update();
    await settle();
    const hair = internal.surface.visibleHair!,
      originalShadow = internal.renderHairShadow.bind(internal);
    const variants = params.get('variants')?.split(',') ?? ['v6'];
    const result: {
      variant: string;
      jitterRms: number;
      mean: number;
      medianMs: number;
      p95Ms: number;
      draws: number[];
      fibres: number;
      pauseChanges: number;
      viewResetChanges: number;
      faceTemporalChanges: number | null;
      shadowReferenceMae: number | null;
    }[] = [];
    const changed = (a: Uint8ClampedArray, b: Uint8ClampedArray) => {
      let n = 0;
      for (let i = 0; i < a.length; i += 4) if (a[i] !== b[i] || a[i + 1] !== b[i + 1] || a[i + 2] !== b[i + 2]) n++;
      return n;
    };
    for (const variant of variants) {
      status.textContent = `${style} · ${variant}`;
      internal.renderHairShadow = originalShadow;
      internal.hairShadow.bypass = variant === 'no-shadow';
      studio.setOptions({
        ...options,
        hairStyle: style,
        hairShading:
          variant === 'v5' ? 'hair-shading-v5' : variant.startsWith('v6') ? 'hair-shading-v6' : options.hairShading,
        ambientOcclusion: variant !== 'no-ao',
      });
      hair.setFibres(variant === 'no-fibres' ? 0 : 1);
      internal.surface.animateHair(2);
      await image();
      await image();
      if (variant === 'frozen-shadow') internal.renderHairShadow = () => {};
      const frames: Uint8ClampedArray[] = [],
        times: number[] = [],
        draws: number[] = [],
        snapshots: HTMLImageElement[] = [];
      for (let i = 0; i < (params.has('quick') ? 16 : 40); i++) {
        internal.hairClock.seconds = 2 + i / 60;
        internal.surface.animateHair(2 + i / 60);
        const img = await image();
        frames.push(pixels(img));
        if (i === 0 || i === (params.has('quick') ? 8 : 20)) snapshots.push(img);
        if (params.has('video'))
          await post(
            `jitter-${backend}-${variant}-${String(i).padStart(3, '0')}.png`,
            await (await fetch(img.src)).blob(),
          );
      }
      const w = snapshots[0]!.width,
        h = snapshots[0]!.height;
      let sum = 0,
        count = 0,
        mean = 0;
      for (let f = 1; f < frames.length - 1; f++)
        for (let y = Math.floor(h * 0.1); y < h * 0.9; y++)
          for (let x = Math.floor(w * 0.05); x < w * 0.8; x++) {
            const at = (y * w + x) * 4,
              l = (p: Uint8ClampedArray) => p[at]! * 0.2126 + p[at + 1]! * 0.7152 + p[at + 2]! * 0.0722;
            const d = l(frames[f + 1]!) - 2 * l(frames[f]!) + l(frames[f - 1]!);
            sum += d * d;
            mean += l(frames[f]!);
            count++;
          }
      const paused = pixels(await image()),
        pausedAgain = pixels(await image()),
        pauseChanges = changed(paused, pausedAgain);
      assert(pauseChanges === 0, 'La pause doit rester pixel-identique');
      let faceTemporalChanges = 0,
        shadowReferenceMae = 0,
        faceSamples = 0;
      internal.hairShadow.fullFibres = true;
      const fullShadow = pixels(await image());
      internal.hairShadow.fullFibres = false;
      for (let y = Math.floor(h * 0.25); y < h * 0.65; y++)
        for (let x = Math.floor(w * 0.6); x < w * 0.95; x++) {
          const at = (y * w + x) * 4,
            animated = frames.at(-1)!;
          if (animated[at] !== paused[at] || animated[at + 1] !== paused[at + 1] || animated[at + 2] !== paused[at + 2])
            faceTemporalChanges++;
          for (let c = 0; c < 3; c++) {
            shadowReferenceMae += Math.abs(fullShadow[at + c]! - paused[at + c]!);
            faceSamples++;
          }
        }
      shadowReferenceMae /= faceSamples;
      const faceCheckApplied = style === 'long-straight' && params.get('view') !== 'roots';
      if (faceCheckApplied) assert(faceTemporalChanges === 0, 'Le filtre temporel a touché le visage');

      const savedCamera = internal.camera.position.clone();
      internal.camera.position.x += 0.05;
      internal.camera.updateMatrixWorld();
      const moved = pixels(await image()),
        movedAgain = pixels(await image()),
        viewResetChanges = changed(moved, movedAgain);
      assert(viewResetChanges === 0, 'Historique résiduel après un changement de vue');
      internal.camera.position.copy(savedCamera);
      internal.camera.updateMatrixWorld();
      await sheet(`jitter-${backend}-${style}-${variant}.png`, snapshots, [
        `${variant} · t=2 s`,
        `${variant} · t=${params.has('quick') ? '2,13' : '2,33'} s`,
      ]);
      host.style.width = '1920px';
      host.style.height = '1080px';
      internal.resize();
      await image();
      await image();
      const backendDevice = internal.renderer.backend as unknown as { device?: GPUDevice; gl?: WebGL2RenderingContext };
      const p = new Uint8Array(4);
      internal.renderer.info.autoReset = false;
      for (let i = 0; i < (params.has('quick') ? 20 : 40); i++) {
        await nextFrame();
        internal.surface.animateHair(3 + i / 60);
        internal.renderer.info.reset();
        const start = performance.now();
        internal.renderHairShadow();
        internal.lighting.render();
        if (backendDevice.device) await backendDevice.device.queue.onSubmittedWorkDone();
        else backendDevice.gl!.readPixels(0, 0, 1, 1, backendDevice.gl!.RGBA, backendDevice.gl!.UNSIGNED_BYTE, p);
        const elapsed = performance.now() - start;
        if (i >= 10) {
          times.push(elapsed);
          draws.push(internal.renderer.info.render.drawCalls);
        }
      }
      times.sort((a, b) => a - b);
      const jitterRms = Math.sqrt(sum / count);
      result.push({
        variant,
        jitterRms,
        mean: mean / count,
        medianMs: times[Math.floor(times.length * 0.5)]!,
        p95Ms: times[Math.floor(times.length * 0.95)]!,
        draws,
        fibres: hair.fibreCount,
        pauseChanges,
        viewResetChanges,
        faceTemporalChanges: faceCheckApplied ? faceTemporalChanges : null,
        shadowReferenceMae: faceCheckApplied ? shadowReferenceMae : null,
      });
      host.style.width = '960px';
      host.style.height = '800px';
      internal.resize();
      await post(`jitter-${backend}-${style}-partial.json`, JSON.stringify(result, null, 2));
    }
    internal.renderHairShadow = originalShadow;
    internal.hairShadow.bypass = false;
    assert((await signature()) === before, 'Champs ou look modifiés');
    assert(!errors.length, errors.join('\n'));
    const data = {
      initialModel: options.hairShading,
      view: params.get('view') ?? 'lengths',
      sequenceFrames: params.has('quick') ? 16 : 40,
      backend: studio.diagnostics().backend,
      adapter: studio.diagnostics().adapter,
      style,
      results: result,
      fieldsUnchanged: true,
      errors,
      checkedAt: new Date().toISOString(),
    };
    await post(`jitter-${backend}-${style}.json`, JSON.stringify(data, null, 2));
    const baseline = result.find(r => r.variant === 'v6') ?? result[0]!;
    const reference = result.find(r => r.variant === 'v5');
    if (params.has('assert'))
      assert(
        baseline.jitterRms < 2 && (reference ? baseline.medianMs < reference.medianMs * 0.85 : baseline.medianMs < 25),
        `Jitter ${baseline.jitterRms.toFixed(2)}/255 ; image ${baseline.medianMs.toFixed(1)} ms`,
      );
    return data;
  } finally {
    studio.dispose();
  }
}

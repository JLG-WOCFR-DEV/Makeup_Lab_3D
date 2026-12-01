/** Studio isolé : aucun accès au stockage de l'étude ou aux préférences. */
import * as THREE from 'three/webgpu';
import { Studio, type StudioOptions } from '../apps/web-studio/src/studio';
import type { StudioLighting } from '../apps/web-studio/src/studio-lighting';
import type { AvatarSurface } from '../apps/web-studio/src/avatar-surface';
import { HAIR_STYLES, type HairStyleId } from '../apps/web-studio/src/avatar-hair';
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
    hairShading: (params.get('model') ?? 'hair-shading-v6') as HairShadingModel,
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
    lighting: StudioLighting;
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
    lastFrame = (internal.renderer as unknown as { _nodes: { nodeFrame: { frameId: number } } })._nodes.nodeFrame
      .frameId;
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
    const currentRender = internal.lighting.render.bind(internal.lighting);
    const legacyRender = () => {
      const l = internal.lighting as unknown as {
        shadowCache: { update(s: THREE.Scene, k: unknown): void };
        keyLight: unknown;
        pipeline: { render(): void };
      };
      l.shadowCache.update(internal.scene, l.keyLight);
      l.pipeline.render();
    };
    const reports = [];
    const styles = params.has('longs')
      ? HAIR_STYLES.filter(s => s.group === 'long').map(s => s.id)
      : [(params.get('style') ?? 'long-straight') as HairStyleId];
    for (const style of styles)
      for (const movement of params.has('longs') ? ['orbit', 'zoom'] : [params.get('move') ?? 'orbit']) {
        params.set('move', movement);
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
        let frameSeconds = 0;
        const temporal = internal.lighting.setHairTemporal.bind(internal.lighting);
        internal.lighting.setHairTemporal = (...args: Parameters<StudioLighting['setHairTemporal']>) => {
          args[6] = frameSeconds;
          temporal(...args);
        };
        const time = (i: number, start = 2) => (params.has('pausedHair') ? 2 : start + i / 60);
        const variants = params.get('variants')?.split(',') ?? ['v6'];
        const origin = internal.camera.position.clone(),
          target = internal.controls.target.clone();
        const cameraPose = (i: number) => {
          const offset = origin.clone().sub(target);
          if (params.get('move') === 'zoom') offset.multiplyScalar(1 - i * 0.0025);
          else if (params.get('move') !== 'still') offset.applyAxisAngle(new THREE.Vector3(0, 1, 0), i * 0.002);
          internal.camera.position.copy(target).add(offset);
          internal.camera.lookAt(target);
          internal.camera.updateMatrixWorld();
        };
        const result: {
          variant: string;
          jitterRms: number;
          mean: number;
          medianMs: number | null;
          p95Ms: number | null;
          draws: number[];
          fibres: number;
          pauseChanges: number;
          viewResetChanges: number;
          faceTemporalChanges: number | null;
          shadowReferenceMae: number | null;
        }[] = [];
        const changed = (a: Uint8ClampedArray, b: Uint8ClampedArray) => {
          let n = 0;
          for (let i = 0; i < a.length; i += 4)
            if (a[i] !== b[i] || a[i + 1] !== b[i + 1] || a[i + 2] !== b[i + 2]) n++;
          return n;
        };
        if (params.has('timing')) {
          host.style.width = '1920px';
          host.style.height = '1080px';
          internal.resize();
          const device = internal.renderer.backend as unknown as { device?: GPUDevice; gl?: WebGL2RenderingContext };
          const pixel = new Uint8Array(4),
            blocks: { variant: string; medianMs: number; p95Ms: number; draws: number[] }[] = [];
          internal.renderer.info.autoReset = false;
          for (let block = 0; block < 4; block++)
            for (const variant of block % 2 ? [...variants].reverse() : variants) {
              status.textContent = `Fluidité ${block + 1}/4 · ${variant}`;
              internal.lighting.render = variant === 'legacy-frame' ? legacyRender : currentRender;
              studio.setOptions({
                ...options,
                hairStyle: style,
                hairShading: variant.endsWith('-frame')
                  ? options.hairShading
                  : /^v1[01]$/.test(variant)
                    ? (`hair-shading-${variant}` as HairShadingModel)
                    : variant === 'v9'
                      ? 'hair-shading-v9'
                      : variant === 'v8'
                        ? 'hair-shading-v8'
                        : variant === 'v6'
                          ? 'hair-shading-v6'
                          : 'hair-shading-v7',
              });
              cameraPose(0);
              await image();
              await image();
              const times: number[] = [],
                draws: number[] = [];
              for (let i = 0; i < 24; i++) {
                await nextFrame();
                cameraPose(i);
                frameSeconds += 1 / 60;
                internal.surface.animateHair(time(i, 3));
                internal.renderer.info.reset();
                const start = performance.now();
                internal.renderHairShadow();
                internal.lighting.render();
                if (device.device) await device.device.queue.onSubmittedWorkDone();
                else device.gl!.readPixels(0, 0, 1, 1, device.gl!.RGBA, device.gl!.UNSIGNED_BYTE, pixel);
                if (i >= 8) {
                  times.push(performance.now() - start);
                  draws.push(internal.renderer.info.render.drawCalls);
                }
              }
              times.sort((a, b) => a - b);
              blocks.push({ variant, medianMs: times[8]!, p95Ms: times[15]!, draws });
            }
          const data = {
            kind: 'interleaved-1080p',
            movement: params.get('move') ?? 'orbit',
            style,
            backend: studio.diagnostics().backend,
            blocks,
            fieldsUnchanged: (await signature()) === before,
            errors,
            checkedAt: new Date().toISOString(),
          };
          assert(data.fieldsUnchanged && !errors.length, 'Champs ou moteur modifiés');
          await post(`camera-timing-${backend}-${params.get('move') ?? 'orbit'}.json`, JSON.stringify(data, null, 2));
          return data;
        }
        for (const variant of variants) {
          status.textContent = `${style} · ${variant}`;
          cameraPose(0);
          internal.lighting.render = variant === 'legacy-frame' ? legacyRender : currentRender;
          internal.renderHairShadow = originalShadow;
          internal.hairShadow.bypass = variant === 'no-shadow';
          studio.setOptions({
            ...options,
            hairStyle: style,
            hairShading: /^v1[01]$/.test(variant)
              ? (`hair-shading-${variant}` as HairShadingModel)
              : variant === 'v9'
                ? 'hair-shading-v9'
                : variant === 'v8'
                  ? 'hair-shading-v8'
                  : variant === 'v5'
                    ? 'hair-shading-v5'
                    : variant === 'v7'
                      ? ('hair-shading-v7' as HairShadingModel)
                      : variant.startsWith('v6')
                        ? 'hair-shading-v6'
                        : options.hairShading,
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
            cameraPose(i);
            frameSeconds += 1 / 60;
            internal.hairClock.seconds = time(i);
            internal.surface.animateHair(time(i));
            const img = await image();
            frames.push(pixels(img));
            if (i === 0 || i === (params.has('quick') ? 8 : 20)) snapshots.push(img);
            if (params.has('video'))
              await post(
                `camera-${params.get('move') ?? 'orbit'}${params.has('pausedHair') ? '-paused' : ''}-${backend}-${variant}-${String(i).padStart(3, '0')}.png`,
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
          if (params.has('burst')) {
            await nextFrame();
            frameSeconds += 1 / 60;
            internal.surface.animateHair(time((params.has('quick') ? 16 : 40) - 1) + 1 / 60);
            studio.screenshot(); // Dernière image animée et première pause dans le même tick navigateur.
            const url = studio.screenshot(),
              first = new Image();
            await new Promise(resolve => {
              first.onload = resolve;
              first.src = url;
            });
            const second = await image(),
              changes = changed(pixels(first), pixels(second));
            await post(`pause-burst-${backend}-${variant}.json`, JSON.stringify({ style, variant, changes }));
            assert(
              variant === 'legacy-frame' ? changes > 0 : changes === 0,
              `Pause dans le même tick : ${changes} pixels résiduels`,
            );
          }
          const pauseState = () => ({
            camera: internal.camera.matrixWorld.toArray(),
            time: hair.animationTime,
            fibres: hair.fibreCount,
            objects: internal.scene.children.map(o => ({ name: o.name, visible: o.visible, uuid: o.uuid })),
          });
          const stateA = pauseState(),
            pauseImage = await image(),
            stateB = pauseState(),
            pauseImageB = await image(),
            stateC = pauseState();
          const paused = pixels(pauseImage),
            pausedAgain = pixels(pauseImageB),
            pauseChanges = changed(paused, pausedAgain);
          if (pauseChanges) {
            await post(
              `pause-failure-${backend}.json`,
              JSON.stringify({ style, movement, variant, pauseChanges, stateA, stateB, stateC }, null, 2),
            );
            await post(`pause-a-${backend}.png`, await (await fetch(pauseImage.src)).blob());
            await post(`pause-b-${backend}.png`, await (await fetch(pauseImageB.src)).blob());
          }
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
              if (
                animated[at] !== paused[at] ||
                animated[at + 1] !== paused[at + 1] ||
                animated[at + 2] !== paused[at + 2]
              )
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
          internal.camera.position.x += 12;
          internal.camera.updateMatrixWorld();
          const moved = pixels(await image()),
            movedAgain = pixels(await image()),
            viewResetChanges = changed(moved, movedAgain);
          assert(viewResetChanges === 0, 'Historique résiduel après un changement de vue');
          internal.camera.position.copy(savedCamera);
          internal.camera.updateMatrixWorld();
          await sheet(
            `camera-${params.get('move') ?? 'orbit'}${params.has('pausedHair') ? '-paused' : ''}-${backend}-${style}-${variant}.png`,
            snapshots,
            [`${variant} · t=2 s`, `${variant} · t=${params.has('quick') ? '2,13' : '2,33'} s`],
          );
          if (!params.has('noTiming')) {
            host.style.width = '1920px';
            host.style.height = '1080px';
            internal.resize();
            await image();
            await image();
          }
          const backendDevice = internal.renderer.backend as unknown as {
            device?: GPUDevice;
            gl?: WebGL2RenderingContext;
          };
          const p = new Uint8Array(4);
          internal.renderer.info.autoReset = false;
          for (let i = 0; i < (params.has('noTiming') ? 0 : params.has('quick') ? 20 : 40); i++) {
            await nextFrame();
            cameraPose(i);
            frameSeconds += 1 / 60;
            internal.surface.animateHair(time(i, 3));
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
            medianMs: times[Math.floor(times.length * 0.5)] ?? null,
            p95Ms: times[Math.floor(times.length * 0.95)] ?? null,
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
          await post(
            `camera-${params.get('move') ?? 'orbit'}${params.has('pausedHair') ? '-paused' : ''}-${backend}-${style}-partial.json`,
            JSON.stringify(result, null, 2),
          );
        }
        internal.renderHairShadow = originalShadow;
        internal.hairShadow.bypass = false;
        assert((await signature()) === before, 'Champs ou look modifiés');
        assert(!errors.length, errors.join('\n'));
        const data = {
          hairAnimated: !params.has('pausedHair'),
          initialModel: options.hairShading,
          movement: params.get('move') ?? 'orbit',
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
        await post(
          `camera-${params.get('move') ?? 'orbit'}${params.has('pausedHair') ? '-paused' : ''}-${backend}-${style}.json`,
          JSON.stringify(data, null, 2),
        );
        const baseline =
          result.find(r => r.variant === 'v9') ??
          result.find(r => r.variant === 'v8') ??
          result.find(r => r.variant === 'v7') ??
          result[0]!;
        const reference = result.some(r => r.variant === 'v9')
          ? result.find(r => r.variant === 'v8')
          : result.some(r => r.variant === 'v8')
            ? result.find(r => r.variant === 'v7')
            : result.find(r => r.variant === 'v6');
        if (params.has('assert'))
          assert(
            !!reference &&
              baseline.jitterRms <=
                reference.jitterRms *
                  (baseline.variant === 'v9'
                    ? 1.01
                    : baseline.variant === 'v8'
                      ? 1.1
                      : params.get('move') === 'still'
                        ? 1.01
                        : 0.8) &&
              baseline.fibres === reference.fibres,
            `Jitter ${baseline.jitterRms.toFixed(2)}/255 ; fibres ${baseline.fibres}`,
          );
        internal.lighting.setHairTemporal = temporal;
        reports.push(data);
      }
    await post(`motion-all-${backend}.json`, JSON.stringify(reports, null, 2));
    return reports;
  } finally {
    studio.dispose();
  }
}

import * as THREE from 'three/webgpu';
import { Studio, type StudioOptions } from '../apps/web-studio/src/studio';
import { buildMask, parseCanonicalOBJ } from '../packages/face-canonical/src/model';
import { sha256 } from '../packages/project-io/src/archive';
import { HAIR_SHADING, HAIR_SHADING_V2, type HairShadingModel } from '../apps/web-studio/src/hair-shading';
import { HAIR_SCALP } from '../apps/web-studio/src/hair-scalp-map';
import type { AvatarSurface } from '../apps/web-studio/src/avatar-surface';
import { projectFixture } from './project-fixture';

/**
 * Historical cards, hair-shading-v1 and hair-shading-v2 side by side, on the real studio. Isolated runtime: never reads
 * or writes the user's saved study. `?backend=webgl` forces WebGL2; `?sink=<port>` posts PNG contact sheets and the
 * JSON report to scripts/capture-sink.mjs; `?quick` limits to the bob and the front view; `?styles=`, `?lights=`, `?views=`,
 * `?zoom=` and `?lift=` frame close-ups; `?keep` leaves the studio alive (window.hairProofStudio) for inspection.
 */
const MODELS: HairShadingModel[] = ['epic-hair-cards-v1', 'hair-shading-v1', 'hair-shading-v2'];
const LABELS: Partial<Record<HairShadingModel, string>> = {
  'epic-hair-cards-v1': 'historique',
  'hair-shading-v1': 'hair-shading-v1',
  'hair-shading-v2': 'hair-shading-v2',
};
const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

export async function hairShadingProof(
  host: HTMLDivElement,
  atlas: HTMLCanvasElement,
  status: HTMLElement,
  capture: (label: string, data: string) => void,
) {
  const params = new URLSearchParams(location.search),
    quick = params.has('quick'),
    sink = params.get('sink');
  const backendName = params.get('backend') === 'webgl' ? 'webgl' : 'webgpu';
  const styles = (params.get('styles')?.split(',') ?? (quick ? ['bob'] : ['bob', 'waves', 'bun'])) as (
    | 'bob'
    | 'waves'
    | 'bun'
  )[];
  const lights = (params.get('lights')?.split(',') ?? ['softbox', 'evening', 'raking']) as StudioOptions['lighting'][];
  const views = (params.get('views')?.split(',') ?? (quick ? ['front'] : ['front', 'right'])) as (
    | 'front'
    | 'right'
    | 'left'
  )[];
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
  };
  const studio = new Studio(host, atlas, options, () => {});
  (window as unknown as { hairProofStudio: Studio }).hairProofStudio = studio;
  const post = async (name: string, body: Blob | string) => {
    if (!sink) return;
    const response = await fetch(`http://127.0.0.1:${sink}/save?name=${encodeURIComponent(name)}`, {
      method: 'POST',
      body,
    });
    if (!response.ok) throw new Error(`Capture non enregistrée : ${name}`);
  };
  const image = async () => {
    // onload rather than decode(): decode() never settles while the browser pane is hidden.
    const img = new Image(),
      source = studio.screenshot();
    await new Promise((resolve, reject) => {
      img.onload = resolve;
      img.onerror = reject;
      img.src = source;
    });
    return img;
  };
  const pixels = (img: HTMLImageElement) => {
    const canvas = document.createElement('canvas');
    canvas.width = img.width;
    canvas.height = img.height;
    const context = canvas.getContext('2d')!;
    context.drawImage(img, 0, 0);
    return context.getImageData(0, 0, img.width, img.height).data;
  };
  const difference = (a: Uint8ClampedArray, b: Uint8ClampedArray) => {
    let changed = 0,
      maximum = 0;
    const first: number[] = [];
    for (let i = 0; i < a.length; i += 4) {
      const delta = Math.max(Math.abs(a[i]! - b[i]!), Math.abs(a[i + 1]! - b[i + 1]!), Math.abs(a[i + 2]! - b[i + 2]!));
      if (delta) {
        changed++;
        if (first.length < 8) first.push(i / 4);
      }
      maximum = Math.max(maximum, delta);
    }
    return { changedPixels: changed, maximum, firstPixels: first };
  };
  const signature = async () => {
    const project = await studio.captureProject();
    return {
      look: JSON.stringify(project.look),
      optical: await sha256(new Uint8Array(project.checkpoint.scalar.buffer)),
      material: await sha256(new Uint8Array(project.checkpoint.material.buffer)),
    };
  };
  const gpuErrors: string[] = [];
  // hair-scalp-v1 is measured in a worker when a style is first shown: wait for it before comparing frames.
  const scalps: Record<string, unknown> = {};
  const settle = async () => {
    const surface = (studio as unknown as { surface: AvatarSurface }).surface;
    await surface.scalpPending;
    if (surface.visibleHair && !(surface.hairStyle in scalps)) scalps[surface.hairStyle] = surface.lastScalp;
    await wait(250);
    await image();
    await wait(150);
    const error = studio.diagnostics().error;
    if (error) throw new Error(error);
    if (gpuErrors.length) throw new Error(`Erreurs GPU : ${gpuErrors.join(' | ')}`);
  };
  // GPU cost: submit one frame (deep opacity map + pipeline) and wait for the queue, median of 40 frames.
  const internals = studio as unknown as {
    renderer: THREE.WebGPURenderer;
    lighting: { render(): void };
    renderHairShadow(): void;
    hairShadow: { bypass: boolean };
    camera: THREE.PerspectiveCamera;
    controls: { target: THREE.Vector3; update(): void };
  };
  // ?zoom=0.5 halves the camera distance (close-ups for tuning); the sheet then keeps the whole frame.
  const zoom = Number(params.get('zoom') ?? 1);
  const look = (view: 'front' | 'right' | 'left') => {
    studio.view(view);
    if (zoom !== 1) {
      internals.camera.position.sub(internals.controls.target).multiplyScalar(zoom).add(internals.controls.target);
      internals.controls.update();
    }
    // ?lift=<units> raises camera and target together, toward the hair.
    const lift = Number(params.get('lift') ?? 0);
    if (lift) {
      internals.camera.position.y += lift;
      internals.controls.target.y += lift;
      internals.controls.update();
    }
  };
  const frameCost = async () => {
    const backend = internals.renderer.backend as unknown as { device?: GPUDevice; gl?: WebGL2RenderingContext };
    const samples: number[] = [],
      pixel = new Uint8Array(4);
    for (let i = 0; i < 45; i++) {
      const start = performance.now();
      internals.renderHairShadow();
      internals.lighting.render();
      if (backend.device) await backend.device.queue.onSubmittedWorkDone();
      else backend.gl!.readPixels(0, 0, 1, 1, backend.gl!.RGBA, backend.gl!.UNSIGNED_BYTE, pixel);
      if (i >= 5) samples.push(performance.now() - start);
    }
    samples.sort((a, b) => a - b);
    return { medianMs: samples[Math.floor(samples.length / 2)]!, p90Ms: samples[Math.floor(samples.length * 0.9)]! };
  };
  try {
    status.textContent = 'Initialisation du studio…';
    await studio.init();
    // Every uncaptured GPU error, not only the first one the studio reports.
    (window as unknown as { hairProofGPUErrors: string[] }).hairProofGPUErrors = gpuErrors;
    (internals.renderer.backend as unknown as { device?: GPUDevice }).device?.addEventListener(
      'uncapturederror',
      event => gpuErrors.push(event.error.message),
    );
    status.textContent = 'Chargement de MakeupNeutral…';
    await studio.switchAvatar('metahuman');
    if (studio.diagnostics().error) throw new Error(studio.diagnostics().error!);
    const face = parseCanonicalOBJ(await (await fetch('/assets/canonical/canonical_face_model.obj')).text());
    status.textContent = 'Chargement de l’étude de test…';
    await studio.load(projectFixture(buildMask(face, 1024)));
    // The fixture's films keep drying while frames run: pause the matter so only the hair is compared.
    // The snapshot is refreshed by the toggle itself: toggle once, then again if that started the matter.
    studio.toggleSimulation();
    if (studio.diagnostics().simulationPlaying) studio.toggleSimulation();
    if (studio.diagnostics().simulationPlaying) throw new Error('Simulation de matière non suspendue.');
    const before = await signature(),
      sheets = [],
      costs = [],
      pauses = [];
    for (const style of styles) {
      const rows: { label: string; cells: HTMLImageElement[] }[] = [];
      for (const lighting of lights)
        for (const view of views) {
          status.textContent = `${style} · ${lighting} · ${view}…`;
          const cells: HTMLImageElement[] = [];
          for (const model of MODELS) {
            studio.setOptions({ ...options, hairStyle: style, lighting, hairShading: model });
            look(view);
            status.textContent = `${style} · ${lighting} · ${view} · ${model}…`;
            await settle();
            cells.push(await image());
          }
          rows.push({ label: `${lighting} · ${view}`, cells });
        }
      // Contact sheet: one column per model (historical, v1, v2), head crop.
      const first = rows[0]!.cells[0]!,
        crop =
          zoom === 1
            ? { x: first.width * 0.22, y: 0, w: first.width * 0.56, h: first.height * 0.78 }
            : { x: first.width * 0.1, y: 0, w: first.width * 0.8, h: first.height };
      const sheet = document.createElement('canvas');
      sheet.width = Math.round(crop.w * MODELS.length);
      sheet.height = Math.round(crop.h * rows.length);
      const context = sheet.getContext('2d')!;
      rows.forEach((row, r) =>
        row.cells.forEach((cell, c) => {
          context.drawImage(cell, crop.x, crop.y, crop.w, crop.h, c * crop.w, r * crop.h, crop.w, crop.h);
          context.fillStyle = '#292b26';
          context.font = `${Math.round(crop.w / 28)}px system-ui`;
          context.fillText(`${row.label} — ${LABELS[MODELS[c]!]}`, c * crop.w + 12, r * crop.h + crop.w / 22);
        }),
      );
      const name = `hair-shading-${backendName}-${style}${zoom === 1 ? '' : '-zoom'}.png`;
      const blob = await new Promise<Blob>(resolve => sheet.toBlob(b => resolve(b!), 'image/png'));
      await post(name, blob);
      capture(name, sheet.toDataURL('image/png'));
      sheets.push({ style, file: name, rows: rows.map(row => row.label) });

      for (const model of MODELS) {
        // Pipelines of a newly selected material compile asynchronously: let the switch settle, then compare frames.
        studio.setOptions({ ...options, hairStyle: style, lighting: 'softbox', hairShading: model });
        studio.view('front');
        await settle();
        await wait(1500);
        const stopped = pixels(await image());
        await wait(500);
        pauses.push({ style, model, ...difference(stopped, pixels(await image())) });
      }
      for (const model of MODELS) {
        studio.setOptions({ ...options, hairStyle: style, lighting: 'softbox', hairShading: model });
        await settle();
        costs.push({ style, model, ...(await frameCost()) });
      }
    }
    // What the deep opacity map changes: overhead light, fringe over the forehead, map on and bypassed.
    const shadowEffect = [];
    for (const style of styles) {
      studio.setOptions({ ...options, hairStyle: style, lighting: 'office', hairShading: 'hair-shading-v1' });
      look('front');
      await settle();
      await wait(500);
      const on = await image();
      internals.hairShadow.bypass = true;
      await settle();
      const off = await image();
      internals.hairShadow.bypass = false;
      const a = pixels(on),
        b = pixels(off);
      let darker = 0,
        changed = 0;
      for (let i = 0; i < a.length; i += 4) {
        const delta = b[i]! + b[i + 1]! + b[i + 2]! - (a[i]! + a[i + 1]! + a[i + 2]!);
        if (Math.abs(delta) > 6) {
          changed++;
          if (delta > 0) darker++;
        }
      }
      const sheet = document.createElement('canvas');
      sheet.width = on.width * 2;
      sheet.height = on.height;
      const context = sheet.getContext('2d')!;
      context.drawImage(off, 0, 0);
      context.drawImage(on, on.width, 0);
      context.fillStyle = '#292b26';
      context.font = `${Math.round(on.width / 30)}px system-ui`;
      context.fillText('office — sans carte d’opacité', 12, 36);
      context.fillText('office — carte d’opacité profonde', on.width + 12, 36);
      const name = `hair-shading-${backendName}-${style}-deep-shadow${zoom === 1 ? '' : '-zoom'}.png`;
      await post(name, await new Promise<Blob>(resolve => sheet.toBlob(b => resolve(b!), 'image/png')));
      if (changed < 200 || darker < changed * 0.7)
        throw new Error(`Carte d’opacité sans effet d’ombre : ${style} (${changed} pixels, ${darker} plus sombres)`);
      shadowEffect.push({ style, file: name, changedPixels: changed, darkerPixels: darker });
    }
    studio.setOptions({ ...options, hairStyle: 'none' });
    await settle();
    const withoutHair = await frameCost();
    // Regression: a style chosen again after « Sans cheveux » must render (three 0.186 disposed the shadow node).
    studio.setOptions({ ...options, hairStyle: styles[0]! });
    await settle();
    await settle();
    if (JSON.stringify(await signature()) !== JSON.stringify(before))
      throw new Error('Le rendu des cheveux a modifié le look ou ses champs.');
    const state = studio.diagnostics();
    if (state.error) throw new Error(state.error);
    if (gpuErrors.length) throw new Error(`Erreurs GPU : ${gpuErrors.join(' | ')}`);
    const unstable = pauses.filter(pause => pause.changedPixels !== 0);
    const report = {
      passed: unstable.length === 0,
      checkedAt: new Date().toISOString(),
      backend: state.backend,
      adapter: state.adapter,
      browser: navigator.userAgent,
      canvas: `${host.clientWidth}×${host.clientHeight}`,
      devicePixelRatio: devicePixelRatio,
      models: MODELS,
      deepShadowSize: HAIR_SHADING.deepShadow.size,
      coverageV2: HAIR_SHADING_V2.coverage,
      scalp: { model: HAIR_SCALP.model, size: HAIR_SCALP.size, perStyle: scalps },
      sheets,
      pausedFrames: pauses,
      deepShadowEffect: shadowEffect,
      frameCost: {
        perStyle: costs,
        withoutHair,
        note: 'Soumission + attente de la file GPU (WebGPU onSubmittedWorkDone, WebGL2 readPixels 1 px) : majorant du coût d’une image, pas une mesure par passe.',
      },
      unchangedLookAndFields: true,
      opticalSha256: before.optical,
      materialSha256: before.material,
    };
    await post(`hair-shading-${backendName}.json`, JSON.stringify(report, null, 2));
    if (unstable.length) throw new Error(`Pause instable : ${JSON.stringify(unstable)}`);
    return report;
  } finally {
    if (!params.has('keep')) studio.dispose();
  }
}

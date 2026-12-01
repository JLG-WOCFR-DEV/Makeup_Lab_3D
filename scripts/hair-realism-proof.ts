/** Studio isolé : aucun accès au stockage de l'étude ou aux préférences. Compare v9 et v10, moteurs et ambiances. */
import * as THREE from 'three/webgpu';
import { Studio, type StudioOptions } from '../apps/web-studio/src/studio';
import type { StudioLighting } from '../apps/web-studio/src/studio-lighting';
import type { AvatarSurface } from '../apps/web-studio/src/avatar-surface';
import type { HairStyleId } from '../apps/web-studio/src/avatar-hair';
import type { HairDeepShadow, HairShadingModel, HairTint } from '../apps/web-studio/src/hair-shading';
import { buildMask, parseCanonicalOBJ } from '../packages/face-canonical/src/model';
import { sha256 } from '../packages/project-io/src/archive';
import { projectFixture } from './project-fixture';
import { HAIR_TINTS_V13 } from '../apps/web-studio/src/hair-color';

const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
const assert = (value: unknown, message: string) => {
  if (!value) throw Error(message);
};
const VIEWS: Record<string, { target: [number, number, number]; position: [number, number, number] }> = {
  three: { target: [0, 9, 2], position: [-34, 13, 30] },
  face: { target: [0, 7, 2], position: [0, 8, 48] },
  back: { target: [0, 8, 0], position: [28, 12, -34] },
  profile: { target: [0, 8, 0], position: [46, 9, 4] },
  close: { target: [-4, 12, 4], position: [-16, 14, 15] },
};
const list = (params: URLSearchParams, name: string, fallback: string) =>
  (params.get(name) ?? fallback).split(',').filter(Boolean);

export async function run() {
  const params = new URLSearchParams(location.search),
    sink = params.get('sink'),
    prefix = params.get('prefix') ?? 'sheet';
  const backend = params.get('backend') === 'webgl' ? 'webgl' : params.get('paint') === 'cpu' ? 'webgpu-cpu' : 'webgpu';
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
    hairStyle: 'long-straight',
    hairMotion: false,
    hairShading: 'hair-shading-v11',
    hairTint: 'brown',
    hairDensity: 1.35,
    hairRoughness: 0.36,
    hairFibreMode: 'full',
  };
  // ?dye=7a3cc8&amount=.6 : coloration hair-color-v1 (lue par v13 seulement), appliquée à chaque teinte.
  // ?melanin=.7&redness=.3 : remplace le préréglage de chaque teinte (balayage des préréglages v13).
  const dye = params.get('dye'),
    melanin = params.get('melanin'),
    redness = params.get('redness');
  const colorFor = (tint: HairTint) =>
    dye || melanin || redness
      ? {
          hairColor: {
            tint,
            ...HAIR_TINTS_V13[tint],
            ...(melanin && { melanin: Number(melanin) }),
            ...(redness && { redness: Number(redness) }),
            dye: dye ? `#${dye}` : '#ffffff',
            dyeAmount: dye ? Number(params.get('amount') ?? 0.6) : 0,
            randomColor: 0.35,
            randomRoughness: 0.15,
          },
        }
      : {};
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
    lighting: StudioLighting;
  };
  const errors: string[] = [];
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
  const same = (a: Uint8ClampedArray, b: Uint8ClampedArray) => {
    let n = 0;
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) n++;
    return n;
  };
  const settle = async () => {
    for (let i = 0; studio.diagnostics().hairLoading && i < 240; i++) await wait(100);
    assert(!studio.diagnostics().hairLoading && !studio.diagnostics().hairError, 'Chargement de coiffure en échec.');
    await internal.surface.scalpPending;
    await internal.surface.hairVolumePending;
    assert(!internal.surface.lastHairVolume?.error, internal.surface.lastHairVolume?.error ?? 'Volume');
    await image();
    await wait(120);
    await image();
    await wait(120);
    assert(!studio.diagnostics().error && !errors.length, studio.diagnostics().error ?? errors.join('\n'));
  };
  const sheet = async (name: string, rows: { label: string; images: HTMLImageElement[]; columns: string[] }[]) => {
    const cellW = 480,
      cellH = 400,
      top = 30,
      columns = rows[0]!.images.length;
    const canvas = document.createElement('canvas');
    canvas.width = cellW * columns;
    canvas.height = (cellH + top) * rows.length;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#f6f6f4';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.font = '17px system-ui';
    rows.forEach((row, r) =>
      row.images.forEach((img, c) => {
        const y = r * (cellH + top);
        ctx.drawImage(img, c * cellW, y + top, cellW, cellH);
        ctx.fillStyle = '#292b26';
        ctx.fillText(`${row.label} · ${row.columns[c]}`, c * cellW + 10, y + 21);
      }),
    );
    const blob = await new Promise<Blob>(resolve => canvas.toBlob(b => resolve(b!), 'image/png'));
    await post(name, blob);
  };
  try {
    await studio.init();
    assert(!studio.diagnostics().error, studio.diagnostics().error ?? 'Initialisation');
    (internal.renderer.backend as unknown as { device?: GPUDevice }).device?.addEventListener('uncapturederror', e =>
      errors.push(e.error.message),
    );
    await studio.switchAvatar('metahuman');
    const face = parseCanonicalOBJ(await (await fetch('/assets/canonical/canonical_face_model.obj')).text());
    await studio.load(projectFixture(buildMask(face, 1024)));
    if (studio.diagnostics().simulationPlaying) studio.toggleSimulation();
    internal.renderer.setAnimationLoop(null);
    internal.renderer.setPixelRatio(1);
    internal.resize();
    const before = await signature(),
      checks: Record<string, unknown>[] = [];
    const models = list(params, 'models', 'v9,v10').map(m => `hair-shading-${m}` as HairShadingModel);
    for (const style of list(params, 'styles', 'long-straight') as HairStyleId[])
      for (const view of list(params, 'views', 'three')) {
        const { target, position } = VIEWS[view]!;
        internal.controls.target.set(...target);
        internal.camera.position.set(...position);
        internal.controls.update();
        for (const lighting of list(params, 'lights', 'softbox')) {
          const rows = [];
          for (const tint of list(params, 'tints', 'brown,blond,black') as HairTint[]) {
            const images: HTMLImageElement[] = [];
            for (const model of models) {
              status.textContent = `${style} · ${view} · ${lighting} · ${tint} · ${model}`;
              studio.setOptions({
                ...options,
                hairStyle: style,
                hairShading: model,
                hairTint: tint,
                lighting: lighting as StudioOptions['lighting'],
                ...colorFor(tint),
              });
              await settle();
              images.push(await image());
            }
            rows.push({
              label: `${style} ${lighting} ${tint}`,
              images,
              columns: models.map(m => m.replace('hair-shading-', '')),
            });
          }
          await sheet(`${prefix}-${style}-${view}-${lighting}.png`, rows);
        }
      }
    if (params.has('probe')) {
      // Diagnostic du grain : une ligne de variantes à la même pose (modèles, ombre profonde, densité, fibres).
      const style = list(params, 'styles', 'long-straight')[0] as HairStyleId,
        { target, position } = VIEWS[list(params, 'views', 'close')[0]!]!;
      internal.controls.target.set(...target);
      internal.camera.position.set(...position);
      internal.controls.update();
      const images: HTMLImageElement[] = [],
        columns: string[] = [];
      for (const variant of list(params, 'probe', 'v13,bypass,dense,nofibre')) {
        const model = (/^v\d+$/.test(variant) ? `hair-shading-${variant}` : 'hair-shading-v13') as HairShadingModel;
        internal.hairShadow.bypass = variant === 'bypass';
        studio.setOptions({
          ...options,
          hairStyle: style,
          hairShading: model,
          hairDensity: variant === 'dense' ? 2 : options.hairDensity,
          hairFibres: variant === 'nofibre' ? 0 : 1,
          hairTint: (params.get('tints') ?? 'brown').split(',')[0] as HairTint,
        });
        await settle();
        const img = await image();
        images.push(img);
        columns.push(variant);
        // Pleine résolution, pour juger le grain au pixel près.
        await post(`${prefix}-probe-${variant}.png`, await (await fetch(img.src)).blob());
      }
      internal.hairShadow.bypass = false;
      await sheet(`${prefix}-probe-${style}.png`, [{ label: style, images, columns }]);
      if (images.length >= 2) {
        // Différence des deux premières variantes, amplifiée ×8 : montre où elles diffèrent réellement.
        const a = pixels(images[0]!),
          b = pixels(images[1]!),
          canvas = document.createElement('canvas');
        canvas.width = images[0]!.width;
        canvas.height = images[0]!.height;
        const ctx = canvas.getContext('2d')!,
          out = ctx.createImageData(canvas.width, canvas.height);
        let changed = 0;
        for (let i = 0; i < a.length; i += 4) {
          const d = Math.abs(a[i]! - b[i]!) + Math.abs(a[i + 1]! - b[i + 1]!) + Math.abs(a[i + 2]! - b[i + 2]!);
          if (d) changed++;
          out.data[i] = out.data[i + 1] = out.data[i + 2] = 255 - Math.min(255, d * 8);
          out.data[i + 3] = 255;
        }
        ctx.putImageData(out, 0, 0);
        checks.push({ probeDiff: columns.slice(0, 2), changedPixels: changed });
        await post(
          `${prefix}-probe-diff.png`,
          await new Promise<Blob>(resolve => canvas.toBlob(blob => resolve(blob!), 'image/png')),
        );
      }
    }
    if (params.has('timing')) {
      // Blocs alternés : la charge du Mac varie trop pour comparer deux passages séquentiels.
      const style = list(params, 'styles', 'long-straight')[0] as HairStyleId,
        device = internal.renderer.backend as unknown as { device?: GPUDevice; gl?: WebGL2RenderingContext };
      host.style.width = '1920px';
      host.style.height = '1080px';
      internal.resize();
      const { target, position } = VIEWS[list(params, 'views', 'three')[0]!]!,
        pixel = new Uint8Array(4),
        blocks: { model: string; medianMs: number; p95Ms: number; draws: number }[] = [];
      internal.controls.target.set(...target);
      internal.camera.position.set(...position);
      internal.controls.update();
      internal.renderer.info.autoReset = false;
      for (let block = 0; block < 4; block++)
        for (const model of block % 2 ? [...models].reverse() : models) {
          status.textContent = `Coût ${block + 1}/4 · ${model}`;
          studio.setOptions({ ...options, hairStyle: style, hairShading: model });
          await settle();
          const times: number[] = [];
          let draws = 0;
          for (let i = 0; i < 24; i++) {
            await nextFrame();
            internal.surface.animateHair(2 + i / 60);
            internal.renderer.info.reset();
            const start = performance.now();
            internal.renderHairShadow();
            internal.lighting.render();
            if (device.device) await device.device.queue.onSubmittedWorkDone();
            else device.gl!.readPixels(0, 0, 1, 1, device.gl!.RGBA, device.gl!.UNSIGNED_BYTE, pixel);
            if (i >= 8) {
              times.push(performance.now() - start);
              draws = internal.renderer.info.render.drawCalls;
            }
          }
          times.sort((a, b) => a - b);
          blocks.push({ model, medianMs: times[8]!, p95Ms: times[15]!, draws });
        }
      internal.renderer.info.autoReset = true;
      host.style.width = '960px';
      host.style.height = '800px';
      internal.resize();
      checks.push({ timing: blocks, style });
    }
    if (params.has('controls')) {
      const style = list(params, 'styles', 'long-straight')[0] as HairStyleId;
      const top = models.at(-1)!.replace('hair-shading-', '');
      const set = async (model: string) => {
        studio.setOptions({ ...options, hairStyle: style, hairShading: `hair-shading-${model}` as HairShadingModel });
        await settle();
        return pixels(await image());
      };
      // ?base=v12 : modèle de référence du retour pixel-identique (v9 par défaut, historique du banc).
      const base = params.get('base') ?? 'v9';
      const v9a = await set(base),
        v10a = await set(top),
        v10b = pixels(await image()),
        v9b = await set(base),
        v10c = await set(top);
      checks.push({
        pauseDifferentBytes: same(v10a, v10b),
        v9ReturnDifferentBytes: same(v9a, v9b),
        v10ReturnDifferentBytes: same(v10a, v10c),
        v9v10DifferentBytes: same(v9a, v10a),
      });
      const volume = internal.surface.visibleHair!.volume!;
      checks.push({
        grid: [volume.positive.image.width, volume.positive.image.height, volume.positive.image.depth],
        measureMs: internal.surface.lastHairVolume?.ms,
      });
      if (volume.flow) {
        // hair-flow-v1 : part des voxels renseignés et cohérence moyenne de ceux-ci (alpha).
        const data = volume.flow.image.data as Uint8Array;
        let filled = 0,
          sum = 0;
        for (let i = 3; i < data.length; i += 4)
          if (data[i]) {
            filled++;
            sum += data[i]! / 255;
          }
        checks.push({ base, flow: { voxels: data.length / 4, filled, meanConfidence: filled ? sum / filled : 0 } });
      } else checks.push({ base, flow: null });
      assert(same(v10a, v10b) === 0, `Pause non identique en ${top}.`);
      assert(same(v9a, v9b) === 0, 'Retour v9 non identique.');
      assert(same(v10a, v10c) === 0, `Retour ${top} non identique.`);
      assert(same(v9a, v10a) > 0, `${top} sans effet.`);
    }
    const after = await signature();
    assert(before === after, 'Champs de peinture modifiés.');
    return {
      passed: true,
      backend: studio.diagnostics().backend,
      painting: studio.diagnostics().paintingBackend,
      checks,
      fieldsUnchanged: true,
    };
  } finally {
    studio.dispose();
  }
}

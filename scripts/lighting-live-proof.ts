import { Studio, type StudioOptions } from '../apps/web-studio/src/studio';
import { createFlowLook } from '../packages/domain/src';
import { neutralFaceProfile } from '../packages/domain/src/face-profile';
import type { LightingPreset } from '../apps/web-studio/src/lighting';
import type { LightingFraming } from '../apps/web-studio/src/lighting-previews';
import type { PaintCheckpoint } from '../packages/paint-engine/src/checkpoint';

const check = (value: boolean, message: string) => {
  if (!value) throw new Error(message);
};
const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
const equalBits = (a: Float32Array, b: Float32Array) => {
  const x = new Uint32Array(a.buffer, a.byteOffset, a.length),
    y = new Uint32Array(b.buffer, b.byteOffset, b.length);
  if (x.length !== y.length) return false;
  for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return false;
  return true;
};
const sameCheckpoint = (a: PaintCheckpoint, b: PaintCheckpoint) =>
  equalBits(a.scalar, b.scalar) &&
  equalBits(a.material, b.material) &&
  (a.brush && b.brush ? equalBits(a.brush.values, b.brush.values) : !a.brush && !b.brush);

export async function run(
  host: HTMLDivElement,
  atlas: HTMLCanvasElement,
  status: HTMLElement,
  show: (name: string, image: string) => void,
) {
  const options: StudioOptions = {
    tool: 'orbit',
    productId: 'blush-rose',
    radius: 0.03,
    pressure: 0.7,
    before: false,
    view: 'material',
    lighting: 'softbox',
    kelvin: 5700,
    exposureEV: 0.2,
    metahumanFace: 'vivian',
    hairStyle: 'none',
    hairMotion: false,
    brows: 'natural',
    eyeColor: 'green',
    skinDetails: true,
    skinShading: true,
    eyeShading: true,
  };
  const studio = new Studio(host, atlas, options, () => {});
  // Read-only test observation of camera/options: never used by the product UI.
  const runtime = studio as unknown as {
    options: StudioOptions;
    renderer: { getPixelRatio(): number };
    camera: { position: { toArray(): number[] }; quaternion: { toArray(): number[] }; aspect: number };
    simulationPlaying: boolean;
  };
  const state = () =>
    JSON.stringify({
      options: runtime.options,
      camera: [runtime.camera.position.toArray(), runtime.camera.quaternion.toArray(), runtime.camera.aspect],
      playing: runtime.simulationPlaying,
      pixelRatio: runtime.renderer.getPixelRatio(),
    });
  const first = async () => {
    const abort = new AbortController();
    let image = '';
    try {
      await studio.captureLightingPreviews({
        signal: abort.signal,
        onPreview: (_, value) => {
          image = value;
          abort.abort();
        },
      });
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'AbortError')) throw error;
    }
    check(studio.canMutate(), 'Verrou laissé après annulation');
    return image;
  };
  try {
    status.textContent = 'Préparation de Vivian et du maquillage de contrôle…';
    await studio.init();
    check(!studio.diagnostics().error, studio.diagnostics().error ?? '');
    const look = createFlowLook();
    for (const layer of look.layers.filter(layer => layer.productId !== 'gloss-clear')) {
      const u = layer.region === 'leftCheek' ? 0.73 : layer.region === 'rightCheek' ? 0.27 : 0.5;
      const v = layer.region.includes('Cheek') ? 0.48 : layer.region === 'upperLip' ? 0.335 : 0.28;
      look.strokes.push({
        id: `lighting-${layer.id}`,
        layerId: layer.id,
        mode: 'deposit',
        applicator: 'precision-tip',
        radiusUV: layer.region.includes('Cheek') ? 0.05 : 0.02,
        seed: 42,
        load: 0.9,
        samples: [-1, 0, 1].map((n, i) => ({ uv: { u: u + n * 0.02, v }, pressure: 0.9, angleRad: 0, tMs: i * 80 })),
      });
    }
    await studio.load(look);
    studio.view('front');
    await wait(600);
    // The first real contact/deposit upgrades v0.4 to v0.8 and creates an empty pickup reserve.
    // It must be readable before the first smudge: otherwise diagnostics stop the whole studio.
    studio.setOptions({ ...options, tool: 'deposit', productId: 'lipstick-carmin', brush: 'lip' });
    const canvas = host.querySelector<HTMLCanvasElement>('canvas')!;
    canvas.setPointerCapture = () => {};
    canvas.releasePointerCapture = () => {};
    for (const [type, u, buttons] of [
      ['pointerdown', 0.49, 1],
      ['pointermove', 0.51, 1],
      ['pointerup', 0.51, 0],
    ] as const) {
      const point = studio.screenPoint({ u, v: 0.28 });
      check(!!point, 'Lèvre hors du visage');
      canvas.dispatchEvent(
        new PointerEvent(type, {
          pointerId: 7,
          pointerType: 'mouse',
          button: 0,
          buttons,
          clientX: point!.x,
          clientY: point!.y,
          bubbles: true,
        }),
      );
    }
    await wait(600);
    check(!studio.diagnostics().error, studio.diagnostics().error ?? '');
    check(studio.exportLook().schemaVersion === '0.8.0', 'Premier geste de contact absent');
    studio.setOptions(options);
    const before = await studio.captureProject(),
      beforeState = state();
    check(
      before.checkpoint.scalar.some(value => value > 0),
      'Maquillage de contrôle vide',
    );
    const images = new Map<LightingPreset, string>(),
      started = performance.now();
    await studio.captureLightingPreviews({
      signal: new AbortController().signal,
      onPreview: (id, image) => {
        images.set(id, image);
        show(id, image);
        status.textContent = `Comparaison du look ${images.size}/15`;
      },
    });
    const durationMs = performance.now() - started,
      after = await studio.captureProject();
    check(images.size === 15 && new Set(images.values()).size === 15, 'Quinze ambiances distinctes requises');
    check(
      JSON.stringify(before.look) === JSON.stringify(after.look) && sameCheckpoint(before.checkpoint, after.checkpoint),
      'Look ou champs modifiés par la capture',
    );
    check(state() === beforeState && studio.canMutate(), 'Vue, options ou verrou non restaurés');
    const large = new Map<LightingPreset, string>();
    let framing: LightingFraming = {};
    await studio.captureLightingPreviews({
      signal: new AbortController().signal,
      presets: ['softbox', 'rembrandt'],
      height: 960,
      onFraming: value => {
        framing = value;
      },
      onPreview: (id, image) => {
        large.set(id, image);
        show(`grand ${id}`, image);
      },
    });
    check(
      !!framing.eyes &&
        !!framing.lips &&
        framing.eyes.y < framing.lips.y &&
        Math.abs(framing.eyes.x - 0.5) < 0.1 &&
        Math.abs(framing.lips.x - 0.5) < 0.1,
      'Repères yeux/lèvres absents ou incohérents dans le portrait',
    );
    check(
      large.size === 2 && large.has('softbox') && large.has('rembrandt') && new Set(large.values()).size === 2,
      'Deux éclairages distincts seulement attendus en grand',
    );
    await Promise.all(
      [...large.values()].map(async source => {
        const image = new Image();
        image.src = source;
        await image.decode();
        check(image.naturalWidth === 768 && image.naturalHeight === 960, 'Dimensions des grands portraits incorrectes');
      }),
    );
    const afterLarge = await studio.captureProject();
    check(
      sameCheckpoint(before.checkpoint, afterLarge.checkpoint) &&
        JSON.stringify(before.look) === JSON.stringify(afterLarge.look),
      'La comparaison en grand modifie le look',
    );
    check(state() === beforeState && studio.canMutate(), 'État du studio non restauré après les grands portraits');
    const pairAbort = new AbortController();
    let abortedCount = 0;
    try {
      await studio.captureLightingPreviews({
        signal: pairAbort.signal,
        presets: ['softbox', 'rembrandt'],
        height: 960,
        onPreview: () => {
          abortedCount++;
          pairAbort.abort();
        },
      });
    } catch (error) {
      check(
        error instanceof DOMException && error.name === 'AbortError',
        'Erreur inattendue pendant l’annulation du duo',
      );
    }
    check(
      abortedCount === 1 && studio.canMutate() && state() === beforeState,
      'Annulation des grands portraits incomplète',
    );
    const painted = await first();
    studio.setOptions({ ...options, before: true, view: 'uv' });
    const debugState = state(),
      despiteBefore = await first();
    check(painted === despiteBefore, 'Le mode Avant/UV a masqué le maquillage dans le portrait');
    check(state() === debugState, 'Mode de comparaison non restauré');
    studio.setOptions(options);
    for (const layer of studio.getLayers()) studio.toggleLayer(layer.id);
    const hidden = await first();
    show('calques masqués', hidden);
    check(hidden !== painted, 'Les calques visibles ne changent pas l’aperçu');
    for (const layer of studio.getLayers()) studio.toggleLayer(layer.id);
    const profile = neutralFaceProfile();
    profile.parameters.faceWidth = 0.8;
    profile.parameters.lipVolume = 0.7;
    studio.setFaceProfile(profile);
    const shaped = await first();
    show('morphologie modifiée', shaped);
    check(shaped !== painted, 'La morphologie courante manque dans l’aperçu');
    check((await studio.switchAvatar('metahuman', 'aoi')) === null, 'Changement de visage refusé');
    const changedFace = await first();
    show('Aoi avec le même look', changedFace);
    check(
      changedFace !== shaped && studio.diagnostics().metahumanFace === 'aoi',
      'Le personnage courant manque dans l’aperçu',
    );
    const failureState = state();
    try {
      await studio.captureLightingPreviews({
        signal: new AbortController().signal,
        onPreview: () => {
          throw new Error('Échec contrôlé');
        },
      });
    } catch (error) {
      check((error as Error).message === 'Échec contrôlé', 'Erreur inattendue');
    }
    check(studio.canMutate() && state() === failureState, 'Restauration après erreur incomplète');
    const final = await studio.captureProject();
    check(sameCheckpoint(before.checkpoint, final.checkpoint), 'Les contrôles ont modifié les champs');
    const report = {
      passed: true,
      backend: studio.diagnostics().backend,
      paint: studio.diagnostics().paintingBackend,
      portraits: images.size,
      durationMs,
      unchangedFields: true,
      restoredState: true,
      currentMakeup: true,
      visibleLayers: true,
      currentMorphology: true,
      currentAvatar: true,
      cancelAndError: true,
      firstContactDeposit: true,
      largeComparison: {
        portraits: large.size,
        width: 768,
        height: 960,
        unchangedFields: true,
        restoredState: true,
        cancellation: true,
        framing,
      },
    };
    const sink = new URLSearchParams(location.search).get('sink');
    if (sink && /^\d{4,5}$/.test(sink)) {
      const name =
        studio.diagnostics().backend === 'WebGL2'
          ? 'live-webgl.json'
          : studio.diagnostics().paintingBackend === 'WebGPU compute'
            ? 'live-webgpu.json'
            : 'live-cpu.json';
      await fetch(`http://127.0.0.1:${sink}/save?name=${name}`, {
        method: 'POST',
        body: JSON.stringify(report, null, 2),
      });
    }
    return report;
  } finally {
    studio.dispose();
  }
}

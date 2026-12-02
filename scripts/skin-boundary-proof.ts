import * as THREE from 'three/webgpu';
import { Studio, type StudioOptions, type StudioSnapshot } from '../apps/web-studio/src/studio';
import { applicationKit } from '../apps/web-studio/src/kit';
import { continuousSkinLook, createStudyLook, type BrushStroke, type CanonicalUV } from '../packages/domain/src';
import { parseLook } from '../packages/domain/src/parse-look';
import { PaintAtlas } from '../packages/paint-engine/src/atlas';
import type { PaintCheckpoint } from '../packages/paint-engine/src/checkpoint';
import { tileResolution } from '../packages/paint-engine/src/layout';
import { decodeProject, encodeProject } from '../packages/project-io/src/archive';
import type { RegionMasks } from '../apps/web-studio/src/region-masks';

const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
const require = (ok: unknown, message: string) => {
  if (!ok) throw new Error(message);
};
const error = (a: Float32Array, b: Float32Array) => {
  let d = 0;
  for (let i = 0; i < a.length; i++) d = Math.max(d, Math.abs(a[i]! - b[i]!));
  return d;
};
const fieldsError = (a: PaintCheckpoint, b: PaintCheckpoint) =>
  Math.max(error(a.scalar, b.scalar), error(a.material, b.material), error(a.brush!.values, b.brush!.values));
function mass(c: PaintCheckpoint) {
  let total = 0;
  for (const tile of c.layout.tiles) {
    const area = tileResolution(tile, c.layout.size) ** 2;
    for (let i = tile.offset; i < tile.offset + tile.width * tile.height; i++)
      total += (c.scalar[i]! + c.material[i * 4]! + c.material[i * 4 + 1]! + c.material[i * 4 + 3]!) / area;
  }
  for (const value of c.brush!.values) total += value;
  return total;
}
export async function run() {
  let snapshot: StudioSnapshot;
  const options: StudioOptions = {
    tool: 'smudge',
    productId: 'fond-teint-dore-free',
    brush: 'blending',
    radius: 0.075,
    pressure: 0.9,
    flow: 0.8,
    brushLoad: 0.7,
    brushUnlimited: false,
    before: false,
    view: 'material',
    lighting: 'ring',
    hairStyle: 'none',
    hairMotion: false,
    brows: 'none',
    ambientOcclusion: false,
  };
  const studio = new Studio(document.querySelector('#stage')!, document.querySelector('#atlas')!, options, value => {
    snapshot = value;
  });
  const runtime = studio as unknown as {
    renderer: THREE.WebGPURenderer;
    layerJob: Promise<void> | null;
    regions: RegionMasks;
  };
  const report: Record<string, unknown> = {},
    captures: Record<string, string> = {},
    errors: string[] = [];
  (window as unknown as { proofCaptures: typeof captures }).proofCaptures = captures;
  const progress = (label: string) => {
    document.querySelector('#status')!.textContent = label;
    console.log(label);
  };
  const settled = async () => {
    await wait(100);
    const until = performance.now() + 120_000;
    while (!studio.canMutate() || runtime.layerJob) {
      if (snapshot!.error) throw new Error(snapshot!.error);
      if (performance.now() > until) throw new Error('Studio indisponible.');
      await wait(30);
    }
  };
  const capture = async (label: string) => {
    await settled();
    runtime.renderer.domElement.dispatchEvent(new PointerEvent('pointerleave'));
    studio.screenshot();
    await wait(100);
    captures[label] = studio.screenshot();
  };
  try {
    progress('Initialisation');
    await studio.init();
    await settled();
    studio.configureReplay({ scheduler: 'timeout' });
    (runtime.renderer.backend as unknown as { device?: GPUDevice }).device?.addEventListener('uncapturederror', event =>
      errors.push(event.error.message),
    );
    const products = applicationKit(['fond-teint-dore']);
    await studio.setKit(products);
    await settled();
    studio.pinFaceMotion(new Float32Array(16));
    studio.view('front');
    const old = continuousSkinLook(createStudyLook(products));
    old.layers = old.layers.filter(layer => layer.region === 'faceSkin');
    if ('simulation' in old)
      old.simulation = { model: 'surface-flow-v1', tick: 3600, flowEvents: [{ tick: 0, enabled: false }] };
    const sample = (u: number, v: number, tMs: number) => ({
      uv: { u, v },
      tMs,
      simulationTick: 0,
      pressure: 0.8,
      angleRad: 0,
    });
    const deposit: BrushStroke = {
      id: 'old-foundation',
      layerId: old.layers[0]!.id,
      mode: 'deposit',
      applicator: 'soft-brush',
      radiusUV: 0.09,
      load: 1,
      seed: 42,
      material: { model: 'surface-film-v1' },
      transfer: { model: 'finite-brush-v2', flow: 2 },
      contact: { model: 'brush-contact-v2', brush: 'kabuki', target: 'all' },
      surface: { model: 'continuous-skin-v1', layerIds: [old.layers[0]!.id] },
      samples: [sample(0.25, 0.86, 0), sample(0.75, 0.86, 2500)],
    };
    old.strokes = Array.from({ length: 10 }, (_, i) => ({
      ...deposit,
      id: `old-${i}`,
      samples: [sample(0.25 + (i % 5) * 0.1, 0.86, 0), sample(0.33 + (i % 5) * 0.1, 0.86, 400)],
    }));
    parseLook(JSON.stringify(old));
    progress('Ancien film v0.16 séché pendant 120 secondes');
    await studio.load(old);
    await settled();
    const baseline = await studio.captureProject();
    await capture('before');
    const canvas = runtime.renderer.domElement;
    canvas.setPointerCapture = () => {};
    canvas.releasePointerCapture = () => {};
    const event = (type: string, point: { x: number; y: number }, buttons = 0) =>
      canvas.dispatchEvent(
        new PointerEvent(type, {
          pointerId: 37,
          pointerType: 'mouse',
          button: 0,
          buttons,
          clientX: point.x,
          clientY: point.y,
          bubbles: true,
        }),
      );
    const gesture = async (points: CanonicalUV[]) => {
      await settled();
      const screens = points.map(uv => studio.screenPoint(uv));
      require(screens.every(Boolean), 'Trajectoire hors mapping.');
      event('pointermove', screens[0]!);
      require(snapshot!.hover?.allowed, `Point refusé : ${snapshot!.hover?.label}`);
      const count = studio.exportLook().strokes.length;
      event('pointerdown', screens[0]!, 1);
      for (let i = 1; i < screens.length; i++) {
        await wait(35);
        event('pointermove', screens[i]!, 1);
      }
      event('pointerup', screens.at(-1)!);
      await settled();
      require(studio.exportLook().strokes.length > count, 'Appui sans geste.');
    };
    const path = Array.from({ length: 36 }, (_, i) => ({ u: 0.27 + i * 0.013, v: 0.86 }));
    const measured: unknown[] = [];
    for (let pass = 1; pass <= 3; pass++) {
      progress(`Finition du film sec, passage ${pass}`);
      await gesture(pass % 2 ? path : [...path].reverse());
      const actual = await studio.captureProject();
      measured.push({
        pass,
        mass: mass(actual.checkpoint),
        fieldChange: fieldsError(baseline.checkpoint, actual.checkpoint),
        carried: [...actual.checkpoint.brush!.values],
      });
      require(Math.abs(mass(actual.checkpoint) - mass(baseline.checkpoint)) <
        1e-7, 'Matière perdue pendant la finition.');
      await capture(`pass-${pass}`);
    }
    report.passes = measured;
    const finished = await studio.captureProject();
    require(JSON.stringify(finished.look.strokes.slice(0, old.strokes.length)) ===
      JSON.stringify(old.strokes), 'Anciens gestes modifiés.');
    require(finished.look.schemaVersion === '0.18.0' &&
      finished.look.strokes
        .slice(old.strokes.length)
        .every(
          s =>
            s.pickup?.model === 'brush-pickup-v2' &&
            s.surface?.boundary === 'skin-boundary-v1' &&
            s.surface.response === 'cosmetic-surface-v1',
        ), 'Finition non versionnée.');
    progress('Conservation, CPU/GPU, archive et historique');
    const cpu = new PaintAtlas(1024, runtime.regions.mask(finished.look), runtime.regions.gridsFor(finished.look));
    cpu.replay(finished.look);
    report.fieldError = fieldsError(cpu.checkpoint(finished.look), finished.checkpoint);
    require((report.fieldError as number) < 1e-5, 'CPU/GPU divergent.');
    await settled();
    await studio.load(finished.look);
    await settled();
    const replayed = await studio.captureProject();
    report.fullReplayError = fieldsError(replayed.checkpoint, finished.checkpoint);
    require(report.fullReplayError === 0, 'Rejeu différent.');
    await settled();
    await studio.undo();
    await settled();
    const undone = await studio.captureProject();
    await settled();
    await studio.redo();
    await settled();
    require(fieldsError((await studio.captureProject()).checkpoint, replayed.checkpoint) === 0, 'Redo différent.');
    await settled();
    await studio.undo();
    await settled();
    require(fieldsError((await studio.captureProject()).checkpoint, undone.checkpoint) === 0, 'Undo non répétable.');
    await studio.loadProject(await decodeProject(await encodeProject(finished)));
    await settled();
    require(fieldsError((await studio.captureProject()).checkpoint, finished.checkpoint) === 0, 'Archive différente.');
    await studio.load(old);
    await settled();
    await capture('restored-old');
    require(captures.before === captures['restored-old'], 'Rendu ancien non restauré.');
    report.oldRenderExact = true;
    progress('Étude propre et nouveau dépôt large');
    const clean = structuredClone(old);
    clean.strokes = [];
    await studio.load(clean);
    await settled();
    await capture('clean');
    await gesture(path);
    await capture('clean-finish');
    require(captures.clean === captures['clean-finish'], 'Finition à vide change la peau native.');
    report.emptySkinExact = true;
    Object.assign(options, {
      tool: 'deposit',
      brush: 'kabuki',
      radius: 0.09,
      pressure: 0.8,
      flow: 1.2,
      brushUnlimited: true,
    });
    studio.setOptions({ ...options });
    await gesture(path);
    await capture('new-deposit');
    const fresh = await studio.captureProject();
    require(fresh.look.strokes.some(
      s => s.mode === 'deposit' && s.surface?.boundary === 'skin-boundary-v1',
    ), 'Dépôt large sans finition.');
    report.newDepositStrokes = fresh.look.strokes.filter(s => s.mode === 'deposit').length;
    const freshCPU = new PaintAtlas(1024, runtime.regions.mask(fresh.look), runtime.regions.gridsFor(fresh.look));
    freshCPU.replay(fresh.look);
    report.newDepositError = fieldsError(freshCPU.checkpoint(fresh.look), fresh.checkpoint);
    require((report.newDepositError as number) < 1e-5, 'Nouveau dépôt CPU/GPU différent.');
    report.archiveExact = true;
    report.historyExact = true;
    report.backend = snapshot!.paintingBackend;
    report.renderBackend = snapshot!.backend;
    report.errors = errors;
    require(!errors.length, 'Erreur GPU.');
    report.passed = true;
    return report;
  } catch (failure) {
    report.error = String(failure);
    report.passed = false;
    return report;
  }
}

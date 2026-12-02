import { ReplayCheckpointCache, replaySuffix } from '../packages/paint-engine/src/replay-cache';
import { adaptCheckpoint } from '../packages/paint-engine/src/checkpoint';
import * as THREE from 'three/webgpu';
import { GPUPaintAtlas } from '../apps/web-studio/src/gpu-paint';
import { PaintAtlas } from '../packages/paint-engine/src/atlas';
import {
  catalogEntry,
  skinApplicationProduct,
  createStudyLook,
  continuousSkinLook,
  type BrushStroke,
} from '../packages/domain/src';
import { parseLook } from '../packages/domain/src/parse-look';
import { buildMask, parseCanonicalOBJ, regionGrid } from '../packages/face-canonical/src/model';
import { tileResolution } from '../packages/paint-engine/src/layout';
import { sha256, encodeProject, decodeProject } from '../packages/project-io/src/archive';
import type { PaintCheckpoint } from '../packages/paint-engine/src/checkpoint';
const maxError = (a: ArrayLike<number>, b: ArrayLike<number>) => {
  let max = 0;
  for (let i = 0; i < a.length; i++) max = Math.max(max, Math.abs(a[i]! - b[i]!));
  return max;
};
const balance = (c: PaintCheckpoint) => {
  let total = 0;
  for (const t of c.layout.tiles) {
    const area = tileResolution(t, c.layout.size) ** 2;
    for (let i = t.offset; i < t.offset + t.width * t.height; i++)
      total += (c.scalar[i]! + c.material[i * 4]! + c.material[i * 4 + 1]! + c.material[i * 4 + 3]!) / area;
  }
  for (const v of c.brush?.values ?? []) total += v;
  return total;
};
const require = (v: boolean, text: string) => {
  if (!v) throw new Error(text);
};
export async function run() {
  const renderer = new THREE.WebGPURenderer();
  await renderer.init();
  const errors: string[] = [],
    device = (renderer.backend as unknown as { device: GPUDevice }).device;
  require(!!device, 'WebGPU requis');
  device.addEventListener('uncapturederror', e => errors.push(e.error.message));
  const face = parseCanonicalOBJ(await (await fetch('/assets/canonical/canonical_face_model.obj')).text());
  const size = 1024,
    mask = buildMask(face, size, 'p1-regions-v5'),
    grid = (region: Parameters<typeof regionGrid>[2], resolution: number) =>
      regionGrid(face, 'p1-regions-v5', region, resolution);
  const product = skinApplicationProduct(catalogEntry('fond-teint-dore')!.product);
  const look = continuousSkinLook(createStudyLook([product]));
  look.layers = look.layers.filter(l => ['rightCheek', 'faceSkin', 'rightEyelid'].includes(l.region));
  if ('simulation' in look)
    look.simulation = { model: 'surface-flow-v1', tick: 0, flowEvents: [{ tick: 0, enabled: false }] };
  const primary = look.layers.find(l => l.region === 'rightCheek')!;
  // Find a real cheek/face border with both sides inside the disk, not an artificial rectangular mask.
  let at = { u: 0.3, v: 0.5 },
    found = false;
  for (let y = 380; y < 650 && !found; y++)
    for (let x = 150; x < 450; x++)
      if (mask[y * size + x] === 1 && mask[y * size + x + 1] === 7) {
        at = { u: (x + 1) / size, v: 1 - (y + 0.5) / size };
        found = true;
        break;
      }
  require(found, 'Frontière joue/teint absente');
  const cpu = new PaintAtlas(size, mask, grid);
  cpu.configureSimulation(look);
  const gpu = new GPUPaintAtlas(renderer, size, mask, look, undefined, grid);
  await gpu.warmup();
  const report: Record<string, unknown> = { at, checks: [] },
    checks = report.checks as unknown[];
  const apply = (stroke: BrushStroke) => {
    cpu.applyStroke(stroke, product, primary);
    gpu.apply(stroke, product);
    look.strokes.push(stroke);
  };
  const compare = async (label: string) => {
    const a = cpu.checkpoint(look),
      b = await gpu.checkpoint(look);
    const error = Math.max(
      maxError(a.scalar, b.scalar),
      maxError(a.material, b.material),
      maxError(a.brush!.values, b.brush!.values),
    );
    require(error < 3e-5, `${label}: CPU/GPU ${error}`);
    checks.push({ label, error, cpuMass: balance(a), gpuMass: balance(b) });
    return b;
  };
  const sample = (u: number, v: number, tMs: number) => ({
    uv: { u, v },
    tMs,
    simulationTick: 0,
    pressure: 0.65,
    angleRad: 0,
  });
  const stroke: BrushStroke = {
    id: 'continuous-deposit',
    layerId: primary.id,
    mode: 'deposit',
    applicator: 'soft-brush',
    radiusUV: 0.06,
    load: 0.7,
    seed: 71,
    material: { model: 'surface-film-v1' },
    transfer: { model: 'finite-brush-v2', flow: 0.8 },
    contact: { model: 'brush-contact-v2', brush: 'kabuki', target: 'all' },
    surface: { model: 'continuous-skin-v1', layerIds: look.layers.map(l => l.id) },
    samples: [sample(at.u, at.v, 0), sample(at.u, at.v + 0.03, 150)],
  };
  apply(stroke);
  const deposited = await compare('Dépôt continu');
  const historical = new PaintAtlas(size, mask, grid);
  historical.configureSimulation(look);
  historical.applyStroke({ ...stroke, surface: undefined }, product, primary);
  const leftPixel = Math.floor((1 - at.v) * size) * size + Math.round(at.u * size) - 1,
    rightPixel = leftPixel + 1;
  const oldColor = historical.compose(look, undefined, undefined, true).color;
  const newColor = cpu.compose(look, undefined, undefined, true).color;
  const oldJump = Math.abs(oldColor[leftPixel * 4 + 3]! - oldColor[rightPixel * 4 + 3]!) / 255;
  const newJump = Math.abs(newColor[leftPixel * 4 + 3]! - newColor[rightPixel * 4 + 3]!) / 255;
  require(oldJump > 0 && newJump < oldJump * 0.25 + 1 / 255, 'Frontière anatomique encore coupée');
  report.border = {
    isolatedLayerAlphaJump: oldJump,
    continuousAlphaJump: newJump,
    alpha: [newColor[leftPixel * 4 + 3]! / 255, newColor[rightPixel * 4 + 3]! / 255],
  };
  const consumed = cpu.lastTransfer!.transferred;
  require(Math.abs(balance(deposited) - consumed) < 1e-8, 'Masse déposée différente du budget unique');
  const regions = deposited.layout.tiles.map(t => {
    let p = 0;
    for (let i = t.offset; i < t.offset + t.width * t.height; i++)
      p += deposited.material[i * 4]! / tileResolution(t, size) ** 2;
    return { region: t.regionCode, pigment: p };
  });
  require(regions.filter(r => r.pigment > 0).length >= 2, 'Dépôt limité à une région');
  report.regions = regions;
  const initial = balance(deposited);
  apply({
    ...stroke,
    id: 'continuation-deposit',
    surface: { ...stroke.surface!, continuation: true },
    samples: [{ ...stroke.samples.at(-1)!, tMs: 0 }],
  });
  apply({
    ...stroke,
    id: 'continuation-smudge',
    mode: 'smudge',
    transfer: undefined,
    pickup: { model: 'brush-pickup-v1' },
    surface: { ...stroke.surface!, continuation: true },
    samples: [{ ...stroke.samples.at(-1)!, tMs: 0 }],
  });
  const continued = await compare('Continuation sans double empreinte');
  require(maxError(deposited.material, continued.material) === 0 &&
    maxError(deposited.brush!.values, continued.brush!.values) === 0, 'Continuation immobile modifie la matière');
  report.continuationExact = true;
  for (let i = 0; i < 4; i++)
    apply({
      ...stroke,
      id: `continuous-smudge-${i}`,
      transfer: undefined,
      mode: 'smudge',
      pickup: { model: 'brush-pickup-v1' },
      samples: [sample(at.u - 0.025, at.v, 0), sample(at.u + 0.025, at.v, 400)],
      contact: { model: 'brush-contact-v2', brush: 'blending', target: 'all' },
    });
  const blended = await compare('Estompe globale');
  require(Math.abs(balance(blended) - initial) < 1e-8, 'Estompe non conservatrice');
  require(blended.brush!.values.some(v => v > 0), 'Estompe sans prélèvement');
  parseLook(JSON.stringify(look));
  const restored = await decodeProject(
    await encodeProject({ look, checkpoint: blended, maskSha256: await sha256(mask) }),
  );
  require(!!restored.checkpoint &&
    maxError(blended.material, restored.checkpoint.material) === 0 &&
    maxError(blended.brush!.values, restored.checkpoint.brush!.values) === 0, 'Archive altérée');
  cpu.replay(look);
  await compare('Rejeu complet');
  const cache = new ReplayCheckpointCache(64 * 2 ** 20, 1);
  const cached = async (journal: typeof look) => {
    const start = cache.nearest(journal);
    const layout = deposited.layout;
    const checkpoint = start.entry ? adaptCheckpoint(start.entry.checkpoint, start.prefix!, layout) : undefined;
    const target = new GPUPaintAtlas(renderer, size, mask, start.prefix ?? journal, checkpoint, grid);
    await target.warmup();
    const result = await replaySuffix(
      journal,
      cache,
      start,
      target,
      p => target.checkpoint(p),
      () => new Promise(r => setTimeout(r, 0)),
    );
    const captured = await target.checkpoint(journal);
    target.dispose();
    return { ...result, checkpoint: captured, from: start.entry?.boundary ?? 0 };
  };
  const historyLook = structuredClone(look);
  if ('simulation' in historyLook) historyLook.simulation.tick = 60;
  const full = await cached(historyLook),
    undoLook = { ...historyLook, strokes: historyLook.strokes.slice(0, 1) } as typeof look;
  const undo = await cached(undoLook),
    redo = await cached(historyLook),
    undo2 = await cached(undoLook);
  const diff = (a: PaintCheckpoint, b: PaintCheckpoint) =>
    Math.max(
      maxError(a.scalar, b.scalar),
      maxError(a.material, b.material),
      maxError(a.brush!.values, b.brush!.values),
    );
  report.history = {
    froms: [full.from, undo.from, redo.from, undo2.from],
    redoError: diff(full.checkpoint, redo.checkpoint),
    undoError: diff(undo.checkpoint, undo2.checkpoint),
  };
  require(diff(full.checkpoint, redo.checkpoint) === 0 &&
    diff(undo.checkpoint, undo2.checkpoint) === 0, 'Cache GPU non répétable');
  report.archiveExact = true;
  report.massError = Math.abs(balance(blended) - initial);
  report.errors = errors;
  report.passed = !errors.length;
  const composed = cpu.compose(look);
  const canvas = document.querySelector('canvas')!;
  canvas.width = size;
  canvas.height = size;
  canvas.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(composed.color), size, size), 0, 0);
  gpu.dispose();
  renderer.dispose();
  return report;
}

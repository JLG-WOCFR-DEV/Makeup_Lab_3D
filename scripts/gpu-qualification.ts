import * as THREE from 'three/webgpu';
import { GPUPaintAtlas } from '../apps/web-studio/src/gpu-paint';
import { createLook, type BrushStroke } from '../packages/domain/src';
import { buildMask, parseCanonicalOBJ } from '../packages/face-canonical/src/model';
import { PaintAtlas } from '../packages/paint-engine/src/atlas';
import { unpackLayer } from '../packages/paint-engine/src/layout';

/** Invoked only by the browser qualification harness, on a separate 128² atlas. */
export async function qualifyGPUPaint(renderer: THREE.WebGPURenderer) {
  const response = await fetch('/assets/canonical/canonical_face_model.obj');
  if (!response.ok) throw new Error(`Canonique indisponible (${response.status}).`);
  const face = parseCanonicalOBJ(await response.text()),
    size = 128,
    mask = buildMask(face, size),
    look = createLook();
  const cpu = new PaintAtlas(size, mask),
    gpu = new GPUPaintAtlas(renderer, size, mask, look);
  const checks: { name: string; maxAbsoluteError: number; cpuMass: number; gpuMass: number }[] = [];
  const compare = async (name: string) => {
    const packed = await gpu.readback();
    let maxAbsoluteError = 0,
      cpuMass = 0,
      gpuMass = 0;
    for (const layer of look.layers) {
      const actual = unpackLayer(gpu.layout, packed, layer.id),
        expected = cpu.field(layer.id);
      for (let i = 0; i < actual.length; i++) {
        if (!Number.isFinite(actual[i]) || actual[i]! < -1e-8)
          throw new Error(`${name} : état GPU non fini ou négatif.`);
        maxAbsoluteError = Math.max(maxAbsoluteError, Math.abs(actual[i]! - expected[i]!));
        cpuMass += expected[i]!;
        gpuMass += actual[i]!;
      }
    }
    if (maxAbsoluteError > 0.00001) throw new Error(`${name} : erreur GPU/CPU ${maxAbsoluteError}.`);
    checks.push({ name, maxAbsoluteError, cpuMass: cpuMass / (size * size), gpuMass: gpuMass / (size * size) });
  };
  const apply = (stroke: BrushStroke) => {
    const layer = look.layers.find(l => l.id === stroke.layerId)!,
      product = look.products.find(p => p.id === layer.productId)!;
    cpu.applyStroke(stroke, product, layer);
    gpu.apply(stroke, product);
    look.strokes.push(stroke);
  };
  const sample = (u: number, v: number, tMs = 0) => ({ uv: { u, v }, pressure: 0.6, angleRad: 0, tMs });
  const stroke = (
    layerId: string,
    samples: BrushStroke['samples'],
    mode: BrushStroke['mode'] = 'deposit',
    radiusUV = 0.06,
  ): BrushStroke => ({
    id: crypto.randomUUID(),
    layerId,
    mode,
    radiusUV,
    samples,
    load: 0.65,
    seed: 41,
    applicator: 'soft-brush',
  });
  try {
    await gpu.warmup();
    await compare('Atlas vide');
    apply(stroke('blush-rose-leftCheek', [sample(0.71, 0.47), sample(0.75, 0.49, 70)]));
    await compare('Poudre : trajectoire UV');
    apply(stroke('blush-rose-rightCheek', [sample(0.26, 0.47)]));
    await compare('Poudre : autre joue');
    apply(stroke('blush-rose-leftCheek', [sample(0.5, 0.47)]));
    await compare('Refus du dépôt hors région');
    apply(stroke('blush-rose-leftCheek', [sample(0.73, 0.48)], 'erase'));
    await compare('Effacement');
    const beforeSmudge = (await gpu.readback()).reduce((sum, value) => sum + value, 0);
    apply(stroke('blush-rose-leftCheek', [sample(0.73, 0.48)], 'smudge'));
    await compare('Estompe ordonnée');
    const afterSmudge = (await gpu.readback()).reduce((sum, value) => sum + value, 0);
    const smudgeRelativeMassError = Math.abs(afterSmudge - beforeSmudge) / Math.max(beforeSmudge, 1e-12);
    if (smudgeRelativeMassError > 0.000001)
      throw new Error(`Perte de masse GPU à l’estompe : ${smudgeRelativeMassError}.`);
    apply(stroke('lipstick-carmin-upperLip', [sample(0.47, 0.335), sample(0.53, 0.335, 80)], 'deposit', 0.02));
    await compare('Crème');
    apply(stroke('gloss-clear-lowerLip', [sample(0.47, 0.28), sample(0.53, 0.28, 80)], 'deposit', 0.02));
    await compare('Gloss');
    for (let i = 0; i < 20; i++) apply(stroke('blush-rose-leftCheek', [sample(0.7 + i * 0.003, 0.47)]));
    await compare('Accumulation de 20 gestes');
    gpu.replay(look);
    await compare('Rejeu complet du journal');
    const preview = await gpu.preview();
    if (preview.length !== size * size * 4 || !preview.some(v => v > 0))
      throw new Error('La composition GPU doit produire une image.');
    const expected = cpu.compose(look).color;
    let maxColorError = 0;
    for (let i = 0; i < preview.length; i++)
      if (i % 4 !== 3) maxColorError = Math.max(maxColorError, Math.abs(preview[i]! - expected[i]!));
    if (maxColorError > 2) throw new Error(`Composition GPU différente du CPU : ${maxColorError}/255.`);
    return {
      status: 'passed',
      atlas: `${size}²`,
      cells: gpu.layout.count,
      denseCells: size * size * look.layers.length,
      checks,
      smudgeRelativeMassError,
      previewBytes: preview.length,
      maxColorError,
    };
  } finally {
    gpu.dispose();
  }
}

/** Detached renderer: timings cover isolated compute passes, not the studio's display latency. */
export async function benchmarkGPUPaint() {
  const renderer = new THREE.WebGPURenderer({ trackTimestamp: true });
  let gpu: GPUPaintAtlas | null = null;
  const errors: string[] = [];
  renderer.onError = (info: unknown) => {
    errors.push(typeof info === 'object' && info !== null && 'message' in info ? String(info.message) : String(info));
  };
  try {
    await renderer.init();
    if (!('device' in renderer.backend)) throw new Error('Ce benchmark nécessite WebGPU.');
    const device = renderer.backend.device as GPUDevice;
    const timestamps = renderer.hasFeature('timestamp-query');
    const response = await fetch('/assets/canonical/canonical_face_model.obj');
    if (!response.ok) throw new Error(`Canonique indisponible (${response.status}).`);
    const face = parseCanonicalOBJ(await response.text()),
      size = 1024,
      mask = buildMask(face, size),
      look = createLook();
    gpu = new GPUPaintAtlas(renderer, size, mask, look);
    await gpu.warmup();
    const product = look.products[0]!;
    const rows = [];
    const percentile = (values: number[], p: number) =>
      [...values].sort((a, b) => a - b)[Math.min(values.length - 1, Math.floor(values.length * p))]!;
    const stamp: BrushStroke = {
      id: 'benchmark',
      layerId: 'blush-rose-leftCheek',
      mode: 'deposit',
      radiusUV: 0.045,
      load: 0.65,
      seed: 41,
      applicator: 'soft-brush',
      samples: [{ uv: { u: 0.74, v: 0.47 }, pressure: 0.6, tMs: 0, angleRad: 0 }],
    };
    for (const radiusUV of [0.02, 0.045, 0.09])
      for (const mode of ['deposit', 'erase', 'smudge'] as const) {
        gpu.reset();
        gpu.apply({ ...stamp, radiusUV }, product);
        await device.queue.onSubmittedWorkDone();
        if (timestamps) await renderer.resolveTimestampsAsync('compute');
        const cpuMs: number[] = [],
          gpuMs: number[] = [],
          completedMs: number[] = [];
        for (let i = 0; i < 12; i++) {
          const started = performance.now();
          gpu.apply({ ...stamp, radiusUV, mode }, product);
          cpuMs.push(performance.now() - started);
          await device.queue.onSubmittedWorkDone();
          completedMs.push(performance.now() - started);
          if (timestamps) {
            const value = await renderer.resolveTimestampsAsync('compute');
            if (typeof value === 'number' && Number.isFinite(value)) gpuMs.push(value);
          }
        }
        rows.push({
          radiusUV,
          mode,
          samples: 12,
          cpuSubmissionP95Ms: percentile(cpuMs, 0.95),
          gpuP50Ms: gpuMs.length ? percentile(gpuMs, 0.5) : null,
          gpuP95Ms: gpuMs.length ? percentile(gpuMs, 0.95) : null,
          submissionToQueueCompletionP95Ms: percentile(completedMs, 0.95),
        });
      }
    if (errors.length) throw new Error(errors.join('; '));
    return {
      status: 'passed',
      date: new Date().toISOString(),
      browser: navigator.userAgent,
      atlas: size,
      cells: gpu.layout.count,
      timestampsAvailable: timestamps,
      method:
        'Renderer détaché. GPU mesuré par timestamp-query quand disponible ; soumission CPU et attente de fin de queue mesurées séparément. Chaque échantillon correspond à une empreinte, pas une frame affichée.',
      rows,
      errors,
    };
  } finally {
    gpu?.dispose();
    await renderer.dispose();
  }
}

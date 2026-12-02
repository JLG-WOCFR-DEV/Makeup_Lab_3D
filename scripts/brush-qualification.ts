import * as THREE from 'three/webgpu';
import { GPUPaintAtlas } from '../apps/web-studio/src/gpu-paint';
import { createFiniteLook, type BrushStroke } from '../packages/domain/src';
import { parseLook } from '../packages/domain/src/parse-look';
import { buildMask, parseCanonicalOBJ } from '../packages/face-canonical/src/model';
import { PaintAtlas } from '../packages/paint-engine/src/atlas';
import { unpackLayer } from '../packages/paint-engine/src/layout';
import { qualifyGPUPaint } from './gpu-qualification';

export async function qualifyFiniteBrush() {
  const renderer = new THREE.WebGPURenderer();
  let gpu: GPUPaintAtlas | null = null;
  const errors: string[] = [];
  try {
    await renderer.init();
    if (!('device' in renderer.backend)) throw new Error('WebGPU requis pour comparer les vrais champs.');
    const device = renderer.backend.device as GPUDevice;
    device.addEventListener('uncapturederror', event => errors.push(event.error.message));
    const legacy = await qualifyGPUPaint(renderer);
    const face = parseCanonicalOBJ(await (await fetch('/assets/canonical/canonical_face_model.obj')).text());
    const size = 128,
      mask = buildMask(face, size),
      look = createFiniteLook();
    const cpu = new PaintAtlas(size, mask);
    gpu = new GPUPaintAtlas(renderer, size, mask, look);
    await gpu.warmup();
    const checks: { name: string; maxFieldError: number; cpuMass: number; gpuMass: number; reserve: number | null }[] =
      [];
    const compare = async (name: string) => {
      const data = await gpu!.readback();
      let maxFieldError = 0,
        cpuMass = 0,
        gpuMass = 0;
      for (const layer of look.layers) {
        const expected = cpu.field(layer.id),
          actual = unpackLayer(gpu!.layout, data, layer.id);
        for (let i = 0; i < actual.length; i++) {
          if (!Number.isFinite(actual[i]) || actual[i]! < -1e-8) throw new Error(name + ': champ invalide.');
          maxFieldError = Math.max(maxFieldError, Math.abs(actual[i]! - expected[i]!));
          cpuMass += expected[i]!;
          gpuMass += actual[i]!;
        }
      }
      if (maxFieldError > 1e-5) throw new Error(name + ': écart GPU/CPU ' + maxFieldError);
      checks.push({
        name,
        maxFieldError,
        cpuMass: cpuMass / size ** 2,
        gpuMass: gpuMass / size ** 2,
        reserve: gpu!.lastTransfer?.remaining ?? null,
      });
    };
    const point = (u: number, v: number, tMs: number) => ({ uv: { u, v }, pressure: 0.7, angleRad: 0, tMs });
    const stroke = (
      id: string,
      layerId: string,
      samples: BrushStroke['samples'],
      load = 0.65,
      radiusUV = 0.045,
    ): BrushStroke => ({
      id,
      layerId,
      samples,
      mode: 'deposit',
      load,
      radiusUV,
      seed: 41,
      applicator: 'soft-brush',
      transfer: { model: 'finite-brush-v1', flow: 1 },
    });
    const apply = (value: BrushStroke) => {
      const layer = look.layers.find(layer => layer.id === value.layerId)!,
        product = look.products.find(product => product.id === layer.productId)!;
      cpu.applyStroke(value, product, layer);
      gpu!.apply(value, product);
      look.strokes.push(value);
      if (gpu!.lastTransfer) {
        if (Math.abs(gpu!.lastTransfer.remaining - cpu.lastTransfer!.remaining) > 1e-12)
          throw new Error('Budgets CPU/GPU différents.');
        look.brushReserves[product.id] = gpu!.lastTransfer.remaining;
      }
    };
    apply(stroke('cheek', 'blush-rose-leftCheek', [point(0.69, 0.47, 0), point(0.79, 0.47, 400)]));
    await compare('Poudre finie');
    apply(stroke('cream', 'lipstick-carmin-upperLip', [point(0.47, 0.335, 0), point(0.53, 0.335, 200)], 0.65, 0.018));
    await compare('Crème finie');
    apply(stroke('gloss', 'gloss-clear-lowerLip', [point(0.47, 0.28, 0), point(0.53, 0.28, 200)], 0.65, 0.018));
    await compare('Gloss fini');
    const incremental = stroke('incremental', 'blush-rose-rightCheek', [point(0.23, 0.48, 0)]);
    const product = look.products[0]!;
    let count = gpu.apply(incremental, product);
    look.strokes.push(incremental);
    incremental.samples.push(point(0.29, 0.48, 300));
    count = gpu.apply(incremental, product, count);
    look.brushReserves[product.id] = gpu.lastTransfer!.remaining;
    cpu.replay(look);
    await compare('Ajout incrémental des empreintes');
    const massBefore = checks.at(-1)!.gpuMass;
    apply(
      stroke(
        'deplete',
        'blush-rose-leftCheek',
        Array.from({ length: 160 }, (_, i) => point(i % 2 ? 0.78 : 0.69, 0.47, i * 200)),
      ),
    );
    await compare('Épuisement sur geste prolongé');
    const exhausted = gpu.lastTransfer!;
    if (
      exhausted.remaining !== 0 ||
      Math.abs(checks.at(-1)!.gpuMass - massBefore - exhausted.capacity * exhausted.initialReserve) > 1e-8
    )
      throw new Error('Bilan GPU incomplet après épuisement.');
    apply(stroke('empty', 'blush-rose-leftCheek', [point(0.74, 0.48, 0)], 0));
    await compare('Pinceau vide');
    apply(stroke('outside', 'blush-rose-leftCheek', [point(0.05, 0.95, 0), point(0.1, 0.95, 500)]));
    await compare('Région refusée sans consommation');
    const imported = parseLook(JSON.stringify(look));
    cpu.replay(imported);
    gpu.replay(imported);
    await compare('Import et rejeu fini');
    const image = await gpu.preview(),
      expected = cpu.compose(look).color;
    let maxColorError = 0;
    for (let i = 0; i < image.length; i++)
      if (i % 4 !== 3) maxColorError = Math.max(maxColorError, Math.abs(image[i]! - expected[i]!));
    if (maxColorError > 2) throw new Error('Composition divergente : ' + maxColorError);
    gpu.dispose();
    gpu = null;
    const mask1024 = buildMask(face, 1024),
      bench = new GPUPaintAtlas(renderer, 1024, mask1024, look);
    gpu = bench;
    await bench.warmup();
    const timings = [];
    for (const radiusUV of [0.02, 0.045, 0.09]) {
      const submission: number[] = [],
        completed: number[] = [];
      for (let i = 0; i < 10; i++) {
        const value = stroke('timing-' + i, 'blush-rose-leftCheek', [point(0.74, 0.48, 0)], 0.65, radiusUV);
        const started = performance.now();
        bench.apply(value, product);
        const prepared = performance.now();
        await device.queue.onSubmittedWorkDone();
        if (i > 0) {
          submission.push(prepared - started);
          completed.push(performance.now() - started);
        }
      }
      const p95 = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length * 0.95)]!;
      timings.push({
        radiusUV,
        samples: submission.length,
        plannerAndSubmissionP95Ms: p95(submission),
        submissionToQueueCompletionP95Ms: p95(completed),
      });
    }
    if (errors.length) throw new Error(errors.join('\n'));
    return {
      passed: true,
      checkedAt: new Date().toISOString(),
      browser: navigator.userAgent,
      legacy,
      checks,
      maxColorError,
      exhausted,
      timings,
      errors,
      method:
        'Vrais buffers GPU, référence CPU 128² ; budget outil scalaire calculé depuis le masque. Timings isolés 1024², hors latence écran et hors FPS studio.',
    };
  } finally {
    gpu?.dispose();
    renderer.dispose();
  }
}

import * as THREE from 'three/webgpu';
import { createPickupLook, setLookFlow, type BrushStroke, type CosmeticProduct } from '../packages/domain/src';
import { parseLook } from '../packages/domain/src/parse-look';
import { PaintAtlas } from '../packages/paint-engine/src/atlas';
import { GPUPaintAtlas } from '../apps/web-studio/src/gpu-paint';
import { buildMask, parseCanonicalOBJ } from '../packages/face-canonical/src/model';
import { sumMaterial } from '../packages/paint-engine/src/film';
import { toolAmount } from '../packages/paint-engine/src/pickup';
import { brushCapacity } from '../packages/paint-engine/src/brush-transfer';
import { decodeProject, encodeProject, sha256 } from '../packages/project-io/src/archive';
const requireProof = (ok: boolean, message: string) => {
  if (!ok) throw new Error(message);
};
const yieldWork = () => new Promise<void>(resolve => setTimeout(resolve, 0));
export function pickupFixture() {
  const look = setLookFlow(createPickupLook(), false);
  const sources = ['blush-rose-leftCheek', 'lipstick-carmin-upperLip', 'gloss-clear-lowerLip'];
  for (let i = 0; i < 6; i++) {
    const layerId = sources[i % 3]!,
      u = i % 3 === 0 ? 0.73 : 0.5,
      v = i % 3 === 0 ? 0.48 : i % 3 === 1 ? 0.335 : 0.28;
    const stroke: BrushStroke = {
      id: 'pickup-source-' + i,
      layerId,
      mode: 'deposit',
      radiusUV: 0.025,
      load: 0.65,
      seed: 41,
      applicator: 'precision-tip',
      samples: [{ uv: { u, v }, pressure: 0.7, tMs: 0, angleRad: 0, ...(i >= 3 ? { simulationTick: 0 } : {}) }],
      ...(i >= 3 ? { material: { model: 'surface-film-v1' }, transfer: { model: 'finite-brush-v1', flow: 1 } } : {}),
    };
    look.strokes.push(stroke);
  }
  return look;
}
export function pickupStroke(product: CosmeticProduct, id: string, target = false): BrushStroke {
  const powder = product.family === 'powder',
    upper = product.family === 'cream' ? !target : target;
  const layerId = product.id + '-' + (powder ? (target ? 'rightCheek' : 'leftCheek') : upper ? 'upperLip' : 'lowerLip');
  return {
    id,
    layerId,
    mode: 'smudge',
    radiusUV: 0.025,
    load: 0.65,
    seed: 41,
    applicator: 'precision-tip',
    material: { model: 'surface-film-v1' },
    pickup: { model: 'brush-pickup-v1' },
    samples: [
      {
        uv: { u: powder ? (target ? 0.27 : 0.73) : 0.5, v: powder ? 0.48 : upper ? 0.335 : 0.28 },
        pressure: 0.8,
        tMs: 0,
        angleRad: 0,
        simulationTick: 0,
      },
    ],
  };
}
export async function qualifyPickup(progress: (message: string) => void = () => {}) {
  const renderer = new THREE.WebGPURenderer(),
    errors: string[] = [];
  let gpu: GPUPaintAtlas | null = null;
  const face = parseCanonicalOBJ(await (await fetch('/assets/canonical/canonical_face_model.obj')).text()),
    size = 128,
    mask = buildMask(face, size);
  let look = pickupFixture();
  const cpu = new PaintAtlas(size, mask);
  try {
    await renderer.init();
    requireProof('device' in renderer.backend, 'WebGPU requis.');
    const device = (renderer.backend as unknown as { device: GPUDevice }).device;
    device.addEventListener('uncapturederror', event => errors.push(event.error.message));
    gpu = new GPUPaintAtlas(renderer, size, mask, look);
    progress('Compilation du prélèvement GPU…');
    await gpu.warmup();
    cpu.replay(look);
    gpu.replay(look);
    const checks: {
      name: string;
      fieldError: number;
      toolError: number;
      colorError: number;
      surfaceError: number;
      balance: number;
      tools: number[];
    }[] = [];
    const compare = async (name: string) => {
      progress(name);
      const actual = await gpu!.checkpoint(look),
        expected = cpu.checkpoint(look);
      let fieldError = 0,
        toolError = 0;
      for (const field of ['scalar', 'material'] as const)
        for (let i = 0; i < actual[field].length; i++)
          fieldError = Math.max(fieldError, Math.abs(actual[field][i]! - expected[field][i]!));
      for (let i = 0; i < actual.brush!.values.length; i++)
        toolError = Math.max(toolError, Math.abs(actual.brush!.values[i]! - expected.brush!.values[i]!));
      requireProof(fieldError < 1e-5 && toolError < 1e-8, name + ': champ ' + fieldError + ', réserve ' + toolError);
      const color = await gpu!.preview(),
        surface = await gpu!.preview('surface'),
        composed = cpu.compose(look);
      let colorError = 0,
        surfaceError = 0;
      for (let i = 0; i < color.length; i++)
        if (i % 4 !== 3) {
          colorError = Math.max(colorError, Math.abs(color[i]! - composed.color[i]!));
          surfaceError = Math.max(surfaceError, Math.abs(surface[i]! - composed.surface[i]!));
        }
      requireProof(colorError <= 2 && surfaceError <= 2, name + ': composition différente.');
      const totals = sumMaterial(actual.material, size),
        balance =
          Object.values(totals).reduce((a, b) => a + b, 0) +
          actual.scalar.reduce((a, b) => a + b, 0) / size ** 2 +
          actual.brush!.values.reduce((a, b) => a + b, 0);
      const row = {
        name,
        fieldError,
        toolError,
        colorError,
        surfaceError,
        balance,
        tools: Array.from(actual.brush!.values),
      };
      checks.push(row);
      return row;
    };
    const initial = await compare('Dépôts historiques et matière');
    const apply = (stroke: BrushStroke) => {
      const layer = look.layers.find(layer => layer.id === stroke.layerId)!,
        product = look.products.find(product => product.id === layer.productId)!;
      cpu.applyStroke(stroke, product, layer);
      gpu!.apply(stroke, product);
      look.strokes.push(stroke);
    };
    for (const product of look.products) {
      apply(pickupStroke(product, 'lift-' + product.id));
      const row = await compare('Prélèvement · ' + product.family);
      const i = look.products.indexOf(product) * 8;
      requireProof(toolAmount(row.tools, i) > 0, 'La matière doit rester portée.');
      apply(pickupStroke(product, 'place-' + product.id, true));
      await compare('Redépôt sur une autre région · ' + product.family);
    }
    const beforeEmpty = await gpu.checkpoint(look),
      cheek = gpu.layout.tiles.find(tile => tile.id === 'blush-rose-leftCheek')!;
    let hole: { x: number; y: number } | undefined;
    for (let y = cheek.y; y < cheek.y + cheek.height && !hole; y++)
      for (let x = cheek.x; x < cheek.x + cheek.width; x++)
        if (mask[y * size + x] !== cheek.regionCode) {
          hole = { x, y };
          break;
        }
    requireProof(!!hole, 'Fixture sans cellule hors masque dans le rectangle.');
    const empty = pickupStroke(look.products[0]!, 'masked-out');
    empty.radiusUV = 0.002;
    empty.samples[0]!.uv = { u: (hole!.x + 0.5) / size, v: 1 - (hole!.y + 0.5) / size };
    apply(empty);
    const afterEmpty = await gpu.checkpoint(look);
    requireProof(
      beforeEmpty.scalar.every((v, i) => v === afterEmpty.scalar[i]) &&
        beforeEmpty.material.every((v, i) => v === afterEmpty.material[i]) &&
        beforeEmpty.brush!.values.every((v, i) => v === afterEmpty.brush!.values[i]),
      'Le masque vide doit préserver la réserve et les champs.',
    );
    await compare('Empreinte vide dans le rectangle actif : réserve conservée');
    const savedLook = structuredClone(look),
      saved = await gpu.checkpoint(look);
    for (let i = 0; i < 100; i++) {
      apply(pickupStroke(look.products[i % 3]!, 'mix-' + i, i % 2 === 1));
      if (i % 20 === 0) await yieldWork();
    }
    const mixed = await compare('Cent transferts, réserves finies');
    requireProof(Math.abs(mixed.balance - initial.balance) < 1e-8, 'Bilan global perdu.');
    for (const product of look.products) {
      cpu.cleanTool(product.id);
      gpu.cleanTool(product.id);
      look.toolCleanEvents.push({
        id: 'clean-' + product.id,
        productId: product.id,
        afterStrokeId: look.strokes.at(-1)!.id,
        tick: 0,
      });
    }
    const cleaned = await compare('Nettoyage explicite et matière retirée');
    look.products.forEach((_product, i) =>
      requireProof(
        toolAmount(cleaned.tools, i * 8) === 0 && toolAmount(cleaned.tools, i * 8 + 4) > 0,
        'Nettoyage incomplet.',
      ),
    );
    requireProof(
      Math.abs(cleaned.balance - initial.balance) < 1e-8,
      'Le nettoyage doit préserver son bilan comptable.',
    );
    look = parseLook(JSON.stringify(look)) as typeof look;
    cpu.replay(look);
    gpu.replay(look);
    await compare('Rejeu JSON avec nettoyages');
    gpu.dispose();
    look = savedLook;
    gpu = new GPUPaintAtlas(renderer, size, mask, look, saved);
    await gpu.warmup();
    cpu.restoreCheckpoint(look, saved);
    const restored = await gpu.checkpoint(look);
    requireProof(
      restored.brush!.values.every((v, i) => v === saved.brush!.values[i]),
      'Réserve de checkpoint non exacte.',
    );
    requireProof(
      restored.material.every((v, i) => v === saved.material[i]),
      'Champ de checkpoint non exact.',
    );
    apply(pickupStroke(look.products[0]!, 'after-checkpoint', true));
    await compare('Continuation depuis les mêmes bits');
    gpu.dispose();
    gpu = null;
    progress('Archive et empreintes à 1024²…');
    const largeLook = pickupFixture(),
      largeMask = buildMask(face, 1024),
      largeCPU = new PaintAtlas(1024, largeMask);
    largeCPU.replay(largeLook);
    gpu = new GPUPaintAtlas(renderer, 1024, largeMask, largeLook);
    await gpu.warmup();
    gpu.replay(largeLook);
    const timings: { radiusUV: number; samples: number; submissionP95Ms: number; queueCompletionP95Ms: number }[] = [];
    for (const radiusUV of [0.02, 0.045, 0.09]) {
      const submitted: number[] = [],
        complete: number[] = [];
      for (let i = 0; i < 9; i++) {
        const stroke = pickupStroke(largeLook.products[0]!, 'bench-' + radiusUV + '-' + i, i % 2 === 1);
        stroke.radiusUV = radiusUV;
        const start = performance.now();
        gpu.apply(stroke, largeLook.products[0]!);
        submitted.push(performance.now() - start);
        await device.queue.onSubmittedWorkDone();
        complete.push(performance.now() - start);
        const layer = largeLook.layers.find(layer => layer.id === stroke.layerId)!;
        largeCPU.applyStroke(stroke, largeLook.products[0]!, layer);
        largeLook.strokes.push(stroke);
      }
      const p95 = (values: number[]) => [...values].sort((a, b) => a - b)[Math.ceil(values.length * 0.95) - 1]!;
      timings.push({ radiusUV, samples: 9, submissionP95Ms: p95(submitted), queueCompletionP95Ms: p95(complete) });
    }
    const large = await gpu.checkpoint(largeLook),
      expected = largeCPU.checkpoint(largeLook);
    let largeFieldError = 0,
      largeToolError = 0;
    for (const field of ['scalar', 'material'] as const)
      for (let i = 0; i < large[field].length; i++)
        largeFieldError = Math.max(largeFieldError, Math.abs(large[field][i]! - expected[field][i]!));
    for (let i = 0; i < large.brush!.values.length; i++)
      largeToolError = Math.max(largeToolError, Math.abs(large.brush!.values[i]! - expected.brush!.values[i]!));
    requireProof(
      largeFieldError < 1e-5 && largeToolError < 1e-8,
      'Transfert à 1024² divergent : ' + largeFieldError + '/' + largeToolError,
    );
    largeLook.products.forEach((product, i) =>
      requireProof(toolAmount(large.brush!.values, i * 8) <= brushCapacity(product) + 1e-8, 'Capacité dépassée.'),
    );
    const archive = await encodeProject({ look: largeLook, checkpoint: large, maskSha256: await sha256(largeMask) }),
      decoded = await decodeProject(archive);
    requireProof(
      decoded.checkpoint.brush!.values.every((v, i) => v === large.brush!.values[i]),
      'Archive : réserve différente.',
    );
    requireProof(
      decoded.checkpoint.material.every((v, i) => v === large.material[i]),
      'Archive : matière différente.',
    );
    requireProof(errors.length === 0, errors.join('\n'));
    return {
      passed: true,
      checkedAt: new Date().toISOString(),
      model: 'brush-pickup-v1',
      checks,
      errors,
      timings,
      largeFieldError,
      largeToolError,
      archiveBytes: archive.length,
      retainedToolBytes: large.brush!.values.byteLength,
      input: 'Dépôts synthétiques, trois produits, champs GPU et CPU réels.',
      limitations:
        'Transfert normalisé par produit ; pas de mélange chimique entre produits ni de séchage sur l’outil. Timings isolés, pas une mesure de cadence du Studio.',
    };
  } finally {
    gpu?.dispose();
    renderer.dispose();
  }
}

// OP-26 · brush-contact-v4 : carte graphique contre processeur, geste par geste, puis rejeu au bit près. Gestes
// synthétiques sur le masque canonique ; ni visage, ni étude personnelle. Lancé par `stroke-width-drive.mjs` (PART=gpu).
import * as THREE from 'three/webgpu';
import { GPUPaintAtlas } from '../apps/web-studio/src/gpu-paint';
import {
  catalogEntry,
  createStudyLook,
  deferredLayersLook,
  paintMappingLook,
  skinApplicationProduct,
  skinWidthLook,
  withProductLayers,
  type BrushStroke,
  type SkinFootprint,
} from '../packages/domain/src';
import { BRUSH_CONTACTS, type ContactBrush } from '../packages/domain/src/brush-contact';
import { wideBrowsLook } from '../packages/domain/src/outer-skin';
import { parseLook } from '../packages/domain/src/parse-look';
import { buildMask, parseCanonicalOBJ, regionGrid } from '../packages/face-canonical/src/model';
import { PaintAtlas } from '../packages/paint-engine/src/atlas';

const SIZE = 1024,
  VERSION = 'p1-regions-v9';
/** Rond, étroit, large et incliné : ce que la table rencontre du nez à la mâchoire. */
const SHAPES: SkinFootprint[] = [
  [1, 0, 1],
  [0.3, 0.05, 0.8],
  [1.5, -0.2, 0.7],
  [0.6, 0.3, 0.9],
];
const apart = (a: ArrayLike<number>, b: ArrayLike<number>) => {
  let most = 0;
  for (let i = 0; i < a.length; i++) most = Math.max(most, Math.abs(a[i]! - b[i]!));
  return most;
};

export async function qualifyStrokeWidth() {
  const renderer = new THREE.WebGPURenderer({ antialias: false });
  await renderer.init();
  const errors: string[] = [];
  (renderer.backend as unknown as { device: GPUDevice }).device.addEventListener('uncapturederror', event =>
    errors.push(event.error.message),
  );
  const face = parseCanonicalOBJ(await (await fetch('/assets/canonical/canonical_face_model.obj')).text()),
    mask = buildMask(face, SIZE, VERSION),
    grid = (region: Parameters<typeof regionGrid>[2], resolution: number) =>
      regionGrid(face, VERSION, region, resolution);
  // Une crème et une poudre : grain, réserve et film diffèrent.
  const products = ['fond-teint-dore', 'fard-prune'].map(id => skinApplicationProduct(catalogEntry(id)!.product));
  let look = skinWidthLook(paintMappingLook(wideBrowsLook(deferredLayersLook(createStudyLook(products))), VERSION));
  for (const product of products) look = withProductLayers(look, product, ['rightEyelid', 'faceSkin']);
  if ('simulation' in look)
    look.simulation = { model: 'surface-flow-v1', tick: 0, flowEvents: [{ tick: 0, enabled: false }] };
  // Frontière paupière / peau : deux grilles de finesse différente sous le même pinceau.
  let border = -1;
  for (let i = 0; i < mask.length && border < 0; i++) if (mask[i] === 5 && mask[i + SIZE] === 7) border = i;
  if (border < 0)
    for (let i = 0; i < mask.length && border < 0; i++) if (mask[i] === 6 && mask[i + SIZE] === 7) border = i;
  if (border < 0) throw new Error('Frontière paupière / peau introuvable');
  const at = { u: ((border % SIZE) + 0.5) / SIZE, v: 1 - Math.floor(border / SIZE) / SIZE };
  const cpu = new PaintAtlas(SIZE, mask, grid),
    gpu = new GPUPaintAtlas(renderer, SIZE, mask, look, undefined, grid);
  try {
    await gpu.warmup();
    cpu.configureSimulation(look);
    let field = 0,
      tool = 0,
      n = 0,
      painted = 0;
    const kinds = ['deposit', 'erase', 'smudge', 'stencil'] as const;
    for (const brush of Object.keys(BRUSH_CONTACTS) as ContactBrush[])
      for (const kind of kinds) {
        const footprint = SHAPES[n % SHAPES.length]!,
          next = SHAPES[(n + 1) % SHAPES.length]!,
          product = products[n % 2]!,
          layers = look.layers.filter(layer => layer.productId === product.id),
          mode = kind === 'stencil' ? 'deposit' : kind,
          stroke: BrushStroke = {
            id: `largeur-${n++}`,
            layerId: layers[0]!.id,
            mode,
            radiusUV: 0.03,
            load: 0.7,
            seed: 41 + n,
            applicator: 'soft-brush',
            material: { model: 'surface-film-v1' },
            ...(mode === 'deposit' && { transfer: { model: 'finite-brush-v2' as const, flow: 0.8 } }),
            ...(mode === 'smudge' && { pickup: { model: 'brush-pickup-v2' as const } }),
            contact: {
              model: 'brush-contact-v4',
              brush,
              target: 'all',
              ...(kind === 'stencil' && {
                stencil: { model: 'brush-stencil-v1' as const, shape: 'star' as const, flip: n % 2 === 0 },
              }),
            },
            surface: {
              model: 'continuous-skin-v1',
              response: 'cosmetic-surface-v1',
              layerIds: layers.map(layer => layer.id),
            },
            samples: [footprint, next].map((shape, i) => ({
              uv: { u: at.u + i * 0.01, v: at.v + i * 0.004 },
              footprint: shape,
              pressure: 0.65,
              angleRad: 0.73 * (n % 3),
              tMs: i * 70,
              simulationTick: 0,
            })),
          };
        look.strokes.push(stroke);
        cpu.applyStroke(stroke, product, layers[0]!);
        gpu.apply(stroke, product);
        const expected = cpu.checkpoint(look),
          actual = await gpu.checkpoint(look);
        field = Math.max(field, apart(expected.material, actual.material), apart(expected.scalar, actual.scalar));
        tool = Math.max(tool, apart(expected.brush!.values, actual.brush!.values));
        for (const value of expected.material) if (value > 0) painted++;
        if (field > 1e-5 || tool > 1e-6)
          throw new Error(`${brush}, ${kind}, ovale ${footprint} : champ ${field}, outil ${tool}`);
      }
    parseLook(JSON.stringify(look));
    const before = await gpu.checkpoint(look);
    gpu.replay(look);
    const after = await gpu.checkpoint(look),
      a = new Uint32Array(before.material.buffer),
      b = new Uint32Array(after.material.buffer);
    let changed = 0;
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) changed++;
    // kernel-queue-v1 : les mêmes gestes, une empreinte par envoi puis envoyées ensemble, donnent les mêmes bits.
    const together = gpu.queue.grouped;
    gpu.queue.enabled = false;
    gpu.replay(look);
    const alone = await gpu.checkpoint(look),
      differ = (x: Float32Array, y: Float32Array) => {
        const p = new Uint32Array(x.buffer),
          q = new Uint32Array(y.buffer);
        return p.reduce((sum, value, i) => sum + (value === q[i] ? 0 : 1), 0);
      };
    const split = differ(before.material, alone.material) + differ(before.scalar, alone.scalar);
    return { strokes: n, painted, field, tool, changed, together, split, errors };
  } finally {
    gpu.dispose();
    renderer.dispose();
  }
}

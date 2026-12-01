// Empreinte des champs GPU et du WGSL des noyaux de peinture, pour comparer deux révisions de three (r186 / r188dev).
// Mêmes gestes synthétiques, aucune étude personnelle, aucun accès IndexedDB. Servi via @fs par le serveur de chaque worktree.
import * as THREE from 'three/webgpu';
import {
  CATALOG,
  createStudyLook,
  kitFrom,
  setLookFlow,
  type BrushStroke,
  type DensityLook,
  type MakeupLook,
} from '../packages/domain/src';
import { buildMask, landmarkUV, parseCanonicalOBJ, regionGrid } from '../packages/face-canonical/src/model';
import { GPUPaintAtlas } from '../apps/web-studio/src/gpu-paint';
import { pickupFixture, pickupStroke } from './pickup-qualification';

const hex = async (data: ArrayBufferView | string) => {
  const bytes =
    typeof data === 'string'
      ? new TextEncoder().encode(data)
      : new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))]
    .map(b => b.toString(16).padStart(2, '0'))
    .join('');
};

export async function fingerprint(progress: (message: string) => void = () => {}) {
  const renderer = new THREE.WebGPURenderer({ antialias: false });
  await renderer.init();
  if (!('device' in renderer.backend)) throw new Error('WebGPU requis.');
  const errors: string[] = [];
  (renderer.backend as unknown as { device: GPUDevice }).device.addEventListener('uncapturederror', e =>
    errors.push(e.error.message),
  );
  const face = parseCanonicalOBJ(await (await fetch('/assets/canonical/canonical_face_model.obj')).text());
  const cases: Record<string, { scalar: string; material: string; brush: string | null; tick: number; cells: number }> =
    {};
  const shaders: Record<string, string> = {};
  const record = async (name: string, gpu: GPUPaintAtlas, look: MakeupLook) => {
    const c = await gpu.checkpoint(look);
    cases[name] = {
      scalar: await hex(c.scalar),
      material: await hex(c.material),
      brush: c.brush ? await hex(c.brush.values) : null,
      tick: c.tick ?? 0,
      cells: c.scalar.length,
    };
  };
  const keepShaders = async (prefix: string, gpu: GPUPaintAtlas) => {
    const g = gpu as unknown as Record<string, THREE.ComputeNode | undefined> & {
      pickup?: { kernels: THREE.ComputeNode[] };
    };
    const nodes = (renderer as unknown as { _nodes: { getForCompute(node: unknown): { computeShader: string } } })
      ._nodes;
    const kernels: [string, THREE.ComputeNode | undefined][] = [
      ['zero', g.zeroKernel],
      ['deposit', g.depositKernel],
      ['smudge', g.smudgeKernel],
      ['dry', g.dryKernel],
      ['flow', g.flowKernel],
      ['flowCopy', g.flowCopyKernel],
      ...(g.pickup?.kernels ?? []).map((k, i) => ['pickup' + i, k] as [string, THREE.ComputeNode]),
    ];
    for (const [name, kernel] of kernels)
      if (kernel) shaders[prefix + '.' + name] = nodes.getForCompute(kernel).computeShader;
  };
  // 1. Prélèvement à 128² : dépôts historiques et matière, prélèvements, redépôts, cent transferts.
  progress('Prélèvement 128²…');
  {
    const size = 128,
      mask = buildMask(face, size),
      look = pickupFixture(),
      gpu = new GPUPaintAtlas(renderer, size, mask, look);
    await gpu.warmup();
    gpu.replay(look);
    await record('pickup-initial', gpu, look);
    await keepShaders('pickup', gpu);
    const apply = (stroke: BrushStroke) => {
      const layer = look.layers.find(l => l.id === stroke.layerId)!;
      gpu.apply(
        stroke,
        look.products.find(p => p.id === layer.productId)!,
      );
      look.strokes.push(stroke);
    };
    for (const product of look.products) {
      apply(pickupStroke(product, 'lift-' + product.id));
      apply(pickupStroke(product, 'place-' + product.id, true));
    }
    await record('pickup-lift-place', gpu, look);
    for (let i = 0; i < 100; i++) apply(pickupStroke(look.products[i % 3]!, 'mix-' + i, i % 2 === 1));
    await record('pickup-100-mix', gpu, look);
    gpu.dispose();
  }
  // 2. Atlas adaptatif v0.7 à 128², séchage jusqu'au tick 160 ; puis même étude avec étalement autonome.
  for (const flow of [false, true]) {
    progress(`Densité, étalement ${flow ? 'actif' : 'coupé'}…`);
    const size = 128,
      mask = buildMask(face, size, 'p1-regions-v2'),
      grids = (region: Parameters<typeof regionGrid>[2], resolution: number) =>
        regionGrid(face, 'p1-regions-v2', region, resolution);
    const centroid = (ids: number[]) =>
      ids
        .map(id => landmarkUV(face, id))
        .reduce((a, p) => ({ u: a.u + p.u / ids.length, v: a.v + p.v / ids.length }), { u: 0, v: 0 });
    let look = createStudyLook(
      kitFrom(CATALOG, [
        'fond-teint-caramel',
        'fard-prune',
        'lipstick-carmin',
        'gloss-clear',
        'highlighter-champagne',
        'blush-rose',
      ]),
    ) as DensityLook;
    if (flow) look = setLookFlow(look, true);
    let n = 0;
    const add = (layerId: string, at: { u: number; v: number }, mode: BrushStroke['mode'], tick: number, length = 6) =>
      look.strokes.push({
        id: `fp-${n++}`,
        layerId,
        mode,
        radiusUV: mode === 'deposit' && layerId.includes('faceSkin') ? 0.03 : 0.012,
        load: 0.65,
        seed: 41 + n,
        applicator: 'soft-brush',
        material: { model: 'surface-film-v1' },
        ...(mode === 'deposit' ? { transfer: { model: 'finite-brush-v1' as const, flow: 1 } } : {}),
        ...(mode === 'smudge' ? { pickup: { model: 'brush-pickup-v1' as const } } : {}),
        samples: Array.from({ length }, (_, i) => ({
          uv: { u: at.u + (i - length / 2) * 0.004, v: at.v },
          pressure: 0.75,
          angleRad: 0,
          tMs: i * 30,
          simulationTick: tick + i,
        })),
      });
    const lid = centroid([159, 158, 52, 65]),
      cheek = centroid([117, 101, 205, 187, 147, 123]),
      lip = centroid([0, 37, 267, 13]),
      lower = centroid([17, 14, 84, 314]);
    add('fond-teint-caramel-faceSkin', landmarkUV(face, 151), 'deposit', 0);
    add('fond-teint-caramel-rightCheek', cheek, 'deposit', 10);
    add('fard-prune-rightEyelid', lid, 'deposit', 20);
    add('lipstick-carmin-upperLip', lip, 'deposit', 30);
    add('gloss-clear-lowerLip', lower, 'deposit', 40);
    add('blush-rose-rightCheek', cheek, 'deposit', 50);
    add('highlighter-champagne-rightCheek', cheek, 'deposit', 60);
    add('highlighter-champagne-rightCheek', cheek, 'smudge', 70);
    add('highlighter-champagne-rightEyelid', lid, 'smudge', 80);
    add('lipstick-carmin-upperLip', lip, 'erase', 90);
    look.simulation.tick = 160;
    const gpu = new GPUPaintAtlas(renderer, size, mask, look, undefined, grids);
    await gpu.warmup();
    gpu.replay(look);
    await record(`density-flow-${flow}`, gpu, look);
    await keepShaders(`density-flow-${flow}`, gpu);
    gpu.dispose();
  }
  // 3. Prélèvement à 1024² avec trois rayons, comme le banc de qualification.
  progress('Prélèvement 1024²…');
  {
    const size = 1024,
      mask = buildMask(face, size),
      look = pickupFixture(),
      gpu = new GPUPaintAtlas(renderer, size, mask, look);
    await gpu.warmup();
    gpu.replay(look);
    for (const radiusUV of [0.02, 0.045, 0.09])
      for (let i = 0; i < 9; i++) {
        const stroke = pickupStroke(look.products[0]!, 'bench-' + radiusUV + '-' + i, i % 2 === 1);
        stroke.radiusUV = radiusUV;
        gpu.apply(stroke, look.products[0]!);
        look.strokes.push(stroke);
      }
    await record('pickup-1024', gpu, look);
    gpu.dispose();
  }
  const shaderHashes: Record<string, string> = {};
  for (const [name, code] of Object.entries(shaders)) shaderHashes[name] = await hex(code);
  if (errors.length) throw new Error(errors.join('\n'));
  return { passed: true, three: THREE.REVISION, checkedAt: new Date().toISOString(), cases, shaderHashes, shaders };
}

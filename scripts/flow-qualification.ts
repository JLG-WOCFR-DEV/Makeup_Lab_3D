import * as THREE from 'three/webgpu';
import { createFlowLook, setLookFlow, type BrushStroke } from '../packages/domain/src';
import { parseLook } from '../packages/domain/src/parse-look';
import { PaintAtlas } from '../packages/paint-engine/src/atlas';
import { GPUPaintAtlas } from '../apps/web-studio/src/gpu-paint';
import { buildMask, parseCanonicalOBJ } from '../packages/face-canonical/src/model';
import { sumMaterial, type MaterialTotals } from '../packages/paint-engine/src/film';
import { qualifyFilm } from './film-qualification';
import { buildPaintLayout } from '../packages/paint-engine/src/layout';
import type { PaintCheckpoint } from '../packages/paint-engine/src/checkpoint';
const total = (t: MaterialTotals) => t.pigment + t.binder + t.vehicle + t.released;

export async function qualifyFlow(progress: (message: string) => void = () => {}) {
  progress('Compatibilité des trois anciens modèles…');
  const compatibility = await qualifyFilm(),
    renderer = new THREE.WebGPURenderer();
  let gpu: GPUPaintAtlas | null = null;
  progress('Compilation du transport surfacique…');
  const errors: string[] = [];
  try {
    await renderer.init();
    if (!('device' in renderer.backend)) throw new Error('WebGPU requis.');
    const device = renderer.backend.device as GPUDevice;
    device.addEventListener('uncapturederror', event => errors.push(event.error.message));
    const size = 128,
      face = parseCanonicalOBJ(await (await fetch('/assets/canonical/canonical_face_model.obj')).text()),
      mask = buildMask(face, size);
    let look = createFlowLook();
    for (const [id, u, v] of [
      ['blush-rose-leftCheek', 0.73, 0.48],
      ['lipstick-carmin-upperLip', 0.5, 0.335],
      ['gloss-clear-lowerLip', 0.5, 0.28],
    ] as const) {
      look.strokes.push({
        id,
        layerId: id,
        mode: 'deposit',
        radiusUV: 0.025,
        load: 0.65,
        seed: 41,
        applicator: 'precision-tip',
        transfer: { model: 'finite-brush-v1', flow: 1 },
        material: { model: 'surface-film-v1' },
        samples: [{ uv: { u, v }, pressure: 0.7, angleRad: 0, tMs: 0, simulationTick: 0 }],
      });
    }
    const cpu = new PaintAtlas(size, mask);
    cpu.replay(look);
    gpu = new GPUPaintAtlas(renderer, size, mask, look);
    await gpu.warmup();
    gpu.replay(look);
    // Read-only compiled evidence: verify eager thickness outside optional face branches.
    const shader = (
      renderer as unknown as { _nodes: { getForCompute(node: THREE.ComputeNode): { computeShader: string } } }
    )._nodes.getForCompute((gpu as unknown as { flowKernel: THREE.ComputeNode }).flowKernel).computeShader;
    const debug = document.createElement('pre');
    debug.id = 'shader';
    debug.hidden = true;
    debug.textContent = shader;
    document.body.append(debug);
    const checks: {
      name: string;
      maxError: number;
      colorError: number;
      surfaceError: number;
      cpu: MaterialTotals;
      gpu: MaterialTotals;
    }[] = [];
    const compare = async (name: string) => {
      progress(name);
      const expected = cpu.checkpoint(look),
        actual = await gpu!.readbackMaterial();
      let maxError = 0;
      for (let i = 0; i < actual.length; i++) {
        if (!Number.isFinite(actual[i]) || actual[i]! < -1e-8) throw new Error(name + ': champ invalide.');
        maxError = Math.max(maxError, Math.abs(actual[i]! - expected.material[i]!));
      }
      if (maxError > 1e-5) {
        let index = 0;
        for (let i = 0; i < actual.length; i++)
          if (Math.abs(actual[i]! - expected.material[i]!) === maxError) {
            index = i;
            break;
          }
        throw new Error(
          name +
            ': écart CPU/GPU ' +
            maxError +
            ', index ' +
            index +
            ', CPU ' +
            expected.material[index] +
            ', GPU ' +
            actual[index] +
            ', bilans ' +
            JSON.stringify({ cpu: cpu.materialTotals(), gpu: sumMaterial(actual, size) }),
        );
      }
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
      if (colorError > 2 || surfaceError > 2) throw new Error(name + ': composition divergente.');
      const row = {
        name,
        maxError,
        colorError,
        surfaceError,
        cpu: cpu.materialTotals(),
        gpu: sumMaterial(actual, size),
      };
      checks.push(row);
      return row;
    };
    const fresh = await compare('Dépôts au temps zéro');
    for (const tick of [1, 2, 30]) {
      cpu.advanceToTick(tick);
      gpu.advanceToTick(tick);
      look.simulation.tick = tick;
      await compare('Premiers pas : ' + tick);
    }
    cpu.advanceToTick(900);
    gpu.advanceToTick(900);
    look.simulation.tick = 900;
    const flowed = await compare('Trente secondes d’étalement et séchage');
    if (
      Math.abs(total(fresh.gpu) - total(flowed.gpu)) > 1e-8 ||
      Math.abs(fresh.gpu.binder - flowed.gpu.binder) > 1e-8 ||
      Math.abs(fresh.gpu.pigment - flowed.gpu.pigment) > 1e-8
    )
      throw new Error('Bilan de matière perdu.');
    look = setLookFlow(look, false);
    cpu.configureSimulation(look);
    gpu.configureSimulation(look);
    cpu.advanceToTick(1800);
    gpu.advanceToTick(1800);
    look.simulation.tick = 1800;
    await compare('Étalement arrêté, séchage conservé');
    look = setLookFlow(look, true);
    cpu.configureSimulation(look);
    gpu.configureSimulation(look);
    cpu.advanceToTick(2700);
    gpu.advanceToTick(2700);
    look.simulation.tick = 2700;
    await compare('Reprise de l’étalement');
    const edit: BrushStroke = {
      ...look.strokes[1]!,
      id: 'erase',
      mode: 'erase',
      transfer: undefined,
      samples: [{ ...look.strokes[1]!.samples[0]!, simulationTick: 2700 }],
    };
    const layer = look.layers.find(l => l.id === edit.layerId)!,
      product = look.products.find(p => p.id === layer.productId)!;
    cpu.applyStroke(edit, product, layer);
    gpu.apply(edit, product);
    look.strokes.push(edit);
    await compare('Gomme sur le film étalé');
    cpu.replay(parseLook(JSON.stringify(look)));
    gpu.replay(parseLook(JSON.stringify(look)));
    await compare('Rejeu des gestes et des changements de dynamique');
    const saved = await gpu.checkpoint(look);
    gpu.dispose();
    gpu = new GPUPaintAtlas(renderer, size, mask, look, saved);
    await gpu.warmup();
    const restored = await gpu.readbackMaterial();
    if (restored.some((v, i) => v !== saved.material[i])) throw new Error('Checkpoint non exact.');
    cpu.restoreCheckpoint(look, saved);
    await compare('Checkpoint repris sans perte');
    const start = sumMaterial(restored, size);
    for (let tick = 2701; tick <= 20700; tick++) {
      gpu.advanceToTick(tick);
      if (tick % 600 === 0) await new Promise<void>(resolve => setTimeout(resolve, 0));
    }
    await device.queue.onSubmittedWorkDone();
    cpu.advanceToTick(20700);
    look.simulation.tick = 20700;
    const long = await compare('Dix minutes simulées à pas fixes');
    if (
      Math.abs(total(long.gpu) - total(start)) > 1e-8 ||
      Math.abs(long.gpu.binder - start.binder) > 1e-8 ||
      Math.abs(long.gpu.pigment - start.pigment) > 1e-8
    )
      throw new Error('Bilan long perdu.');
    progress('Borne de stabilité et quatre coins sans voisin…');
    gpu.dispose();
    gpu = null;
    const edgeLook = createFlowLook(),
      edgeSize = 1024,
      edgeMask = new Uint8Array(edgeSize ** 2);
    edgeLook.layers = edgeLook.layers.filter(layer => layer.id === 'gloss-clear-lowerLip');
    edgeLook.products = edgeLook.products.filter(product => product.id === 'gloss-clear');
    edgeLook.brushReserves = { 'gloss-clear': 0.65 };
    edgeLook.products[0]!.parameters.spread = 1;
    edgeLook.products[0]!.parameters.viscosity = 0;
    for (let y = 511; y < 514; y++) for (let x = 511; x < 514; x++) edgeMask[y * edgeSize + x] = 4;
    const layout = buildPaintLayout(edgeSize, edgeMask, edgeLook.layers),
      fields = new Float32Array(layout.count * 4);
    fields[4 * 4 + 1] = 0.415;
    fields[4 * 4 + 2] = fields[4 * 4 + 3] = 0.585;
    const checkpoint: PaintCheckpoint = {
      format: 'paint-f32-v1',
      layout,
      tick: 0,
      strokeCount: 0,
      scalar: new Float32Array(layout.count),
      material: fields,
    };
    const edgeCPU = new PaintAtlas(edgeSize, edgeMask);
    edgeCPU.restoreCheckpoint(edgeLook, checkpoint);
    gpu = new GPUPaintAtlas(renderer, edgeSize, edgeMask, edgeLook, checkpoint);
    await gpu.warmup();
    let boundaryMaxError = 0;
    for (const tick of [1, 2, 30, 900]) {
      edgeCPU.advanceToTick(tick);
      gpu.advanceToTick(tick);
      edgeLook.simulation.tick = tick;
      const actual = await gpu.readbackMaterial(),
        expected = edgeCPU.checkpoint(edgeLook).material;
      for (let i = 0; i < actual.length; i++) {
        if (!Number.isFinite(actual[i]) || actual[i]! < 0) throw new Error('Borne de stabilité : champ non positif.');
        boundaryMaxError = Math.max(boundaryMaxError, Math.abs(actual[i]! - expected[i]!));
      }
      if (
        boundaryMaxError > 1e-5 ||
        Math.abs(total(sumMaterial(actual, edgeSize)) - total(sumMaterial(fields, edgeSize))) > 1e-10
      )
        throw new Error('Borne de stabilité divergente.');
    }
    if (errors.length) throw new Error(errors.join('\n'));
    return {
      passed: true,
      checkedAt: new Date().toISOString(),
      model: 'surface-flow-v1',
      clockHz: 30,
      atlas: size,
      compatibility,
      checks,
      boundaryMaxError,
      boundary: 'Patch 3 × 3 à 1024², coefficient borné à 0,24 par face, 900 pas, quatre coins et bords sans voisin.',
      errors,
      method:
        'Vrais buffers GPU, référence CPU, flux aux quatre faces, mêmes pas fixes ; quantité normalisée dans l’aire UV.',
      limitations:
        'Coefficients de prototype non calibrés, pas d’écoulement géodésique ou de référence de produit réel. Le test long est numérique, pas une démo interactive de dix minutes.',
    };
  } finally {
    gpu?.dispose();
    renderer.dispose();
  }
}

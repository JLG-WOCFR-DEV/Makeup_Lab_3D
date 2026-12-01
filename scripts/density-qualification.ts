import * as THREE from 'three/webgpu';
import { GPUPaintAtlas } from '../apps/web-studio/src/gpu-paint';
import { CATALOG, createStudyLook, kitFrom, type BrushStroke, type DensityLook } from '../packages/domain/src';
import { buildMask, landmarkUV, parseCanonicalOBJ, regionGrid } from '../packages/face-canonical/src/model';
import { PaintAtlas } from '../packages/paint-engine/src/atlas';
import { replayFilmTimeline } from '../packages/paint-engine/src/film';
import type { PigmentModel } from '../packages/paint-engine/src/optics';

/** atlas-density-v1 on GPU and CPU: same v0.7 study at 128², dense eyelids and lips, coarse face skin. */
export async function qualifyDensity(host: HTMLElement) {
  const renderer = new THREE.WebGPURenderer({ antialias: false });
  await renderer.init();
  host.append(renderer.domElement);
  const face = parseCanonicalOBJ(await (await fetch('/assets/canonical/canonical_face_model.obj')).text()),
    size = 128;
  const mask = buildMask(face, size, 'p1-regions-v2'),
    grids = (region: Parameters<typeof regionGrid>[2], resolution: number) =>
      regionGrid(face, 'p1-regions-v2', region, resolution);
  const centroid = (ids: number[]) =>
    ids
      .map(id => landmarkUV(face, id))
      .reduce((a, p) => ({ u: a.u + p.u / ids.length, v: a.v + p.v / ids.length }), { u: 0, v: 0 });
  const look = createStudyLook(
    kitFrom(CATALOG, [
      'fond-teint-caramel',
      'fard-prune',
      'lipstick-carmin',
      'gloss-clear',
      'highlighter-champagne',
      'blush-rose',
    ]),
  ) as DensityLook;
  let n = 0;
  const add = (layerId: string, at: { u: number; v: number }, mode: BrushStroke['mode'], tick: number, length = 6) =>
    look.strokes.push({
      id: `dq-${n++}`,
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
  const cpu = new PaintAtlas(size, mask, grids),
    gpu = new GPUPaintAtlas(renderer, size, mask, look, undefined, grids);
  try {
    await gpu.warmup();
    cpu.configureSimulation(look);
    replayFilmTimeline(look, cpu);
    gpu.replay(look);
    const expected = cpu.checkpoint(look),
      actual = await gpu.checkpoint(look);
    if (JSON.stringify(actual.layout) !== JSON.stringify(expected.layout))
      throw new Error('Dispositions GPU et CPU différentes.');
    let fieldError = 0,
      peak = 0;
    for (const [a, b] of [
      [actual.material, expected.material],
      [actual.scalar, expected.scalar],
    ] as const)
      for (let i = 0; i < a.length; i++) {
        fieldError = Math.max(fieldError, Math.abs(a[i]! - b[i]!));
        peak = Math.max(peak, Math.abs(b[i]!));
      }
    let toolError = 0;
    for (let i = 0; i < (expected.brush?.values.length ?? 0); i++)
      toolError = Math.max(toolError, Math.abs(actual.brush!.values[i]! - expected.brush!.values[i]!));
    if (fieldError > 1e-5 || toolError > 1e-6)
      throw new Error(`Champs GPU différents du CPU : ${fieldError} (outil ${toolError}).`);
    const results: Record<string, number> = {};
    for (const model of ['alpha', 'pigment-km-v1'] as PigmentModel[]) {
      gpu.sync(look, false, model);
      const preview = await gpu.preview(),
        composed = cpu.compose(look, undefined, undefined, false, model).color;
      let error = 0;
      for (let i = 0; i < preview.length; i++)
        if (i % 4 !== 3) error = Math.max(error, Math.abs(preview[i]! - composed[i]!));
      if (error > 2) throw new Error(`${model} : composition GPU différente du CPU (${error}/255).`);
      results[model] = error;
    }
    const skin = await gpu.preview('skin'),
      overlay = cpu.compose(look, undefined, undefined, true, 'pigment-km-v1');
    let skinError = 0;
    for (let i = 0; i < size * size; i++)
      if (mask[i])
        skinError = Math.max(
          skinError,
          Math.abs(skin[i * 4]! - overlay.surface[i * 4 + 3]!),
          Math.abs(skin[i * 4 + 1]! - overlay.transmit[i * 4 + 3]!),
          Math.abs(skin[i * 4 + 2]! - overlay.color[i * 4 + 3]!),
        );
    if (skinError > 2) throw new Error(`Influence sur la peau différente du CPU (${skinError}/255).`);
    // makeup-sparkle-v1 : poids des paillettes (G) et de la micro-nacre (B) du tableau `finish`, mêmes valeurs sur GPU.
    const sparklePixels = await gpu.preview('sparkle'),
      finish = cpu.compose(look, undefined, undefined, true, 'pigment-km-v1').finish;
    let sparkleError = 0,
      sparklePeak = 0;
    for (let i = 0; i < size * size; i++)
      for (let c = 0; c < 2; c++) {
        sparkleError = Math.max(sparkleError, Math.abs(sparklePixels[i * 4 + c]! - finish[i * 4 + 1 + c]!));
        sparklePeak = Math.max(sparklePeak, finish[i * 4 + 1 + c]!);
      }
    if (sparkleError > 2) throw new Error(`Poids des particules différents du CPU (${sparkleError}/255).`);
    const sparkle = { maxError: sparkleError, peak: sparklePeak };
    const resolutions = Object.fromEntries(actual.layout.tiles.map(tile => [tile.id, tile.resolution ?? size]));
    return {
      passed: true,
      atlas: `${size}²`,
      cells: actual.layout.count,
      layers: look.layers.length,
      strokes: look.strokes.length,
      resolutions,
      fieldError,
      fieldPeak: peak,
      toolError,
      compositionError: results,
      skinError,
      sparkle,
      cpuTotals: cpu.materialTotals(),
      input: 'Gestes synthétiques v0.7, aucune étude personnelle.',
      limitations: 'Comparaison à 128² ; champs float32 GPU contre CPU, composition 8 bits.',
    };
  } finally {
    gpu.dispose();
    renderer.dispose();
  }
}

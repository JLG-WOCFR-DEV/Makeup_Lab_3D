import * as THREE from 'three/webgpu';
import { GPUPaintAtlas } from '../apps/web-studio/src/gpu-paint';
import { CATALOG, createPickupLook, kitFrom, type BrushStroke } from '../packages/domain/src';
import { buildMask, parseCanonicalOBJ } from '../packages/face-canonical/src/model';
import { PaintAtlas } from '../packages/paint-engine/src/atlas';
import { replayFilmTimeline } from '../packages/paint-engine/src/film';
import type { PigmentModel } from '../packages/paint-engine/src/optics';

/** Same fields on CPU and GPU, overlapping products; compares the two compositions at 128². */
export async function qualifyPigments(host: HTMLElement) {
  const renderer = new THREE.WebGPURenderer({ antialias: false });
  await renderer.init();
  host.append(renderer.domElement);
  const face = parseCanonicalOBJ(await (await fetch('/assets/canonical/canonical_face_model.obj')).text()),
    size = 128,
    mask = buildMask(face, size);
  const look = createPickupLook(
    kitFrom(CATALOG, [
      'blush-peche',
      'blush-prune',
      'poudre-bronzante',
      'lipstick-carmin',
      'rouge-nude',
      'gloss-clear',
    ]),
  );
  const strokes: [string, number, number][] = [
    ['blush-peche-leftCheek', 0.7, 0.48],
    ['blush-prune-leftCheek', 0.72, 0.48],
    ['poudre-bronzante-rightCheek', 0.27, 0.48],
    ['blush-peche-rightCheek', 0.28, 0.47],
    ['lipstick-carmin-upperLip', 0.46, 0.335],
    ['rouge-nude-upperLip', 0.48, 0.335],
    ['gloss-clear-upperLip', 0.47, 0.335],
    ['rouge-nude-lowerLip', 0.5, 0.28],
  ];
  strokes.forEach(([layerId, u, v], n) =>
    look.strokes.push({
      id: `km-${n}`,
      layerId,
      mode: 'deposit',
      radiusUV: 0.03,
      load: 0.65,
      seed: 41 + n,
      applicator: 'soft-brush',
      material: { model: 'surface-film-v1' },
      transfer: { model: 'finite-brush-v1', flow: 1 },
      samples: [0, 1, 2, 3].map(i => ({
        uv: { u: u + i * 0.006, v },
        pressure: 0.8,
        angleRad: 0,
        tMs: i * 30,
        simulationTick: 0,
      })),
    } satisfies BrushStroke),
  );
  const cpu = new PaintAtlas(size, mask),
    gpu = new GPUPaintAtlas(renderer, size, mask, look);
  try {
    await gpu.warmup();
    cpu.configureSimulation(look);
    replayFilmTimeline(look, cpu);
    gpu.replay(look);
    const results: Record<string, { maxColorError: number; differingBytes: number }> = {};
    const images: Record<string, string> = {};
    for (const model of ['alpha', 'pigment-km-v1'] as PigmentModel[]) {
      gpu.sync(look, false, model);
      const preview = await gpu.preview(),
        expected = cpu.compose(look, undefined, undefined, false, model).color;
      let maxColorError = 0,
        differingBytes = 0;
      for (let i = 0; i < preview.length; i++)
        if (i % 4 !== 3) {
          const error = Math.abs(preview[i]! - expected[i]!);
          maxColorError = Math.max(maxColorError, error);
          if (error > 1) differingBytes++;
        }
      if (maxColorError > 2) throw new Error(`${model} : composition GPU différente du CPU (${maxColorError}/255).`);
      results[model] = { maxColorError, differingBytes };
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = size;
      const pixels = new ImageData(size, size);
      for (let i = 0; i < size * size; i++)
        for (let c = 0; c < 4; c++) {
          const linear = expected[i * 4 + c]! / 255;
          pixels.data[i * 4 + c] =
            c === 3
              ? 255
              : Math.round(255 * (linear <= 0.0031308 ? linear * 12.92 : 1.055 * linear ** (1 / 2.4) - 0.055));
        }
      canvas.getContext('2d')!.putImageData(pixels, 0, 0);
      images[model] = canvas.toDataURL('image/png');
    }
    // skin-shading-v1 reads pore fill, powder and pigment coverage: same values as the CPU overlay alpha channels.
    gpu.sync(look, false, 'pigment-km-v1');
    const skin = await gpu.preview('skin'),
      overlay = cpu.compose(look, undefined, undefined, true, 'pigment-km-v1');
    let skinError = 0;
    for (let i = 0; i < size * size; i++) {
      if (!mask[i]) continue;
      skinError = Math.max(
        skinError,
        Math.abs(skin[i * 4]! - overlay.surface[i * 4 + 3]!),
        Math.abs(skin[i * 4 + 1]! - overlay.transmit[i * 4 + 3]!),
        Math.abs(skin[i * 4 + 2]! - overlay.color[i * 4 + 3]!),
      );
    }
    if (skinError > 2) throw new Error(`Influence du maquillage sur la peau différente du CPU (${skinError}/255).`);
    results.skin = { maxColorError: skinError, differingBytes: 0 };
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
    return {
      passed: true,
      atlas: `${size}²`,
      layers: look.layers.length,
      strokes: look.strokes.length,
      results,
      sparkle,
      images,
      input: 'Gestes synthétiques superposés, aucune étude personnelle.',
      limitations: 'Comparaison 8 bits de la composition, pas de mesure colorimétrique réelle.',
    };
  } finally {
    gpu.dispose();
    renderer.dispose();
  }
}

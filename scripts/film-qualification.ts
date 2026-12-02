import * as THREE from 'three/webgpu';
import { GPUPaintAtlas } from '../apps/web-studio/src/gpu-paint';
import { createFilmLook, type BrushStroke } from '../packages/domain/src';
import { parseLook } from '../packages/domain/src/parse-look';
import { buildMask, parseCanonicalOBJ } from '../packages/face-canonical/src/model';
import { PaintAtlas } from '../packages/paint-engine/src/atlas';
import { sumMaterial, type MaterialTotals } from '../packages/paint-engine/src/film';
import { qualifyFiniteBrush } from './brush-qualification';

export async function qualifyFilm() {
  const compatibility = await qualifyFiniteBrush();
  const renderer = new THREE.WebGPURenderer();
  let gpu: GPUPaintAtlas | null = null;
  const errors: string[] = [];
  try {
    await renderer.init();
    if (!('device' in renderer.backend)) throw new Error('WebGPU requis.');
    const device = renderer.backend.device as GPUDevice;
    device.addEventListener('uncapturederror', event => errors.push(event.error.message));
    const size = 128,
      face = parseCanonicalOBJ(await (await fetch('/assets/canonical/canonical_face_model.obj')).text()),
      mask = buildMask(face, size);
    const look = createFilmLook(),
      cpu = new PaintAtlas(size, mask);
    const point = (u: number, v: number, tMs: number, tick: number) => ({
      uv: { u, v },
      pressure: 0.7,
      angleRad: 0,
      tMs,
      simulationTick: tick,
    });
    const stroke = (id: string, layerId: string, u: number, v: number, tick: number): BrushStroke => ({
      id,
      layerId,
      mode: 'deposit',
      radiusUV: 0.025,
      load: 0.65,
      seed: 41,
      applicator: 'precision-tip',
      transfer: { model: 'finite-brush-v1', flow: 1 },
      material: { model: 'surface-film-v1' },
      samples: [point(u - 0.02, v, 0, tick), point(u + 0.02, v, 200, tick + 6)],
    });
    look.strokes.push(
      stroke('powder', 'blush-rose-leftCheek', 0.73, 0.47, 0),
      stroke('cream', 'lipstick-carmin-upperLip', 0.5, 0.335, 6),
      stroke('gloss', 'gloss-clear-lowerLip', 0.5, 0.28, 12),
    );
    look.simulation.tick = 18;
    gpu = new GPUPaintAtlas(renderer, size, mask, look);
    await gpu.warmup();
    const checks: {
      name: string;
      maxError: number;
      colorError: number;
      surfaceError: number;
      cpu: MaterialTotals;
      gpu: MaterialTotals;
    }[] = [];
    const compare = async (name: string) => {
      const data = await gpu!.readbackMaterial();
      let maxError = 0;
      for (const tile of gpu!.layout.tiles) {
        const expected = cpu.materialFields.get(tile.id);
        for (let y = 0; y < tile.height; y++)
          for (let x = 0; x < tile.width; x++)
            for (let c = 0; c < 4; c++) {
              const actual = data[(tile.offset + y * tile.width + x) * 4 + c]!,
                reference = expected?.[((tile.y + y) * size + tile.x + x) * 4 + c] ?? 0;
              if (!Number.isFinite(actual) || actual < -1e-8) throw new Error('Champ GPU invalide.');
              maxError = Math.max(maxError, Math.abs(actual - reference));
            }
      }
      if (maxError > 1e-5) throw new Error(name + ': écart champ ' + maxError);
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
      if (colorError > 2 || surfaceError > 2)
        throw new Error(name + ': optique CPU/GPU ' + colorError + '/' + surfaceError);
      const row = { name, maxError, colorError, surfaceError, cpu: cpu.materialTotals(), gpu: sumMaterial(data, size) };
      checks.push(row);
      return row;
    };
    cpu.replay(look);
    gpu.replay(look);
    const fresh = await compare('Dépôts et chronologie');
    cpu.advanceToTick(918);
    gpu.advanceToTick(918);
    const dry = await compare('Séchage 30 s');
    if (
      dry.gpu.pigment !== fresh.gpu.pigment ||
      dry.gpu.binder !== fresh.gpu.binder ||
      dry.gpu.vehicle >= fresh.gpu.vehicle
    )
      throw new Error('Séchage non conservatif.');
    const total = (v: typeof dry.gpu) => Object.values(v).reduce((a, b) => a + b, 0);
    if (Math.abs(total(dry.gpu) - total(fresh.gpu)) > 1e-8) throw new Error('Bilan GPU perdu.');
    look.simulation.tick = 918;
    cpu.replay(parseLook(JSON.stringify(look)));
    gpu.replay(parseLook(JSON.stringify(look)));
    await compare('Import et rejeu à temps enregistré');
    const layer = look.layers.find(l => l.id === 'lipstick-carmin-upperLip')!,
      product = look.products.find(p => p.id === layer.productId)!;
    const edit = {
      ...look.strokes[1]!,
      id: 'edit',
      transfer: undefined,
      mode: 'smudge' as const,
      samples: [point(0.5, 0.335, 0, 918)],
    };
    cpu.applyStroke(edit, product, layer);
    gpu.apply(edit, product);
    const smudged = await compare('Estompe humide résiduelle');
    if (Math.abs(total(smudged.gpu) - total(dry.gpu)) > 1e-8) throw new Error('Estompe non conservative.');
    const erased = { ...edit, mode: 'erase' as const };
    cpu.applyStroke(erased, product, layer);
    gpu.apply(erased, product);
    const removed = await compare('Gomme et matière libérée');
    if (removed.gpu.released <= smudged.gpu.released || Math.abs(total(removed.gpu) - total(dry.gpu)) > 1e-8)
      throw new Error('Bilan de gomme perdu.');
    cpu.replay(look);
    gpu.replay(look);
    const longStart = sumMaterial(await gpu.readbackMaterial(), size);
    for (let tick = 919; tick <= 18918; tick++) {
      gpu.advanceToTick(tick);
      if (tick % 600 === 0) await new Promise<void>(resolve => setTimeout(resolve, 0));
    }
    await device.queue.onSubmittedWorkDone();
    cpu.advanceToTick(18918);
    const longRun = await compare('Dix minutes GPU par ticks, CPU analytique');
    if (
      longRun.gpu.pigment !== longStart.pigment ||
      longRun.gpu.binder !== longStart.binder ||
      Math.abs(total(longRun.gpu) - total(longStart)) > 1e-8
    )
      throw new Error('Bilan long GPU perdu.');
    look.simulation.tick = 18918;
    cpu.replay(parseLook(JSON.stringify(look)));
    gpu.replay(parseLook(JSON.stringify(look)));
    await compare('Réouverture après dix minutes');
    if (errors.length) throw new Error(errors.join('\n'));
    return {
      passed: true,
      checkedAt: new Date().toISOString(),
      browser: navigator.userAgent,
      atlas: size,
      compatibility,
      checks,
      errors,
      model: 'surface-film-v1',
      clockHz: 30,
      method:
        'Buffers GPU réels, référence CPU, états pigment/liant/véhicule/libéré. Intégration analytique du séchage sur une horloge quantifiée.',
    };
  } finally {
    gpu?.dispose();
    renderer.dispose();
  }
}

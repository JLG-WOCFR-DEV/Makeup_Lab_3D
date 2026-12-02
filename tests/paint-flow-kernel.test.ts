import { expect, it, vi } from 'vitest';
import { PRODUCTS } from '../packages/domain/src';
import { advanceFlowKernel } from '../packages/paint-engine/src/flow-kernel';
import { flowCoefficients, flowGrid } from '../packages/paint-engine/src/flow';
import { sameBits } from './same-bits';

function fixture(resolution: number, x0: number, y0: number, width: number, height: number) {
  const product = PRODUCTS.find(p => p.family === 'gloss')!;
  const mask = Uint8Array.from({ length: width * height }, (_, i) => (i % 7 === 0 ? 2 : 1));
  const grid = { resolution, x0, y0, width, height, mask };
  const tile = { id: 'dense', x: x0 + 1, y: y0, width: width - 2, height: height - 1, offset: 0, regionCode: 1 };
  const film = Float32Array.from({ length: mask.length * 4 }, (_, i) => {
    const cell = i >> 2;
    return cell % 11 < 3 ? ((i + 1) % 31) / 37 : 0;
  });
  return { product, film, grid, tile };
}

it.each([
  { resolution: 1024, x: 275, y: 80, width: 49, height: 39, steps: 30 },
  { resolution: 128, x: 0, y: 0, width: 128, height: 128, steps: 1 },
  { resolution: 512, x: 12, y: 280, width: 51, height: 53, steps: 7 },
])(
  'étalement WASM et référence Float32 identiques à $resolution² pendant $steps pas',
  ({ resolution, x, y, width, height, steps }) => {
    const { product, film, grid, tile } = fixture(resolution, x, y, width, height);
    const expected = film.slice();
    const scratch = new Float32Array(expected.length);
    for (let i = 0; i < steps; i++) flowGrid(expected, scratch, tile, grid, product);
    const { k, decay, initialVehicle } = flowCoefficients(product, resolution);
    expect(advanceFlowKernel(film, tile, grid, steps, k, decay, initialVehicle)).toBe(true);
    expect(sameBits(film, expected)).toBe(true);
  },
);

it('garde le repli exact si la plate-forme refuse WebAssembly', async () => {
  vi.resetModules();
  vi.stubGlobal('WebAssembly', undefined);
  try {
    const { PaintAtlas } = await import('../packages/paint-engine/src/atlas');
    const { createFlowLook } = await import('../packages/domain/src');
    const size = 32;
    const mask = new Uint8Array(size ** 2).fill(3);
    const look = createFlowLook();
    const product = look.products.find(p => p.family === 'gloss')!;
    const layer = look.layers.find(l => l.productId === product.id && l.region === 'upperLip')!;
    look.layers = [layer];
    const stamp = {
      id: 'gloss-fallback',
      layerId: layer.id,
      mode: 'deposit',
      applicator: 'precision-tip',
      radiusUV: 0.1,
      seed: 1,
      load: 0.8,
      transfer: { model: 'finite-brush-v1', flow: 1 },
      material: { model: 'surface-film-v1' },
      samples: [{ uv: { u: 0.5, v: 0.5 }, tMs: 0, pressure: 1, angleRad: 0, simulationTick: 0 }],
    } as const;
    look.strokes.push({ ...stamp, samples: [...stamp.samples] });
    const auto = new PaintAtlas(size, mask);
    const reference = new PaintAtlas(size, mask);
    auto.replay(look);
    reference.replay(look);
    const initial = auto.materialFields.get(layer.id)!.slice();
    auto.advanceToTick(2);
    reference.advanceToTick(2, 'reference');
    const actual = auto.materialFields.get(layer.id)!;
    expect(sameBits(actual, reference.materialFields.get(layer.id)!)).toBe(true);
    expect(sameBits(actual, initial)).toBe(false);
  } finally {
    vi.unstubAllGlobals();
  }
});

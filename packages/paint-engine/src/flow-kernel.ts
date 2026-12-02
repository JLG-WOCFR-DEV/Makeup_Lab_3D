import type { LayerGrid } from './grid';
import type { LayerTile } from './layout';
import { PAINT_FLOW_WASM } from './flow-kernel.generated';

interface FlowKernel {
  memory: WebAssembly.Memory;
  __heap_base: WebAssembly.Global;
  advance(
    pointer: number,
    width: number,
    height: number,
    left: number,
    top: number,
    right: number,
    bottom: number,
    region: number,
    steps: number,
    k: number,
    decay: number,
    initialVehicle: number,
  ): void;
}

let kernel: FlowKernel | null | undefined;
function flowKernel() {
  if (kernel !== undefined) return kernel;
  try {
    const bytes = Uint8Array.from(atob(PAINT_FLOW_WASM), char => char.charCodeAt(0));
    kernel = new WebAssembly.Instance(new WebAssembly.Module(bytes)).exports as unknown as FlowKernel;
  } catch {
    kernel = null;
  }
  return kernel;
}
const page = 65536;
const maxCells = 1024 * 1024;

export function flowKernelWorkspaceBytes() {
  return kernel?.memory.buffer.byteLength ?? 0;
}

/** Copie compacte d'une tuile et de ses voisins. Les champs JS ne sont écrits qu'après la réussite du calcul. */
export function advanceFlowKernel(
  data: Float32Array,
  tile: LayerTile,
  grid: LayerGrid,
  steps: number,
  k: number,
  decay: number,
  initialVehicle: number,
): boolean {
  if (grid.mask.length !== grid.width * grid.height || data.length !== grid.mask.length * 4) return false;
  const x = tile.x - grid.x0;
  const y = tile.y - grid.y0;
  const right = x + tile.width;
  const bottom = y + tile.height;
  if (x < 0 || y < 0 || right > grid.width || bottom > grid.height || tile.width < 1 || tile.height < 1) return false;
  const leftHalo = Math.max(0, x - 1);
  const topHalo = Math.max(0, y - 1);
  const width = Math.min(grid.width, right + 1) - leftHalo;
  const height = Math.min(grid.height, bottom + 1) - topHalo;
  const cells = width * height;
  if (cells > maxCells) return false;
  const wasm = flowKernel();
  if (!wasm) return false;
  const length = cells * 4;
  try {
    const pointer = Number(wasm.__heap_base.value);
    const neededPages = Math.ceil((pointer + length * 8 + cells - wasm.memory.buffer.byteLength) / page);
    if (neededPages > 0) wasm.memory.grow(neededPages);
    const film = new Float32Array(wasm.memory.buffer, pointer, length);
    const mask = new Uint8Array(wasm.memory.buffer, pointer + length * 8, cells);
    for (let row = 0; row < height; row++) {
      const first = (topHalo + row) * grid.width + leftHalo;
      film.set(data.subarray(first * 4, (first + width) * 4), row * width * 4);
      mask.set(grid.mask.subarray(first, first + width), row * width);
    }
    const left = x - leftHalo;
    const top = y - topHalo;
    wasm.advance(
      pointer,
      width,
      height,
      left,
      top,
      right - leftHalo,
      bottom - topHalo,
      tile.regionCode,
      steps,
      k,
      decay,
      initialVehicle,
    );
    for (let row = 0; row < tile.height; row++) {
      const first = ((top + row) * width + left) * 4;
      data.set(film.subarray(first, first + tile.width * 4), ((y + row) * grid.width + x) * 4);
    }
    return true;
  } catch {
    kernel = null;
    return false;
  }
}

import * as THREE from 'three/webgpu';
import {
  Fn,
  If,
  localId,
  Loop,
  min,
  storage,
  uint,
  uvec2,
  vec4,
  workgroupArray,
  workgroupBarrier,
  workgroupId,
} from 'three/tsl';
import { emptyMaterialTotals } from '../../../packages/paint-engine/src/film';
import { tileResolution, type PaintLayout } from '../../../packages/paint-engine/src/layout';

const LANES = 64;
const CELLS_PER_BLOCK = 512;
// L'API .element() existe dans Three 0.187 mais manque à la déclaration de WorkgroupInfoNode.
const sharedVectors = () =>
  workgroupArray('vec4', LANES) as ReturnType<typeof workgroupArray> & {
    element(index: THREE.Node<'uint'>): ReturnType<typeof vec4>;
  };

/** Reduce each block within a tile, retaining its UV area for the final Float64 accumulation. */
export class GPUMaterialTotals {
  private spans: THREE.StorageBufferAttribute;
  private partials: THREE.StorageBufferAttribute;
  private kernel: THREE.ComputeNode;
  private areas: number[] = [];
  constructor(
    private renderer: THREE.WebGPURenderer,
    layout: PaintLayout,
    scalar: THREE.StorageBufferAttribute,
    material: THREE.StorageBufferAttribute,
  ) {
    const spans: number[] = [];
    for (const tile of layout.tiles) {
      const count = tile.width * tile.height,
        area = tileResolution(tile, layout.size) ** 2;
      for (let start = 0; start < count; start += CELLS_PER_BLOCK) {
        spans.push(tile.offset + start, Math.min(CELLS_PER_BLOCK, count - start));
        this.areas.push(area);
      }
    }
    this.spans = new THREE.StorageBufferAttribute(Uint32Array.from(spans), 2);
    this.partials = new THREE.StorageBufferAttribute(new Float32Array(this.areas.length * 8), 4);
    const inputSpans = storage(this.spans, 'uvec2', this.areas.length).toReadOnly();
    const inputScalar = storage(scalar, 'float', layout.count).toReadOnly();
    const inputMaterial = storage(material, 'vec4', layout.count).toReadOnly();
    const output = storage(this.partials, 'vec4', this.areas.length * 2);
    const sumShared = sharedVectors();
    const auxShared = sharedVectors();
    this.kernel = Fn(() => {
      const lane = localId.x,
        block = workgroupId.x;
      const span = uvec2(inputSpans.element(block)).toVar();
      const totals = vec4(0).toVar(),
        aux = vec4(0).toVar();
      Loop({ start: lane, end: span.y, type: 'uint', update: uint(LANES) }, ({ i }) => {
        const index = span.x.add(i);
        const s = inputScalar.element(index).toVar(),
          m = inputMaterial.element(index).toVar();
        totals.addAssign(vec4(s, m.xyz));
        aux.x.addAssign(m.w.sub(m.z));
        aux.y.assign(min(aux.y, min(s, min(min(m.x, m.y), min(m.z, m.w)))));
      });
      sumShared.element(lane).assign(totals);
      auxShared.element(lane).assign(aux);
      workgroupBarrier();
      for (let stride = LANES / 2; stride >= 1; stride /= 2) {
        If(lane.lessThan(uint(stride)), () => {
          const next = lane.add(uint(stride)),
            left = auxShared.element(lane),
            right = auxShared.element(next);
          sumShared.element(lane).addAssign(sumShared.element(next));
          left.assign(vec4(left.x.add(right.x), min(left.y, right.y), 0, 0));
        });
        workgroupBarrier();
      }
      If(lane.equal(uint(0)), () => {
        const index = block.mul(uint(2));
        output.element(index).assign(sumShared.element(lane));
        output.element(index.add(uint(1))).assign(auxShared.element(lane));
      });
    })().computeKernel([LANES]);
    this.kernel.name = 'totaux-matiere-512';
  }

  get readbackBytes() {
    return this.partials.array.byteLength;
  }
  get bytes() {
    return this.spans.array.byteLength + this.readbackBytes;
  }

  async read() {
    this.renderer.compute(this.kernel, [this.areas.length]);
    const partials = new Float32Array(await this.renderer.getArrayBufferAsync(this.partials));
    let scalar = 0;
    const material = emptyMaterialTotals();
    for (let block = 0; block < this.areas.length; block++) {
      const index = block * 8,
        area = this.areas[block]!;
      if (
        !Number.isFinite(
          partials[index]! + partials[index + 1]! + partials[index + 2]! + partials[index + 3]! + partials[index + 4]!,
        ) ||
        partials[index + 5]! < -1e-8
      )
        throw new Error('Champ matière invalide dans la réduction GPU.');
      scalar += partials[index]! / area;
      material.pigment += partials[index + 1]! / area;
      material.binder += partials[index + 2]! / area;
      material.vehicle += partials[index + 3]! / area;
      material.released += partials[index + 4]! / area;
    }
    material.released = Math.max(material.released, 0);
    return { scalar, material };
  }

  dispose() {
    this.kernel.dispose();
    this.spans.dispose();
    this.partials.dispose();
  }
}

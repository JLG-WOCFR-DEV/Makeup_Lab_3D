import { footprintArea, footprintReach } from '../../../packages/domain/src/skin-width';
import { contactArea } from '../../../packages/paint-engine/src/contact';
import type { GPUContact } from './gpu-contact';
import * as THREE from 'three/webgpu';
import {
  Fn,
  If,
  Loop,
  instanceIndex,
  storage,
  uniform,
  float,
  int,
  uint,
  vec2,
  vec3,
  vec4,
  max,
  min,
  mix,
  select,
} from 'three/tsl';
import { MAX_STUDY_PRODUCTS } from '../../../packages/domain/src/layer-allocation';
import type { CosmeticProduct, BrushStroke } from '../../../packages/domain/src';
import { tileResolution, type LayerTile } from '../../../packages/paint-engine/src/layout';
import type { Stamp } from '../../../packages/paint-engine/src/stamps';
import type { ToolCheckpoint } from '../../../packages/paint-engine/src/checkpoint';
import { filmProfile } from '../../../packages/paint-engine/src/film';
import { pickupProfile } from '../../../packages/paint-engine/src/pickup';
import { isMicellarCottonStroke, micellarProfile } from '../../../packages/paint-engine/src/micellar-cotton';
import { brushCapacity } from '../../../packages/paint-engine/src/brush-transfer';
import type StorageBufferNode from 'three/src/nodes/accessors/StorageBufferNode.js';

/** Local blocks gather on GPU; one small reduction owns the finite tool budget. */
export class GPUPickup {
  readonly attribute: THREE.StorageBufferAttribute;
  readonly kernels: THREE.ComputeNode[];
  readonly reserveKernels: THREE.ComputeNode[];
  private tools;
  private crop = uniform(new THREE.Vector4());
  private tile = uniform(new THREE.Vector4());
  private brush = uniform(new THREE.Vector4());
  private profile = uniform(new THREE.Vector4());
  private capacity = uniform(0);
  private dryMobility = uniform(0.1);
  private micellar = uniform(0);
  private footprint = uniform(0);
  private region = uniform(0, 'uint');
  private toolIndex = uniform(0, 'uint');
  private powder = uniform(0);
  /** Cells per unit UV area of the active tile: resolution², the historical atlas size² by default. */
  private area = uniform(0);
  private transferKernels: THREE.ComputeNode[];
  private workspace: THREE.StorageBufferAttribute[];
  private blockOffset = uniform(0, 'uint');
  private continuous = uniform(0);
  private blockCount = uniform(0, 'uint');
  private cleanKernel;
  private resetKernel;
  private productIds: string[];
  private maxBlocks: number;
  constructor(
    private renderer: THREE.WebGPURenderer,
    private size: number,
    cells: StorageBufferNode<'float'>,
    legacy: StorageBufferNode<'float'>,
    material: StorageBufferNode<'vec4'>,
    products: CosmeticProduct[],
    checkpoint?: ToolCheckpoint,
    private contact?: GPUContact,
    maxCells = size * size,
  ) {
    this.productIds = products.map(product => product.id);
    // Les deux vec4 par produit gardent une adresse stable quand la trousse s’agrandit.
    const slots = Math.max(MAX_STUDY_PRODUCTS, products.length);
    const values = new Float32Array(slots * 8);
    if (checkpoint) values.set(checkpoint.values);
    this.attribute = new THREE.StorageBufferAttribute(values, 4);
    this.tools = storage(this.attribute, 'vec4', slots * 2);
    const maxBlocks = Math.ceil(Math.max(size * size, maxCells) / 64) + 8;
    this.maxBlocks = maxBlocks;
    const weightAttribute = new THREE.StorageBufferAttribute(new Float32Array(maxBlocks), 1);
    const requestAttribute = new THREE.StorageBufferAttribute(new Float32Array(maxBlocks * 4), 4);
    const parameterAttribute = new THREE.StorageBufferAttribute(new Float32Array(4), 4);
    this.workspace = [weightAttribute, requestAttribute, parameterAttribute];
    const weights = storage(weightAttribute, 'float', maxBlocks),
      requests = storage(requestAttribute, 'vec4', maxBlocks),
      parameters = storage(parameterAttribute, 'vec4', 1);
    this.resetKernel = Fn(() => {
      this.tools.element(instanceIndex).assign(vec4(0));
    })().compute(slots * 2);
    this.cleanKernel = Fn(() => {
      const carried = this.tools.element(this.toolIndex).toVar();
      this.tools.element(this.toolIndex.add(uint(1))).addAssign(carried);
      this.tools.element(this.toolIndex).assign(vec4(0));
    })().compute(1);
    const withCell = (
      cell: THREE.Node<'uint'>,
      work: (index: THREE.Node<'uint'>, weight: THREE.Node<'float'>) => void,
    ) => {
      const width = uint(this.crop.z),
        count = width.mul(uint(this.crop.w));
      If(cell.lessThan(count), () => {
        const x = int(cell.mod(width)).add(int(this.crop.x)),
          y = int(cell.div(width)).add(int(this.crop.y));
        // The crop lies inside the tile: index first, then the cell's own region code.
        const index = uint(this.tile.w)
          .add(uint(y.sub(int(this.tile.y))).mul(uint(this.tile.z)))
          .add(uint(x.sub(int(this.tile.x))));
        const code = uint(cells.element(index));
        const d = vec2(float(x).add(0.5), float(y).add(0.5)).sub(this.brush.xy).length().div(this.brush.z);
        const u = float(x).add(0.5).sub(this.brush.x).div(this.brush.z),
          v = this.brush.y.sub(float(y).add(0.5)).div(this.brush.z);
        const covered = this.contact ? this.contact.covers(u, v, d.lessThan(1)) : d.lessThan(1);
        If(code.equal(this.region).and(covered), () => {
          const historical = max(float(1).sub(d.mul(d)), 0).pow(mix(float(0.7), float(2.8), this.powder));
          const weight = this.contact ? this.contact.weight(index, u, v, historical) : historical.toVar();
          work(index, weight);
        });
      });
    };
    const visitBlock = (work: (index: THREE.Node<'uint'>, weight: THREE.Node<'float'>) => void) => {
      Loop({ start: uint(0), end: uint(64), type: 'uint' }, ({ i }) => {
        withCell(instanceIndex.mul(uint(64)).add(i), work);
      });
    };
    const fraction = (field: THREE.Node<'vec4'>, weight: THREE.Node<'float'>) => {
      const wet = field.w.div(max(field.yzw.dot(vec3(1)).mul(this.profile.w), 1e-20)).clamp(0, 1);
      const dry = select(
        this.footprint.greaterThan(0).or(this.micellar.greaterThan(0)),
        wet.mul(float(1).sub(this.dryMobility)).add(this.dryMobility),
        wet.mul(0.9).add(0.1),
      );
      const mobility = this.profile.z.mul(mix(dry, float(1), this.powder));
      return vec4(this.profile.x.mul(weight), vec3(this.profile.x.mul(weight).mul(mobility)));
    };
    const gatherWeight = Fn(() => {
      const sum = float(0).toVar();
      visitBlock((_index, weight) => {
        sum.addAssign(select(this.continuous.greaterThan(0), weight.div(this.area), weight));
      });
      weights.element(instanceIndex.add(this.blockOffset)).assign(sum);
    })().compute(maxBlocks);
    const reduceWeight = Fn(() => {
      const sum = float(0).toVar();
      Loop({ start: uint(0), end: this.blockCount, type: 'uint' }, ({ i }) => {
        sum.addAssign(weights.element(i));
      });
      parameters.element(uint(0)).assign(vec4(sum, 0, 0, 0));
    })().compute(1);
    const releaseAndGather = Fn(() => {
      const carried = this.tools.element(this.toolIndex).toVar(),
        weightSum = parameters.element(uint(0)).x.toVar(),
        requested = vec4(0).toVar();
      const releaseScale = carried
        .mul(this.profile.y)
        .mul(select(this.continuous.greaterThan(0), float(1), this.area))
        .div(max(max(weightSum, this.footprint), 1e-20))
        .toVar();
      visitBlock((index, weight) => {
        const old = material.element(index).toVar(),
          deposited = releaseScale.mul(weight).toVar();
        const field = vec4(legacy.element(index), old.xyz).add(deposited).toVar();
        legacy.element(index).assign(field.x);
        material.element(index).assign(vec4(field.yzw, old.w.add(deposited.w)));
        requested.addAssign(field.mul(fraction(field, weight)).div(this.area));
      });
      requests.element(instanceIndex.add(this.blockOffset)).assign(requested);
    })().compute(maxBlocks);
    const budget = Fn(() => {
      If(parameters.element(uint(0)).x.greaterThan(0), () => {
        const carried = this.tools.element(this.toolIndex).toVar(),
          requested = vec4(0).toVar();
        Loop({ start: uint(0), end: this.blockCount, type: 'uint' }, ({ i }) => {
          requested.addAssign(requests.element(i));
        });
        const contactFraction = select(
          this.footprint.greaterThan(0),
          parameters.element(uint(0)).x.div(max(parameters.element(uint(0)).x, this.footprint)),
          float(1),
        );
        const remaining = carried.sub(carried.mul(this.profile.y).mul(contactFraction)).toVar();
        const room = max(this.capacity.sub(remaining.dot(vec4(1))), 0).toVar();
        const ratio = min(float(1), room.div(max(requested.dot(vec4(1)), 1e-20))).toVar();
        parameters.element(uint(0)).assign(vec4(parameters.element(uint(0)).x, ratio, 0, 0));
        this.tools.element(this.toolIndex).assign(remaining.add(requested.mul(ratio)));
      });
    })().compute(1);
    const withdraw = Fn(() => {
      const ratio = parameters.element(uint(0)).y.toVar();
      withCell(instanceIndex, (index, weight) => {
        const old = material.element(index).toVar(),
          field = vec4(legacy.element(index), old.xyz).toVar();
        const moved = field.mul(fraction(field, weight)).mul(ratio).toVar();
        legacy.element(index).assign(field.x.sub(moved.x));
        material.element(index).assign(vec4(field.yzw.sub(moved.yzw), old.w.sub(moved.w)));
      });
    })().compute(size * size);
    this.transferKernels = [gatherWeight, reduceWeight, releaseAndGather, budget, withdraw];
    this.reserveKernels = [this.cleanKernel, this.resetKernel];
    this.kernels = [...this.transferKernels, ...this.reserveKernels];
  }
  /** L'aire ne dépend que de l'empreinte : chaque calque et chaque passe la redemande. */
  private area1024(stamp: Stamp, stroke: BrushStroke, product: CosmeticProduct) {
    const powder = product.family === 'powder';
    const key = `${stamp.uv.u}|${stamp.uv.v}|${stamp.angleRad}|${stroke.radiusUV}|${stroke.contact?.brush ?? ''}|${stroke.contact?.model ?? ''}|${powder}`;
    if (key !== this.areaKey) {
      this.areaKey = key;
      this.areaValue = contactArea(stamp, stroke.radiusUV, stroke.contact, powder);
    }
    return this.areaValue;
  }
  private areaKey = '';
  private areaValue = 0;
  private prepare(stamp: Stamp, stroke: BrushStroke, product: CosmeticProduct, tile: LayerTile, dt: number) {
    this.contact?.set(stroke, stamp);
    const resolution = tileResolution(tile, this.size),
      cx = stamp.uv.u * resolution,
      cy = (1 - stamp.uv.v) * resolution,
      radius = stroke.radiusUV * resolution,
      [reachX, reachY] = footprintReach(stamp, radius);
    // brush-contact-v4 : quantités comptées dans le repère de la peau, comme au processeur.
    this.area.value = resolution * resolution * footprintArea(stamp);
    const x0 = Math.max(tile.x, Math.floor(cx - reachX)),
      x1 = Math.min(tile.x + tile.width - 1, Math.ceil(cx + reachX));
    const y0 = Math.max(tile.y, Math.floor(cy - reachY)),
      y1 = Math.min(tile.y + tile.height - 1, Math.ceil(cy + reachY));
    if (x1 < x0 || y1 < y0) return { cells: 0, blocks: 0 };
    const cotton = isMicellarCottonStroke(stroke),
      micellar = cotton ? micellarProfile(product) : null,
      profile = micellar ?? pickupProfile(product, stroke.pickup?.model),
      film = filmProfile(product);
    const modern = stroke.pickup?.model === 'brush-pickup-v2';
    this.micellar.value = cotton ? 1 : 0;
    this.footprint.value = modern || (cotton && !!stroke.surface) ? this.area1024(stamp, stroke, product) : 0;
    this.dryMobility.value = profile.dryMobility;
    this.crop.value.set(x0, y0, x1 - x0 + 1, y1 - y0 + 1);
    this.tile.value.set(tile.x, tile.y, tile.width, tile.offset);
    this.brush.value.set(cx, cy, radius, stamp.pressure);
    this.region.value = tile.regionCode;
    this.toolIndex.value = this.productIds.indexOf(product.id) * 2;
    this.profile.value.set(
      1 - Math.exp(-profile.pickupRate * stamp.pressure * dt),
      Math.min(0.5, 1 - Math.exp(-profile.releaseRate * stamp.pressure * dt)),
      micellar ? micellar.mobility : modern ? Math.max(0.6, film.smudgeMobility) : film.smudgeMobility,
      film.vehicle,
    );
    this.capacity.value = micellar ? micellar.capacity : brushCapacity(product);
    this.powder.value = product.family === 'powder' ? 1 : 0;
    const cells = (x1 - x0 + 1) * (y1 - y0 + 1),
      blocks = Math.ceil(cells / 64);
    return { cells, blocks };
  }
  private dispatchTransfer(index: number, count: number) {
    const kernel = this.transferKernels[index]!;
    // Depuis r187, count pilote le dispatch et la borne du noyau.
    kernel.count = count;
    this.renderer.compute(kernel);
  }
  apply(stamp: Stamp, stroke: BrushStroke, product: CosmeticProduct, tile: LayerTile, dt: number) {
    const { cells, blocks } = this.prepare(stamp, stroke, product, tile, dt);
    if (!cells) return;
    this.continuous.value = 0;
    this.blockOffset.value = 0;
    this.blockCount.value = blocks;
    for (let i = 0; i < this.transferKernels.length; i++)
      this.dispatchTransfer(i, i === 0 || i === 2 ? blocks : i === 4 ? cells : 1);
  }
  /** All tiles gather first; the GPU owns one shared tool budget, with no face readback. */
  applySurface(stamp: Stamp, stroke: BrushStroke, product: CosmeticProduct, tiles: LayerTile[], dt: number) {
    this.continuous.value = 1;
    const active: { tile: LayerTile; offset: number; cells: number; blocks: number }[] = [];
    let blocksTotal = 0;
    for (const tile of tiles) {
      const { cells, blocks } = this.prepare(stamp, stroke, product, tile, dt);
      if (cells) {
        active.push({ tile, cells, blocks, offset: blocksTotal });
        blocksTotal += blocks;
      }
    }
    if (!blocksTotal) return;
    if (blocksTotal > this.maxBlocks) throw new Error('Budget de prélèvement continu dépassé.');
    this.blockCount.value = blocksTotal;
    for (const entry of active) {
      this.prepare(stamp, stroke, product, entry.tile, dt);
      this.blockOffset.value = entry.offset;
      this.dispatchTransfer(0, entry.blocks);
    }
    this.renderer.compute(this.transferKernels[1]!);
    for (const entry of active) {
      this.prepare(stamp, stroke, product, entry.tile, dt);
      this.blockOffset.value = entry.offset;
      this.dispatchTransfer(2, entry.blocks);
    }
    this.renderer.compute(this.transferKernels[3]!);
    for (const entry of active) {
      this.prepare(stamp, stroke, product, entry.tile, dt);
      this.dispatchTransfer(4, entry.cells);
    }
  }
  clean(productId: string) {
    const index = this.productIds.indexOf(productId);
    if (index < 0) throw new Error('Produit absent de l’estompeur.');
    this.toolIndex.value = index * 2;
    this.renderer.compute(this.cleanKernel);
  }
  reset() {
    this.renderer.compute(this.resetKernel);
  }
  appendProduct(id: string) {
    if ((this.productIds.length + 1) * 8 > this.attribute.array.length)
      throw new Error('Réserve GPU de la trousse pleine.');
    this.productIds.push(id);
  }
  async readback() {
    const bytes = this.productIds.length * 8 * Float32Array.BYTES_PER_ELEMENT;
    return new Float32Array(await this.renderer.getArrayBufferAsync(this.attribute, null, 0, bytes));
  }
  get bytes() {
    return (
      this.attribute.array.byteLength + this.workspace.reduce((sum, attribute) => sum + attribute.array.byteLength, 0)
    );
  }
  dispose() {
    this.kernels.forEach(kernel => kernel.dispose());
    this.attribute.dispose();
    this.workspace.forEach(attribute => attribute.dispose());
  }
}

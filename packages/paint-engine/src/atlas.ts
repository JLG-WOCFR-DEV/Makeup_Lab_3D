import { footprintReach } from '../../domain/src/skin-width';
import { allowsPaintRegion } from '../../domain/src/outer-skin';
import { hasCosmeticSurface } from '../../domain/src';
import { isFuzzCoating } from '../../domain/src/surface-cosmetics';
import { contactKernel } from './contact';
import type { BrushStroke, CosmeticProduct, MakeupLayer, MakeupLook, FlowEvent } from '../../domain/src';
import { REGION_IDS } from '../../face-canonical/src/model';

export { strokeStamps, type Stamp } from './stamps';
import { strokeStamps, grainNoise } from './stamps';
import { FiniteBrushPlan, type BrushTransferReport } from './brush-transfer';
import { filmProfile, FILM_HZ, replayFilmTimeline, emptyMaterialTotals, wetFraction } from './film';
import type { Stamp } from './stamps';
import { captureCPUCheckpoint, validateCheckpoint, type PaintCheckpoint } from './checkpoint';
import { buildPaintLayout, type LayerTile } from './layout';
import { uniformGrid, type LayerGrid, SEAM_NEIGHBOURS } from './grid';
import { atlasMasks, type AtlasMasks, type RegionGridSource } from './density';
import { flowCoefficients, flowEvents, flowGrid, flowSpans } from './flow';
import { advanceFlowKernel, flowKernelWorkspaceBytes } from './flow-kernel';
import { pickupStamp, pickupSurfaceStamp, pickupDuration, cleanTool } from './pickup';
import { isMicellarCottonStroke, MICELLAR_COTTON } from './micellar-cotton';
import { kmCoefficients, kmLayer, kmOver, type PigmentModel } from './optics';
import { browGelCoverage, isBrowGelLayer } from './brow-cosmetics';
import { sparkleProfile } from './sparkle';
import { MAKEUP_FX_RENDER, fxProfile, hasFx } from './makeup-fx';

interface PaintBounds {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** Borne l'empreinte en pixels de sortie à partir des champs actuels, y compris après un rejeu ou une gomme. */
function paintBounds(
  field: Float32Array | undefined,
  material: Float32Array | undefined,
  grid: LayerGrid,
  size: number,
  uniform: boolean,
  direct: boolean,
): PaintBounds | null {
  if (!field && !material) return null;
  let left = grid.width,
    right = -1,
    top = grid.height,
    bottom = -1;
  for (let y = 0, index = 0; y < grid.height; y++) {
    for (let x = 0; x < grid.width; x++, index++) {
      const film = index * 4;
      if (!(field?.[index] || material?.[film] || material?.[film + 1] || material?.[film + 2])) continue;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = y;
    }
  }
  if (bottom < 0) return null;
  if (uniform) return { left, right, top, bottom };
  // Deux cellules couvrent le voisinage bilinéaire et celui de la couture. La couture rabat
  // aussi les lectures hors tuile sur son bord avant de chercher un voisin.
  const scale = size / grid.resolution;
  return {
    left: !direct && left <= 1 ? 0 : Math.max(0, Math.floor((grid.x0 + left - 2) * scale)),
    right: !direct && right >= grid.width - 2 ? size - 1 : Math.min(size - 1, Math.ceil((grid.x0 + right + 2) * scale)),
    top: !direct && top <= 1 ? 0 : Math.max(0, Math.floor((grid.y0 + top - 2) * scale)),
    bottom:
      !direct && bottom >= grid.height - 2 ? size - 1 : Math.min(size - 1, Math.ceil((grid.y0 + bottom + 2) * scale)),
  };
}

const visualByte = (value: number) => Math.round(Math.max(0, Math.min(1, value)) * 255);

/**
 * Experimental CPU reference; not a GPU solver or calibrated material model.
 * Fields of a historical look live on the whole atlas grid (global indices). With atlas-density-v1
 * a layer lives on its tile, at its region's resolution; `gridOf` says which.
 */
export class PaintAtlas {
  readonly fields = new Map<string, Float32Array>();
  /** Interleaved pigment, binder, vehicle, vehicle+released; the ledger is invariant under drying. */
  readonly materialFields = new Map<string, Float32Array>();
  readonly brushFields = new Map<string, Float32Array>();
  private materialProducts = new Map<string, CosmeticProduct>();
  private flowConfig: FlowEvent[] = [];
  private flowTiles = new Map<string, LayerTile>();
  private flowScratch: Float32Array | null = null;
  private surfaceLayers = new Map<string, MakeupLayer>();
  private brushPlan: FiniteBrushPlan | null = null;
  tick = 0;
  lastTransfer: BrushTransferReport | null = null;
  get workspaceBytes() {
    return (this.flowScratch?.byteLength ?? 0) + flowKernelWorkspaceBytes();
  }
  private color: Uint8Array;
  private surface: Uint8Array;
  private transmit: Uint8Array;
  private brows: Uint8Array;
  private fuzz: Uint8Array;
  private finish: Uint8Array;
  /** makeup-fx-v1 : sorties RGBA8 allouées au premier look porteur d'un fini FX. */
  private fxTextures: { duo: Uint8Array; glow: Uint8Array; params: Uint8Array; tint: Uint8Array } | null = null;
  private uniform: LayerGrid;
  private grids = new Map<string, LayerGrid>();
  private density: AtlasMasks['density'];
  /** `regionGrids` supplies regions at other resolutions; required only for atlas-density-v1 looks. */
  constructor(
    readonly size: number,
    readonly mask: Uint8Array,
    private regionGrids?: RegionGridSource,
  ) {
    if (mask.length !== size * size) throw new Error('Taille du masque incompatible.');
    this.uniform = uniformGrid(size, mask);
    this.color = new Uint8Array(size * size * 4);
    this.surface = new Uint8Array(this.color.length);
    this.transmit = new Uint8Array(this.color.length);
    this.brows = new Uint8Array(this.color.length);
    this.fuzz = new Uint8Array(this.color.length);
    this.finish = new Uint8Array(this.color.length).fill(255);
  }
  reset() {
    this.fields.clear();
    this.materialFields.clear();
    this.materialProducts.clear();
    this.brushFields.clear();
    this.brushPlan = null;
    this.lastTransfer = null;
    this.tick = 0;
  }
  tool(productId: string) {
    let value = this.brushFields.get(productId);
    if (!value) {
      value = new Float32Array(8);
      this.brushFields.set(productId, value);
    }
    return value;
  }
  cleanTool(productId: string) {
    cleanTool(this.tool(productId));
  }
  /** Storage grid of a layer: its tile at its own resolution, or the whole atlas. */
  gridOf(layerId: string) {
    return this.grids.get(layerId) ?? this.uniform;
  }
  field(layerId: string) {
    let field = this.fields.get(layerId);
    if (!field) {
      const grid = this.gridOf(layerId);
      field = new Float32Array(grid.width * grid.height);
      this.fields.set(layerId, field);
    }
    return field;
  }
  private film(layerId: string) {
    const grid = this.gridOf(layerId);
    return new Float32Array(grid.width * grid.height * 4);
  }
  applyStroke(stroke: BrushStroke, product: CosmeticProduct, layer: MakeupLayer, from = 0) {
    const stamps = strokeStamps(stroke.samples, stroke.radiusUV, stroke.contact);
    this.applyBatch(stroke, product, layer, stamps, from, stamps.length);
    return stamps.length;
  }
  applyBatch(
    stroke: BrushStroke,
    product: CosmeticProduct,
    layer: MakeupLayer,
    stamps: Stamp[],
    from: number,
    end: number,
    planned?: { stamp: Stamp; scale: number }[],
  ) {
    if (stroke.surface && !planned) {
      const layers = stroke.surface.layerIds.map(id => {
        const entry = this.surfaceLayers.get(id);
        if (!entry) throw new Error('Calque absent de la surface continue.');
        return entry;
      });
      if (stroke.pickup || isMicellarCottonStroke(stroke)) {
        const model = isMicellarCottonStroke(stroke) ? MICELLAR_COTTON.model : stroke.pickup!.model;
        const surfaces = layers.map(entry => {
          if (!this.materialFields.has(entry.id)) {
            this.materialFields.set(entry.id, this.film(entry.id));
            this.materialProducts.set(entry.id, product);
          }
          return {
            legacy: this.field(entry.id),
            material: this.materialFields.get(entry.id)!,
            region: REGION_IDS.indexOf(entry.region) + 1,
            grid: this.gridOf(entry.id),
          };
        });
        for (let i = Math.max(from, stroke.surface.continuation ? 1 : 0); i < end; i++)
          pickupSurfaceStamp(
            surfaces,
            this.tool(product.id),
            stamps[i]!,
            stroke.radiusUV,
            product,
            pickupDuration(stamps, i),
            stroke.contact,
            model,
          );
        this.lastTransfer = null;
        return;
      }
      if (stroke.transfer) {
        if (from === 0)
          this.brushPlan = new FiniteBrushPlan(
            this.size,
            this.mask,
            REGION_IDS.indexOf(layer.region) + 1,
            stroke,
            product,
            this.gridOf(layer.id),
            layers.map(entry => ({ region: REGION_IDS.indexOf(entry.region) + 1, grid: this.gridOf(entry.id) })),
          );
        const transfers = this.brushPlan!.append(stamps, from, end);
        for (const entry of layers)
          this.applyBatch({ ...stroke, layerId: entry.id }, product, entry, stamps, from, end, transfers);
        this.lastTransfer = this.brushPlan!.report;
      } else
        for (const entry of layers)
          this.applyBatch(
            { ...stroke, surface: undefined, layerId: entry.id },
            product,
            entry,
            stamps,
            Math.max(from, stroke.surface.continuation ? 1 : 0),
            end,
          );
      return;
    }
    if (stroke.pickup || isMicellarCottonStroke(stroke)) {
      const model = isMicellarCottonStroke(stroke) ? MICELLAR_COTTON.model : stroke.pickup!.model;
      const region = REGION_IDS.indexOf(layer.region) + 1;
      if (!allowsPaintRegion(product, layer.region)) return;
      const tool = this.tool(product.id);
      let legacy = this.fields.get(layer.id),
        material = this.materialFields.get(layer.id);
      if (tool[0]! > 0 && !legacy) legacy = this.field(layer.id);
      if (tool[1]! + tool[2]! + tool[3]! > 0 && !material) {
        material = this.film(layer.id);
        this.materialFields.set(layer.id, material);
        this.materialProducts.set(layer.id, product);
      }
      const grid = this.gridOf(layer.id);
      for (let i = from; i < end; i++)
        pickupStamp(
          legacy,
          material,
          tool,
          this.size,
          this.mask,
          region,
          stamps[i]!,
          stroke.radiusUV,
          product,
          pickupDuration(stamps, i),
          grid,
          stroke.contact,
          model,
        );
      this.lastTransfer = null;
      return;
    }
    const field = stroke.material ? this.fields.get(layer.id) : this.field(layer.id),
      regionCode = REGION_IDS.indexOf(layer.region) + 1;
    if (regionCode === 0 || !allowsPaintRegion(product, layer.region)) return;
    if (stroke.material && stroke.mode === 'deposit' && !this.materialFields.has(layer.id)) {
      this.materialFields.set(layer.id, this.film(layer.id));
      this.materialProducts.set(layer.id, product);
    }
    const material = stroke.material ? this.materialFields.get(layer.id) : undefined,
      profile = filmProfile(product);
    const g = this.gridOf(layer.id),
      resolution = g.resolution,
      mask = g.mask;
    const radius = stroke.radiusUV * resolution;
    if (stroke.transfer && !planned && from === 0)
      this.brushPlan = new FiniteBrushPlan(this.size, this.mask, regionCode, stroke, product, g);
    const plan = stroke.transfer && !planned ? this.brushPlan : null;
    const transfers = planned ?? plan?.append(stamps, from, end);
    for (let stampIndex = from; stampIndex < end; stampIndex++) {
      const stamp = stamps[stampIndex]!;
      const contact = stroke.contact && contactKernel(stroke.contact, stamp, stroke.radiusUV, g);
      const cx = stamp.uv.u * resolution,
        cy = (1 - stamp.uv.v) * resolution;
      const [reachX, reachY] = footprintReach(stamp, radius);
      const x0 = Math.max(g.x0, Math.floor(cx - reachX)),
        x1 = Math.min(g.x0 + g.width - 1, Math.ceil(cx + reachX));
      const y0 = Math.max(g.y0, Math.floor(cy - reachY)),
        y1 = Math.min(g.y0 + g.height - 1, Math.ceil(cy + reachY));
      // Symmetric pair exchange conserves pigment and never crosses a region boundary.
      if (stroke.mode === 'smudge') {
        for (let y = y0; y <= y1; y++)
          for (let x = x0; x <= x1; x++) {
            const i = (y - g.y0) * g.width + x - g.x0;
            if (mask[i] !== regionCode || Math.hypot(x + 0.5 - cx, y + 0.5 - cy) > radius) continue;
            for (const j of [x < g.x0 + g.width - 1 ? i + 1 : i, y < g.y0 + g.height - 1 ? i + g.width : i]) {
              if (mask[j] !== regionCode) continue;
              if (field) {
                const transfer = (field[i]! - field[j]!) * 0.24 * stamp.pressure;
                field[i] = field[i]! - transfer;
                field[j] = field[j]! + transfer;
              }
              if (material) {
                const a = i * 4,
                  b = j * 4;
                const total =
                  material[a]! +
                  material[a + 1]! +
                  material[a + 2]! +
                  material[b]! +
                  material[b + 1]! +
                  material[b + 2]!;
                const wet = wetFraction(material[a + 2]! + material[b + 2]!, total, profile.vehicle);
                const mobility = profile.smudgeMobility * (product.family === 'powder' ? 1 : 0.1 + 0.9 * wet);
                for (let c = 0; c < 3; c++) {
                  const transfer = (material[a + c]! - material[b + c]!) * 0.24 * stamp.pressure * mobility;
                  material[a + c] = material[a + c]! - transfer;
                  material[b + c] = material[b + c]! + transfer;
                  if (c === 2) {
                    material[a + 3] = material[a + 3]! - transfer;
                    material[b + 3] = material[b + 3]! + transfer;
                  }
                }
              }
            }
          }
        continue;
      }
      for (let y = y0; y <= y1; y++)
        for (let x = x0; x <= x1; x++) {
          const i = (y - g.y0) * g.width + x - g.x0;
          if (mask[i] !== regionCode) continue;
          const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy) / radius;
          if (d >= 1 && !stamp.footprint) continue;
          const falloff = contact
            ? contact(x, y)
            : product.family === 'powder'
              ? Math.pow(1 - d * d, 2.8)
              : Math.pow(1 - d * d, 0.7);
          if (falloff <= 0) continue;
          const grain =
            product.family === 'powder'
              ? stroke.transfer
                ? 1 - product.parameters.grain + 2 * product.parameters.grain * grainNoise(x, y, stroke.seed)
                : 0.65 + 0.7 * grainNoise(x, y, stroke.seed)
              : 1;
          const amount =
            falloff * stamp.pressure * (transfers?.[stampIndex - from]?.scale ?? stroke.load) * 0.18 * grain;
          const retention = Math.max(0, 1 - falloff * stamp.pressure * 0.55);
          if (field && (!stroke.material || stroke.mode === 'erase'))
            field[i] = stroke.mode === 'erase' ? field[i]! * retention : field[i]! + amount;
          if (material) {
            const offset = i * 4;
            if (stroke.mode === 'erase') {
              let removed = 0;
              for (let c = 0; c < 3; c++) {
                const old = material[offset + c]!;
                material[offset + c] = old * retention;
                if (c < 2) removed += old - material[offset + c]!;
              }
              material[offset + 3] = material[offset + 3]! + removed;
            } else {
              material[offset] = material[offset]! + amount * profile.pigment;
              material[offset + 1] = material[offset + 1]! + amount * profile.binder;
              material[offset + 2] = material[offset + 2]! + amount * profile.vehicle;
              material[offset + 3] = material[offset + 3]! + amount * profile.vehicle;
            }
          }
        }
    }
    this.lastTransfer = plan?.report ?? null;
  }
  replay(look: MakeupLook) {
    this.reset();
    this.configureSimulation(look);
    replayFilmTimeline(look, this);
  }
  configureSimulation(look: MakeupLook) {
    this.surfaceLayers = new Map(look.layers.map(layer => [layer.id, layer]));
    this.flowConfig = structuredClone(flowEvents(look));
    this.density = this.masksFor(look).density;
    const layout =
      this.flowConfig.length || this.density ? buildPaintLayout(this.size, this.mask, look.layers, this.density) : null;
    this.flowTiles = new Map(this.flowConfig.length ? layout!.tiles.map(tile => [tile.id, tile]) : []);
    this.grids = new Map(
      layout?.tiles
        .filter(tile => tile.resolution !== undefined)
        .map(tile => [
          tile.id,
          {
            resolution: tile.resolution!,
            x0: tile.x,
            y0: tile.y,
            width: tile.width,
            height: tile.height,
            mask: this.density!.grid(look.layers.find(layer => layer.id === tile.id)!.region, tile.resolution!).mask,
          },
        ]),
    );
  }
  private masksFor(look: MakeupLook): AtlasMasks {
    const masks = atlasMasks(look, this.size, this.mask, (region, resolution) => {
      if (!this.regionGrids) throw new Error('Grilles de régions absentes pour un atlas adaptatif.');
      return this.regionGrids(region, resolution);
    });
    return masks;
  }
  checkpoint(look: MakeupLook) {
    if (this.tick !== ('simulation' in look ? look.simulation.tick : 0))
      throw new Error('Horloge du checkpoint incohérente.');
    return captureCPUCheckpoint(
      this.size,
      this.mask,
      look,
      this.fields,
      this.materialFields,
      this.brushFields,
      this.masksFor(look).density,
    );
  }
  /** Transfère les champs des produits indépendants depuis le moteur que le rejeu remplace. */
  keepUneditedProducts(previous: PaintAtlas, look: MakeupLook, edited: ReadonlySet<string>) {
    for (const layer of look.layers) {
      if (edited.has(layer.productId)) continue;
      const id = layer.id;
      const scalar = previous.fields.get(id),
        material = previous.materialFields.get(id);
      if (scalar) this.fields.set(id, scalar);
      else this.fields.delete(id);
      if (material) {
        this.materialFields.set(id, material);
        this.materialProducts.set(id, previous.materialProducts.get(id)!);
      } else {
        this.materialFields.delete(id);
        this.materialProducts.delete(id);
      }
    }
    for (const product of look.products) {
      if (edited.has(product.id)) continue;
      const reserve = previous.brushFields.get(product.id);
      if (reserve) this.brushFields.set(product.id, reserve);
      else this.brushFields.delete(product.id);
    }
  }
  restoreCheckpoint(look: MakeupLook, value: PaintCheckpoint) {
    validateCheckpoint(value, look, buildPaintLayout(this.size, this.mask, look.layers, this.masksFor(look).density));
    this.reset();
    this.configureSimulation(look);
    value.brush?.productIds.forEach((id, i) => this.brushFields.set(id, value.brush!.values.slice(i * 8, i * 8 + 8)));
    for (const tile of value.layout.tiles) {
      const scalar = value.scalar.subarray(tile.offset, tile.offset + tile.width * tile.height);
      const material = value.material.subarray(tile.offset * 4, (tile.offset + tile.width * tile.height) * 4);
      const field = scalar.some(v => v !== 0) ? this.field(tile.id) : null;
      const film = material.some(v => v !== 0) ? this.film(tile.id) : null;
      if (film) {
        this.materialFields.set(tile.id, film);
        const layer = look.layers.find(layer => layer.id === tile.id)!;
        this.materialProducts.set(
          tile.id,
          look.products.find(product => product.id === layer.productId)!,
        );
      }
      for (let y = 0; y < tile.height; y++)
        for (let x = 0; x < tile.width; x++) {
          const a = tile.resolution === undefined ? (tile.y + y) * this.size + tile.x + x : y * tile.width + x,
            b = y * tile.width + x;
          if (field) field[a] = scalar[b]!;
          if (film) for (let c = 0; c < 4; c++) film[a * 4 + c] = material[b * 4 + c]!;
        }
    }
    this.tick = value.tick;
  }
  advanceToTick(tick: number, backend: 'auto' | 'reference' = 'auto') {
    if (!Number.isSafeInteger(tick) || tick < this.tick || tick > 108000)
      throw new Error('Temps matière invalide ou décroissant.');
    if (!this.materialFields.size) {
      this.tick = tick;
      return;
    }
    for (const span of flowSpans(this.tick, tick, this.flowConfig)) {
      const elapsed = span.tick - this.tick;
      if (span.flow) this.advanceFlow(elapsed, backend);
      else this.dry(elapsed / FILM_HZ);
      this.tick = span.tick;
    }
  }
  private advanceFlow(steps: number, backend: 'auto' | 'reference') {
    for (const [id, data] of this.materialFields) {
      const tile = this.flowTiles.get(id)!;
      const grid = this.gridOf(id);
      const product = this.materialProducts.get(id)!;
      const { k, decay, initialVehicle } = flowCoefficients(product, grid.resolution);
      if (k === 0 && decay === 1) continue;
      if (backend === 'auto' && advanceFlowKernel(data, tile, grid, steps, k, decay, initialVehicle)) continue;
      this.flowScratch ??= new Float32Array(
        Math.max(this.size * this.size, ...[...this.grids.values()].map(layer => layer.width * layer.height)) * 4,
      );
      for (let step = 0; step < steps; step++) flowGrid(data, this.flowScratch, tile, grid, product);
    }
  }
  private dry(duration: number) {
    for (const [id, data] of this.materialFields) {
      const decay = Math.exp(-filmProfile(this.materialProducts.get(id)!).dryingRate * duration);
      if (decay === 1) continue;
      for (let i = 0; i < data.length; i += 4) {
        data[i + 2] = data[i + 2]! * decay;
      }
    }
  }
  /** Normalized UV integrals: cell sums are grouped by resolution, each group divided by its cell count. */
  materialTotals() {
    const groups = new Map<number, ReturnType<typeof emptyMaterialTotals>>();
    for (const [id, data] of this.materialFields) {
      const resolution = this.gridOf(id).resolution,
        result = groups.get(resolution) ?? emptyMaterialTotals();
      groups.set(resolution, result);
      for (let i = 0; i < data.length; i += 4) {
        result.pigment += data[i]!;
        result.binder += data[i + 1]!;
        result.vehicle += data[i + 2]!;
        result.released += data[i + 3]! - data[i + 2]!;
      }
    }
    const result = emptyMaterialTotals();
    for (const [resolution, group] of groups)
      for (const key of Object.keys(result) as (keyof typeof result)[])
        result[key] += group[key] / (resolution * resolution);
    if (!groups.size)
      for (const key of Object.keys(result) as (keyof typeof result)[]) result[key] /= this.size * this.size;
    result.released = Math.max(0, result.released);
    return result;
  }
  mass(layerId?: string): number {
    // One running sum per resolution, in the historical order, so a uniform atlas keeps its exact bits.
    const groups = new Map<number, { total: number }>();
    const group = (id: string) => {
      const resolution = this.gridOf(id).resolution;
      let sum = groups.get(resolution);
      if (!sum) {
        sum = { total: 0 };
        groups.set(resolution, sum);
      }
      return sum;
    };
    for (const [id, field] of this.fields)
      if (!layerId || id === layerId) {
        const sum = group(id);
        for (let i = 0; i < field.length; i++) sum.total += field[i]!;
      }
    for (const [id, field] of this.materialFields)
      if (!layerId || id === layerId) {
        const sum = group(id);
        for (let i = 0; i < field.length; i += 4) sum.total += field[i]! + field[i + 1]! + field[i + 2]!;
      }
    let total = 0;
    for (const [resolution, sum] of groups) total += sum.total / (resolution * resolution);
    return total;
  }
  /**
   * Cell of a layer seen from an output pixel of the atlas. A dense layer is sampled at the pixel centre,
   * nudged by 1e-3 cell so that a centre on a cell boundary (resolution 2048) falls like on the GPU.
   */
  /**
   * Cellule d'un calque dense pour la peau composée : le pixel doit appartenir à la région du calque dans le masque
   * de l'atlas, puis lit sa cellule ou, si elle n'est pas de la région, la plus proche qui l'est (`SEAM_NEIGHBOURS`).
   */
  private seamReader(layerId: string, region: number): (pixel: number) => number {
    const g = this.gridOf(layerId);
    if (g === this.uniform) return pixel => pixel;
    const scale = g.resolution / this.size;
    return pixel => {
      if (this.mask[pixel] !== region) return -1;
      const x = Math.min(g.width - 1, Math.max(0, Math.floor(((pixel % this.size) + 0.5) * scale - 1e-3) - g.x0));
      const y = Math.min(
        g.height - 1,
        Math.max(0, Math.floor((Math.floor(pixel / this.size) + 0.5) * scale - 1e-3) - g.y0),
      );
      for (const [dx, dy] of SEAM_NEIGHBOURS) {
        const nx = x + dx,
          ny = y + dy;
        if (nx >= 0 && ny >= 0 && nx < g.width && ny < g.height && g.mask[ny * g.width + nx] === region)
          return ny * g.width + nx;
      }
      return -1;
    };
  }
  /**
   * layer-filter-v1 : une tuile dense plus grossière que l'atlas (teint à 512, joues à 768) se lit en bilinéaire sur
   * ses quatre cellules voisines de la même région, poids renormalisés ; sans voisine utilisable, la lecture `seam`
   * reste. Même règle que `GPUPaintAtlas.surfaceNodes`. Les champs et les solveurs ne changent pas.
   */
  private filterReader(
    layerId: string,
    region: number,
  ): ((pixel: number, taps: Int32Array, weights: Float64Array) => number) | null {
    const g = this.gridOf(layerId);
    if (g === this.uniform || g.resolution >= this.size) return null;
    const scale = g.resolution / this.size;
    return (pixel, taps, weights) => {
      const fx = ((pixel % this.size) + 0.5) * scale - 0.5 - g.x0,
        fy = (Math.floor(pixel / this.size) + 0.5) * scale - 0.5 - g.y0;
      const x0 = Math.floor(fx),
        y0 = Math.floor(fy),
        wx = fx - x0,
        wy = fy - y0;
      let count = 0,
        sum = 0;
      for (let corner = 0; corner < 4; corner++) {
        const dx = corner & 1,
          dy = corner >> 1,
          x = x0 + dx,
          y = y0 + dy;
        if (x < 0 || y < 0 || x >= g.width || y >= g.height || g.mask[y * g.width + x] !== region) continue;
        const weight = (dx ? wx : 1 - wx) * (dy ? wy : 1 - wy);
        taps[count] = y * g.width + x;
        weights[count] = weight;
        sum += weight;
        count++;
      }
      if (!(sum > 1e-6)) return 0;
      for (let t = 0; t < count; t++) weights[t] = weights[t]! / sum;
      return count;
    };
  }
  private cellReader(layerId: string): (pixel: number) => number {
    const g = this.gridOf(layerId);
    if (g === this.uniform) return pixel => pixel;
    const scale = g.resolution / this.size;
    return pixel => {
      const x = Math.floor(((pixel % this.size) + 0.5) * scale - 1e-3) - g.x0,
        y = Math.floor((Math.floor(pixel / this.size) + 0.5) * scale - 1e-3) - g.y0;
      return x < 0 || y < 0 || x >= g.width || y >= g.height ? -1 : y * g.width + x;
    };
  }
  /**
   * Overlay output is affine in the native skin rg, per channel: color + transmit·rg / (1 − color·rg·km),
   * where km = 1 only for pigment-km-v1 (film reflectance and squared transmittance).
   */
  compose(
    look: MakeupLook,
    base: [number, number, number] = [0.52, 0.4, 0.32],
    lip: [number, number, number] = [0.43, 0.25, 0.23],
    overlay = false,
    model: PigmentModel = 'alpha',
  ) {
    const { color, surface, transmit, brows, fuzz, finish } = this,
      km = model === 'pigment-km-v1',
      cosmetic = hasCosmeticSurface(look);
    finish.fill(255);
    brows.fill(0);
    fuzz.fill(0);
    const layers = [...look.layers].sort((a, b) => a.order - b.order).filter(l => l.visible);
    const prepared = layers.flatMap(layer => {
      const product = look.products.find(p => p.id === layer.productId)!;
      const field = this.fields.get(layer.id),
        material = this.materialFields.get(layer.id),
        grid = this.gridOf(layer.id);
      const fuzzCoating = isFuzzCoating(product),
        browGel = isBrowGelLayer(product, layer.region),
        direct = fuzzCoating || browGel;
      const bounds = paintBounds(field, material, grid, this.size, grid === this.uniform, direct);
      if (!bounds) return [];
      const region = REGION_IDS.indexOf(layer.region) + 1;
      return [
        {
          layer,
          field,
          material,
          product,
          fuzzCoating,
          browGel,
          bounds,
          sparkle: sparkleProfile(product),
          fx: fxProfile(product),
          profile: filmProfile(product),
          optics: km ? kmCoefficients(product) : null,
          read: direct ? this.cellReader(layer.id) : this.seamReader(layer.id, region),
          filter: direct ? null : this.filterReader(layer.id, region),
        },
      ];
    });
    // makeup-fx-v1 : calculé seulement quand un calque visible porte un fini FX ; sinon aucune sortie supplémentaire.
    const fxOut = prepared.some(entry => hasFx(entry.fx))
      ? (this.fxTextures ??= {
          duo: new Uint8Array(this.color.length),
          glow: new Uint8Array(this.color.length),
          params: new Uint8Array(this.color.length),
          tint: new Uint8Array(this.color.length),
        })
      : null;
    if (fxOut) {
      fxOut.duo.fill(0);
      fxOut.glow.fill(0);
      fxOut.params.fill(0);
      fxOut.tint.fill(0);
    }
    const shift = [0, 0, 0],
      fluor = [0, 0, 0],
      sparkleTint = [0, 0, 0];
    const rgb = [0, 0, 0],
      k = [0, 0, 0],
      s = [0, 0, 0],
      fuzzPixel = [0, 0, 0, 0],
      taps = new Int32Array(4),
      weights = new Float64Array(4);
    const blankBase = base.map(value => visualByte(km ? kmOver(0, 0, value) : value)),
      blankLip = lip.map(value => visualByte(km ? kmOver(0, 0, value) : value)),
      outside = base.map(value => Math.round(value * 255));
    const opacity = overlay ? 0 : 255;
    for (let y = 0; y < this.size; y++) {
      const row = prepared.filter(({ bounds }) => y >= bounds.top && y <= bounds.bottom);
      let left = this.size,
        right = -1;
      for (const { bounds } of row) {
        left = Math.min(left, bounds.left);
        right = Math.max(right, bounds.right);
      }
      for (let x = 0; x < this.size; x++) {
        const i = y * this.size + x,
          offset = i * 4;
        const code = this.mask[i]!,
          isLip = code === 3 || code === 4;
        brows[offset + 3] = 255;
        if (!code || x < left || x > right) {
          const blank = !code ? outside : isLip ? blankLip : blankBase;
          for (let c = 0; c < 3; c++) color[offset + c] = overlay ? 0 : blank[c]!;
          color[offset + 3] = opacity;
          surface[offset] = 0;
          surface[offset + 1] = overlay ? 0 : isLip ? 128 : 148;
          surface[offset + 2] = overlay ? 255 : 0;
          surface[offset + 3] = 0;
          transmit[offset] = transmit[offset + 1] = transmit[offset + 2] = 255;
          transmit[offset + 3] = 0;
          finish[offset + 1] = finish[offset + 2] = 0;
          continue;
        }
        fuzzPixel.fill(0);
        const background = isLip ? lip : base;
        for (let c = 0; c < 3; c++) rgb[c] = overlay ? 0 : background[c]!;
        let roughness = overlay ? 0 : isLip ? 0.5 : 0.58,
          gloss = 0;
        let transmittance = 1,
          roughnessTransmittance = 1,
          specular = 1,
          glitter = 0,
          pearl = 0;
        let strength = 0,
          power = 0,
          sparkleDensity = 0,
          sparkleSize = 0;
        shift.fill(0);
        fluor.fill(0);
        sparkleTint.fill(0);
        k.fill(0);
        s.fill(0);
        let poreFill = 0,
          powder = 0,
          uncovered = 1,
          browUncovered = 1;
        for (const {
          layer,
          field,
          material,
          product,
          sparkle,
          fx,
          profile,
          optics,
          bounds,
          read,
          filter,
          fuzzCoating,
          browGel,
        } of row) {
          if (x < bounds.left || x > bounds.right) continue;
          const j = read(i);
          if (j < 0) continue;
          let amount = field?.[j] ?? 0,
            pigment = material?.[j * 4] ?? 0,
            binder = material?.[j * 4 + 1] ?? 0,
            vehicle = material?.[j * 4 + 2] ?? 0;
          const count = filter ? filter(i, taps, weights) : 0;
          if (count) {
            amount = pigment = binder = vehicle = 0;
            for (let t = 0; t < count; t++) {
              const c = taps[t]!,
                w = weights[t]!;
              amount += w * (field?.[c] ?? 0);
              pigment += w * (material?.[c * 4] ?? 0);
              binder += w * (material?.[c * 4 + 1] ?? 0);
              vehicle += w * (material?.[c * 4 + 2] ?? 0);
            }
          }
          if (fuzzCoating) {
            const alpha = (1 - Math.exp(-amount * 2.3 - pigment * profile.absorption)) * layer.opacity;
            for (let c = 0; c < 3; c++)
              fuzzPixel[c] = fuzzPixel[c]! * (1 - alpha) + product.parameters.opticalTintLinear[c]! * alpha;
            fuzzPixel[3] = fuzzPixel[3]! + (1 - fuzzPixel[3]!) * alpha;
            continue;
          }
          if (browGel) {
            browUncovered *= 1 - browGelCoverage(amount, binder, layer.opacity);
            continue; // Le gel habille les fibres : il ne rend pas la peau sous-jacente brillante.
          }
          const thickness = pigment + binder + vehicle,
            total = amount + thickness;
          if (!total) continue;
          const alpha = (1 - Math.exp(-amount * 2.3 - pigment * profile.absorption)) * layer.opacity;
          const coverage = (1 - Math.exp(-total * 2.3)) * layer.opacity;
          const wet = wetFraction(vehicle, thickness, profile.vehicle),
            fraction = thickness / Math.max(total, 1e-12);
          const targetRoughness =
            thickness > 0
              ? Math.min(0.98, product.parameters.roughness + profile.dryRoughness * (1 - wet) * fraction)
              : product.parameters.roughness;
          // makeup-sparkle-v1 : poids des particules, recouverts comme le facteur spéculaire (G paillettes, B micro-nacre).
          glitter += (sparkle.glitter - glitter) * coverage;
          pearl += (sparkle.pearl - pearl) * coverage;
          if (fxOut) {
            // makeup-fx-v1 : mêmes recouvrements que les paillettes ; teinte et puissance pondérées par l'intensité.
            for (let c = 0; c < 3; c++) {
              shift[c] = shift[c]! + (fx.shift[c]! * fx.strength - shift[c]!) * coverage;
              fluor[c] = fluor[c]! + (fx.fluorescence[c]! - fluor[c]!) * coverage;
              sparkleTint[c] = sparkleTint[c]! + (fx.tint[c]! * fx.glitter - sparkleTint[c]!) * coverage;
            }
            strength += (fx.strength - strength) * coverage;
            power += (fx.power * fx.strength - power) * coverage;
            sparkleDensity += (fx.glitter - sparkleDensity) * coverage;
            sparkleSize += (fx.sizeMm * fx.glitter - sparkleSize) * coverage;
          }
          roughnessTransmittance *= 1 - coverage;
          roughness += (targetRoughness - roughness) * coverage;
          if (cosmetic) {
            specular += (product.parameters.specular - specular) * coverage;
            if (product.family !== 'gloss') gloss *= 1 - coverage;
          }
          if (product.family === 'powder') powder = Math.max(powder, coverage);
          else poreFill = Math.max(poreFill, coverage);
          if (product.family !== 'gloss') uncovered *= 1 - alpha;
          if (product.family === 'gloss') {
            gloss = Math.max(
              gloss,
              coverage * (1 - fraction * (1 - product.parameters.specular * (0.35 + 0.65 * wet))),
            );
          } else if (optics) {
            const depth = (amount * 2.3 + pigment * profile.absorption) * layer.opacity;
            for (let c = 0; c < 3; c++) {
              k[c] = k[c]! + depth * optics.absorption[c]!;
              s[c] = s[c]! + depth * optics.scattering[c]!;
            }
          } else {
            transmittance *= 1 - alpha;
            for (let c = 0; c < 3; c++)
              rgb[c] = rgb[c]! * (1 - alpha) + product.parameters.opticalTintLinear[c]! * alpha;
          }
        }
        for (let c = 0; c < 4; c++) fuzz[offset + c] = visualByte(fuzzPixel[c]!);
        if (km)
          for (let c = 0; c < 3; c++) {
            if (overlay) {
              const film = kmLayer(k[c]!, s[c]!);
              rgb[c] = film.reflectance;
              transmit[offset + c] = Math.round(film.transmittance ** 2 * 255);
            } else rgb[c] = kmOver(k[c]!, s[c]!, rgb[c]!);
          }
        else transmit.fill(Math.round(transmittance * 255), offset, offset + 3);
        // Alpha channels carry the makeup seen by the skin (skin-shading-v1): powder, pigment coverage, pore fill.
        transmit[offset + 3] = Math.round(powder * 255);
        for (let c = 0; c < 3; c++) color[offset + c] = visualByte(rgb[c]!);
        // Pigment coverage 1 − Π(1 − α): the historical alpha-overlay transmittance, now kept for both models.
        color[offset + 3] = overlay ? Math.round((1 - uncovered) * 255) : 255;
        finish[offset] = Math.round(specular * 255);
        finish[offset + 1] = Math.round(glitter * 255);
        finish[offset + 2] = Math.round(pearl * 255);
        if (fxOut) {
          const byte = (value: number) => Math.round(Math.min(1, Math.max(0, value)) * 255);
          for (let c = 0; c < 3; c++) {
            fxOut.duo[offset + c] = byte(strength > 1e-6 ? shift[c]! / strength : 0);
            fxOut.glow[offset + c] = byte(fluor[c]!);
            fxOut.tint[offset + c] = byte(sparkleDensity > 1e-6 ? sparkleTint[c]! / sparkleDensity : 1);
          }
          fxOut.duo[offset + 3] = byte(strength);
          // Densité sur 16 bits, octet haut ici et reste dans `tint.a` : un semis léger (0,026) arrondi à 7 / 255 posait
          // 5 % de paillettes en trop. La somme des deux canaux filtrés reste la densité filtrée.
          const density = Math.round(Math.min(1, Math.max(0, sparkleDensity)) * 65025);
          fxOut.glow[offset + 3] = Math.floor(density / 255);
          fxOut.params[offset] = byte(strength > 1e-6 ? power / strength / MAKEUP_FX_RENDER.powerScale : 0);
          // Taille elle-même (G) et présence de paillettes (B) : au fragment, G / B reste la taille exacte du texel, y compris
          // entre un texel pailleté et un texel nu. L'ancien encodage (taille × densité, divisée par `glow.a`) arrondissait
          // différemment d'un texel à l'autre : la grille des paillettes glissait de deux cellules par texel et `fwidth`
          // éteignait les éclats (environ 7 fois moins sur les paupières qu'en WebGPU compute).
          const pailleted = sparkleDensity > 1e-6;
          fxOut.params[offset + 1] = pailleted ? byte(sparkleSize / sparkleDensity / MAKEUP_FX_RENDER.sizeScale) : 0;
          fxOut.params[offset + 2] = pailleted ? 255 : 0;
          fxOut.params[offset + 3] = 255;
          fxOut.tint[offset + 3] = density % 255;
        }
        surface[offset] = Math.round(gloss * 255);
        surface[offset + 1] = Math.round(roughness * 255);
        surface[offset + 2] = overlay ? Math.round(roughnessTransmittance * 255) : 0;
        surface[offset + 3] = Math.round(poreFill * 255);
        brows[offset] = Math.round((1 - browUncovered) * 255);
      }
    }
    // Sans fini FX, la sortie garde exactement ses clés historiques.
    return fxOut
      ? { color, surface, transmit, brows, fuzz, finish, fx: fxOut }
      : { color, surface, transmit, brows, fuzz, finish };
  }
}

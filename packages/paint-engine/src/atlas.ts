import type { BrushStroke, CosmeticProduct, MakeupLayer, MakeupLook, FlowEvent } from '../../domain/src';
import { REGION_IDS } from '../../face-canonical/src/model';

export { strokeStamps, type Stamp } from './stamps';
import { strokeStamps, grainNoise } from './stamps';
import { FiniteBrushPlan, type BrushTransferReport } from './brush-transfer';
import { filmProfile, FILM_HZ, replayFilmTimeline, emptyMaterialTotals, wetFraction } from './film';
import type { Stamp } from './stamps';
import { captureCPUCheckpoint, validateCheckpoint, type PaintCheckpoint } from './checkpoint';
import { buildPaintLayout, type LayerTile } from './layout';
import { flowEvents, flowIntervals, flowLayer } from './flow';
import { pickupStamp, pickupDuration, cleanTool } from './pickup';
import { kmCoefficients, kmLayer, kmOver, type PigmentModel } from './optics';

/** Experimental CPU reference; not a GPU solver or calibrated material model. */
export class PaintAtlas {
  readonly fields = new Map<string, Float32Array>();
  /** Interleaved pigment, binder, vehicle, vehicle+released; the ledger is invariant under drying. */
  readonly materialFields = new Map<string, Float32Array>();
  readonly brushFields = new Map<string, Float32Array>();
  private materialProducts = new Map<string, CosmeticProduct>();
  private flowConfig: FlowEvent[] = [];
  private flowTiles = new Map<string, LayerTile>();
  private flowScratch: Float32Array | null = null;
  private brushPlan: FiniteBrushPlan | null = null;
  tick = 0;
  lastTransfer: BrushTransferReport | null = null;
  get workspaceBytes() { return this.flowScratch?.byteLength ?? 0; }
  private color: Uint8Array;
  private surface: Uint8Array;
  private transmit: Uint8Array;
  constructor(readonly size: number, readonly mask: Uint8Array) {
    if (mask.length !== size * size) throw new Error('Taille du masque incompatible.');
    this.color = new Uint8Array(size * size * 4); this.surface = new Uint8Array(this.color.length); this.transmit = new Uint8Array(this.color.length);
  }
  reset() { this.fields.clear(); this.materialFields.clear(); this.materialProducts.clear(); this.brushFields.clear(); this.brushPlan = null; this.lastTransfer = null; this.tick = 0; }
  tool(productId: string) { let value = this.brushFields.get(productId); if (!value) { value = new Float32Array(8); this.brushFields.set(productId, value); } return value; }
  cleanTool(productId: string) { cleanTool(this.tool(productId)); }
  field(layerId: string) {
    let field = this.fields.get(layerId);
    if (!field) { field = new Float32Array(this.size * this.size); this.fields.set(layerId, field); }
    return field;
  }
  applyStroke(stroke: BrushStroke, product: CosmeticProduct, layer: MakeupLayer, from = 0) {
    const stamps = strokeStamps(stroke.samples, stroke.radiusUV);
    this.applyBatch(stroke, product, layer, stamps, from, stamps.length);
    return stamps.length;
  }
  applyBatch(stroke: BrushStroke, product: CosmeticProduct, layer: MakeupLayer, stamps: Stamp[], from: number, end: number) {
    if (stroke.pickup) {
      const region = REGION_IDS.indexOf(layer.region) + 1; if (!product.allowedRegions.includes(layer.region)) return;
      const tool = this.tool(product.id);
      let legacy = this.fields.get(layer.id), material = this.materialFields.get(layer.id);
      if (tool[0]! > 0 && !legacy) legacy = this.field(layer.id);
      if (tool[1]! + tool[2]! + tool[3]! > 0 && !material) {
        material = new Float32Array(this.size * this.size * 4); this.materialFields.set(layer.id, material); this.materialProducts.set(layer.id, product);
      }
      for (let i = from; i < end; i++) pickupStamp(legacy, material, tool, this.size, this.mask, region, stamps[i]!, stroke.radiusUV, product, pickupDuration(stamps, i));
      this.lastTransfer = null; return;
    }
    const field = stroke.material ? this.fields.get(layer.id) : this.field(layer.id), regionCode = REGION_IDS.indexOf(layer.region) + 1;
    if (regionCode === 0 || !product.allowedRegions.includes(layer.region)) return;
    if (stroke.material && stroke.mode === 'deposit' && !this.materialFields.has(layer.id)) {
      this.materialFields.set(layer.id, new Float32Array(this.size * this.size * 4)); this.materialProducts.set(layer.id, product);
    }
    const material = stroke.material ? this.materialFields.get(layer.id) : undefined, profile = filmProfile(product);
    const radius = stroke.radiusUV * this.size;
    if (stroke.transfer && from === 0) this.brushPlan = new FiniteBrushPlan(this.size, this.mask, regionCode, stroke, product);
    const plan = stroke.transfer ? this.brushPlan : null;
    const transfers = plan?.append(stamps, from, end);
    for (let stampIndex = from; stampIndex < end; stampIndex++) {
      const stamp = stamps[stampIndex]!;
      const cx = stamp.uv.u * this.size, cy = (1 - stamp.uv.v) * this.size;
      const x0 = Math.max(0, Math.floor(cx - radius)), x1 = Math.min(this.size - 1, Math.ceil(cx + radius));
      const y0 = Math.max(0, Math.floor(cy - radius)), y1 = Math.min(this.size - 1, Math.ceil(cy + radius));
      // Symmetric pair exchange conserves pigment and never crosses a region boundary.
      if (stroke.mode === 'smudge') {
        for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
          const i = y * this.size + x;
          if (this.mask[i] !== regionCode || Math.hypot(x + .5 - cx, y + .5 - cy) > radius) continue;
          for (const j of [x < this.size - 1 ? i + 1 : i, y < this.size - 1 ? i + this.size : i]) {
            if (this.mask[j] !== regionCode) continue;
            if (field) {
              const transfer = (field[i]! - field[j]!) * .24 * stamp.pressure;
              field[i] = field[i]! - transfer; field[j] = field[j]! + transfer;
            }
            if (material) {
              const a = i * 4, b = j * 4;
              const total = material[a]! + material[a + 1]! + material[a + 2]! + material[b]! + material[b + 1]! + material[b + 2]!;
              const wet = wetFraction(material[a + 2]! + material[b + 2]!, total, profile.vehicle);
              const mobility = profile.smudgeMobility * (product.family === 'powder' ? 1 : .1 + .9 * wet);
              for (let c = 0; c < 3; c++) {
                const transfer = (material[a + c]! - material[b + c]!) * .24 * stamp.pressure * mobility;
                material[a + c] = material[a + c]! - transfer; material[b + c] = material[b + c]! + transfer;
                if (c === 2) { material[a + 3] = material[a + 3]! - transfer; material[b + 3] = material[b + 3]! + transfer; }
              }
            }
          }
        }
        continue;
      }
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const i = y * this.size + x;
        if (this.mask[i] !== regionCode) continue;
        const d = Math.hypot(x + .5 - cx, y + .5 - cy) / radius;
        if (d >= 1) continue;
        const falloff = product.family === 'powder' ? Math.pow(1 - d * d, 2.8) : Math.pow(1 - d * d, .7);
        const grain = product.family === 'powder' ? stroke.transfer
          ? 1 - product.parameters.grain + 2 * product.parameters.grain * grainNoise(x, y, stroke.seed)
          : .65 + .7 * grainNoise(x, y, stroke.seed) : 1;
        const amount = falloff * stamp.pressure * (transfers?.[stampIndex - from]?.scale ?? stroke.load) * .18 * grain;
        const retention = Math.max(0, 1 - falloff * stamp.pressure * .55);
        if (field && (!stroke.material || stroke.mode === 'erase')) field[i] = stroke.mode === 'erase' ? field[i]! * retention : field[i]! + amount;
        if (material) {
          const offset = i * 4;
          if (stroke.mode === 'erase') {
            let removed = 0;
            for (let c = 0; c < 3; c++) { const old = material[offset + c]!; material[offset + c] = old * retention; if (c < 2) removed += old - material[offset + c]!; }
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
    this.flowConfig = structuredClone(flowEvents(look));
    this.flowTiles = new Map(this.flowConfig.length ? buildPaintLayout(this.size, this.mask, look.layers).tiles.map(tile => [tile.id, tile]) : []);
  }
  checkpoint(look: MakeupLook) {
    if (this.tick !== ('simulation' in look ? look.simulation.tick : 0)) throw new Error('Horloge du checkpoint incohérente.');
    return captureCPUCheckpoint(this.size, this.mask, look, this.fields, this.materialFields, this.brushFields);
  }
  restoreCheckpoint(look: MakeupLook, value: PaintCheckpoint) {
    validateCheckpoint(value, look, buildPaintLayout(this.size, this.mask, look.layers));
    this.reset();
    this.configureSimulation(look);
    value.brush?.productIds.forEach((id, i) => this.brushFields.set(id, value.brush!.values.slice(i * 8, i * 8 + 8)));
    for (const tile of value.layout.tiles) {
      const scalar = value.scalar.subarray(tile.offset, tile.offset + tile.width * tile.height);
      const material = value.material.subarray(tile.offset * 4, (tile.offset + tile.width * tile.height) * 4);
      const field = scalar.some(v => v !== 0) ? this.field(tile.id) : null;
      const film = material.some(v => v !== 0) ? new Float32Array(this.size * this.size * 4) : null;
      if (film) {
        this.materialFields.set(tile.id, film);
        const layer = look.layers.find(layer => layer.id === tile.id)!;
        this.materialProducts.set(tile.id, look.products.find(product => product.id === layer.productId)!);
      }
      for (let y = 0; y < tile.height; y++) for (let x = 0; x < tile.width; x++) {
        const a = (tile.y + y) * this.size + tile.x + x, b = y * tile.width + x;
        if (field) field[a] = scalar[b]!;
        if (film) for (let c = 0; c < 4; c++) film[a * 4 + c] = material[b * 4 + c]!;
      }
    }
    this.tick = value.tick;
  }
  advanceToTick(tick: number) {
    if (!Number.isSafeInteger(tick) || tick < this.tick || tick > 108000) throw new Error('Temps matière invalide ou décroissant.');
    if (!this.materialFields.size) { this.tick = tick; return; }
    for (const interval of flowIntervals(this.tick, tick, this.flowConfig)) {
      if (interval.flow) {
        this.flowScratch ??= new Float32Array(this.size * this.size * 4);
        for (const [id, data] of this.materialFields) flowLayer(data, this.flowScratch, this.flowTiles.get(id)!, this.size, this.mask, this.materialProducts.get(id)!);
      } else this.dry((interval.tick - this.tick) / FILM_HZ);
      this.tick = interval.tick;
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
  materialTotals() {
    const result = emptyMaterialTotals();
    for (const data of this.materialFields.values()) for (let i = 0; i < data.length; i += 4) {
      result.pigment += data[i]!; result.binder += data[i + 1]!; result.vehicle += data[i + 2]!; result.released += data[i + 3]! - data[i + 2]!;
    }
    for (const key of Object.keys(result) as (keyof typeof result)[]) result[key] /= this.size * this.size;
    result.released = Math.max(0, result.released);
    return result;
  }
  mass(layerId?: string): number {
    let total = 0;
    for (const [id, field] of this.fields) if (!layerId || id === layerId) for (let i = 0; i < field.length; i++) total += field[i]!;
    for (const [id, field] of this.materialFields) if (!layerId || id === layerId) for (let i = 0; i < field.length; i += 4) total += field[i]! + field[i + 1]! + field[i + 2]!;
    return total / (this.size * this.size);
  }
  /**
   * Overlay output is affine in the native skin rg, per channel: color + transmit·rg / (1 − color·rg·km),
   * where km = 1 only for pigment-km-v1 (film reflectance and squared transmittance).
   */
  compose(look: MakeupLook, base: [number, number, number] = [.52, .40, .32], lip: [number, number, number] = [.43, .25, .23], overlay = false, model: PigmentModel = 'alpha') {
    const { color, surface, transmit } = this, km = model === 'pigment-km-v1';
    const layers = [...look.layers].sort((a, b) => a.order - b.order).filter(l => l.visible);
    const prepared = layers.map(layer => { const product = look.products.find(p => p.id === layer.productId)!;
      return { layer, field: this.fields.get(layer.id), material: this.materialFields.get(layer.id), product, profile: filmProfile(product), optics: kmCoefficients(product) }; });
    const k = [0, 0, 0], s = [0, 0, 0];
    for (let i = 0; i < this.size * this.size; i++) {
      if (!this.mask[i]) {
        for (let c = 0; c < 3; c++) color[i * 4 + c] = overlay ? 0 : Math.round(base[c]! * 255);
        color[i * 4 + 3] = overlay ? 0 : 255;
        surface[i * 4] = 0; surface[i * 4 + 1] = overlay ? 0 : 148;
        surface[i * 4 + 2] = overlay ? 255 : 0; surface[i * 4 + 3] = 0;
        transmit.fill(255, i * 4, i * 4 + 3); transmit[i * 4 + 3] = 0;
        continue;
      }
      // Overlay encodes affine composition: tint + nativeColor * transmittance,
      // roughnessOffset + nativeRoughness * roughnessTransmittance. UV0 stays on GPU.
      const rgb = overlay ? [0, 0, 0] : [...base]; let roughness = overlay ? 0 : .58, gloss = 0;
      let transmittance = 1, roughnessTransmittance = 1;
      if (!overlay && (this.mask[i] === 3 || this.mask[i] === 4)) { rgb[0] = lip[0]; rgb[1] = lip[1]; rgb[2] = lip[2]; roughness = .5; }
      k.fill(0); s.fill(0); let poreFill = 0, powder = 0, uncovered = 1;
      for (const { layer, field, material, product, profile, optics } of prepared) {
        const amount = field?.[i] ?? 0, pigment = material?.[i * 4] ?? 0, binder = material?.[i * 4 + 1] ?? 0, vehicle = material?.[i * 4 + 2] ?? 0;
        const thickness = pigment + binder + vehicle, total = amount + thickness;
        if (!total) continue;
        const alpha = (1 - Math.exp(-amount * 2.3 - pigment * profile.absorption)) * layer.opacity;
        const coverage = (1 - Math.exp(-total * 2.3)) * layer.opacity;
        const wet = wetFraction(vehicle, thickness, profile.vehicle), fraction = thickness / Math.max(total, 1e-12);
        const targetRoughness = thickness > 0 ? Math.min(.98, product.parameters.roughness + profile.dryRoughness * (1 - wet) * fraction) : product.parameters.roughness;
        roughnessTransmittance *= 1 - coverage;
        roughness += (targetRoughness - roughness) * coverage;
        if (product.family === 'powder') powder = Math.max(powder, coverage); else poreFill = Math.max(poreFill, coverage);
        if (product.family !== 'gloss') uncovered *= 1 - alpha;
        if (product.family === 'gloss') { gloss = Math.max(gloss, coverage * (1 - fraction * (1 - product.parameters.specular * (.35 + .65 * wet)))); }
        else if (km) {
          const depth = (amount * 2.3 + pigment * profile.absorption) * layer.opacity;
          for (let c = 0; c < 3; c++) { k[c] = k[c]! + depth * optics.absorption[c]!; s[c] = s[c]! + depth * optics.scattering[c]!; }
        } else {
          transmittance *= 1 - alpha;
          for (let c = 0; c < 3; c++) rgb[c] = rgb[c]! * (1 - alpha) + product.parameters.opticalTintLinear[c]! * alpha;
        }
      }
      if (km) for (let c = 0; c < 3; c++) {
        if (overlay) {
          const film = kmLayer(k[c]!, s[c]!); rgb[c] = film.reflectance; transmit[i * 4 + c] = Math.round(film.transmittance ** 2 * 255);
        } else rgb[c] = kmOver(k[c]!, s[c]!, rgb[c]!);
      } else transmit.fill(Math.round(transmittance * 255), i * 4, i * 4 + 3);
      // Alpha channels carry the makeup seen by the skin (skin-shading-v1): powder, pigment coverage, pore fill.
      transmit[i * 4 + 3] = Math.round(powder * 255);
      for (let c = 0; c < 3; c++) color[i * 4 + c] = Math.round(Math.max(0, Math.min(1, rgb[c]!)) * 255);
      // Pigment coverage 1 − Π(1 − α): the historical alpha-overlay transmittance, now kept for both models.
      color[i * 4 + 3] = overlay ? Math.round((1 - uncovered) * 255) : 255;
      surface.set([Math.round(gloss * 255), Math.round(roughness * 255), overlay ? Math.round(roughnessTransmittance * 255) : 0, Math.round(poreFill * 255)], i * 4);
    }
    return { color, surface, transmit };
  }
}

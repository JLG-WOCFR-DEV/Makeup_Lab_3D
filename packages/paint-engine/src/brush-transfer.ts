import { footprintArea, footprintReach } from '../../domain/src/skin-width';
import type { SurfaceGrid } from './surface-contact';
import { contactKernel } from './contact';
import type { BrushStroke, CosmeticProduct } from '../../domain/src';
import { mascaraProfileWeight } from '../../domain/src/mascara-profile';
import { uniformGrid, type LayerGrid } from './grid';
import { grainNoise, type Stamp } from './stamps';

/** Versioned normalized UV-area budget. This is not a mass in grams. */
export function brushCapacity(product: CosmeticProduct) {
  return product.family === 'powder' ? 0.004 : product.family === 'cream' ? 0.0025 : 0.003;
}
export interface BrushTransferReport {
  strokeId: string;
  initialReserve: number;
  remaining: number;
  capacity: number;
  transferred: number;
  stamps: number;
}

/** Plans only a scalar tool budget from an immutable mask, never reads paint fields.
 * CPU reference and GPU deposition use the same coefficients. GPU face state stays authoritative.
 */
export class FiniteBrushPlan {
  private remainingMass: number;
  private nextStamp = 0;
  private transferred = 0;
  readonly capacity: number;
  private grid: LayerGrid;
  private surfaces: SurfaceGrid[];
  constructor(
    size: number,
    mask: Uint8Array,
    region: number,
    private stroke: BrushStroke,
    private product: CosmeticProduct,
    grid?: LayerGrid,
    surfaces?: SurfaceGrid[],
  ) {
    this.grid = grid ?? uniformGrid(size, mask);
    this.surfaces = surfaces ?? [{ region, grid: this.grid }];
    if (!stroke.transfer || stroke.mode !== 'deposit') throw new Error('Transfert fini de dépôt attendu.');
    this.capacity = brushCapacity(product);
    this.remainingMass = stroke.load * this.capacity;
  }
  append(stamps: Stamp[], from = 0, end = stamps.length) {
    if (from !== this.nextStamp) throw new Error('Le budget du pinceau doit suivre les empreintes dans l’ordre.');
    const planned: { stamp: Stamp; scale: number }[] = [];
    for (let i = from; i < end; i++) {
      const stamp = stamps[i]!;
      if (this.remainingMass === 0 || (i === 0 && this.stroke.surface?.continuation)) {
        planned.push({ stamp, scale: 0 });
        continue;
      }
      // First touch is one reference pulse; later pulses use distance-resampled timestamps.
      // Bound pauses to 50 ms; this solver does not paint while the pointer is stationary.
      const dt = i === 0 ? 1 / 60 : Math.min(0.05, Math.max(1 / 240, (stamp.tMs - stamps[i - 1]!.tMs) / 1000));
      let kernelMass = 0;
      for (const { region, grid: g } of this.surfaces) {
        const resolution = g.resolution,
          radius = this.stroke.radiusUV * resolution;
        const cx = stamp.uv.u * resolution,
          cy = (1 - stamp.uv.v) * resolution;
        const contact = this.stroke.contact && contactKernel(this.stroke.contact, stamp, this.stroke.radiusUV, g);
        const [reachX, reachY] = footprintReach(stamp, radius);
        let gridMass = 0;
        for (
          let y = Math.max(g.y0, Math.floor(cy - reachY));
          y <= Math.min(g.y0 + g.height - 1, Math.ceil(cy + reachY));
          y++
        ) {
          for (
            let x = Math.max(g.x0, Math.floor(cx - reachX));
            x <= Math.min(g.x0 + g.width - 1, Math.ceil(cx + reachX));
            x++
          ) {
            if (g.mask[(y - g.y0) * g.width + x - g.x0] !== region) continue;
            const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy) / radius;
            if (d >= 1 && !stamp.footprint) continue;
            const powder = this.product.family === 'powder';
            const grain = powder
              ? 1 -
                this.product.parameters.grain +
                2 * this.product.parameters.grain * grainNoise(x, y, this.stroke.seed)
              : 1;
            gridMass += (contact ? contact(x, y) : Math.pow(1 - d * d, powder ? 2.8 : 0.7)) * grain;
          }
        }
        // brush-contact-v4 : la réserve se vide au millimètre carré de peau, pas à l'aire d'atlas.
        kernelMass += gridMass / (resolution * resolution * footprintArea(stamp));
      }
      const progressive =
        this.stroke.transfer!.model === 'finite-brush-v2' &&
        this.product.family !== 'gloss' &&
        !['liner', 'lip', 'brow-pencil', 'spoolie'].includes(this.stroke.contact?.brush ?? '')
          ? 0.35
          : 1;
      // mascara-profile-v1 : part déposée selon la distance au départ du geste (racines), dans l'îlot des cils.
      const profile = this.stroke.transfer!.profile
        ? mascaraProfileWeight(Math.hypot(stamp.uv.u - stamps[0]!.uv.u, stamp.uv.v - stamps[0]!.uv.v))
        : 1;
      let scale =
        profile *
        progressive *
        this.stroke.transfer!.flow *
        dt *
        60 *
        this.product.parameters.adhesion *
        (this.remainingMass / this.capacity);
      const unitMass = kernelMass * 0.18 * stamp.pressure;
      const requested = unitMass * scale;
      if (unitMass > 0 && this.remainingMass > 0) {
        // v1 empties its last 1% on the next touch. v2 keeps its natural rate to avoid a terminal spot.
        const used =
          this.stroke.transfer!.model === 'finite-brush-v1' && this.remainingMass <= this.capacity * 0.01
            ? this.remainingMass
            : Math.min(this.remainingMass, requested);
        scale = used / unitMass;
        this.remainingMass -= used;
        this.transferred += used;
      } else scale = 0;
      planned.push({ stamp, scale });
    }
    this.nextStamp = end;
    return planned;
  }
  get report(): BrushTransferReport {
    return {
      strokeId: this.stroke.id,
      initialReserve: this.stroke.load,
      remaining: this.remainingMass / this.capacity,
      capacity: this.capacity,
      transferred: this.transferred,
      stamps: this.nextStamp,
    };
  }
}

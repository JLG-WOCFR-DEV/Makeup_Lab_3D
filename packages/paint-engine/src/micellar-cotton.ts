import type { BrushStroke, CosmeticProduct } from '../../domain/src';
import { brushCapacity } from './brush-transfer';

/**
 * micellar-cotton-v1 : coton démaquillant micellaire progressif.
 * Dissout plus vite les poudres et films humides, résiste davantage aux films secs / forte adhésion (eyeliner),
 * laisse une légère traînée réaliste par prélèvement + faible redépôt, et partage la réserve nettoyable (`cleanBlender`)
 * sans modifier le schéma MakeupLook ni la gomme historique (`erase`).
 */
export const MICELLAR_COTTON = {
  model: 'micellar-cotton-v1',
  strokeIdPrefix: 'micellar-cotton-',
  /** Partage la borne `brushCapacity(product)` de `paint-f32-v2` (compatibilité stricte checkpoints & crates/makeup-core). */
  capacityMultiplier: 1,
} as const;

export const isMicellarCottonStroke = (stroke: Pick<BrushStroke, 'id' | 'mode'>): boolean =>
  stroke.mode === 'erase' && stroke.id.startsWith(MICELLAR_COTTON.strokeIdPrefix);

export const micellarStrokeId = (): string => `${MICELLAR_COTTON.strokeIdPrefix}${crypto.randomUUID()}`;

export const micellarCapacity = (product: CosmeticProduct): number =>
  brushCapacity(product) * MICELLAR_COTTON.capacityMultiplier;

export interface MicellarProfile {
  pickupRate: number;
  releaseRate: number;
  mobility: number;
  dryMobility: number;
  capacity: number;
}

/** Constantes gelées de micellar-cotton-v1, identiques sur CPU et GPU. */
export function micellarProfile(product: CosmeticProduct): MicellarProfile {
  const powder = product.family === 'powder';
  const gloss = product.family === 'gloss';
  const { adhesion, viscosity, spread } = product.parameters;
  return {
    pickupRate: powder
      ? 22 * (1 - 0.35 * adhesion)
      : gloss
        ? 18 * (1 - 0.35 * adhesion)
        : 16 * (1 - 0.55 * adhesion) * (1 - 0.35 * viscosity),
    releaseRate: (powder ? 1.8 : gloss ? 2.4 : 2.0) * (0.4 + 0.6 * spread),
    mobility: powder ? 1 : gloss ? 0.95 : 0.9 - 0.35 * viscosity,
    dryMobility: powder ? 1 : 0.18 + 0.12 * (1 - adhesion),
    capacity: micellarCapacity(product),
  };
}

export const srgbByte = (linear: number) =>
  Math.round(
    255 * Math.min(1, Math.max(0, linear <= 0.0031308 ? linear * 12.92 : 1.055 * Math.pow(linear, 1 / 2.4) - 0.055)),
  );

/** Teinte visuelle du disque de coton (blanc propre → teinte du produit prélevé selon la saturation 0..1). */
export function cottonPadTint(product: CosmeticProduct, saturation: number): string {
  const amount = Math.min(1, Math.max(0, saturation));
  const clean: [number, number, number] = [251, 249, 245];
  if (amount <= 0.005) return `rgb(${clean.join(' ')})`;
  const target: [number, number, number] =
    product.family === 'gloss'
      ? [235, 232, 226]
      : (product.parameters.opticalTintLinear.map(srgbByte) as [number, number, number]);
  const weight = Math.min(0.82, Math.pow(amount, 0.65) * 0.82);
  const mixed = clean.map((c, i) => Math.round(c * (1 - weight) + target[i]! * weight));
  return `rgb(${mixed.join(' ')})`;
}

import type { MakeupLook } from '../../domain/src';
import type { AtlasMasks } from './density';
import { hasPickup, studyCapacity } from '../../domain/src';
import { buildPaintLayout, type PaintLayout } from './layout';
import { brushCapacity } from './brush-transfer';
import { toolAmount } from './pickup';

export interface ToolCheckpoint {
  model: 'brush-pickup-v1';
  productIds: string[];
  cleanCount: number;
  values: Float32Array;
}

/** Lossless sparse storage. Material channels are P, B, V, V+released. */
export interface PaintCheckpoint {
  format: 'paint-f32-v1' | 'paint-f32-v2';
  layout: PaintLayout;
  tick: number;
  strokeCount: number;
  scalar: Float32Array;
  material: Float32Array;
  brush?: ToolCheckpoint;
}
export const lookTick = (look: MakeupLook) => ('simulation' in look ? look.simulation.tick : 0);

export function validateCheckpoint(value: PaintCheckpoint, look: MakeupLook, layout?: PaintLayout) {
  if (
    value.format !== (hasPickup(look) ? 'paint-f32-v2' : 'paint-f32-v1') ||
    value.tick !== lookTick(look) ||
    value.strokeCount !== look.strokes.length ||
    !Number.isSafeInteger(value.layout.count) ||
    value.layout.count < 1 ||
    value.layout.count > studyCapacity(look).cells ||
    !Number.isSafeInteger(value.layout.size) ||
    value.layout.size < 16 ||
    value.layout.size > 1024 ||
    value.scalar.length !== value.layout.count ||
    value.material.length !== value.layout.count * 4 ||
    (layout && JSON.stringify(value.layout) !== JSON.stringify(layout))
  )
    throw new Error('Checkpoint incompatible avec l’étude ou le masque.');
  for (const field of [value.scalar, value.material])
    for (let i = 0; i < field.length; i++) {
      const amount = field[i]!; // boucle indexée : six fois plus rapide que l'itérateur sur 19 M de valeurs
      if (!Number.isFinite(amount) || amount < 0 || amount > 1_000_000)
        throw new Error('Champ de checkpoint invalide.');
    }
  for (let i = 0; i < value.material.length; i += 4) {
    if (value.material[i + 3]! + 1e-7 < value.material[i + 2]!) throw new Error('Bilan du checkpoint invalide.');
  }
  if (hasPickup(look)) {
    const brush = value.brush;
    if (
      !brush ||
      brush.model !== 'brush-pickup-v1' ||
      brush.cleanCount !== look.toolCleanEvents.length ||
      JSON.stringify(brush.productIds) !== JSON.stringify(look.products.map(product => product.id)) ||
      brush.values.length !== look.products.length * 8
    )
      throw new Error('Réserve de checkpoint incompatible.');
    for (const amount of brush.values)
      if (!Number.isFinite(amount) || amount < 0 || amount > 1_000_000) throw new Error('Champ de réserve invalide.');
    for (let i = 0; i < look.products.length; i++)
      if (toolAmount(brush.values, i * 8) > brushCapacity(look.products[i]!) + 1e-8)
        throw new Error('Capacité de l’estompeur dépassée.');
  } else if (value.brush) throw new Error('Réserve absente du format historique.');
}

/**
 * The same state on a look that gained layers or products (layer-allocation-v1): every field keeps its
 * bits under its tile id, new tiles and reserves stay at zero.
 */
export function adaptCheckpoint(value: PaintCheckpoint, look: MakeupLook, layout: PaintLayout): PaintCheckpoint {
  const productIds = look.products.map(product => product.id);
  if (
    JSON.stringify(value.layout) === JSON.stringify(layout) &&
    (!value.brush || JSON.stringify(value.brush.productIds) === JSON.stringify(productIds))
  )
    return value;
  const scalar = new Float32Array(layout.count),
    material = new Float32Array(layout.count * 4);
  // Nul au bit près (un -0 refuse l'adaptation, le rejeu complet reste le recours).
  const empty = (values: Float32Array) =>
    new Uint32Array(values.buffer, values.byteOffset, values.length).every(entry => entry === 0);
  for (const tile of value.layout.tiles) {
    const target = layout.tiles.find(candidate => candidate.id === tile.id),
      cells = tile.width * tile.height;
    // shade-swap-v1 renomme les calques d'un produit : un calque disparu dont les champs sont nuls (le préfixe ne l'atteint
    // pas) n'apporte rien, la nouvelle disposition part déjà de zéro. Une tuile non nulle reste refusée.
    if (
      !target &&
      empty(value.scalar.subarray(tile.offset, tile.offset + cells)) &&
      empty(value.material.subarray(tile.offset * 4, (tile.offset + cells) * 4))
    )
      continue;
    if (!target || target.width !== tile.width || target.height !== tile.height)
      throw new Error('Calque absent de la nouvelle disposition.');
    scalar.set(value.scalar.subarray(tile.offset, tile.offset + cells), target.offset);
    material.set(value.material.subarray(tile.offset * 4, (tile.offset + cells) * 4), target.offset * 4);
  }
  const source = value.brush;
  const values = source && new Float32Array(productIds.length * 8);
  source?.productIds.forEach((id, i) => {
    const at = productIds.indexOf(id);
    if (at < 0 && empty(source.values.subarray(i * 8, i * 8 + 8))) return;
    if (at < 0) throw new Error('Produit absent de la nouvelle étude.');
    values!.set(source.values.subarray(i * 8, i * 8 + 8), at * 8);
  });
  return {
    ...value,
    layout,
    scalar,
    material,
    ...(source ? { brush: { ...source, productIds, values: values! } } : {}),
  };
}

/** CPU fields live on the whole atlas grid, or on their own tile when the layout gives it a resolution. */
export function captureCPUCheckpoint(
  size: number,
  mask: Uint8Array,
  look: MakeupLook,
  fields: Map<string, Float32Array>,
  materials: Map<string, Float32Array>,
  tools = new Map<string, Float32Array>(),
  density?: AtlasMasks['density'],
): PaintCheckpoint {
  const layout = buildPaintLayout(size, mask, look.layers, density);
  const scalar = new Float32Array(layout.count),
    material = new Float32Array(layout.count * 4);
  for (const tile of layout.tiles) {
    const source = fields.get(tile.id),
      film = materials.get(tile.id);
    for (let y = 0; y < tile.height; y++)
      for (let x = 0; x < tile.width; x++) {
        const a = tile.resolution === undefined ? (tile.y + y) * size + tile.x + x : y * tile.width + x,
          b = tile.offset + y * tile.width + x;
        scalar[b] = source?.[a] ?? 0;
        for (let c = 0; c < 4; c++) material[b * 4 + c] = film?.[a * 4 + c] ?? 0;
      }
  }
  let brush: ToolCheckpoint | undefined;
  if (hasPickup(look)) {
    const values = new Float32Array(look.products.length * 8);
    look.products.forEach((product, i) => {
      if (tools.has(product.id)) values.set(tools.get(product.id)!, i * 8);
    });
    brush = {
      model: 'brush-pickup-v1',
      productIds: look.products.map(product => product.id),
      cleanCount: look.toolCleanEvents.length,
      values,
    };
  }
  const value: PaintCheckpoint = {
    format: brush ? 'paint-f32-v2' : 'paint-f32-v1',
    layout,
    tick: lookTick(look),
    strokeCount: look.strokes.length,
    scalar,
    material,
    ...(brush ? { brush } : {}),
  };
  validateCheckpoint(value, look, layout);
  return value;
}

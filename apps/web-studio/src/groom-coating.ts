import type { CanonicalUV, FaceRegion, MakeupLook } from '../../../packages/domain/src';
import type { PaintAtlas } from '../../../packages/paint-engine/src/atlas';
import { filmProfile } from '../../../packages/paint-engine/src/film';
import { tileIndex, tileResolution, type PaintLayout } from '../../../packages/paint-engine/src/layout';

export interface FiberCoating { coverage: number; dry: number; kind: 'gel' | 'mascara' }
/** Une pellicule mince peut déjà tenir le poil ; sensibilité mécanique distincte de l’opacité. */
export const GROOM_COATING = { model: 'fiber-groom-v2', binderExtinction: 24 } as const;
export type GroomCoating = (uv: CanonicalUV, region: FaceRegion) => FiberCoating;
export const bareCoating: GroomCoating = () => ({ coverage: 0, dry: 0, kind: 'gel' });
type ReadCell = (id: string, uv: CanonicalUV) => { legacy: number; pigment: number; binder: number; vehicle: number };

function reader(look: MakeupLook, cell: ReadCell): GroomCoating {
  const layers = look.layers.filter(layer => layer.visible && layer.opacity > 0).flatMap(layer => {
    const product = look.products.find(product => product.id === layer.productId)!;
    const kind = product.browCosmetic?.kind === 'gel' ? 'gel' : product.surfaceCosmetic?.kind === 'mascara' ? 'mascara' : null;
    return kind ? [{ ...layer, kind, profile: filmProfile(product) }] : [];
  });
  return (uv, region) => {
    let uncovered = 1, dryness = 0, weight = 0;
    let kind: FiberCoating['kind'] = region.endsWith('Eyelashes') ? 'mascara' : 'gel';
    for (const layer of layers) if (layer.region === region) {
      const field = cell(layer.id, uv), coverage = (1 - Math.exp(-GROOM_COATING.binderExtinction * (field.legacy + field.binder))) * layer.opacity;
      const initialVehicle = field.binder * layer.profile.vehicle / Math.max(layer.profile.binder, 1e-8);
      const dry = 1 - (initialVehicle > 0 ? Math.min(1, field.vehicle / initialVehicle) : 0);
      uncovered *= 1 - coverage; dryness += dry * coverage; weight += coverage; kind = layer.kind as FiberCoating['kind'];
    }
    return { coverage: 1 - uncovered, dry: weight ? dryness / weight : 0, kind };
  };
}

/** Lecture seule des champs autoritaires ; aucun budget ni transfert n’est décidé ici. */
export function gpuGroomCoating(look: MakeupLook, layout: PaintLayout, scalar: Float32Array, material: Float32Array): GroomCoating {
  const tiles = new Map(layout.tiles.map(tile => [tile.id, tile]));
  return reader(look, (id, uv) => {
    const tile = tiles.get(id)!, resolution = tileResolution(tile, layout.size);
    const index = tileIndex(tile, Math.floor(uv.u * resolution - 1e-3), Math.floor((1 - uv.v) * resolution - 1e-3));
    return index === null ? { legacy: 0, pigment: 0, binder: 0, vehicle: 0 } : { legacy: scalar[index] ?? 0, pigment: material[index * 4] ?? 0, binder: material[index * 4 + 1] ?? 0, vehicle: material[index * 4 + 2] ?? 0 };
  });
}
export function cpuGroomCoating(look: MakeupLook, atlas: PaintAtlas): GroomCoating {
  return reader(look, (id, uv) => {
    const grid = atlas.gridOf(id), x = Math.floor(uv.u * grid.resolution - 1e-3) - grid.x0, y = Math.floor((1 - uv.v) * grid.resolution - 1e-3) - grid.y0;
    const index = y * grid.width + x, scalar = atlas.fields.get(id), material = atlas.materialFields.get(id);
    return x < 0 || y < 0 || x >= grid.width || y >= grid.height ? { legacy: 0, pigment: 0, binder: 0, vehicle: 0 } : { legacy: scalar?.[index] ?? 0, pigment: material?.[index * 4] ?? 0, binder: material?.[index * 4 + 1] ?? 0, vehicle: material?.[index * 4 + 2] ?? 0 };
  });
}

import {
  allocationRefusal,
  cellTable,
  primaryRegions,
  studyCapacity,
  type CosmeticProduct,
  type FaceRegion,
  type MakeupLook,
} from '../../../packages/domain/src';
import { allowsPaintRegion, canExtendSkin, hasOuterSkin, outerSkinLook } from '../../../packages/domain/src/outer-skin';

/** Une première réservation périphérique utilise la table du masque vers lequel l'étude va évoluer. */
export function allocationTable(look: MakeupLook, regions: readonly FaceRegion[]) {
  return cellTable(
    regions.includes('outerSkin') && !hasOuterSkin(look) && canExtendSkin(look) ? outerSkinLook(look) : look,
  );
}

export class HoverReservations {
  private layers: MakeupLook['layers'] | undefined;
  private attempts = new Set<string>();

  take(look: MakeupLook, product: CosmeticProduct, touched: readonly FaceRegion[], mirror: FaceRegion | null) {
    // L'import, la restauration et une nouvelle trousse remplacent la liste des calques.
    if (this.layers !== look.layers) {
      this.attempts.clear();
      this.layers = look.layers;
    }
    const owned = (zone: FaceRegion) =>
      look.layers.some(layer => layer.productId === product.id && layer.region === zone);
    const under = touched.filter(zone => !owned(zone));
    if (mirror && !under.includes(mirror) && allowsPaintRegion(product, mirror) && !owned(mirror)) under.push(mirror);
    if (!under.length) return;

    const usual = [...new Set([...under, ...primaryRegions(product).filter(zone => !owned(zone))])];
    const table = allocationTable(look, usual),
      capacity = studyCapacity(look);
    // Préparer les zones usuelles seulement dans la première moitié du budget.
    // La zone sous le pinceau et son miroir peuvent employer toute la capacité déjà ouverte.
    const headroom = { layers: Math.floor(capacity.layers / 2), cells: Math.floor(capacity.cells / 2) };
    const wanted = [usual, under].find(
      zones => !allocationRefusal(look.layers, product.id, zones, table, zones === usual ? headroom : capacity),
    );
    if (!wanted) return;
    const key = product.id + '|' + [...wanted].sort().join(',');
    if (this.attempts.has(key)) return;
    this.attempts.add(key);
    return wanted;
  }
}

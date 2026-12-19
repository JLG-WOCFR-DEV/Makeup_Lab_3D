import type { CosmeticProduct, FaceRegion, MakeupLayer, MakeupLook } from '../../../packages/domain/src';
import { REGION_LABELS } from '../../../packages/domain/src';

/**
 * layer-session-v1 (OP-10) : corriger un détail sans refaire le look.
 *
 * Isoler une zone et essayer une teinte ne touchent jamais l'étude : `display()` en dérive une copie d'affichage, et
 * quitter l'aperçu revient à afficher l'étude elle-même. Verrous et liaison gauche/droite vivent le temps de la
 * session : ni look, ni projet, ni préférence. Seule l'opacité écrit dans les calques ; chaque réglage garde ses
 * valeurs d'avant et s'annule à sa place parmi les gestes, des deux côtés à la fois quand ils sont liés.
 */
export interface LayerSessionView {
  isolated: readonly string[] | null;
  shade: { productId: string; shadeId: string; label: string } | null;
  lockedProducts: readonly string[];
  lockedRegions: readonly FaceRegion[];
  linked: boolean;
}
export type LayerLock = { productId: string } | { region: FaceRegion };
interface OpacityEdit {
  /** Position dans l'historique des gestes : le réglage ne s'annule qu'une fois les gestes suivants annulés. */
  key: string;
  before: Map<string, number>;
  after: Map<string, number>;
}
type Preview = { isolated: readonly string[] | null; shade: { productId: string; shade: CosmeticProduct } | null };

const MAX_EDITS = 200;

/** Zone symétrique (joue, paupière, sourcil, cils), ou null pour une zone centrale. */
export function mirrorRegion(region: FaceRegion): FaceRegion | null {
  if (region.startsWith('left')) return `right${region.slice(4)}` as FaceRegion;
  if (region.startsWith('right')) return `left${region.slice(5)}` as FaceRegion;
  return null;
}
/** Le calque et, s'il existe, celui du même produit de l'autre côté du visage. */
export function linkedLayers(layers: readonly MakeupLayer[], layer: MakeupLayer): MakeupLayer[] {
  const other = mirrorRegion(layer.region);
  const twin = other && layers.find(entry => entry.productId === layer.productId && entry.region === other);
  return twin ? [layer, twin] : [layer];
}
/** Dernière action du journal : deux états de même clé ont le même maquillage posé. */
export function journalKey(look: MakeupLook) {
  return [
    look.strokes.at(-1)?.id ?? '',
    'toolCleanEvents' in look ? look.toolCleanEvents.length : 0,
    'shadeSwaps' in look ? look.shadeSwaps.length : 0,
    'faceGems' in look ? look.faceGems.length : 0,
  ].join('|');
}

export class LayerSession {
  private preview: Preview = { isolated: null, shade: null };
  private products = new Set<string>();
  private regions = new Set<FaceRegion>();
  private edits: OpacityEdit[] = [];
  private undone: OpacityEdit[] = [];
  /** Vrai pendant un même glisser de curseur : ses valeurs successives ne font qu'un réglage. */
  private open = false;
  linked = false;
  private shownKey = '';
  private shown!: LayerSessionView;

  get previewing() {
    return !!this.preview.isolated || !!this.preview.shade;
  }
  /** Étude telle qu'affichée ; l'étude elle-même (même objet) quand rien n'est isolé ni essayé. */
  display(look: MakeupLook): MakeupLook {
    const { isolated, shade } = this.preview;
    if (!isolated && !shade) return look;
    const kept = isolated && new Set(isolated);
    return {
      ...look,
      ...(kept && { layers: look.layers.map(layer => ({ ...layer, visible: kept.has(layer.id) })) }),
      ...(shade && {
        products: look.products.map(product =>
          product.id === shade.productId ? { ...product, parameters: shade.shade.parameters } : product,
        ),
      }),
    } as MakeupLook;
  }
  isolate(look: MakeupLook, ids: readonly string[] | null) {
    const known = ids?.filter(id => look.layers.some(layer => layer.id === id));
    this.preview = { ...this.preview, isolated: known?.length ? known : null };
  }
  tryShade(productId: string, shade: CosmeticProduct | null) {
    this.preview = { ...this.preview, shade: shade && { productId, shade } };
  }
  /** Quitte isolement et essai de teinte ; rend l'état quitté, ou null s'il n'y en avait pas. */
  endPreview(): Preview | null {
    if (!this.previewing) return null;
    const left = this.preview;
    this.preview = { isolated: null, shade: null };
    return left;
  }
  resume(preview: Preview) {
    this.preview = preview;
  }

  lock(target: LayerLock, locked: boolean) {
    const held: Set<string> = 'productId' in target ? this.products : this.regions,
      value = 'productId' in target ? target.productId : target.region;
    if (locked) held.add(value);
    else held.delete(value);
  }
  isLocked(layer: Pick<MakeupLayer, 'productId' | 'region'>) {
    return this.products.has(layer.productId) || this.regions.has(layer.region);
  }
  /** Raison lisible du blocage, ou null : elle remplace le nom de la zone sous le pinceau. */
  refusal(productId: string, region: FaceRegion): string | null {
    if (this.products.has(productId)) return 'Produit verrouillé : ouvrez Calques pour le déverrouiller.';
    if (this.regions.has(region))
      return `${REGION_LABELS[region]} : zone verrouillée, ouvrez Calques pour la déverrouiller.`;
    return null;
  }

  /** Règle l'opacité d'un calque et de son jumeau s'ils sont liés ; un côté verrouillé garde la sienne. */
  setOpacity(look: MakeupLook, id: string, value: number): MakeupLayer[] {
    const layer = look.layers.find(entry => entry.id === id);
    if (!layer || this.isLocked(layer)) return [];
    const targets = (this.linked ? linkedLayers(look.layers, layer) : [layer]).filter(entry => !this.isLocked(entry));
    const changed = targets.filter(entry => entry.opacity !== value);
    if (!changed.length) return [];
    const key = journalKey(look),
      last = this.edits.at(-1);
    let edit = this.open && last?.key === key ? last : null;
    if (!edit || targets.some(entry => !edit!.before.has(entry.id))) {
      edit = { key, before: new Map(targets.map(entry => [entry.id, entry.opacity])), after: new Map() };
      this.edits.push(edit);
      if (this.edits.length > MAX_EDITS) this.edits.shift();
    }
    this.open = true;
    this.undone = [];
    for (const entry of targets) {
      entry.opacity = value;
      edit.after.set(entry.id, value);
    }
    return changed;
  }
  /** Fin du glisser : le prochain réglage sera un pas d'annulation à part. */
  commit() {
    this.open = false;
  }
  canUndo(look: MakeupLook) {
    return this.edits.at(-1)?.key === journalKey(look);
  }
  canRedo(look: MakeupLook) {
    return this.undone.at(-1)?.key === journalKey(look);
  }
  undo(look: MakeupLook) {
    return this.restore(look, this.edits, this.undone, 'before');
  }
  redo(look: MakeupLook) {
    return this.restore(look, this.undone, this.edits, 'after');
  }
  private restore(look: MakeupLook, from: OpacityEdit[], to: OpacityEdit[], side: 'before' | 'after') {
    this.open = false;
    const edit = from.at(-1);
    if (edit?.key !== journalKey(look)) return false;
    from.pop();
    to.push(edit);
    for (const layer of look.layers) layer.opacity = edit[side].get(layer.id) ?? layer.opacity;
    return true;
  }
  /**
   * Une nouvelle action ferme la branche rétablie. Les réglages posés après un geste disparu (retour dans l'historique,
   * zone effacée) ne s'annulent plus : sans ce tri, ils masqueraient les réglages antérieurs.
   */
  clearRedo(look: MakeupLook) {
    this.undone = [];
    this.open = false;
    const strokes = new Set(look.strokes.map(stroke => stroke.id)),
      now = journalKey(look).split('|').slice(1).map(Number);
    this.edits = this.edits.filter(({ key }) => {
      const [stroke, ...counts] = key.split('|');
      return (!stroke || strokes.has(stroke)) && counts.every((count, i) => Number(count) <= now[i]!);
    });
  }
  /** Une teinte remplacée renomme le produit et ses calques : verrous et réglages annulables suivent. */
  rename(from: string, to: string) {
    const layerId = (id: string) =>
      id.startsWith(`${from}-`) && id.slice(from.length + 1) in REGION_LABELS ? to + id.slice(from.length) : id;
    const renamed = (values: Map<string, number>) => new Map([...values].map(([id, value]) => [layerId(id), value]));
    for (const edit of [...this.edits, ...this.undone]) {
      edit.before = renamed(edit.before);
      edit.after = renamed(edit.after);
    }
    if (this.products.delete(from)) this.products.add(to);
  }
  /** Nouvelle étude : rien de la précédente ne s'applique. La liaison gauche/droite, un choix d'outil, reste. */
  reset() {
    this.preview = { isolated: null, shade: null };
    this.products.clear();
    this.regions.clear();
    this.edits = [];
    this.undone = [];
    this.open = false;
  }
  /** Même objet tant que rien ne change : l'interface ne se redessine pas à chaque image. */
  view(): LayerSessionView {
    const { isolated, shade } = this.preview;
    const next: LayerSessionView = {
      isolated,
      shade: shade && { productId: shade.productId, shadeId: shade.shade.id, label: shade.shade.label },
      lockedProducts: [...this.products],
      lockedRegions: [...this.regions],
      linked: this.linked,
    };
    const key = JSON.stringify(next);
    if (key !== this.shownKey) {
      this.shownKey = key;
      this.shown = next;
    }
    return this.shown;
  }
}

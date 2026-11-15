import { lazy, Suspense, useMemo, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, PackageOpen } from 'lucide-react';
import { sourceProductId, type CosmeticProduct } from '../../../packages/domain/src';
import { PRODUCT_COLLECTIONS, type CollectionItem, type ProductCollection } from './product-collections';
import { productSwatch } from './kit';
import { eyelashSettings, type EyelashSettings, type EyelashStyleId } from './eyelash-styles';
import './product-collections.css';

const Viewer = lazy(() => import('./CollectionViewer'));
interface Props {
  products: CosmeticProduct[]; activeId: string; ready: boolean; canChangeKit: boolean; canAddProducts: boolean;
  eyelashes?: EyelashSettings;
  onProduct: (id: string) => void; onAdd: (id: string) => Promise<void>; onCompose: (id?: string) => void;
  onLashes: (id: EyelashStyleId) => void;
  /** Collections proposées à cette étape du parcours ; toutes sans la liste. */
  only?: readonly string[] | null;
}
const PAGE_SIZE = 6;
export function ProductCollections(props: Props) {
  const [group, setGroup] = useState('blush'), [open, setOpen] = useState(true);
  const shown = props.only ? props.only.map(id => PRODUCT_COLLECTIONS.find(item => item.id === id)!).filter(Boolean) : PRODUCT_COLLECTIONS;
  const collection = shown.find(item => item.id === group) ?? shown[0]!;
  return <section className="product-collections" aria-label="Collections de maquillage en 3D">
    <button className="collection-heading" aria-expanded={open} aria-controls="collection-content" onClick={() => setOpen(value => !value)}><PackageOpen size={18} /><h2>Les collections</h2><span>{open ? '−' : '+'}</span></button>
    {open && <div id="collection-content">
      <label className="collection-label" htmlFor="product-collection">Parcourir en 3D</label>
      <select id="product-collection" value={collection.id} onChange={event => setGroup(event.target.value)}>{shown.map(collection => <option key={collection.id} value={collection.id}>{collection.label} · {collection.items.length}</option>)}</select>
      <CollectionBrowser key={collection.id} collection={collection} {...props} />
    </div>}
  </section>;
}

/** Présentoir, choix et teintes d'une collection, dans l'inspecteur comme sur l'étagère. */
export function CollectionBrowser({ collection, products, activeId, ready, canChangeKit, canAddProducts, eyelashes, onProduct, onAdd, onCompose, onLashes }: Props & { collection: ProductCollection }) {
  const [page, setPage] = useState(0), [inspected, setInspected] = useState('');
  const items = useMemo(() => collection.items.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE), [collection, page]);
  const item: CollectionItem = items.find(item => item.id === inspected) ?? items.find(item => products.some(product => product.id === activeId && sourceProductId(product) === item.id)) ?? items[0]!;
  const available = products.find(product => sourceProductId(product) === item.id);
  const isActive = item.lashStyle ? eyelashSettings(eyelashes).upper.style === item.lashStyle : available?.id === activeId;
  const pages = Math.ceil(collection.items.length / PAGE_SIZE);
  const select = (id: string) => setInspected(id);
  return <>
      <Suspense fallback={<p className="collection-loading" role="status">Préparation du présentoir…</p>}><Viewer items={items} selected={item.id} onSelect={select} /></Suspense>
      <CollectionChoice item={item} available={available} isActive={isActive} ready={ready} canChangeKit={canChangeKit} canAddProducts={canAddProducts} group={item.group ?? collection.id} onProduct={onProduct} onAdd={onAdd} onCompose={onCompose} onLashes={onLashes} />
      <div className="collection-swatches" role="group" aria-label={`Teintes : ${collection.label}`}>{items.map(candidate => <button key={candidate.id} aria-pressed={candidate.id === item.id} onClick={() => select(candidate.id)}>
        {candidate.product && <span className={`collection-swatch swatch-${candidate.product.family}`} style={{ background: productSwatch(candidate.product) }} aria-hidden="true" />}
        <span>{candidate.label}</span>{candidate.id === item.id && <Check size={12} aria-hidden="true" />}
      </button>)}</div>
      {pages > 1 && <div className="collection-pages"><button aria-label="Teintes précédentes" disabled={page === 0} onClick={() => { setPage(page - 1); setInspected(''); }}><ChevronLeft size={17} /></button><span>{page + 1} / {pages}</span><button aria-label="Teintes suivantes" disabled={page + 1 >= pages} onClick={() => { setPage(page + 1); setInspected(''); }}><ChevronRight size={17} /></button></div>}
  </>;
}

function collectionHint(item: CollectionItem, available: CosmeticProduct | undefined, canChangeKit: boolean, canAddProducts: boolean, group: string) {
  if (item.lashStyle) return 'Appliqués en haut. Le haut et le bas se règlent séparément dans Le rendu → Cils.';
  if (!available && canAddProducts) return 'Il rejoint la trousse aussitôt. Votre maquillage reste tel quel.';
  if (!available && !canChangeKit) return 'Cette étude garde ses produits d’origine. Celui-ci rejoindra une nouvelle étude.';
  if (available && !available.application) return 'Cette étude conserve ses zones historiques. La pose libre accompagne les nouvelles trousses.';
  if (group === 'lipstick' || group === 'gloss') return 'Application sur les lèvres uniquement.';
  if (group === 'mascara') return 'Sur les cils au goupillon, ou en couleur sur la peau du visage et du cou.';
  return 'Pose libre sur la peau du visage et du cou.';
}
function CollectionChoice({ item, available, isActive, ready, canChangeKit, canAddProducts, group, onProduct, onAdd, onCompose, onLashes }: {
  item: CollectionItem; available?: CosmeticProduct; isActive: boolean; group: string;
} & Pick<Props, 'ready' | 'canChangeKit' | 'canAddProducts' | 'onProduct' | 'onAdd' | 'onCompose' | 'onLashes'>) {
  const [adding, setAdding] = useState(false);
  const add = async () => { setAdding(true); try { await onAdd(item.id); } finally { setAdding(false); } };
  let action = canAddProducts ? 'Ajouter à la trousse' : 'Composer avec ce produit';
  if (isActive) action = 'Sélectionné';
  else if (item.lashStyle) action = 'Poser sur les cils';
  else if (available) action = 'Utiliser ce produit';
  else if (adding) action = 'Ajout en cours…';
  return <div className="collection-choice">
    <p className="collection-product-name">{item.label}</p>
    <button className="secondary-button collection-use" disabled={!ready || isActive || adding} onClick={() => {
      if (item.lashStyle) onLashes(item.lashStyle); else if (available) onProduct(available.id); else if (canAddProducts) void add(); else onCompose(item.id);
    }}>{action}</button>
    <p className="microcopy">{collectionHint(item, available, canChangeKit, canAddProducts, group)}</p>
  </div>;
}

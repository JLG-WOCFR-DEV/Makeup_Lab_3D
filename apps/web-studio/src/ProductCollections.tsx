import { useShadePreview } from './use-shade-preview';
import {
  lazy,
  Suspense,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent,
} from 'react';
import { Toolbar, ToolbarButton } from '@ui-sdk/react/toolbar';
import { Check, ChevronLeft, ChevronRight, History, PackageOpen, Star } from 'lucide-react';
import {
  recordRecentShade,
  shadeShortcuts,
  shortcutShades,
  subscribeShades,
  toggleFavoriteShade,
} from './shade-preferences';
import { sourceProductId, type CosmeticProduct } from '../../../packages/domain/src';
import { PRODUCT_COLLECTIONS, type CollectionItem, type ProductCollection } from './product-collections';
import { HelpTooltip } from './HelpTooltip';
import { COLLECTION_HELP, productHelp } from './novice-help';
import { productSwatch, swatchClass } from './kit';
import { eyelashSettings, type EyelashSettings, type EyelashStyleId } from './eyelash-styles';
import { CARNATION_NAMES, shadeFit, suggestedShade, type Carnation } from './carnation-advice';
import { catalogEntry } from '../../../packages/domain/src/catalog';
import type { GradientCollectionId } from './shade-gradient';
import './product-collections.css';

const Viewer = lazy(() => import('./CollectionViewer'));
const ShadeGradientPicker = lazy(() => import('./ShadeGradientPicker'));
const GRADIENT_COLLECTIONS = new Set<string>(['complexion', 'blush', 'powders', 'eyes', 'lipstick', 'gloss', 'brows']);
interface Props {
  onPreview?: (product: CosmeticProduct | null) => void;
  compact?: boolean;
  depositing: boolean;
  needsProduct?: boolean;
  products: CosmeticProduct[];
  activeId: string;
  ready: boolean;
  canChangeKit: boolean;
  canAddProducts: boolean;
  eyelashes?: EyelashSettings;
  onProduct: (id: string) => void;
  onAdd: (id: string) => Promise<void>;
  onCustomShade?: (collectionId: GradientCollectionId, product: CosmeticProduct) => Promise<void>;
  onCompose: (id?: string) => void;
  onLashes: (id: EyelashStyleId) => void;
  /** Collections proposées à cette étape du parcours ; toutes sans la liste. */
  only?: readonly string[] | null;
  /** Carnation du visage ouvert : badges « adapté » / « autre carnation » sur les teintes (`carnation-advice-v1`). */
  carnation?: Carnation;
  /** Studio interactif : le présentoir 3D attend ce signal pour ne pas concurrencer le démarrage. Vrai par défaut. */
  interactive?: boolean;
}
const PAGE_SIZE = 6;
const useShades = () => useSyncExternalStore(subscribeShades, shadeShortcuts, shadeShortcuts);
/**
 * Une teinte touchée devient celle du pinceau : elle rejoint l'étude si besoin (`onAdd`). Elle passe alors en tête des
 * récentes (shade-shortcuts-v1). Les faux cils et les études figées gardent leur bouton.
 */
function takeShade(
  { products, canAddProducts, onProduct, onAdd }: Pick<Props, 'products' | 'canAddProducts' | 'onProduct' | 'onAdd'>,
  id: string,
) {
  const owned = products.find(product => sourceProductId(product) === id);
  if (owned) {
    onProduct(owned.id);
    recordRecentShade(id);
  } else if (canAddProducts) {
    recordRecentShade(id);
    void onAdd(id);
  }
}
// Le nombre de colonnes varie selon la largeur de l’étagère ou de l’inspecteur.
function moveSwatchRow(event: KeyboardEvent<HTMLDivElement>) {
  if (
    event.altKey ||
    event.ctrlKey ||
    event.metaKey ||
    event.shiftKey ||
    (event.key !== 'ArrowUp' && event.key !== 'ArrowDown')
  )
    return;
  const buttons = Array.from(event.currentTarget.querySelectorAll('button'));
  const index = buttons.findIndex(button => button === event.target);
  if (index < 0) return;
  event.preventDefault();
  const columns = getComputedStyle(event.currentTarget).gridTemplateColumns.split(' ').length;
  const row = Math.floor(index / columns) + (event.key === 'ArrowUp' ? -1 : 1);
  if (row >= 0 && row * columns < buttons.length)
    buttons[Math.min(row * columns + (index % columns), buttons.length - 1)]?.focus();
}
export function ProductCollections(props: Props) {
  const previewEvents = useShadePreview(props.onPreview);
  const [group, setGroup] = useState('blush'),
    [open, setOpen] = useState(true);
  const shown = useMemo(
    () =>
      props.only
        ? props.only.map(id => PRODUCT_COLLECTIONS.find(item => item.id === id)!).filter(Boolean)
        : PRODUCT_COLLECTIONS,
    [props.only],
  );
  const collection = shown.find(item => item.id === group) ?? shown[0]!;
  const shades = useShades(),
    shortcutsLabel = useId();
  // Teinte ouverte depuis les favoris et récentes : le présentoir se place sur sa collection et sa page.
  const [jump, setJump] = useState<{ id: string; count: number } | null>(null);
  const entries = useMemo(
    () =>
      new Map(
        shown.flatMap(owner =>
          owner.items.filter(item => item.product && !item.lashStyle).map(item => [item.id, { item, owner }] as const),
        ),
      ),
    [shown],
  );
  const shortcuts = shortcutShades(shades, new Set(entries.keys()));
  const pick = (id: string) => {
    const entry = entries.get(id);
    if (!entry || !props.ready) return;
    setGroup(entry.owner.id);
    setJump(previous => ({ id, count: (previous?.count ?? 0) + 1 }));
    takeShade(props, id);
  };
  return (
    <section className="product-collections" aria-label="Collections de maquillage en 3D">
      <button
        className="collection-heading"
        aria-expanded={open}
        aria-controls="collection-content"
        onClick={() => setOpen(value => !value)}
      >
        <PackageOpen size={18} />
        <h2>Les collections</h2>
        <span>{open ? '−' : '+'}</span>
      </button>
      {props.needsProduct && (
        <div className="empty-kit-note" role="note">
          <strong>Choisissez une teinte</strong>
          <p>
            {props.canAddProducts
              ? `Touchez une teinte ci-dessous : elle se pose aussitôt sur le pinceau${props.compact ? ', et ses outils apparaissent dans Outils' : ''}.`
              : 'Choisissez un produit ci-dessous, puis « Composer avec ce produit » pour préparer une nouvelle trousse.'}
          </p>
          {!open && (
            <button className="secondary-button" onClick={() => setOpen(true)}>
              Voir les teintes
            </button>
          )}
        </div>
      )}
      {open && (
        <div id="collection-content">
          {shortcuts.length > 0 && (
            <div className="shade-shortcuts">
              <p className="collection-label" id={shortcutsLabel}>
                Favoris et récents
              </p>
              <div className="shade-shortcut-list" role="group" aria-labelledby={shortcutsLabel}>
                {shortcuts.map(({ id, favorite }) => {
                  const { item } = entries.get(id)!,
                    active =
                      props.depositing &&
                      props.products.some(product => product.id === props.activeId && sourceProductId(product) === id);
                  return (
                    <button
                      {...previewEvents(item.product, props.ready)}
                      key={id}
                      type="button"
                      disabled={!props.ready}
                      aria-pressed={active}
                      onClick={() => pick(id)}
                    >
                      <span
                        className={swatchClass('collection-swatch', item.product!)}
                        style={{ background: productSwatch(item.product!) }}
                        aria-hidden="true"
                      />
                      <span className="shade-shortcut-label">
                        {item.label}
                        <span className="sr-only">{favorite ? ', favori' : ', récent'}</span>
                      </span>
                      {favorite ? (
                        <Star className="shade-shortcut-kind is-favorite" size={12} aria-hidden="true" />
                      ) : (
                        <History className="shade-shortcut-kind" size={12} aria-hidden="true" />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
          <div className="help-heading">
            <label className="collection-label" htmlFor="product-collection">
              Parcourir en 3D
            </label>
            <HelpTooltip
              label={collection.label}
              text={
                collection.items.some(item => item.product)
                  ? `${COLLECTION_HELP[collection.id]} Survolez une teinte ou placez-y le focus pour l’essayer sur le visage. Sur écran tactile, maintenez le doigt sur la teinte.`
                  : COLLECTION_HELP[collection.id]!
              }
            />
          </div>
          <select id="product-collection" value={collection.id} onChange={event => setGroup(event.target.value)}>
            {shown.map(collection => (
              <option key={collection.id} value={collection.id}>
                {collection.label} · {collection.items.length}
              </option>
            ))}
          </select>
          <CollectionBrowser
            key={`${collection.id}:${jump?.count ?? 0}`}
            initialId={jump?.id}
            collection={collection}
            {...props}
          />
        </div>
      )}
    </section>
  );
}

/** Présentoir, choix et teintes d'une collection, dans l'inspecteur comme sur l'étagère. */
export function CollectionBrowser({
  collection,
  products,
  activeId,
  depositing,
  ready,
  canChangeKit,
  canAddProducts,
  eyelashes,
  onProduct,
  onAdd,
  onCustomShade,
  onCompose,
  onLashes,
  onPreview,
  compact = false,
  carnation,
  initialId,
  interactive = true,
}: Props & {
  collection: ProductCollection;
  /** Teinte à montrer à l'ouverture (favoris et récents) : sa page et sa fiche. */ initialId?: string;
}) {
  const previewEvents = useShadePreview(onPreview);
  const start = initialId ? collection.items.findIndex(item => item.id === initialId) : -1;
  const [page, setPage] = useState(() => Math.max(0, Math.floor(start / PAGE_SIZE))),
    [inspected, setInspected] = useState(() => (start >= 0 ? initialId! : ''));
  const { favorites } = useShades();
  const [preview, setPreview] = useState(false);
  const swatches = useRef<HTMLDivElement>(null);
  const focusNewPage = useRef(false);
  const changePage = (next: number) => {
    focusNewPage.current = true;
    setPage(next);
    setInspected('');
  };
  useLayoutEffect(() => {
    if (focusNewPage.current) swatches.current?.querySelector('button')?.focus();
    focusNewPage.current = false;
  }, [page]);
  // swatch-dots-v1 : sous le dégradé, toutes les teintes en pastilles seules ; le nom reste en infobulle et pour
  // les lecteurs d'écran, la fiche au-dessus le rappelle. Sans dégradé, la liste nommée et paginée reste.
  const dots = !!onCustomShade && GRADIENT_COLLECTIONS.has(collection.id);
  const items = useMemo(
    () => (dots ? collection.items : collection.items.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE)),
    [collection, page, dots],
  );
  const item: CollectionItem =
    items.find(item => item.id === inspected) ??
    items.find(item => products.some(product => product.id === activeId && sourceProductId(product) === item.id)) ??
    items[0]!;
  const available = products.find(product => sourceProductId(product) === item.id);
  const isActive = item.lashStyle
    ? eyelashSettings(eyelashes).upper.style === item.lashStyle
    : depositing && available?.id === activeId;
  const pages = dots ? 1 : Math.ceil(collection.items.length / PAGE_SIZE);
  // Une teinte cliquée devient la teinte du pinceau : elle rejoint l'étude si besoin. Sans cela, on voyait la nouvelle
  // teinte à droite tout en continuant à poser l'ancienne. Les faux cils et les études figées gardent leur bouton.
  const select = (id: string) => {
    if (!ready) return;
    setInspected(id);
    const chosen = collection.items.find(entry => entry.id === id);
    if (!chosen || chosen.lashStyle) return;
    takeShade({ products, canAddProducts, onProduct, onAdd }, id);
  };
  return (
    <>
      {compact && (
        <button className="text-button" aria-expanded={preview} onClick={() => setPreview(value => !value)}>
          {preview ? 'Fermer l’aperçu 3D' : 'Ouvrir l’aperçu 3D'}
        </button>
      )}
      {(!compact || preview) && (
        <Suspense
          fallback={
            <p className="collection-loading" role="status">
              Préparation du présentoir…
            </p>
          }
        >
          <Viewer items={items} selected={item.id} onSelect={select} active={interactive} />
        </Suspense>
      )}
      <CollectionChoice
        carnation={carnation}
        item={item}
        available={available}
        isActive={isActive}
        ready={ready}
        canChangeKit={canChangeKit}
        canAddProducts={canAddProducts}
        group={item.group ?? collection.id}
        onProduct={onProduct}
        onAdd={onAdd}
        onCompose={onCompose}
        onLashes={onLashes}
      />
      {onCustomShade && GRADIENT_COLLECTIONS.has(collection.id) && (
        <Suspense fallback={null}>
          <ShadeGradientPicker
            key={collection.id}
            collectionId={collection.id as GradientCollectionId}
            template={item.product}
            activeId={activeId}
            depositing={depositing}
            ready={ready}
            canAddProducts={canAddProducts}
            onPreview={onPreview}
            onApply={onCustomShade}
          />
        </Suspense>
      )}
      <Toolbar
        ref={swatches}
        className={dots ? 'collection-swatches is-dots' : 'collection-swatches'}
        aria-label={`Teintes : ${collection.label}`}
        onKeyDownCapture={moveSwatchRow}
      >
        {items.map(candidate => (
          <ToolbarButton
            {...previewEvents(candidate.product, ready)}
            key={candidate.id}
            disabled={!ready}
            focusableWhenDisabled
            aria-pressed={candidate.id === item.id}
            title={dots ? candidate.label : undefined}
            onClick={() => select(candidate.id)}
          >
            {candidate.product && (
              <span
                className={swatchClass('collection-swatch', candidate.product)}
                style={{ background: productSwatch(candidate.product) }}
                aria-hidden="true"
              />
            )}
            <span className={dots ? 'swatch-text sr-only' : 'swatch-text'}>
              <span>
                {candidate.label}
                {favorites.includes(candidate.id) && (
                  <>
                    {!dots && <Star className="swatch-favorite" size={10} aria-hidden="true" />}
                    <span className="sr-only">, favori</span>
                  </>
                )}
              </span>
              <ShadeBadge id={candidate.id} carnation={carnation} />
            </span>
            {dots && favorites.includes(candidate.id) && (
              <Star className="swatch-favorite" size={10} aria-hidden="true" />
            )}
            {dots && <ShadeDot id={candidate.id} carnation={carnation} />}
            {!dots && candidate.id === item.id && <Check size={12} aria-hidden="true" />}
          </ToolbarButton>
        ))}
      </Toolbar>
      {pages > 1 && (
        <div className="collection-pages">
          <button aria-label="Teintes précédentes" disabled={page === 0} onClick={() => changePage(page - 1)}>
            <ChevronLeft size={17} />
          </button>
          <span aria-live="polite">
            {page + 1} / {pages}
          </span>
          <button aria-label="Teintes suivantes" disabled={page + 1 >= pages} onClick={() => changePage(page + 1)}>
            <ChevronRight size={17} />
          </button>
        </div>
      )}
    </>
  );
}

function collectionHint(
  item: CollectionItem,
  available: CosmeticProduct | undefined,
  canChangeKit: boolean,
  canAddProducts: boolean,
  group: string,
) {
  if (item.lashStyle) return 'Appliqués en haut. Le haut et le bas se règlent séparément dans Le rendu → Cils.';
  if (!available && canAddProducts) return 'Il rejoint la trousse aussitôt. Votre maquillage reste tel quel.';
  if (!available && !canChangeKit)
    return 'Cette étude garde ses produits d’origine. Celui-ci rejoindra une nouvelle étude.';
  if (available && !available.application)
    return 'Cette étude conserve ses zones historiques. La pose libre accompagne les nouvelles trousses.';
  if (group === 'lipstick' || group === 'gloss') return 'Application sur les lèvres uniquement.';
  if (group === 'mascara') return 'Le goupillon accroche les cils proches : passez-le de la racine vers les pointes.';
  return 'Pose libre sur la peau du visage et du cou.';
}
function ShadeBadge({ id, carnation }: { id: string; carnation?: Carnation }) {
  const fit = carnation ? shadeFit(id, carnation) : null;
  if (!fit || !carnation) return null;
  return fit === 'adapte' ? (
    <span className="shade-fit is-fit" title={`Adapté à cette carnation (${CARNATION_NAMES[carnation]})`}>
      adapté<span className="sr-only"> à cette carnation</span>
    </span>
  ) : (
    <span className="shade-fit is-other" title="Prévu pour une autre carnation">
      autre peau<span className="sr-only"> : prévu pour une autre carnation</span>
    </span>
  );
}
/** Pastilles seules : le conseil de carnation devient un point de couleur ; le texte reste dans le nom accessible. */
function ShadeDot({ id, carnation }: { id: string; carnation?: Carnation }) {
  const fit = carnation ? shadeFit(id, carnation) : null;
  if (!fit) return null;
  return <span className={fit === 'adapte' ? 'shade-dot is-fit' : 'shade-dot is-other'} aria-hidden="true" />;
}
function shadeAdvice(id: string, carnation: Carnation | undefined) {
  const fit = carnation ? shadeFit(id, carnation) : null;
  if (!carnation || !fit) return null;
  if (fit === 'adapte') return `Adapté à ce visage (${CARNATION_NAMES[carnation]}).`;
  const other = suggestedShade(id, carnation),
    label = other ? catalogEntry(other)?.product.label : undefined;
  return `Prévu pour une autre carnation que ce visage (${CARNATION_NAMES[carnation]})${label ? ` : préférez ${label}` : ''}.`;
}
function CollectionChoice({
  item,
  available,
  isActive,
  ready,
  canChangeKit,
  canAddProducts,
  group,
  onProduct,
  onAdd,
  onCompose,
  onLashes,
  carnation,
}: {
  item: CollectionItem;
  available?: CosmeticProduct;
  isActive: boolean;
  group: string;
  carnation?: Carnation;
} & Pick<Props, 'ready' | 'canChangeKit' | 'canAddProducts' | 'onProduct' | 'onAdd' | 'onCompose' | 'onLashes'>) {
  const advice = item.lashStyle ? null : shadeAdvice(item.id, carnation);
  const [adding, setAdding] = useState(false);
  const help = item.lashStyle ? { label: 'les faux cils', text: COLLECTION_HELP.lashes! } : productHelp(item.id);
  const add = async () => {
    setAdding(true);
    recordRecentShade(item.id);
    try {
      await onAdd(item.id);
    } finally {
      setAdding(false);
    }
  };
  const favorite = useShades().favorites.includes(item.id);
  let action = canAddProducts ? 'Ajouter à la trousse' : 'Composer avec ce produit';
  if (isActive) action = 'Sélectionné';
  else if (item.lashStyle) action = 'Poser sur les cils';
  else if (available) action = 'Utiliser ce produit';
  else if (adding) action = 'Ajout en cours…';
  return (
    <div className="collection-choice">
      <div className="help-heading">
        <p className="collection-product-name">{item.label}</p>
        {help && <HelpTooltip {...help} />}
        {!item.lashStyle && (
          <button
            type="button"
            className="favorite-toggle"
            aria-pressed={favorite}
            aria-label={`Favori : ${item.label}`}
            title={favorite ? 'Retirer des favoris' : 'Ajouter aux favoris'}
            onClick={() => toggleFavoriteShade(item.id)}
          >
            <Star size={18} fill={favorite ? 'currentColor' : 'none'} aria-hidden="true" />
          </button>
        )}
      </div>
      <button
        className="secondary-button collection-use"
        disabled={!ready || isActive || adding}
        onClick={() => {
          if (item.lashStyle) onLashes(item.lashStyle);
          else if (available) {
            onProduct(available.id);
            recordRecentShade(item.id);
          } else if (canAddProducts) void add();
          else onCompose(item.id);
        }}
      >
        {action}
      </button>
      <p className="microcopy">{collectionHint(item, available, canChangeKit, canAddProducts, group)}</p>
      {advice && <p className="microcopy shade-advice">{advice}</p>}
    </div>
  );
}

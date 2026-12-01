import { lazy, Suspense, useEffect, useRef, useState, type ComponentProps } from 'react';
import {
  ArrowLeft,
  Briefcase,
  Check,
  CircleDot,
  Droplet,
  Droplets,
  Eye,
  Feather,
  Heart,
  PanelLeftClose,
  PanelLeftOpen,
  Paintbrush,
  PenLine,
  Sparkles,
  Wand,
  type LucideIcon,
} from 'lucide-react';
import { isContactBrush } from '../../../packages/domain/src/brush-contact';
import type { CosmeticProduct } from '../../../packages/domain/src';
import {
  BRUSH_PRESETS,
  brushCompatible,
  brushPreset,
  recommendedBrush,
  savedBrushAngles,
  savedBrushSettings,
} from './brush-presets';
import { CollectionBrowser } from './ProductCollections';
import { PRODUCT_COLLECTIONS } from './product-collections';
import { BRUSH_CELL, KIT_CELL, SHELF_CELLS, kitCollection, shelfCellOf } from './shelf-categories';
import type { StudioOptions } from './studio-types';
import { HelpTooltip } from './HelpTooltip';
import { COLLECTION_HELP } from './novice-help';
import './brush-palette.css';
import './product-collections.css';
import './shelf.css';

const View = lazy(() => import('./ShelfView'));
const BrushViewer = lazy(() => import('./BrushViewer'));
type BrowserProps = Omit<ComponentProps<typeof CollectionBrowser>, 'collection'>;
interface Props extends BrowserProps {
  product: CosmeticProduct;
  options: StudioOptions;
  category: string | null;
  onCategory: (id: string | null) => void;
  onClose: () => void;
  onOptions: (patch: Partial<StudioOptions>) => void;
}
export function ShelfPanel({ product, options, category, onCategory, onClose, onOptions, ...browser }: Props) {
  const cell = SHELF_CELLS.find(cell => cell.id === category);
  const collection =
    category === KIT_CELL
      ? kitCollection(browser.products)
      : PRODUCT_COLLECTIONS.find(collection => collection.id === category);
  const panel = useRef<HTMLElement>(null);
  const [returnTo, setReturnTo] = useState<string | null>(null);
  const openCategory = (id: string) => {
    setReturnTo(id);
    onCategory(id);
  };
  // Le bouton du rail ou du rayon disparaît au clic : le clavier repart du panneau, et Échap fonctionne de partout.
  useEffect(() => {
    panel.current?.focus({ preventScroll: true });
  }, [category]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      // Pas pendant un geste : la scène changerait de taille sous le pinceau.
      if (
        event.key !== 'Escape' ||
        event.defaultPrevented ||
        document.querySelector(':popover-open, dialog[open], .stage:active')
      )
        return;
      event.preventDefault();
      if (category) onCategory(null);
      else onClose();
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [category, onCategory, onClose]);
  return (
    <aside ref={panel} tabIndex={-1} className="shelf-panel" aria-label="Étagère de maquillage">
      <header className="shelf-heading">
        {cell && (
          <button className="icon-button" aria-label="Revenir à l’étagère" onClick={() => onCategory(null)}>
            <ArrowLeft size={18} />
          </button>
        )}
        <h2>{cell?.label ?? 'L’étagère'}</h2>
        {cell && <HelpTooltip label={cell.label} text={COLLECTION_HELP[cell.id]!} />}
        <button className="secondary-button shelf-paint" onClick={onClose}>
          <PanelLeftClose size={16} />
          Peindre
        </button>
      </header>
      {category === BRUSH_CELL ? (
        <ShelfBrushes
          key={product.id}
          product={product}
          options={options}
          ready={browser.ready}
          onOptions={onOptions}
          onUse={onClose}
        />
      ) : collection ? (
        <div className="product-collections shelf-collection">
          <CollectionBrowser key={collection.id} collection={collection} {...browser} />
        </div>
      ) : (
        <Suspense
          fallback={
            <p className="collection-loading" role="status">
              Préparation de l’étagère…
            </p>
          }
        >
          <View
            products={browser.products}
            activeCell={shelfCellOf(browser.products.find(item => item.id === browser.activeId))}
            returnTo={returnTo}
            onOpen={openCategory}
          />
        </Suspense>
      )}
    </aside>
  );
}

function ShelfBrushes({
  product,
  options,
  ready,
  onOptions,
  onUse,
}: {
  product: CosmeticProduct;
  options: StudioOptions;
  ready: boolean;
  onOptions: Props['onOptions'];
  onUse: () => void;
}) {
  const current = options.brush ? brushPreset(options.brush) : undefined,
    recommended = recommendedBrush(product);
  const [id, setId] = useState((current && brushCompatible(current, product) ? current : recommended).id);
  const preset = brushPreset(id)!,
    usable = brushCompatible(preset, product) && isContactBrush(id);
  const use = () => {
    if (!isContactBrush(id)) return;
    onOptions({
      ...(savedBrushSettings()[id] ?? preset.settings),
      brush: id,
      brushAngle: savedBrushAngles()[id] ?? 0,
      tool: options.tool === 'orbit' ? 'deposit' : options.tool,
      before: false,
      view: 'material',
    });
    onUse();
  };
  return (
    <div className="shelf-brushes">
      <Suspense
        fallback={
          <div className="brush-viewer brush-viewer-loading" role="status">
            Préparation du pinceau 3D…
          </div>
        }
      >
        <BrushViewer preset={preset} angle={0} />
      </Suspense>
      <div>
        <p className="collection-product-name">{preset.label}</p>
        <p className="microcopy">
          {usable ? preset.gesture : `Pour ${product.label}, utilisez ${recommended.label.toLocaleLowerCase('fr')}.`}
        </p>
        <button className="secondary-button shelf-brush-use" disabled={!ready || !usable} onClick={use}>
          Utiliser ce pinceau
        </button>
      </div>
      <div className="shelf-brush-list" role="group" aria-label="Types de pinceaux">
        {BRUSH_PRESETS.filter(brush => !brush.pending).map(brush => (
          <button key={brush.id} aria-pressed={brush.id === id} onClick={() => setId(brush.id)}>
            <span>{brush.label}</span>
            {brush.id === id && <Check size={12} aria-hidden="true" />}
          </button>
        ))}
      </div>
    </div>
  );
}

const ICONS: Record<string, LucideIcon> = {
  complexion: Droplet,
  powders: Sparkles,
  blush: CircleDot,
  eyes: Eye,
  brows: PenLine,
  mascara: Wand,
  lashes: Feather,
  lipstick: Heart,
  gloss: Droplets,
  [BRUSH_CELL]: Paintbrush,
  [KIT_CELL]: Briefcase,
};
export function ShelfRail({ activeCell, onOpen }: { activeCell?: string; onOpen: (id: string | null) => void }) {
  return (
    <nav className="shelf-rail" aria-label="Étagère de maquillage">
      <button
        className="shelf-rail-open"
        aria-label="Ouvrir l’étagère"
        title="Ouvrir l’étagère"
        onClick={() => onOpen(null)}
      >
        <PanelLeftOpen size={19} />
      </button>
      {SHELF_CELLS.map(cell => {
        const Icon = ICONS[cell.id]!;
        return (
          <button
            key={cell.id}
            aria-label={cell.label}
            title={cell.label}
            aria-current={cell.id === activeCell ? 'true' : undefined}
            onClick={() => onOpen(cell.id)}
          >
            <Icon size={18} />
          </button>
        );
      })}
    </nav>
  );
}
export default ShelfPanel;

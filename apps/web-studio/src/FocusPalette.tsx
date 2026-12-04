import { Brush, Focus, Hand, Minimize2, RotateCcw, Sparkles } from 'lucide-react';
import type { CosmeticProduct } from '../../../packages/domain/src';
import type { StudioOptions, Tool } from './studio';
import { TOOL_KEYS } from './shortcuts';
import { productSwatch, swatchClass } from './kit';
import { CottonIcon } from './ToolOverlay';

interface Props {
  ready: boolean;
  products: CosmeticProduct[];
  options: StudioOptions;
  onProduct: (id: string) => void;
  onTool?: (tool: Tool) => void;
  onExit: () => void;
}
const TOOLS = [
  { id: 'deposit', label: 'Déposer', icon: Brush },
  { id: 'smudge', label: 'Estomper', icon: Hand },
  { id: 'cotton', label: 'Coton micellaire', icon: CottonIcon },
  { id: 'erase', label: 'Effacer', icon: RotateCcw },
  { id: 'orbit', label: 'Rotation', icon: Focus },
] as const;

/** Compact kit shown over the stage while the side panels are hidden. */
export function FocusPalette({ ready, products, options, onProduct, onTool, onExit }: Props) {
  return (
    <div className="focus-palette" role="toolbar" aria-label="Trousse compacte">
      <div className="focus-group" role="group" aria-label="Produit">
        {products.map((product, index) => (
          <button
            key={product.id}
            disabled={!ready}
            aria-pressed={product.id === options.productId}
            title={index < 9 ? `${product.label} (${index + 1})` : product.label}
            aria-label={product.label}
            className={`${swatchClass('focus-swatch', product)} ${product.id === options.productId ? 'selected' : ''}`}
            style={{ background: productSwatch(product) }}
            onClick={() => onProduct(product.id)}
          >
            {product.family === 'gloss' && <Sparkles size={14} />}
          </button>
        ))}
      </div>
      {onTool && (
        <>
          <span className="focus-separator" aria-hidden="true" />
          <div className="focus-group" role="group" aria-label="Geste">
            {TOOLS.map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                disabled={!ready}
                aria-pressed={options.tool === id}
                title={`${label} (${TOOL_KEYS[id]})`}
                aria-label={label}
                className={`focus-tool ${options.tool === id ? 'active' : ''}`}
                onClick={() => onTool(id)}
              >
                <Icon size={17} />
              </button>
            ))}
          </div>
        </>
      )}
      <span className="focus-separator" aria-hidden="true" />
      <button
        className="focus-tool"
        title="Quitter le focus (Échap)"
        aria-label="Quitter le mode focus"
        onClick={onExit}
      >
        <Minimize2 size={17} />
      </button>
    </div>
  );
}
export default FocusPalette;

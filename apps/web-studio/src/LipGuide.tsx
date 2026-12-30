import { useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { PenLine, X } from 'lucide-react';
import { catalogEntry, sourceProductId, type CosmeticProduct } from '../../../packages/domain/src';
import { GuideHandle, useGuideCard } from './guide-card';
import { outlinePath } from './guide-overlay';
import {
  LIP_HANDLES,
  LIP_LIMITS,
  LIP_PRESETS,
  LIP_SIDES,
  LIP_TRACE,
  nearestLip,
  normalizeLips,
  preferredLips,
  rememberLips,
  sameLips,
  type LipHandle,
  type LipPreset,
  type LipShape,
  type LipSide,
} from './lip-guide';
import { LipOverlay } from './lip-overlay';
import type { Studio } from './studio';
import './atelier-fx.css';
import './hair-salon.css';
import './liner-guide.css';

const PENCILS = ['crayon-levres-nude', 'crayon-levres-rouge', 'crayon-levres-brun'] as const;
const mm = (value: number) => `${value.toFixed(1).replace('.', ',')} mm`,
  inset = (value: number) => (value < 0.05 ? 'sur le bord' : `${mm(value)} en dedans`);
const SLIDERS: { key: LipHandle; label: string; step: number; text: (value: number) => string }[] = [
  { key: 'thickness', label: 'Épaisseur', step: 0.1, text: mm },
  { key: 'upper', label: 'Arc du haut', step: 0.1, text: inset },
  { key: 'lower', label: 'Bas de la lèvre', step: 0.1, text: inset },
  { key: 'corner', label: 'Coins du bas nus', step: 0.5, text: v => (v < 0.25 ? 'jusqu’au coin' : mm(v)) },
];
/** Sens des flèches de chaque point : la touche qui augmente sa valeur, et celle qui la baisse. */
const ARROWS: Record<LipHandle, readonly [more: string, less: string]> = {
  thickness: ['ArrowDown', 'ArrowUp'],
  upper: ['ArrowDown', 'ArrowUp'],
  lower: ['ArrowUp', 'ArrowDown'],
  corner: ['ArrowLeft', 'ArrowRight'],
};

/**
 * Guide des lèvres (lip-guide-v1) : quatre points, un aperçu en pointillés qui suit la bouche, puis un contour posé en
 * une fois et annulé en une fois. Chargé à la demande ; fermé, rien ne change dans le studio.
 */
export default function LipGuide({
  studio,
  product,
  ready,
  onTake,
  onClose,
  onNotice,
  onShown,
}: {
  studio: Studio;
  product: CosmeticProduct | undefined;
  ready: boolean;
  onTake: (id: string) => Promise<void>;
  onClose: () => void;
  onNotice: (message: string) => void;
  onShown?: (shown: boolean) => void;
}) {
  const panel = useRef<HTMLElement>(null),
    layer = useRef<HTMLDivElement>(null),
    paths = useRef<Partial<Record<LipSide, SVGGElement | null>>>({}),
    buttons = useRef<Partial<Record<LipHandle, HTMLButtonElement | null>>>({}),
    host = useGuideCard(panel, onClose, onShown),
    [overlay] = useState(() => new LipOverlay(studio)),
    [shape, setShape] = useState<LipShape>(preferredLips),
    [traced, setTraced] = useState<number | null>(null),
    [faint, setFaint] = useState(false),
    [busy, setBusy] = useState(false);

  // L'aperçu suit chaque image présentée : la bouche bouge, la vue tourne, sans boucle à part.
  useLayoutEffect(() => {
    if (!host) return;
    const draw = () => {
      const rect = layer.current?.getBoundingClientRect(),
        frame = rect && overlay.frame();
      if (!rect) return;
      for (const side of LIP_SIDES) {
        const path = frame ? outlinePath(frame.outlines[side], rect.left, rect.top) : '';
        for (const element of paths.current[side]?.children ?? []) element.setAttribute('d', path);
      }
      for (const name of LIP_HANDLES) {
        const button = buttons.current[name],
          spot = frame?.handles[name];
        if (!button) continue;
        button.style.visibility = spot?.front ? 'visible' : 'hidden';
        if (spot) button.style.transform = `translate(${spot.x - rect.left}px, ${spot.y - rect.top}px)`;
      }
    };
    overlay.setShape(shape);
    draw();
    studio.onPresented = draw;
    return () => {
      studio.onPresented = null;
    };
  }, [studio, overlay, host, shape]);

  const edit = (patch: Partial<LipShape>) => {
      setFaint(false);
      const next = normalizeLips({ ...shape, ...patch });
      setShape(next);
      rememberLips(next);
    },
    drag = (name: LipHandle, x: number, y: number) =>
      edit(
        nearestLip(shape, name, candidate => {
          const at = overlay.handle(candidate, name);
          return at ? Math.hypot(at.x - x, at.y - y) : Infinity;
        }),
      ),
    nudge = (name: LipHandle, key: string) => {
      const sign = ARROWS[name].indexOf(key);
      if (sign < 0) return false;
      const { step } = SLIDERS.find(slider => slider.key === name)!;
      edit({ [name]: shape[name] + (sign ? -step : step) });
      return true;
    };
  const again = traced !== null && studio.isLastPress(traced),
    // Un crayon ou un rouge ; un gloss ne tient pas un trait.
    usable =
      !!product &&
      product.family !== 'gloss' &&
      !product.fx &&
      product.allowedRegions.includes('upperLip') &&
      product.allowedRegions.includes('lowerLip'),
    preset = (Object.keys(LIP_PRESETS) as LipPreset[]).find(id => sameLips(shape, LIP_PRESETS[id].shape));
  const trace = async () => {
    setBusy(true);
    try {
      const strokes = overlay.strokes(shape);
      if (!strokes.length) return onNotice('Le guide n’a pas trouvé les lèvres sur ce visage.');
      const result = await studio.traceGuide(strokes, LIP_TRACE, again ? traced : undefined);
      if (typeof result === 'string') return onNotice(`Contour non posé : ${result}`);
      setTraced(result);
      setFaint(true);
      onNotice('Contour posé. Annuler le retire en une fois.');
    } catch (error) {
      onNotice(`Contour non posé : ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section
      ref={panel}
      className="atelier-fx-card hair-salon-card liner-guide-card lip-guide-card"
      aria-labelledby="lip-guide-title"
      aria-busy={busy}
      tabIndex={-1}
    >
      <header>
        <h2 id="lip-guide-title">
          <PenLine size={16} aria-hidden="true" /> Guide des lèvres
        </h2>
        <div className="hair-salon-history">
          <button type="button" className="close-button" aria-label="Fermer le guide des lèvres" onClick={onClose}>
            <X size={18} aria-hidden="true" />
          </button>
        </div>
      </header>
      <p className="microcopy">
        {
          'Tirez les points sur la bouche, ou réglez ici. Le trait ne sort jamais des lèvres. Rien n’est posé avant «\u00a0Tracer\u00a0».'
        }
      </p>
      <div className="hair-salon-tools lip-guide-presets" role="group" aria-label="Forme de départ">
        {(Object.keys(LIP_PRESETS) as LipPreset[]).map(id => (
          <button key={id} type="button" aria-pressed={preset === id} onClick={() => edit(LIP_PRESETS[id].shape)}>
            {LIP_PRESETS[id].label}
          </button>
        ))}
      </div>
      {SLIDERS.map(({ key, label, step, text }) => (
        <label key={key} className="hair-salon-range">
          <span>
            {label} <output>{text(shape[key])}</output>
          </span>
          <input
            type="range"
            aria-label={label}
            min={LIP_LIMITS[key][0]}
            max={LIP_LIMITS[key][1]}
            step={step}
            value={shape[key]}
            aria-valuetext={text(shape[key])}
            onChange={event => edit({ [key]: Number(event.target.value) })}
          />
        </label>
      ))}
      <div className="hair-salon-tools" role="group" aria-label="Teinte du crayon">
        {PENCILS.map(id => (
          <button
            key={id}
            type="button"
            aria-pressed={!!product && sourceProductId(product) === id}
            disabled={!ready || busy}
            onClick={() => void onTake(id)}
          >
            {catalogEntry(id)!
              .product.label.split(' · ')[1]!
              .replace(/^./, c => c.toUpperCase())}
          </button>
        ))}
      </div>
      {!usable && (
        <p className="microcopy" role="status">
          Choisissez une teinte ci-dessus : le produit en main ne trace pas de contour.
        </p>
      )}
      <button
        type="button"
        className="atelier-fx-toggle liner-guide-trace"
        disabled={!ready || busy || !usable}
        onClick={() => void trace()}
      >
        <PenLine size={16} aria-hidden="true" /> {again ? 'Retracer' : 'Tracer'} le contour
      </button>
      {host &&
        createPortal(
          <div ref={layer} className="liner-guide-layer" data-faint={faint}>
            <svg aria-hidden="true">
              {LIP_SIDES.map(side => (
                <g
                  key={side}
                  ref={element => {
                    paths.current[side] = element;
                  }}
                >
                  <path className="liner-guide-halo" />
                  <path className="liner-guide-line" />
                </g>
              ))}
            </svg>
            {LIP_HANDLES.map(name => {
              const { label, text } = SLIDERS.find(slider => slider.key === name)!;
              return (
                <GuideHandle
                  key={name}
                  name={name}
                  label={`${label} : ${text(shape[name])}`}
                  place={element => {
                    buttons.current[name] = element;
                  }}
                  onDrag={(x, y) => drag(name, x, y)}
                  onArrow={key => nudge(name, key)}
                />
              );
            })}
          </div>,
          host,
        )}
    </section>
  );
}

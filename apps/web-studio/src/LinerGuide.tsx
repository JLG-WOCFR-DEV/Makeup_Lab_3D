import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Eye, EyeClosed, PenLine, X } from 'lucide-react';
import { catalogEntry, sourceProductId, type CosmeticProduct } from '../../../packages/domain/src';
import {
  dragTip,
  hasWing,
  LINER_HANDLES,
  LINER_LIMITS,
  LINER_PRESETS,
  LINER_TRACE,
  linerHandles,
  nearestShape,
  normalizeShape,
  preferredLiner,
  rememberLiner,
  sameShape,
  type LinerHandle,
  type LinerPreset,
  type LinerShape,
  type LinerShapes,
  type LinerSide,
} from './liner-guide';
import { LinerOverlay, outlinePath } from './liner-overlay';
import type { Studio } from './studio';
import './atelier-fx.css';
import './hair-salon.css';
import './liner-guide.css';

const SIDES: readonly LinerSide[] = ['right', 'left'],
  SIDE_NAME: Record<LinerSide, string> = { right: 'œil droit', left: 'œil gauche' },
  HANDLE_NAME: Record<LinerHandle, string> = { start: 'Début du trait', thickness: 'Épaisseur', tip: 'Pointe' },
  LINERS = ['eyeliner-creme-noir', 'eyeliner-creme-brun', 'khol-noir'] as const;
const mm = (value: number) => `${value.toFixed(1).replace('.', ',')} mm`;
const SLIDERS: { key: keyof LinerShape; label: string; step: number; text: (shape: LinerShape) => string }[] = [
  {
    key: 'start',
    label: 'Début',
    step: 0.02,
    text: ({ start }) => (start < 0.04 ? 'coin interne' : `${Math.round(start * 100)} % des cils`),
  },
  { key: 'thickness', label: 'Épaisseur', step: 0.1, text: shape => mm(shape.thickness) },
  { key: 'length', label: 'Longueur de l’aile', step: 0.5, text: s => (hasWing(s) ? mm(s.length) : 'sans aile') },
  { key: 'lift', label: 'Relevé', step: 1, text: shape => `${Math.round(shape.lift)}°` },
];

/**
 * Guide de liner (liner-guide-v1) : trois points par œil, un aperçu en pointillés qui suit la paupière, puis un tracé
 * posé en une fois et annulé en une fois. Chargé à la demande ; fermé, rien ne change dans le studio.
 */
export default function LinerGuide({
  studio,
  product,
  ready,
  eyes,
  onEyes,
  onTake,
  onClose,
  onNotice,
  onShown,
}: {
  studio: Studio;
  product: CosmeticProduct | undefined;
  ready: boolean;
  eyes: 'open' | 'closed';
  onEyes: (eyes: 'open' | 'closed') => void;
  onTake: (id: string) => Promise<void>;
  onClose: () => void;
  onNotice: (message: string) => void;
  onShown?: (shown: boolean) => void;
}) {
  const panel = useRef<HTMLElement>(null),
    layer = useRef<HTMLDivElement>(null),
    paths = useRef<Partial<Record<LinerSide, SVGGElement | null>>>({}),
    buttons = useRef<Partial<Record<string, HTMLButtonElement | null>>>({}),
    grab = useRef<{ x: number; y: number } | null>(null),
    [overlay] = useState(() => new LinerOverlay(studio)),
    [shapes, setShapes] = useState<LinerShapes>(preferredLiner),
    [target, setTarget] = useState<'both' | LinerSide>('both'),
    [traced, setTraced] = useState<{ press: number; sides: readonly LinerSide[] } | null>(null),
    [faint, setFaint] = useState(false),
    [busy, setBusy] = useState(false),
    [host, setHost] = useState<HTMLElement | null>(null),
    sides: readonly LinerSide[] = target === 'both' ? SIDES : [target],
    active: LinerSide = target === 'left' ? 'left' : 'right',
    shape = shapes[active],
    close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });
  useEffect(() => {
    onShown?.(true);
    return () => onShown?.(false);
  }, [onShown]);
  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setHost(panel.current?.parentElement ?? null);
    panel.current?.focus({ preventScroll: true });
    return () => {
      if (opener?.isConnected) opener.focus({ preventScroll: true });
    };
  }, []);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      if (document.querySelector('dialog[open], :popover-open')) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      close.current();
    };
    window.addEventListener('keydown', onKey, { capture: true });
    return () => window.removeEventListener('keydown', onKey, { capture: true });
  }, []);

  // Sur un écran étroit, le gros plan coupe les ailes : reculer une fois, quand la vue s'est posée au-dessus du panneau.
  useEffect(() => {
    const timer = setTimeout(() => {
      const factor = grab.current ? 1 : overlay.recede(32);
      if (factor > 1.01) studio.stepBack(factor);
    }, 700);
    return () => clearTimeout(timer);
  }, [studio, overlay]);

  // L'aperçu suit chaque image présentée : la paupière bouge, la vue tourne, sans boucle à part.
  useLayoutEffect(() => {
    if (!host) return;
    const draw = () => {
      const rect = layer.current?.getBoundingClientRect(),
        frame = rect && overlay.frame();
      if (!rect) return;
      for (const side of SIDES) {
        const path = frame ? outlinePath(frame[side].outline, rect.left, rect.top) : '';
        for (const element of paths.current[side]?.children ?? []) element.setAttribute('d', path);
        for (const name of LINER_HANDLES) {
          const button = buttons.current[`${side}.${name}`],
            spot = frame?.[side].handles[name];
          if (!button) continue;
          button.style.visibility = spot?.front ? 'visible' : 'hidden';
          if (spot) button.style.transform = `translate(${spot.x - rect.left}px, ${spot.y - rect.top}px)`;
        }
      }
    };
    overlay.setShapes(shapes);
    draw();
    studio.onPresented = draw;
    return () => {
      studio.onPresented = null;
    };
  }, [studio, overlay, host, shapes, target]);

  const edit = (patch: Partial<LinerShape>, on: readonly LinerSide[] = sides) => {
      setFaint(false);
      const next = { ...shapes };
      for (const side of on) next[side] = normalizeShape({ ...next[side], ...patch });
      setShapes(next);
      rememberLiner(next);
    },
    drag = (side: LinerSide, name: LinerHandle, x: number, y: number) => {
      if (name === 'tip') {
        const uv = studio.skinAt(x, y);
        if (uv && overlay.skins) edit(dragTip(side, uv, overlay.skins[side]));
        return;
      }
      if (!overlay.refresh()) return;
      edit(
        nearestShape(shapes[side], name, candidate => {
          const at = overlay.project(linerHandles(candidate, side, overlay.skins![side])[name]);
          return at ? Math.hypot(at.x - x, at.y - y) : Infinity;
        }),
      );
    },
    nudge = (name: LinerHandle, side: LinerSide, key: string) => {
      const from = shapes[side],
        sign = key === 'ArrowUp' || key === 'ArrowRight' ? 1 : -1,
        // À l'écran, l'œil droit du modèle est à gauche : sa pointe et son début vont vers la gauche.
        outward = key === 'ArrowLeft' || key === 'ArrowRight' ? sign * (side === 'right' ? -1 : 1) : 0;
      if (name === 'start' && outward) edit({ start: from.start + outward * 0.02 });
      else if (name === 'thickness' && !outward) edit({ thickness: from.thickness + sign * 0.1 });
      else if (name === 'tip') edit(outward ? { length: from.length + outward * 0.5 } : { lift: from.lift + sign * 2 });
      else return false;
      return true;
    };
  const again = !!traced && studio.isLastPress(traced.press),
    // Retracer un œil garde l'autre s'il a été posé dans le même tracé.
    traceSides = again ? SIDES.filter(side => traced.sides.includes(side) || sides.includes(side)) : sides,
    usable =
      !!product &&
      !product.browCosmetic &&
      !product.surfaceCosmetic &&
      !product.fx &&
      product.allowedRegions.includes('rightEyelid') &&
      product.allowedRegions.includes('faceSkin'),
    other: LinerSide = active === 'right' ? 'left' : 'right',
    preset = (Object.keys(LINER_PRESETS) as LinerPreset[]).find(id =>
      sides.every(side => sameShape(shapes[side], LINER_PRESETS[id].shape)),
    );
  const trace = async () => {
    setBusy(true);
    try {
      const strokes = overlay.strokes(shapes, traceSides);
      if (!strokes.length) return onNotice('Le guide n’a pas trouvé la paupière sur ce visage.');
      const result = await studio.traceGuide(strokes, LINER_TRACE, again ? traced.press : undefined);
      if (typeof result === 'string') return onNotice(`Trait non posé : ${result}`);
      setTraced({ press: result, sides: traceSides });
      setFaint(true);
      onNotice('Trait posé. Annuler le retire en une fois.');
    } catch (error) {
      onNotice(`Trait non posé : ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section
      ref={panel}
      className="atelier-fx-card hair-salon-card liner-guide-card"
      aria-labelledby="liner-guide-title"
      aria-busy={busy}
      tabIndex={-1}
    >
      <header>
        <h2 id="liner-guide-title">
          <PenLine size={16} aria-hidden="true" /> Guide de liner
        </h2>
        <div className="hair-salon-history">
          <button
            type="button"
            aria-label={eyes === 'open' ? 'Fermer les yeux pour vérifier le trait' : 'Rouvrir les yeux'}
            aria-pressed={eyes === 'closed'}
            onClick={() => onEyes(eyes === 'open' ? 'closed' : 'open')}
          >
            {eyes === 'open' ? <EyeClosed size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
          </button>
          <button type="button" className="close-button" aria-label="Fermer le guide de liner" onClick={onClose}>
            <X size={18} aria-hidden="true" />
          </button>
        </div>
      </header>
      <p className="microcopy">
        {'Tirez les trois points sur l’œil, ou réglez ici. Rien n’est posé avant «\u00a0Tracer\u00a0».'}
      </p>
      <div className="hair-salon-tools" role="group" aria-label="Forme de départ">
        {(Object.keys(LINER_PRESETS) as LinerPreset[]).map(id => (
          <button key={id} type="button" aria-pressed={preset === id} onClick={() => edit(LINER_PRESETS[id].shape)}>
            {LINER_PRESETS[id].label}
          </button>
        ))}
      </div>
      <div className="hair-salon-tools" role="group" aria-label="Côté réglé">
        {(['both', 'right', 'left'] as const).map(id => (
          <button key={id} type="button" aria-pressed={target === id} onClick={() => setTarget(id)}>
            {id === 'both' ? 'Deux yeux' : id === 'right' ? 'Œil droit' : 'Œil gauche'}
          </button>
        ))}
      </div>
      {!sameShape(shapes.right, shapes.left) && (
        <button type="button" className="atelier-fx-toggle" onClick={() => edit(shape, [other])}>
          Copier l’{SIDE_NAME[active]} sur l’autre
        </button>
      )}
      {SLIDERS.map(({ key, label, step, text }) => (
        <label key={key} className="hair-salon-range">
          <span>
            {label} <output>{text(shape)}</output>
          </span>
          <input
            type="range"
            aria-label={label}
            min={LINER_LIMITS[key][0]}
            max={LINER_LIMITS[key][1]}
            step={step}
            value={shape[key]}
            aria-valuetext={text(shape)}
            disabled={key === 'lift' && !hasWing(shape)}
            onChange={event => edit({ [key]: Number(event.target.value) })}
          />
        </label>
      ))}
      <div className="hair-salon-tools" role="group" aria-label="Teinte du trait">
        {LINERS.map(id => {
          const entry = catalogEntry(id)!;
          return (
            <button
              key={id}
              type="button"
              aria-pressed={!!product && sourceProductId(product) === id}
              disabled={!ready || busy}
              onClick={() => void onTake(id)}
            >
              {id === 'khol-noir'
                ? 'Khôl noir'
                : entry.product.label.split(' · ')[1]!.replace(/^./, c => c.toUpperCase())}
            </button>
          );
        })}
      </div>
      {!usable && (
        <p className="microcopy" role="status">
          Choisissez une teinte ci-dessus : le produit en main ne trace pas de liner.
        </p>
      )}
      <button
        type="button"
        className="atelier-fx-toggle liner-guide-trace"
        disabled={!ready || busy || !usable}
        onClick={() => void trace()}
      >
        <PenLine size={16} aria-hidden="true" /> {again ? 'Retracer' : 'Tracer'}{' '}
        {traceSides.length > 1 ? 'les deux yeux' : `l’${SIDE_NAME[traceSides[0]!]}`}
      </button>
      {host &&
        createPortal(
          <div ref={layer} className="liner-guide-layer" data-faint={faint}>
            <svg aria-hidden="true">
              {SIDES.map(side => (
                <g
                  key={side}
                  data-off={!sides.includes(side)}
                  ref={element => {
                    paths.current[side] = element;
                  }}
                >
                  <path className="liner-guide-halo" />
                  <path className="liner-guide-line" />
                </g>
              ))}
            </svg>
            {sides.flatMap(side =>
              LINER_HANDLES.map(name => (
                <button
                  key={`${side}.${name}`}
                  type="button"
                  className="liner-guide-handle"
                  data-handle={name}
                  data-side={side}
                  ref={element => {
                    buttons.current[`${side}.${name}`] = element;
                  }}
                  aria-label={`${HANDLE_NAME[name]}, ${SIDE_NAME[side]} : ${
                    name === 'tip'
                      ? `${SLIDERS[2]!.text(shapes[side])}, relevé ${SLIDERS[3]!.text(shapes[side])}`
                      : SLIDERS[name === 'start' ? 0 : 1]!.text(shapes[side])
                  }. Flèches pour régler.`}
                  onPointerDown={event => {
                    if (event.button) return;
                    event.preventDefault();
                    event.currentTarget.focus({ preventScroll: true });
                    event.currentTarget.setPointerCapture(event.pointerId);
                    const box = event.currentTarget.getBoundingClientRect();
                    grab.current = {
                      x: event.clientX - box.left - box.width / 2,
                      y: event.clientY - box.top - box.height / 2,
                    };
                  }}
                  onPointerMove={event => {
                    if (grab.current && event.currentTarget.hasPointerCapture(event.pointerId))
                      drag(side, name, event.clientX - grab.current.x, event.clientY - grab.current.y);
                  }}
                  onLostPointerCapture={() => {
                    grab.current = null;
                  }}
                  onKeyDown={event => {
                    if (event.key.startsWith('Arrow') && nudge(name, side, event.key)) {
                      event.preventDefault();
                      event.stopPropagation();
                    }
                  }}
                />
              )),
            )}
          </div>,
          host,
        )}
    </section>
  );
}

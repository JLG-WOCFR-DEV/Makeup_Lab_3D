import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Eye, EyeClosed, PenLine, X } from 'lucide-react';
import { catalogEntry, sourceProductId, type CosmeticProduct } from '../../../packages/domain/src';
import { faceCarnation } from './carnation-advice';
import {
  CREASE_HANDLES,
  CREASE_LIMITS,
  CREASE_PRESETS,
  creaseShades,
  creaseSettings,
  nearestCrease,
  normalizeCrease,
  preferredCrease,
  rememberCrease,
  sameCrease,
  type CreaseHandle,
  type CreasePreset,
  type CreaseShape,
} from './crease-guide';
import { CreaseOverlay } from './crease-overlay';
import { eyeShapeOf } from './eye-shape-advice';
import { GuideHandle, useGuideCard } from './guide-card';
import { outlinePath } from './guide-overlay';
import type { LinerSide } from './liner-guide';
import type { Studio } from './studio';
import './atelier-fx.css';
import './hair-salon.css';
import './liner-guide.css';

const SIDES: readonly LinerSide[] = ['right', 'left'],
  SIDE_NAME: Record<LinerSide, string> = { right: 'œil droit', left: 'œil gauche' };
const mm = (value: number) => `${value.toFixed(1).replace('.', ',')} mm`,
  share = (value: number) => `${Math.round(value * 100)} %`;
const SLIDERS: { key: keyof CreaseShape; label: string; step: number; text: (value: number) => string }[] = [
  { key: 'start', label: 'Début', step: 0.02, text: v => (v < 0.12 ? 'coin interne' : `${share(v)} de l’œil`) },
  { key: 'height', label: 'Hauteur', step: 0.25, text: v => (v < 0.13 ? 'dans le repli' : `${mm(v)} au-dessus`) },
  { key: 'width', label: 'Largeur du fondu', step: 0.25, text: mm },
  { key: 'reach', label: 'Étirement', step: 0.5, text: v => (v < 0.25 ? 'jusqu’au coin' : mm(v)) },
  { key: 'depth', label: 'Intensité', step: 0.05, text: share },
];

/**
 * Guide du creux (crease-guide-v1) : quatre points par œil, un aperçu en pointillés entre le repli et le sourcil, puis un
 * fondu posé en une fois et annulé en une fois. Les deux yeux suivent le même réglage. Chargé à la demande.
 */
export default function CreaseGuide({
  studio,
  product,
  face,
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
  face: string | undefined;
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
    heldRef = useRef(false),
    host = useGuideCard(panel, onClose, onShown),
    [overlay] = useState(() => new CreaseOverlay(studio)),
    [shape, setShape] = useState(() => preferredCrease(eyeShapeOf(face) === 'pli-couvert')),
    [traced, setTraced] = useState<number | null>(null),
    [framed, setFramed] = useState(0),
    [faint, setFaint] = useState(false),
    [busy, setBusy] = useState(false);

  // Sur un écran étroit, le bout du fondu peut sortir du cadre : reculer juste assez, quand la vue s'est posée au-dessus
  // du panneau, puis au choix d'une forme. Jamais pendant un réglage : le zoom choisi reste.
  useEffect(() => {
    const timer = setTimeout(() => {
      const factor = heldRef.current ? 1 : overlay.recede(24);
      if (factor > 1.01) studio.stepBack(factor);
    }, 700);
    return () => clearTimeout(timer);
  }, [studio, overlay, framed]);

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
        for (const name of CREASE_HANDLES) {
          const button = buttons.current[`${side}.${name}`],
            spot = frame?.[side].handles[name];
          if (!button) continue;
          button.style.visibility = spot?.front ? 'visible' : 'hidden';
          if (spot) button.style.transform = `translate(${spot.x - rect.left}px, ${spot.y - rect.top}px)`;
        }
      }
    };
    overlay.setShape(shape);
    draw();
    studio.onPresented = draw;
    return () => {
      studio.onPresented = null;
    };
  }, [studio, overlay, host, shape]);

  const edit = (patch: Partial<CreaseShape>) => {
      setFaint(false);
      const next = normalizeCrease({ ...shape, ...patch });
      setShape(next);
      rememberCrease(next);
    },
    drag = (side: LinerSide, name: CreaseHandle, x: number, y: number) =>
      edit(
        nearestCrease(
          shape,
          name,
          candidate => {
            const at = overlay.handle(candidate, name, side);
            return at ? Math.hypot(at.x - x, at.y - y) : Infinity;
          },
          overlay.pull(shape, name, side, x, y),
        ),
      ),
    nudge = (side: LinerSide, name: CreaseHandle, key: string) => {
      const along = key === 'ArrowLeft' || key === 'ArrowRight';
      if (along !== (name === 'start' || name === 'reach')) return false;
      // À l'écran, l'œil droit du modèle est à gauche : sa tempe aussi.
      const sign = along ? ((key === 'ArrowLeft') === (side === 'right') ? 1 : -1) : key === 'ArrowUp' ? 1 : -1;
      edit({ [name]: shape[name] + sign * SLIDERS.find(slider => slider.key === name)!.step });
      return true;
    };
  const again = traced !== null && studio.isLastPress(traced),
    usable =
      !!product &&
      (product.family === 'powder' || product.family === 'cream') &&
      !product.browCosmetic &&
      !product.surfaceCosmetic &&
      !product.fx &&
      // Un liner et un khôl sont faits pour un trait : cireux et opaques, ils ne se fondent pas.
      catalogEntry(sourceProductId(product))?.base !== 'wax-oil' &&
      product.allowedRegions.includes('rightEyelid') &&
      product.allowedRegions.includes('faceSkin'),
    shadows = creaseShades(faceCarnation(face)),
    preset = (Object.keys(CREASE_PRESETS) as CreasePreset[]).find(id => sameCrease(shape, CREASE_PRESETS[id].shape));
  const trace = async () => {
    setBusy(true);
    try {
      const strokes = overlay.strokes(shape);
      if (!strokes.length) return onNotice('Le guide n’a pas trouvé le repli de la paupière sur ce visage.');
      const result = await studio.traceGuide(strokes, creaseSettings(shape), again ? traced : undefined);
      if (typeof result === 'string') return onNotice(`Fondu non posé : ${result}`);
      setTraced(result);
      setFaint(true);
      onNotice('Fondu posé. Annuler le retire en une fois.');
    } catch (error) {
      onNotice(`Fondu non posé : ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section
      ref={panel}
      className="atelier-fx-card hair-salon-card liner-guide-card crease-guide-card"
      aria-labelledby="crease-guide-title"
      aria-busy={busy}
      tabIndex={-1}
    >
      <header>
        <h2 id="crease-guide-title">
          <PenLine size={16} aria-hidden="true" /> Guide du creux
        </h2>
        <div className="hair-salon-history">
          <button
            type="button"
            aria-label={eyes === 'open' ? 'Fermer les yeux pour vérifier le fondu' : 'Rouvrir les yeux'}
            aria-pressed={eyes === 'closed'}
            onClick={() => onEyes(eyes === 'open' ? 'closed' : 'open')}
          >
            {eyes === 'open' ? <EyeClosed size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
          </button>
          <button type="button" className="close-button" aria-label="Fermer le guide du creux" onClick={onClose}>
            <X size={18} aria-hidden="true" />
          </button>
        </div>
      </header>
      <p className="microcopy">
        {
          'Tirez les points sur l’œil, ou réglez ici. Le fondu part du repli et s’arrête sous le sourcil. Rien n’est posé avant «\u00a0Tracer\u00a0».'
        }
      </p>
      <div className="hair-salon-tools guide-four" role="group" aria-label="Forme de départ">
        {(Object.keys(CREASE_PRESETS) as CreasePreset[]).map(id => (
          <button
            key={id}
            type="button"
            aria-pressed={preset === id}
            onClick={() => {
              edit(CREASE_PRESETS[id].shape);
              setFramed(count => count + 1);
            }}
          >
            {CREASE_PRESETS[id].label}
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
            min={CREASE_LIMITS[key][0]}
            max={CREASE_LIMITS[key][1]}
            step={step}
            value={shape[key]}
            aria-valuetext={text(shape[key])}
            onChange={event => edit({ [key]: Number(event.target.value) })}
          />
        </label>
      ))}
      <div className="hair-salon-tools" role="group" aria-label="Teinte du fard">
        {shadows.map(id => (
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
          Choisissez une teinte ci-dessus : le produit en main ne se fond pas dans le creux.
        </p>
      )}
      <button
        type="button"
        className="atelier-fx-toggle liner-guide-trace"
        disabled={!ready || busy || !usable}
        onClick={() => void trace()}
      >
        <PenLine size={16} aria-hidden="true" /> {again ? 'Retracer' : 'Tracer'} le creux
      </button>
      {host &&
        createPortal(
          <div ref={layer} className="liner-guide-layer" data-faint={faint}>
            <svg aria-hidden="true">
              {SIDES.map(side => (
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
            {SIDES.flatMap(side =>
              CREASE_HANDLES.map(name => {
                const { label, text } = SLIDERS.find(slider => slider.key === name)!;
                return (
                  <GuideHandle
                    key={`${side}.${name}`}
                    name={name}
                    side={side}
                    heldRef={heldRef}
                    label={`${label}, ${SIDE_NAME[side]} : ${text(shape[name])}`}
                    place={element => {
                      buttons.current[`${side}.${name}`] = element;
                    }}
                    onDrag={(x, y) => drag(side, name, x, y)}
                    onArrow={key => nudge(side, name, key)}
                  />
                );
              }),
            )}
          </div>,
          host,
        )}
    </section>
  );
}

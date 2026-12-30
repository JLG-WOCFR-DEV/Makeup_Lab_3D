import { useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { PenLine, X } from 'lucide-react';
import { catalogEntry, sourceProductId, type CosmeticProduct } from '../../../packages/domain/src';
import { faceCarnation, suggestedShade } from './carnation-advice';
import { preferredBeautyProfile } from './beauty-profile';
import {
  BLUSH_HANDLES,
  BLUSH_LIMITS,
  BLUSH_PRESETS,
  blushSettings,
  FACE_BLUSH,
  nearestBlush,
  normalizeBlush,
  preferredBlush,
  rememberBlush,
  sameBlush,
  type BlushHandle,
  type BlushPreset,
  type BlushShape,
} from './blush-guide';
import { BlushOverlay } from './blush-overlay';
import { GuideHandle, useGuideCard } from './guide-card';
import { outlinePath } from './guide-overlay';
import type { LinerSide } from './liner-guide';
import type { Studio } from './studio';
import './atelier-fx.css';
import './hair-salon.css';
import './liner-guide.css';

const SIDES: readonly LinerSide[] = ['right', 'left'],
  SIDE_NAME: Record<LinerSide, string> = { right: 'joue droite', left: 'joue gauche' },
  SHADES = ['blush-rose', 'blush-peche', 'blush-prune'] as const;
const mm = (value: number) => `${Math.round(value)} mm`;
const SLIDERS: { key: keyof BlushShape; label: string; step: number; text: (value: number) => string }[] = [
  { key: 'start', label: 'Début', step: 1, text: v => `${mm(v)} du nez` },
  { key: 'height', label: 'Hauteur', step: 1, text: v => `${mm(v)} au-dessus de la narine` },
  { key: 'length', label: 'Longueur', step: 1, text: mm },
  { key: 'lift', label: 'Remontée', step: 1, text: v => (v < 0.5 ? 'à plat' : `${mm(v)} vers la tempe`) },
  { key: 'width', label: 'Largeur du voile', step: 1, text: mm },
  { key: 'depth', label: 'Intensité', step: 0.05, text: v => `${Math.round(v * 100)} %` },
];
const HANDLE_NAME: Record<BlushHandle, string> = {
  start: 'Début',
  height: 'Hauteur',
  width: 'Largeur du voile',
  end: 'Bout',
};

/**
 * Guide du blush (blush-guide-v1) : quatre points par joue, un aperçu en pointillés sur la pommette, puis un voile posé en
 * une fois et annulé en une fois. Les deux joues suivent le même réglage. Chargé à la demande.
 */
export default function BlushGuide({
  studio,
  product,
  face,
  ready,
  onTake,
  onClose,
  onNotice,
  onShown,
}: {
  studio: Studio;
  product: CosmeticProduct | undefined;
  face: string | undefined;
  ready: boolean;
  onTake: (id: string) => Promise<void>;
  onClose: () => void;
  onNotice: (message: string) => void;
  onShown?: (shown: boolean) => void;
}) {
  const panel = useRef<HTMLElement>(null),
    layer = useRef<HTMLDivElement>(null),
    paths = useRef<Partial<Record<LinerSide, SVGGElement | null>>>({}),
    buttons = useRef<Partial<Record<string, HTMLButtonElement | null>>>({}),
    [faceShape] = useState(() => preferredBeautyProfile().face),
    host = useGuideCard(panel, onClose, onShown),
    [overlay] = useState(() => new BlushOverlay(studio)),
    [shape, setShape] = useState(() => preferredBlush(faceShape)),
    [traced, setTraced] = useState<number | null>(null),
    [faint, setFaint] = useState(false),
    [busy, setBusy] = useState(false);

  // L'aperçu suit chaque image présentée : la joue bouge, la vue tourne, sans boucle à part.
  useLayoutEffect(() => {
    if (!host) return;
    const draw = () => {
      const rect = layer.current?.getBoundingClientRect(),
        frame = rect && overlay.frame();
      if (!rect) return;
      for (const side of SIDES) {
        const path = frame ? outlinePath(frame[side].outline, rect.left, rect.top) : '';
        for (const element of paths.current[side]?.children ?? []) element.setAttribute('d', path);
        for (const name of BLUSH_HANDLES) {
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

  const edit = (patch: Partial<BlushShape>) => {
      setFaint(false);
      const next = normalizeBlush({ ...shape, ...patch });
      setShape(next);
      rememberBlush(next);
    },
    drag = (side: LinerSide, name: BlushHandle, x: number, y: number) =>
      edit(
        nearestBlush(shape, name, candidate => {
          const at = overlay.handle(candidate, name, side);
          return at ? Math.hypot(at.x - x, at.y - y) : Infinity;
        }),
      ),
    nudge = (side: LinerSide, name: BlushHandle, key: string) => {
      const along = key === 'ArrowLeft' || key === 'ArrowRight';
      // Le bout va dans les deux sens ; les autres points n'en ont qu'un.
      if (name !== 'end' && along !== (name === 'start')) return false;
      const target = name !== 'end' ? name : along ? 'length' : 'lift',
        // À l'écran, la joue droite du modèle est à gauche : son oreille aussi.
        sign = along ? ((key === 'ArrowLeft') === (side === 'right') ? 1 : -1) : key === 'ArrowUp' ? 1 : -1;
      // Le point « Hauteur » tient le bord du bas : monter le fait monter.
      edit({ [target]: shape[target] + sign * SLIDERS.find(slider => slider.key === target)!.step });
      return true;
    };
  const again = traced !== null && studio.isLastPress(traced),
    entry = product && catalogEntry(sourceProductId(product)),
    usable =
      !!product &&
      !product.fx &&
      !!entry?.kind.startsWith('Blush') &&
      ['faceSkin', 'leftCheek', 'rightCheek'].every(zone => product.allowedRegions.includes(zone as 'faceSkin')),
    // Un rose clair ne se voit pas sur une peau foncée : la teinte qui le remplace est déjà proposée.
    shades = SHADES.filter(id => !suggestedShade(id, faceCarnation(face))),
    advised = FACE_BLUSH[faceShape ?? ''],
    preset = (Object.keys(BLUSH_PRESETS) as BlushPreset[]).find(id => sameBlush(shape, BLUSH_PRESETS[id].shape));
  const trace = async () => {
    setBusy(true);
    try {
      const strokes = overlay.strokes(shape);
      if (!strokes.length) return onNotice('Le guide n’a pas trouvé la joue sur ce visage.');
      const result = await studio.traceGuide(
        strokes,
        blushSettings(shape, product!.family === 'powder'),
        again ? traced : undefined,
      );
      if (typeof result === 'string') return onNotice(`Blush non posé : ${result}`);
      setTraced(result);
      setFaint(true);
      onNotice('Blush posé. Annuler le retire en une fois.');
    } catch (error) {
      onNotice(`Blush non posé : ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section
      ref={panel}
      className="atelier-fx-card hair-salon-card liner-guide-card blush-guide-card"
      aria-labelledby="blush-guide-title"
      aria-busy={busy}
      tabIndex={-1}
    >
      <header>
        <h2 id="blush-guide-title">
          <PenLine size={16} aria-hidden="true" /> Guide du blush
        </h2>
        <div className="hair-salon-history">
          <button type="button" className="close-button" aria-label="Fermer le guide du blush" onClick={onClose}>
            <X size={18} aria-hidden="true" />
          </button>
        </div>
      </header>
      <p className="microcopy">
        {
          'Tirez les points sur la joue, ou réglez ici. Le voile reste sous l’œil et loin du nez. Rien n’est posé avant «\u00a0Tracer\u00a0».'
        }
      </p>
      <div className="hair-salon-tools" role="group" aria-label="Forme de départ">
        {(Object.keys(BLUSH_PRESETS) as BlushPreset[]).map(id => (
          <button key={id} type="button" aria-pressed={preset === id} onClick={() => edit(BLUSH_PRESETS[id].shape)}>
            {BLUSH_PRESETS[id].label}
          </button>
        ))}
      </div>
      {advised && <p className="microcopy">Conseillé par votre profil beauté : {BLUSH_PRESETS[advised].label}.</p>}
      {SLIDERS.map(({ key, label, step, text }) => (
        <label key={key} className="hair-salon-range">
          <span>
            {label} <output>{text(shape[key])}</output>
          </span>
          <input
            type="range"
            aria-label={label}
            min={BLUSH_LIMITS[key][0]}
            max={BLUSH_LIMITS[key][1]}
            step={step}
            value={shape[key]}
            aria-valuetext={text(shape[key])}
            onChange={event => edit({ [key]: Number(event.target.value) })}
          />
        </label>
      ))}
      <div className="hair-salon-tools" role="group" aria-label="Teinte du blush">
        {shades.map(id => (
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
          Choisissez une teinte ci-dessus : le produit en main n’est pas un blush.
        </p>
      )}
      <button
        type="button"
        className="atelier-fx-toggle liner-guide-trace"
        disabled={!ready || busy || !usable}
        onClick={() => void trace()}
      >
        <PenLine size={16} aria-hidden="true" /> {again ? 'Retracer' : 'Tracer'} le blush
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
              BLUSH_HANDLES.map(name => {
                const text = SLIDERS.filter(({ key }) =>
                  name === 'end' ? key === 'length' || key === 'lift' : key === name,
                )
                  .map(slider => slider.text(shape[slider.key]))
                  .join(', ');
                return (
                  <GuideHandle
                    key={`${side}.${name}`}
                    name={name}
                    side={side}
                    label={`${HANDLE_NAME[name]}, ${SIDE_NAME[side]} : ${text}`}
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

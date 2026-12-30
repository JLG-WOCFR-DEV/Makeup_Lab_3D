import { isContactBrush } from '../../../packages/domain/src/brush-contact';
import { ContactPreview } from './ContactPreview';
import { createPortal } from 'react-dom';
import { useImperativeHandle, type RefObject, lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Check, Paintbrush, Save, Trash2, X } from 'lucide-react';
import type { CosmeticProduct } from '../../../packages/domain/src';
import type { StudioOptions } from './studio-types';
import {
  BRUSH_PRESETS,
  brushCompatible,
  brushPreset,
  recommendedBrush,
  rememberBrushSettings,
  savedBrushSettings,
  savedBrushAngles,
  rememberBrushAngle,
  type BrushPreset,
  type BrushSettings,
} from './brush-presets';
import {
  MAX_SAVED_BRUSHES,
  deleteMyBrush,
  myBrushMeta,
  saveMyBrush,
  savedMyBrushes,
  type SavedBrushPreset,
} from './quick-resume';
import './brush-palette.css';

const BrushDials = lazy(() => import('./BrushDials'));
const BrushViewer = lazy(() => import('./BrushViewer'));
interface Props {
  quickBrush?: RefObject<((button: HTMLButtonElement) => void) | null>;
  product: CosmeticProduct;
  options: StudioOptions;
  ready: boolean;
  onOptions: (patch: Partial<StudioOptions>) => void;
}

export function BrushPalette({ product, options, ready, onOptions, quickBrush }: Props) {
  const trigger = useRef<HTMLButtonElement>(null),
    wasOpen = useRef(false);
  const [portal, setPortal] = useState<Element | null>(null);
  const open = !!portal;
  const returnTo = useRef<HTMLButtonElement | null>(null);
  useImperativeHandle(
    quickBrush,
    () => button => {
      returnTo.current = button;
      setPortal(button.closest('.app-shell') ?? document.body);
    },
    [],
  );
  const [remembered, setRemembered] = useState(savedBrushSettings);
  const candidate = options.brush ? brushPreset(options.brush) : undefined;
  const chosen = candidate && brushCompatible(candidate, product) ? candidate : undefined;
  useEffect(() => {
    if (wasOpen.current && !open) {
      (returnTo.current?.isConnected ? returnTo.current : trigger.current)?.focus({ preventScroll: true });
      returnTo.current = null;
    }
    wasOpen.current = open;
  }, [open]);
  const currentSettings = chosen
    ? {
        ...remembered,
        [chosen.id]: {
          radius: options.radius,
          pressure: options.pressure,
          flow: options.flow ?? 1,
          brushLoad: options.brushLoad ?? 0.65,
        },
      }
    : remembered;
  return (
    <div className="brush-palette">
      <button
        ref={trigger}
        className="secondary-button brush-palette-launch"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={e => setPortal(e.currentTarget.closest('.app-shell') ?? document.body)}
      >
        <Paintbrush size={17} />
        <span>
          Pinceaux 3D<small>{chosen ? chosen.label : 'Choisir un applicateur'}</small>
        </span>
      </button>
      {portal &&
        createPortal(
          <PaletteDialog
            product={product}
            ready={ready}
            graphics={options.graphics}
            initial={chosen ?? recommendedBrush(product)}
            remembered={currentSettings}
            initialAngle={chosen ? (options.brushAngle ?? 0) : (savedBrushAngles()[recommendedBrush(product).id] ?? 0)}
            onClose={() => setPortal(null)}
            onApply={(brush, settings, angle) => {
              if (!ready || !brushCompatible(brush, product) || !isContactBrush(brush.id)) return;
              rememberBrushSettings(brush.id, settings);
              rememberBrushAngle(brush.id, angle);
              setRemembered(previous => ({ ...previous, [brush.id]: settings }));
              onOptions({
                ...settings,
                brush: brush.id,
                brushAngle: angle,
                tool: options.tool === 'orbit' ? 'deposit' : options.tool,
                before: false,
                view: 'material',
              });
              setPortal(null);
            }}
          />,
          portal,
        )}
    </div>
  );
}

interface DialogProps {
  product: CosmeticProduct;
  ready: boolean;
  graphics: StudioOptions['graphics'];
  initial: BrushPreset;
  remembered: Record<string, BrushSettings>;
  onClose: () => void;
  initialAngle: number;
  onApply: (brush: BrushPreset, settings: BrushSettings, angle: number) => void;
}
function PaletteDialog({ product, ready, graphics, initial, remembered, initialAngle, onClose, onApply }: DialogProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [id, setId] = useState(initial.id),
    [drafts, setDrafts] = useState(remembered),
    [myBrushes, setMyBrushes] = useState<SavedBrushPreset[]>(savedMyBrushes),
    [saveName, setSaveName] = useState('');
  const [angles, setAngles] = useState(() => ({ ...savedBrushAngles(), [initial.id]: initialAngle }));
  const angle = angles[id] ?? 0;
  const setAngle = (value: number) => setAngles(previous => ({ ...previous, [id]: value }));
  const preset = brushPreset(id)!,
    settings = drafts[id] ?? preset.settings;
  const recommended = recommendedBrush(product),
    compatible = brushCompatible(preset, product);
  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal();
  }, []);
  const adjust = (patch: Partial<BrushSettings>) =>
    setDrafts(previous => ({ ...previous, [id]: { ...(previous[id] ?? preset.settings), ...patch } }));
  const [full, setFull] = useState(false);
  const saveCurrent = () => {
    const name = saveName.trim() || `${preset.label} ${Math.round(settings.radius * 2000)}`,
      next = saveMyBrush({ name, brush: id, settings: { ...settings }, angle }),
      saved = next.some(item => item.name === name);
    setMyBrushes(next);
    setFull(!saved);
    if (saved) setSaveName('');
  };
  return (
    <dialog
      className="brush-dialog"
      ref={dialog}
      aria-labelledby="brush-palette-title"
      onClose={onClose}
      onKeyDown={event => event.stopPropagation()}
    >
      <header className="brush-dialog-heading">
        <div>
          <h2 id="brush-palette-title">La palette de pinceaux</h2>
          <p>Explorez la forme. Adaptez votre geste.</p>
        </div>
        <button className="icon-button" aria-label="Fermer la palette de pinceaux" onClick={onClose}>
          <X size={19} />
        </button>
      </header>
      <p className="brush-product-context">
        Produit actif : <strong>{product.label}</strong>
      </p>
      <div className="brush-dialog-body">
        <div className="brush-list" role="group" aria-label="Types de pinceaux">
          {BRUSH_PRESETS.map(brush => (
            <button
              key={brush.id}
              className={id === brush.id ? 'is-selected' : ''}
              aria-pressed={id === brush.id}
              onClick={() => setId(brush.id)}
            >
              <span>
                <strong>{brush.label}</strong>
                <small>{brush.use}</small>
              </span>
              {id === brush.id && <Check size={16} aria-hidden="true" />}
              {brush.id === recommended.id && <span className="brush-recommendation">Conseillé</span>}
            </button>
          ))}
        </div>
        <div className="brush-detail">
          <Suspense
            fallback={
              <div className="brush-viewer brush-viewer-loading" role="status">
                Préparation du pinceau 3D…
              </div>
            }
          >
            <BrushViewer preset={preset} angle={angle} graphics={graphics} />
          </Suspense>
          <div className="brush-detail-copy">
            <h3>{preset.label}</h3>
            <p>{preset.gesture}</p>
          </div>
          {preset.pending ? (
            <p className="brush-compatibility" role="status">
              {preset.pending}
            </p>
          ) : (
            <>
              {!compatible && (
                <p className="brush-compatibility" role="status">
                  Pour ce produit, utilisez {recommended.label.toLocaleLowerCase('fr')}. Vous pouvez explorer les autres
                  applicateurs ici.
                </p>
              )}
              {isContactBrush(id) && <ContactPreview brush={id} angle={angle} />}
              <div className="brush-dials dialkit-root" data-theme="light" aria-label="Réglages du pinceau">
                <Suspense fallback={null}>
                  <BrushDials settings={settings} angle={angle} onAngle={setAngle} onAdjust={adjust} />
                </Suspense>
              </div>
              <section className="my-brushes" aria-label="Mes pinceaux enregistrés">
                <h4>Mes pinceaux</h4>
                <div className="my-brushes-save">
                  <input
                    type="text"
                    maxLength={32}
                    aria-label="Nom du pinceau à enregistrer"
                    placeholder={`Ex. ${preset.label} léger`}
                    value={saveName}
                    onChange={event => setSaveName(event.target.value)}
                    onKeyDown={event => {
                      if (event.key === 'Enter') {
                        event.preventDefault();
                        saveCurrent();
                      }
                    }}
                  />
                  <button type="button" className="secondary-button" onClick={saveCurrent}>
                    <Save size={16} aria-hidden="true" /> Enregistrer
                  </button>
                </div>
                {full && (
                  <p className="brush-note" role="status">
                    {MAX_SAVED_BRUSHES} pinceaux au plus : supprimez-en un pour enregistrer celui-ci.
                  </p>
                )}
                {myBrushes.length > 0 && (
                  <ul className="my-brushes-list">
                    {myBrushes.map(saved => {
                      const target = brushPreset(saved.brush);
                      if (!target) return null;
                      const ok = brushCompatible(target, product);
                      return (
                        <li key={saved.id} className="my-brush-row">
                          <button
                            type="button"
                            className="my-brush-apply"
                            onClick={() => {
                              setId(target.id);
                              setDrafts(previous => ({ ...previous, [target.id]: { ...saved.settings } }));
                              setAngles(previous => ({ ...previous, [target.id]: saved.angle }));
                              if (ready && ok && isContactBrush(target.id))
                                onApply(target, { ...saved.settings }, saved.angle);
                            }}
                          >
                            <strong>{saved.name}</strong>
                            <small>
                              {myBrushMeta(saved)}
                              {!ok ? ' · autre famille' : ''}
                            </small>
                          </button>
                          <button
                            type="button"
                            className="icon-button my-brush-delete"
                            aria-label={`Supprimer le pinceau ${saved.name}`}
                            onClick={() => {
                              setMyBrushes(deleteMyBrush(saved.id));
                              setFull(false);
                            }}
                          >
                            <Trash2 size={16} aria-hidden="true" />
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
              <button
                className="text-button"
                onClick={() => {
                  setDrafts(previous => ({ ...previous, [id]: { ...preset.settings } }));
                  setAngle(0);
                }}
              >
                Rétablir les réglages de ce pinceau
              </button>
              <p className="brush-note">
                La charge s’applique à la prochaine recharge. Au stylet, votre pression remplace celle de la souris.
              </p>
            </>
          )}
          <p className="brush-note">
            La forme et l’orientation de cette empreinte s’appliquent au dépôt, à la gomme et à l’estompe. Avec
            l’éponge, cliquez pour tapoter ; un glisser espace les touches.
          </p>
        </div>
      </div>
      <footer className="brush-dialog-footer">
        <p>Les réglages choisis sont mémorisés pour chaque pinceau.</p>
        <button
          className="primary-button"
          disabled={!ready || !compatible}
          onClick={() => onApply(preset, { ...settings }, angle)}
        >
          <Check size={16} />
          Utiliser ce pinceau
        </button>
      </footer>
    </dialog>
  );
}

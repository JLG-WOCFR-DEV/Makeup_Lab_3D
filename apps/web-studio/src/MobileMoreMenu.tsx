import type { MobilePaintOptions } from './mobile-paint';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import {
  ArrowDownToLine,
  BookOpen,
  Camera,
  ChevronRight,
  Command,
  Contrast,
  Eye,
  EyeClosed,
  EyeOff,
  Folders,
  Gem,
  GitCompareArrows,
  HelpCircle,
  History,
  Hand,
  Paintbrush,
  Pipette,
  Focus,
  ZoomIn,
  House,
  Image,
  Maximize2,
  Minimize2,
  Palette,
  RotateCcw,
  ScanEye,
  SlidersHorizontal,
  Sparkles,
  SquareDashed,
  Sun,
  Timer,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { ViewAngles } from './ViewAngles';
import { GraphicsStatus } from './GraphicsStatus';
import type { ForcedEyes } from './face-motion';
import type { GraphicsLevel } from './graphics-quality';
import type { StudioReadings } from './studio-readings';
import type { ViewAngle } from './shortcuts';

/**
 * Actions du menu « Plus » du studio Liquid Glass mobile, regroupées en 4 sous-menus repliables
 * (+ « Tout effacer… » isolé) pour garder le menu court sans perdre aucune fonction.
 */
export interface MobileMoreActions {
  touchActions: Record<'pipette' | 'reframe' | 'variant', { label: string; run: () => void }>;
  library: () => void;
  /** Champ de fichier de `ProjectFiles` : le menu ouvre le même sélecteur que « Importer un look ». */
  importInput: RefObject<HTMLInputElement | null>;
  /** Absent dans un onglet d'exemple (l'accueil n'y existe pas). */
  welcome?: () => void;
  commands: () => void;
  guide: () => void;
  guideOpen: boolean;
  fullscreen?: () => void;
  fullscreenActive?: boolean;
  view: (angle: ViewAngle) => void;
  viewAngle: ViewAngle;
  details: boolean;
  compare: (value: 'after' | 'before' | 'curtain' | 'variant') => void;
  before: boolean;
  photo: () => void;
  camera: () => void;
  shooting: (tab: 'shooting' | 'inspire') => void;
  styles: () => void;
  lighting: () => void;
  atelierFx: () => void;
  atelierFxOpen: boolean;
  mixPalette: () => void;
  mixPaletteOpen: boolean;
  zen: () => void;
  solidUi: boolean;
  toggleSolidUi: () => void;
  audio: boolean;
  toggleAudio: () => void;
  /** Yeux forcés (Auto / Ouverts / Fermés), `null` si l'avatar ne supporte pas FaceMotion. */
  eyes: ForcedEyes | null;
  setEyes: (eyes: ForcedEyes) => void;
  /** Indicateur Graphismes & FPS en direct (ouvre l'étape Rendu). */
  graphicsLevel?: GraphicsLevel;
  autoQuality?: number;
  readings: StudioReadings;
  studioReady: boolean;
  openRender: (trigger: HTMLButtonElement) => void;
  outlines: boolean;
  toggleOutlines: () => void;
  /** Essai de dix minutes sur cet appareil (device-trial-v1). */
  trial: () => void;
  reset: () => void;
  /** Absent d'un onglet d'exemple (reset-defaults-v1). */
  defaults?: () => void;
}

type MoreGroupId = 'views' | 'looks' | 'create' | 'settings';

const EYE_CHOICES: readonly { id: ForcedEyes; label: string; icon: typeof Eye }[] = [
  { id: 'auto', label: 'Auto', icon: ScanEye },
  { id: 'open', label: 'Ouverts', icon: Eye },
  { id: 'closed', label: 'Fermés', icon: EyeClosed },
];

interface Props {
  paintOptions: MobilePaintOptions;
  onPaintOption: (key: keyof MobilePaintOptions) => void;
  actions: MobileMoreActions;
  ready: boolean;
  canReset: boolean;
  historyOpen: boolean;
  onHistory: () => void;
  /** Bouton « Plus » : reçoit le focus à la fermeture. */
  trigger: RefObject<HTMLButtonElement | null>;
  onClose: () => void;
}

/**
 * Panneau non modal sous la barre haute, organisé en 4 sous-menus accordéon (Vues & Comparer, Looks & Historique,
 * Créer & Essayer, Réglages & Aide) + « Tout effacer… ». Ne recouvre jamais la capsule ni ne redimensionne le canevas.
 */
export default function MobileMoreMenu({
  paintOptions,
  onPaintOption,
  actions,
  ready,
  canReset,
  historyOpen,
  onHistory,
  trigger,
  onClose,
}: Props) {
  const panel = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  const [openGroup, setOpenGroup] = useState<MoreGroupId | null>('views');
  useLayoutEffect(() => {
    close.current = onClose;
  });
  useLayoutEffect(() => {
    panel.current?.querySelector<HTMLElement>('button:not(:disabled)')?.focus({ preventScroll: true });
  }, []);
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      event.preventDefault();
      event.stopPropagation();
      close.current();
      trigger.current?.focus({ preventScroll: true });
    };
    const outside = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (target && (panel.current?.contains(target) || trigger.current?.contains(target))) return;
      close.current();
    };
    window.addEventListener('keydown', key, true);
    window.addEventListener('pointerdown', outside, true);
    return () => {
      window.removeEventListener('keydown', key, true);
      window.removeEventListener('pointerdown', outside, true);
    };
  }, [trigger]);

  /** Une entrée qui ouvre une fenêtre ou change la vue ferme le menu ; le focus suit la fenêtre ouverte. */
  const run = (action: () => void) => () => {
    close.current();
    action();
  };
  const item = (
    label: string,
    icon: ReactNode,
    action: () => void,
    extra?: { pressed?: boolean; disabled?: boolean; danger?: boolean },
  ) => (
    <button
      type="button"
      className={`mobile-more-item${extra?.danger ? ' is-danger' : ''}`}
      disabled={extra?.disabled ?? !ready}
      aria-pressed={extra?.pressed}
      onClick={run(action)}
    >
      {icon}
      <span>{label}</span>
    </button>
  );

  const toggleGroup = (id: MoreGroupId) => setOpenGroup(current => (current === id ? null : id));
  const group = (id: MoreGroupId, label: string, summary: string, icon: ReactNode, body: ReactNode) => {
    const open = openGroup === id;
    const bodyId = `mobile-more-group-${id}`;
    return (
      <section className={`mobile-more-group${open ? ' is-open' : ''}`} aria-label={label}>
        <button
          type="button"
          className="mobile-more-group-trigger"
          aria-expanded={open}
          aria-controls={bodyId}
          onClick={() => toggleGroup(id)}
        >
          <span className="mobile-more-group-title">
            {icon}
            <span>{label}</span>
          </span>
          <span className="mobile-more-group-meta">
            <small>{summary}</small>
            <ChevronRight size={16} aria-hidden="true" className="mobile-more-chevron" />
          </span>
        </button>
        {open && (
          <div id={bodyId} className="mobile-more-group-body">
            {body}
          </div>
        )}
      </section>
    );
  };

  return (
    <div id="mobile-more-menu" ref={panel} className="mobile-more-menu" role="dialog" aria-label="Plus d’actions">
      {group(
        'views',
        'Vues & Comparer',
        actions.before ? 'Avant' : 'Angles · Zen',
        <Eye size={18} aria-hidden="true" />,
        <>
          <div className="mobile-more-views">
            <ViewAngles
              inline
              mobile={false}
              ready={ready}
              viewAngle={actions.viewAngle}
              hasDetailViews={actions.details}
              showView={angle => {
                // « Bouche » enchaîne ses angles : le menu reste ouvert pour l'appui suivant.
                if (!angle.startsWith('mouth')) close.current();
                actions.view(angle);
              }}
            />
          </div>
          <div className="mobile-more-grid">
            {item(
              actions.before ? 'Voir après' : 'Voir avant',
              <Contrast size={18} aria-hidden="true" />,
              () => actions.compare(actions.before ? 'after' : 'before'),
              { pressed: actions.before },
            )}
            {item('Rideau avant / après', <ScanEye size={18} aria-hidden="true" />, () => actions.compare('curtain'))}
            {item(
              actions.touchActions.variant.label,
              <GitCompareArrows size={18} aria-hidden="true" />,
              actions.touchActions.variant.run,
            )}
            {item(
              actions.touchActions.pipette.label,
              <Pipette size={18} aria-hidden="true" />,
              actions.touchActions.pipette.run,
            )}
            {item(
              actions.touchActions.reframe.label,
              <Focus size={18} aria-hidden="true" />,
              actions.touchActions.reframe.run,
            )}
            {item('Mode Zen · Aperçu pur', <EyeOff size={18} aria-hidden="true" />, actions.zen, { disabled: false })}
          </div>
          {actions.eyes !== null && (
            <div className="mobile-more-eyes" role="group" aria-label="Yeux forcés">
              <span className="mobile-more-label">Yeux</span>
              <div className="mobile-more-segmented">
                {EYE_CHOICES.map(({ id, label, icon: Icon }) => (
                  <button
                    key={id}
                    type="button"
                    className="mobile-more-segment"
                    aria-pressed={actions.eyes === id}
                    onClick={() => actions.setEyes(id)}
                  >
                    <Icon size={16} aria-hidden="true" />
                    <span>{label}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </>,
      )}

      {group(
        'looks',
        'Looks & Historique',
        'Galerie · Frise',
        <Folders size={18} aria-hidden="true" />,
        <div className="mobile-more-grid">
          {item('Mes looks', <Folders size={18} aria-hidden="true" />, actions.library, { disabled: false })}
          {item('Importer un look', <ArrowDownToLine size={18} aria-hidden="true" />, () =>
            actions.importInput.current?.click(),
          )}
          {item('Historique visuel', <History size={18} aria-hidden="true" />, onHistory, {
            pressed: historyOpen,
            disabled: !ready && !historyOpen,
          })}
        </div>,
      )}

      {group(
        'create',
        'Créer & Essayer',
        'Styles · FX · Photo',
        <Sparkles size={18} aria-hidden="true" />,
        <div className="mobile-more-grid">
          {item('Styles & Défi', <BookOpen size={18} aria-hidden="true" />, actions.styles, { disabled: false })}
          {item('Atelier FX', <Gem size={18} aria-hidden="true" />, actions.atelierFx, {
            pressed: actions.atelierFxOpen,
          })}
          {item('Palette Dos de la main', <Palette size={18} aria-hidden="true" />, actions.mixPalette, {
            pressed: actions.mixPaletteOpen,
          })}
          {item('Shooting', <Camera size={18} aria-hidden="true" />, () => actions.shooting('shooting'))}
          {item('Inspire-moi', <Sparkles size={18} aria-hidden="true" />, () => actions.shooting('inspire'))}
          {item('Essayer sur une photo', <Image size={18} aria-hidden="true" />, actions.photo)}
          {item('Essayer à la caméra', <Camera size={18} aria-hidden="true" />, actions.camera)}
        </div>,
      )}

      {group(
        'settings',
        'Réglages & Aide',
        'Lumière · FPS · Guide',
        <SlidersHorizontal size={18} aria-hidden="true" />,
        <>
          <div className="mobile-more-graphics">
            <GraphicsStatus
              level={actions.graphicsLevel}
              autoQuality={actions.autoQuality}
              readings={actions.readings}
              ready={actions.studioReady}
              onOpen={button => {
                close.current();
                actions.openRender(button);
              }}
            />
          </div>
          <div className="mobile-more-grid">
            {(
              [
                ['brushes', 'Accès direct aux pinceaux', Paintbrush],
                ['left', 'Main gauche', Hand],
                ['loupe', 'Loupe au doigt ×2', ZoomIn],
              ] as const
            ).map(([key, label, Icon]) => (
              <button
                key={key}
                type="button"
                className="mobile-more-item"
                aria-pressed={paintOptions[key]}
                onClick={() => onPaintOption(key)}
              >
                <Icon size={18} aria-hidden="true" />
                <span>{label}</span>
                {paintOptions[key] && <span aria-hidden="true">✓</span>}
              </button>
            ))}
            {item('Éclairage', <Sun size={18} aria-hidden="true" />, actions.lighting, { disabled: false })}
            {item('Zones en pointillés', <SquareDashed size={18} aria-hidden="true" />, actions.toggleOutlines, {
              pressed: actions.outlines,
            })}
            {item('Interface opaque', <Contrast size={18} aria-hidden="true" />, actions.toggleSolidUi, {
              pressed: actions.solidUi,
              disabled: false,
            })}
            {item(
              'Sons ASMR',
              actions.audio ? <Volume2 size={18} aria-hidden="true" /> : <VolumeX size={18} aria-hidden="true" />,
              actions.toggleAudio,
              { pressed: actions.audio, disabled: false },
            )}
            {actions.fullscreen &&
              item(
                actions.fullscreenActive ? 'Quitter le plein écran' : 'Plein écran',
                actions.fullscreenActive ? (
                  <Minimize2 size={18} aria-hidden="true" />
                ) : (
                  <Maximize2 size={18} aria-hidden="true" />
                ),
                actions.fullscreen,
                { pressed: actions.fullscreenActive, disabled: false },
              )}
            {item('Guide du studio', <HelpCircle size={18} aria-hidden="true" />, actions.guide, {
              pressed: actions.guideOpen,
              disabled: false,
            })}
            {item('Commandes (⌘K)', <Command size={18} aria-hidden="true" />, actions.commands, { disabled: false })}
            {item('Essai de dix minutes', <Timer size={18} aria-hidden="true" />, actions.trial)}
            {actions.welcome &&
              item('Revoir l’accueil', <House size={18} aria-hidden="true" />, actions.welcome, { disabled: false })}
          </div>
        </>,
      )}

      <div className="mobile-more-footer">
        {item('Tout effacer…', <Trash2 size={18} aria-hidden="true" />, actions.reset, {
          disabled: !ready || !canReset,
          danger: true,
        })}
        {actions.defaults &&
          item('Réinitialiser par défaut…', <RotateCcw size={18} aria-hidden="true" />, actions.defaults)}
      </div>
    </div>
  );
}

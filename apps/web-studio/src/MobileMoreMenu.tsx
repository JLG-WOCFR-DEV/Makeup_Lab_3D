import { useEffect, useLayoutEffect, useRef, type ReactNode, type RefObject } from 'react';
import {
  ArrowDownToLine,
  Camera,
  Command,
  Contrast,
  Eye,
  EyeClosed,
  EyeOff,
  Folders,
  Gem,
  History,
  House,
  Image,
  Palette,
  ScanEye,
  Sparkles,
  SquareDashed,
  Sun,
  Trash2,
} from 'lucide-react';
import { ViewAngles } from './ViewAngles';
import { GraphicsStatus } from './GraphicsStatus';
import type { ForcedEyes } from './face-motion';
import type { GraphicsLevel } from './graphics-quality';
import type { StudioReadings } from './studio-readings';
import type { ViewAngle } from './shortcuts';

/**
 * Lot 41d · actions du menu « Plus » du studio Liquid Glass mobile. Chaque entrée appelle le gestionnaire partagé
 * de `App`, sans aucune perte de fonctionnalité par rapport au bureau.
 */
export interface MobileMoreActions {
  library: () => void;
  /** Champ de fichier de `ProjectFiles` : le menu ouvre le même sélecteur que « Importer un look ». */
  importInput: RefObject<HTMLInputElement | null>;
  /** Absent dans un onglet d'exemple (l'accueil n'y existe pas). */
  welcome?: () => void;
  commands: () => void;
  view: (angle: ViewAngle) => void;
  viewAngle: ViewAngle;
  details: boolean;
  compare: (value: 'after' | 'before' | 'curtain') => void;
  before: boolean;
  photo: () => void;
  camera: () => void;
  shooting: (tab: 'shooting' | 'inspire') => void;
  /** Lot 41d : accès directs Éclairage, Atelier FX, Palette Dos de la main et Mode Zen. */
  lighting: () => void;
  atelierFx: () => void;
  atelierFxOpen: boolean;
  mixPalette: () => void;
  mixPaletteOpen: boolean;
  zen: () => void;
  solidUi: boolean;
  toggleSolidUi: () => void;
  /** Lot 41d : yeux forcés (Auto / Ouverts / Fermés), `null` si l'avatar ne supporte pas FaceMotion. */
  eyes: ForcedEyes | null;
  setEyes: (eyes: ForcedEyes) => void;
  /** Lot 41d : indicateur Graphismes & FPS en direct (ouvre l'étape Rendu). */
  graphicsLevel?: GraphicsLevel;
  autoQuality?: number;
  readings: StudioReadings;
  studioReady: boolean;
  openRender: (trigger: HTMLButtonElement) => void;
  outlines: boolean;
  toggleOutlines: () => void;
  reset: () => void;
}

const EYE_CHOICES: readonly { id: ForcedEyes; label: string; icon: typeof Eye }[] = [
  { id: 'auto', label: 'Auto', icon: ScanEye },
  { id: 'open', label: 'Ouverts', icon: Eye },
  { id: 'closed', label: 'Fermés', icon: EyeClosed },
];

interface Props {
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
 * Panneau non modal sous la barre haute : fichiers, historique, vues, affichage, essayage et zones. Il ne recouvre ni
 * la capsule (hauteur bornée par la CSS) ni ne redimensionne le canevas. Échap ou un appui hors du panneau le ferment.
 */
export default function MobileMoreMenu({ actions, ready, canReset, historyOpen, onHistory, trigger, onClose }: Props) {
  const panel = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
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
    extra?: { pressed?: boolean; disabled?: boolean },
  ) => (
    <button
      type="button"
      className="mobile-more-item"
      disabled={extra?.disabled ?? !ready}
      aria-pressed={extra?.pressed}
      onClick={run(action)}
    >
      {icon}
      <span>{label}</span>
    </button>
  );

  return (
    <div id="mobile-more-menu" ref={panel} className="mobile-more-menu" role="dialog" aria-label="Plus d’actions">
      <section aria-label="Fichiers et raccourcis">
        {item('Mes looks', <Folders size={18} aria-hidden="true" />, actions.library, { disabled: false })}
        {item('Importer un look', <ArrowDownToLine size={18} aria-hidden="true" />, () =>
          actions.importInput.current?.click(),
        )}
        {item('Historique visuel', <History size={18} aria-hidden="true" />, onHistory, {
          pressed: historyOpen,
          disabled: !ready && !historyOpen,
        })}
        {item('Commandes (⌘K)', <Command size={18} aria-hidden="true" />, actions.commands, { disabled: false })}
        {actions.welcome &&
          item('Revoir l’accueil', <House size={18} aria-hidden="true" />, actions.welcome, { disabled: false })}
      </section>
      <section aria-label="Vues du visage" className="mobile-more-views">
        <ViewAngles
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
      </section>
      <section aria-label="Création et studio">
        {item('Éclairage', <Sun size={18} aria-hidden="true" />, actions.lighting, { disabled: false })}
        {item('Atelier FX', <Gem size={18} aria-hidden="true" />, actions.atelierFx, {
          pressed: actions.atelierFxOpen,
        })}
        {item('Palette Dos de la main', <Palette size={18} aria-hidden="true" />, actions.mixPalette, {
          pressed: actions.mixPaletteOpen,
        })}
        {item('Essayer sur une photo', <Image size={18} aria-hidden="true" />, actions.photo)}
        {item('Essayer à la caméra', <Camera size={18} aria-hidden="true" />, actions.camera)}
        {item('Shooting', null, () => actions.shooting('shooting'))}
        {item('Inspire-moi', <Sparkles size={18} aria-hidden="true" />, () => actions.shooting('inspire'))}
      </section>
      <section aria-label="Affichage du maquillage">
        {item('Après', null, () => actions.compare('after'), {
          pressed: !actions.before,
        })}
        {item('Avant', null, () => actions.compare('before'), {
          pressed: actions.before,
        })}
        {item('Rideau avant / après', null, () => actions.compare('curtain'))}
        {item('Mode Zen · Aperçu pur', <EyeOff size={18} aria-hidden="true" />, actions.zen, { disabled: false })}
        {item('Zones en pointillés', <SquareDashed size={18} aria-hidden="true" />, actions.toggleOutlines, {
          pressed: actions.outlines,
        })}
        {item('Interface opaque', <Contrast size={18} aria-hidden="true" />, actions.toggleSolidUi, {
          pressed: actions.solidUi,
          disabled: false,
        })}
      </section>
      <section aria-label="Yeux et graphismes" className="mobile-more-status">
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
      </section>
      <section aria-label="Effacement">
        {item('Tout effacer…', <Trash2 size={18} aria-hidden="true" />, actions.reset, {
          disabled: !ready || !canReset,
        })}
      </section>
    </div>
  );
}

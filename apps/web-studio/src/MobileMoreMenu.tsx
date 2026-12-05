import { useEffect, useLayoutEffect, useRef, type ReactNode, type RefObject } from 'react';
import { ArrowDownToLine, Folders, History, House, PanelLeft, Sparkles, SquareDashed, Trash2 } from 'lucide-react';
import { ViewAngles } from './ViewAngles';
import type { ViewAngle } from './shortcuts';

/**
 * Lot 40e · actions du menu « Plus » du plein écran mobile. Chaque entrée appelle le gestionnaire déjà utilisé par
 * l'Atelier classique (App) : aucune logique n'est dupliquée ici.
 */
export interface MobileMoreActions {
  library: () => void;
  /** Champ de fichier de `ProjectFiles` : le menu ouvre le même sélecteur que « Importer un look ». */
  importInput: RefObject<HTMLInputElement | null>;
  /** Absent dans un onglet d'exemple (l'accueil n'y existe pas). */
  welcome?: () => void;
  view: (angle: ViewAngle) => void;
  viewAngle: ViewAngle;
  details: boolean;
  compare: (value: 'after' | 'before' | 'curtain') => void;
  before: boolean;
  photo: () => void;
  camera: () => void;
  shooting: (tab: 'shooting' | 'inspire') => void;
  outlines: boolean;
  toggleOutlines: () => void;
  reset: () => void;
  /** Retour à l'Atelier classique (le bouton du bandeau ne tient pas à 390 px). */
  classic: () => void;
}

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
      <section aria-label="Fichiers">
        {item('Mes looks', <Folders size={18} aria-hidden="true" />, actions.library, { disabled: false })}
        {item('Importer un look', <ArrowDownToLine size={18} aria-hidden="true" />, () =>
          actions.importInput.current?.click(),
        )}
        {item('Historique visuel', <History size={18} aria-hidden="true" />, onHistory, {
          pressed: historyOpen,
          disabled: !ready && !historyOpen,
        })}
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
      <section aria-label="Affichage du maquillage">
        {item('Après', null, () => actions.compare('after'), {
          pressed: !actions.before,
        })}
        {item('Avant', null, () => actions.compare('before'), {
          pressed: actions.before,
        })}
        {item('Rideau avant / après', null, () => actions.compare('curtain'))}
      </section>
      <section aria-label="Essayer et photographier">
        {item('Essayer sur une photo', null, actions.photo)}
        {item('Essayer à la caméra', null, actions.camera)}
        {item('Shooting', null, () => actions.shooting('shooting'))}
        {item('Inspire-moi', <Sparkles size={18} aria-hidden="true" />, () => actions.shooting('inspire'))}
      </section>
      <section aria-label="Repères et effacement">
        {item('Zones en pointillés', <SquareDashed size={18} aria-hidden="true" />, actions.toggleOutlines, {
          pressed: actions.outlines,
        })}
        {item('Tout effacer…', <Trash2 size={18} aria-hidden="true" />, actions.reset, {
          disabled: !ready || !canReset,
        })}
        {item('Atelier classique', <PanelLeft size={18} aria-hidden="true" />, actions.classic, { disabled: false })}
      </section>
    </div>
  );
}

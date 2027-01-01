import {
  Fragment,
  lazy,
  Suspense,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type RefObject,
  type CSSProperties,
  type ComponentType,
} from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeftRight,
  ArrowUpFromLine,
  Check,
  ChevronDown,
  Command,
  EyeOff,
  FlipHorizontal2,
  Gem,
  GripHorizontal,
  History,
  House,
  Layers,
  Maximize2,
  Minimize2,
  MoreHorizontal,
  Paintbrush,
  Palette,
  Pin,
  PinOff,
  Redo2,
  RotateCcw,
  SlidersHorizontal,
  Stamp,
  Undo2,
  X,
} from 'lucide-react';
import type { CosmeticProduct, FaceGemKind, FaceGemSize } from '../../../packages/domain/src';
import type { StencilShape } from '../../../packages/domain/src/brush-stencil';
import { FACE_GEMS } from '../../../packages/domain/src/makeup-fx';
import { FACE_GEM_LABELS, STENCIL_LABELS } from './fx-labels';
import type { Tool } from './studio-types';
import type { Studio } from './studio';
import { fullscreenAvailable, preferredFullscreen, rememberFullscreen, toggleFullscreen } from './immersive-layout';
import { formatBrushDiameter } from './brush-assist';
import { productSwatch, swatchClass } from './kit';
import { RADIUS_RANGE, TOOL_KEYS, stepRadius } from './shortcuts';
import { STEP_ICONS } from './StepRail';
import { TOOL_CHOICES } from './ToolOverlay';
import {
  GUIDED_STEPS,
  WORKFLOW_STEP_GROUPS,
  suggestedStepsForRegion,
  workflowStep,
  type WorkflowStepGroup,
  type WorkflowStepId,
} from './workflow-steps';
import { eventAt } from './pending-pointer-stroke';
import { drawLoupe, readMobilePaint, saveMobilePaint } from './mobile-paint';
import type { MobileMoreActions } from './MobileMoreMenu';
import { useStudioReading, type StudioReadings } from './studio-readings';

const MobileMoreMenu = lazy(() => import('./MobileMoreMenu'));

/** Ordre de la molette et du glisser : Rotation ferme le cycle. */
export const CAPSULE_TOOLS: readonly Tool[] = ['deposit', 'smudge', 'erase', 'cotton', 'orbit'];
export const nextCapsuleTool = (tool: Tool, direction: 1 | -1): Tool =>
  CAPSULE_TOOLS[(CAPSULE_TOOLS.indexOf(tool) + direction + CAPSULE_TOOLS.length) % CAPSULE_TOOLS.length]!;
const toolLabel = (tool: Tool) => TOOL_CHOICES.find(choice => choice.id === tool)?.label ?? 'Rotation';
const STEP_LIST: readonly WorkflowStepId[] = [...GUIDED_STEPS.map(step => step.id), 'render'];
const STEP_GROUP_ORDER: readonly WorkflowStepGroup[] = ['avatar', 'makeup', 'studio'];

export interface ImmersiveChromeProps {
  /** studio-glass-v1 (lot 40c) : verre liquide sous les îlots, préférence active et interface non opaque. */
  glass?: boolean;
  mobile: boolean;
  ready: boolean;
  /** Outil, taille et symétrie : actifs aussi pendant l'enregistrement du brouillon. */
  adjustable: boolean;
  step: WorkflowStepId;
  /** L'étape peint et un produit de l'étape est au pinceau. */
  canPaint: boolean;
  /** Étape de maquillage sans produit : la capsule propose d'en choisir un. */
  needsProduct: boolean;
  product: CosmeticProduct;
  tool: Tool;
  radius: number;
  symmetry: boolean;
  /** Réserve affichée en anneau quand le pinceau illimité est désactivé (`null` sinon). */
  reserve?: number | null;
  /** Souscription locale du bouton produit à `brushReserve`, évite de réveiller `<App />` pendant le tracé. */
  readings?: StudioReadings;
  brushUnlimited?: boolean;
  drawerOpen: boolean;
  kitOpen: boolean;
  /** Feuille mobile : étapes déroulées en bandeau horizontal. */
  stepsOpen: boolean;
  kitButton: RefObject<HTMLButtonElement | null>;
  onSteps: (open: boolean) => void;
  onStep: (step: WorkflowStepId) => void;
  onProduct: () => void;
  onToolMenu: (x: number, y: number) => void;
  onTool: (tool: Tool) => void;
  onRadius: (radius: number) => void;
  onSymmetry: (enabled: boolean) => void;
  /** OP-24 : dernier réglage distinct (teinte, pinceau, taille) pour basculer en un geste. */
  previousSetup?: { label: string; swatch?: string } | null;
  onSwapSetup?: () => void;
  onQuickBrush?: (button: HTMLButtonElement) => void;
  onKit: (trigger: HTMLButtonElement) => void;
  onSettings: () => void;
  /** Studio, scène et racine : recadrage par décalage de vue, teinte du curseur, effacement des îlots pendant un geste. */
  studio: RefObject<Studio | null>;
  host: RefObject<HTMLDivElement | null>;
  shell: RefObject<HTMLDivElement | null>;
  /** Teinte de l'anneau du curseur (`null` : couleur historique). */
  tint: string | null;
  /** Emplacements des portails : îlot haut (historique, plein écran) et en-tête du tiroir. */
  historySlot: HTMLElement | null;
  drawerSlot: HTMLElement | null;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  historyOpen: boolean;
  historyButton: RefObject<HTMLButtonElement | null>;
  onHistory: () => void;
  onFullscreen: () => void;
  /** reset-defaults-v1 : ouvre la confirmation ; absent d'un onglet d'exemple. */
  onDefaults?: () => void;
  /** Lot 41d : Mode Zen (H) et palette de commandes (⌘K) accessibles depuis la barre haute. */
  zenMode: boolean;
  onZen: () => void;
  onCommands: () => void;
  /** Bureau : entrées du menu « … » (le champ de fichier et l'accueil restent ceux de la barre haute). */
  onImport?: () => void;
  onWelcome?: () => void;
  /** Référence externe du bouton « Plus » mobile : reçoit le focus au retour de Photo ou Caméra. */
  moreButtonRef?: RefObject<HTMLButtonElement | null>;
  drawerPinned: boolean;
  onPin: (pinned: boolean) => void;
  onCloseDrawer: () => void;
  /** Mobile (lot 40b) : feuille du bas ouverte (nuancier, calques, réglages), calques affichés. */
  sheetOpen?: boolean;
  /** Salon de coiffure ou mode Shooting affiché : sur mobile, son panneau couvre le bas de la scène. */
  cardOpen?: boolean;
  layersOpen?: boolean;
  onLayers?: (trigger: HTMLButtonElement) => void;
  /** Appui long (pipette) et double tap (recadrer) sur le visage, au doigt. */
  onPipette?: (x: number, y: number) => void;
  onReframe?: () => void;
  /** Lot 41d : menu « Plus » du studio Liquid Glass mobile (vues, essayage, yeux, graphismes, création). */
  more?: MobileMoreActions;
  /**
   * capsule-fx-v1 : outils de l'Atelier FX en main. Pose de strass (le clic sur le visage pose une gemme) et pochoir
   * du pinceau ; absents = capsule historique.
   */
  gem?: { kind: FaceGemKind; size: FaceGemSize } | null;
  onGem?: (next: { kind: FaceGemKind; size: FaceGemSize } | null) => void;
  stencil?: StencilShape | null;
  onStencil?: (next: StencilShape | null) => void;
}

const gemDiameter = (size: FaceGemSize) => `${(FACE_GEMS.diameter[size] * 1000).toFixed(1).replace('.', ',')} mm`;
const nextGemSize = (size: FaceGemSize): FaceGemSize =>
  FACE_GEMS.sizes[(FACE_GEMS.sizes.indexOf(size) + 1) % FACE_GEMS.sizes.length] ?? size;

/** Crans de la feuille mobile : aperçu, moitié, plein. */
export const SHEET_DETENTS = ['peek', 'half', 'full'] as const;
export type SheetDetent = (typeof SHEET_DETENTS)[number];
const DETENT_LABELS: Record<SheetDetent, string> = { peek: 'aperçu', half: 'moitié', full: 'plein' };
/** Gestes tactiles du lot 40b : seuils en millisecondes et en pixels CSS. */
export const TOUCH_GESTURES = { longPressMs: 520, tapMs: 280, doubleTapMs: 320, slop: 10, doubleTapSlop: 32 } as const;
/** Pas de contrôle de l'appui long : un pas deux fois plus long que prévu trahit une page figée. */
const HOLD_TICK_MS = 65;
/** Cran le plus proche d'une hauteur de feuille (fraction de la hauteur visible), pour le glisser de la poignée. */
export function nearestDetent(fraction: number): SheetDetent {
  return fraction < 0.38 ? 'peek' : fraction < 0.72 ? 'half' : 'full';
}

interface CapsuleProductButtonProps {
  product: CosmeticProduct;
  swatch?: string | null;
  drawerOpen: boolean;
  ready: boolean;
  mobile: boolean;
  readings?: StudioReadings;
  brushUnlimited?: boolean;
  fallbackReserve?: number | null;
  onProduct: () => void;
}

/** Bouton produit de la capsule : lit la réserve directement sans réveiller `<App />` à chaque échantillon. */
function CapsuleProductButton({
  product,
  swatch,
  drawerOpen,
  ready,
  mobile,
  readings,
  brushUnlimited,
  fallbackReserve,
  onProduct,
}: CapsuleProductButtonProps) {
  const liveReserve = useStudioReading(readings, value =>
    brushUnlimited ? null : Math.round(value.brushReserve * 100) / 100,
  );
  const reserve = readings ? liveReserve : (fallbackReserve ?? null);
  return (
    <button
      type="button"
      className="capsule-product"
      aria-expanded={drawerOpen}
      aria-controls="studio-inspector"
      aria-label={`Teinte au pinceau : ${product.label}${reserve === 0 ? ' (pinceau vide)' : ''}. Ouvrir le nuancier`}
      title="Nuancier de l’étape"
      disabled={!ready && !mobile}
      onClick={onProduct}
    >
      <span
        className="capsule-reserve"
        data-reserve={reserve === null ? undefined : reserve === 0 ? 'empty' : 'finite'}
        style={reserve === null ? undefined : ({ '--reserve': `${Math.round(reserve * 100)}%` } as CSSProperties)}
        title={reserve === null ? undefined : `Réserve du pinceau : ${Math.round(reserve * 100)} %`}
        aria-hidden="true"
      >
        <span
          className={swatchClass('capsule-swatch', product)}
          style={{ background: swatch ?? 'linear-gradient(135deg, #fff8, #fff2)' }}
        />
      </span>
      <span className="capsule-name">{product.label}</span>
    </button>
  );
}

/**
 * Lot 40 · capsule d'outil (`tool-capsule-v1`) : toujours au même endroit, en bas au centre, sur bureau, en plein écran
 * et sur mobile. Étape, produit, outil, taille et miroir ; « Rotation seule » quand rien ne peut être peint.
 * Le curseur parlant (glyphe d'outil teinté près du pointeur) est rendu ici, placé par App sans rendu React.
 */
export default function ImmersiveChrome(props: ImmersiveChromeProps) {
  const { mobile, ready, adjustable, step, canPaint, needsProduct, product, tool, radius, symmetry, reserve } = props;
  const gem = props.gem ?? null,
    stencil = canPaint ? (props.stencil ?? null) : null;
  const StepIcon = STEP_ICONS[step],
    ToolIcon = TOOL_CHOICES.find(choice => choice.id === tool)?.icon ?? STEP_ICONS.face;
  const swatch = productSwatch(product);
  const stepsButton = useRef<HTMLButtonElement>(null);
  const toolButton = useRef<HTMLButtonElement>(null);
  const capsule = useRef<HTMLDivElement>(null);
  // Halo bref à chaque changement d'outil.
  const [halo, setHalo] = useState(0);
  const lastTool = useRef(tool);
  useEffect(() => {
    if (lastTool.current !== tool) setHalo(value => value + 1);
    lastTool.current = tool;
  }, [tool]);

  // Molette sur la capsule : outil suivant (sur la taille : diamètre). Écouteur non passif pour ne pas faire défiler.
  const latest = useRef(props);
  useLayoutEffect(() => {
    latest.current = props;
  });

  // Plein écran réel : état suivi ici ; un choix mémorisé revient au premier appui hors du visage (l'API exige un geste).
  const [fullscreen, setFullscreen] = useState(false);
  useEffect(() => {
    const sync = () => {
      const on = !!document.fullscreenElement;
      setFullscreen(on);
      if (!on) rememberFullscreen(false);
    };
    sync();
    document.addEventListener('fullscreenchange', sync);
    const resume = (event: globalThis.PointerEvent) => {
      if (event.target instanceof Element && event.target.closest('.stage')) return;
      window.removeEventListener('pointerdown', resume, true);
      if (!document.fullscreenElement) void toggleFullscreen();
    };
    if (preferredFullscreen()) window.addEventListener('pointerdown', resume, true);
    return () => {
      document.removeEventListener('fullscreenchange', sync);
      window.removeEventListener('pointerdown', resume, true);
    };
  }, []);

  const [paintOptions, setPaintOptions] = useState(readMobilePaint);
  const lens = useRef<HTMLCanvasElement>(null);
  const showBrush = mobile && paintOptions.brushes && !stencil && !!props.onQuickBrush;
  // Conserver les crans par étape, indépendamment des calques et de la trousse.
  const sheetOpen = !!props.sheetOpen;
  const panelKey = props.layersOpen ? 'layers' : props.kitOpen ? 'tools' : step;
  const [detents, setDetents] = useState<Record<string, SheetDetent>>({});
  const detent = detents[panelKey] ?? 'half';
  const setDetent = (next: SheetDetent) => setDetents(prev => ({ ...prev, [panelKey]: next }));
  useLayoutEffect(() => {
    const root = props.shell.current;
    if (!root || !mobile) return;
    root.setAttribute('data-sheet', sheetOpen ? detent : 'half');
    return () => root.removeAttribute('data-sheet');
  }, [props.shell, mobile, detent, sheetOpen]);

  // iPhone : Safari ne met pas un élément en plein écran ; le manifeste `standalone` (écran d'accueil) en tient lieu.
  const [canFullscreen] = useState(fullscreenAvailable);

  // Le tiroir (bureau) ou la feuille (mobile) recadre le visage dans la zone libre par décalage de vue, sans toucher
  // au canevas : couverture à droite pour un panneau latéral, en bas pour une feuille qui prend toute la largeur.
  const { studio, host, drawerOpen, cardOpen } = props;
  useLayoutEffect(() => {
    const instance = studio.current;
    if (!instance) return;
    const selectors = mobile
      ? sheetOpen
        ? ['.mobile-panel-heading', '#studio-inspector', '#studio-tools']
        : cardOpen
          ? ['.hair-salon-card', '.shooting-card']
          : []
      : drawerOpen
        ? ['#studio-inspector']
        : [];
    const elements = selectors
      .map(selector => document.querySelector<HTMLElement>(selector))
      .filter((element): element is HTMLElement => !!element);
    if (!elements.length) {
      instance.setViewInset(null);
      return;
    }
    const update = () => {
      const stage = host.current?.getBoundingClientRect();
      let top = Infinity,
        left = Infinity,
        right = -Infinity;
      for (const element of elements) {
        const rect = element.getBoundingClientRect();
        if (!rect.width || !rect.height) continue;
        top = Math.min(top, rect.top);
        left = Math.min(left, rect.left);
        right = Math.max(right, rect.right);
      }
      if (!stage || top === Infinity) {
        instance.setViewInset(null);
        return;
      }
      instance.setViewInset(
        right - left >= stage.width * 0.7
          ? { bottom: Math.max(0, stage.bottom - top) }
          : { right: Math.max(0, stage.right - left) },
      );
    };
    update();
    const observer = new ResizeObserver(update);
    for (const element of elements) observer.observe(element);
    window.addEventListener('resize', update);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', update);
    };
  }, [studio, host, drawerOpen, sheetOpen, cardOpen, mobile, detent, ready]);
  useEffect(() => () => studio.current?.setViewInset(null), [studio]);

  // Verre liquide (lot 40c) : îlots mesurés hors geste, repli sur le flou CSS tant que le studio ne l'affiche pas.
  // Le code du verre (mesure, modèle, shader) n'est chargé qu'une fois l'option active.
  const glass = !!props.glass && ready,
    shellRef = props.shell;
  useEffect(() => {
    const instance = studio.current,
      root = shellRef.current;
    if (!glass || !instance || !root) return;
    let detach: (() => void) | undefined,
      live = true;
    void instance.attachGlass(host, root).then(remove => {
      if (live) detach = remove;
      else remove();
    });
    return () => {
      live = false;
      detach?.();
    };
  }, [glass, studio, host, shellRef]);

  // Curseur parlant : l'anneau prend la teinte du produit au pinceau ; retour à la couleur historique en quittant.
  const { tint } = props;
  useEffect(() => studio.current?.setCursorTint(tint), [studio, tint, ready]);
  useEffect(() => () => studio.current?.setCursorTint(null), [studio]);
  // Lot 40e (`touch-hold-v1`) : au doigt, l'appui immobile est retenu (appui long sans dépôt) et une tape attend la
  // fenêtre du double tap avant de déposer. Les mêmes seuils servent aux gestes ci-dessous.
  useEffect(() => {
    const instance = studio.current;
    if (!mobile || !instance) return;
    instance.setTouchGestures(TOUCH_GESTURES);
    return () => instance.setTouchGestures(null);
  }, [studio, mobile, ready]);

  // Menu « Plus » (mobile) : le bouton garde aussi la référence de l'historique et de Photo/Caméra pour y rendre le focus.
  const [moreOpen, setMoreOpen] = useState(false);
  // Suggestion contextuelle au tap sur une zone du visage, uniquement en mode Rotation (jamais pendant un dépôt).
  const [zoneSuggestion, setZoneSuggestion] = useState<{ label: string; steps: readonly WorkflowStepId[] } | null>(
    null,
  );
  useEffect(() => {
    if (!zoneSuggestion) return;
    const timer = window.setTimeout(() => setZoneSuggestion(null), 4500);
    return () => window.clearTimeout(timer);
  }, [zoneSuggestion]);
  const [prevStep, setPrevStep] = useState(step);
  if (prevStep !== step) {
    setPrevStep(step);
    if (zoneSuggestion) setZoneSuggestion(null);
  }
  const moreButton = useRef<HTMLButtonElement | null>(null);
  // Bureau (bilan UX du 8 décembre) : actions rares de la barre haute regroupées dans un menu « … ».
  const [deskMoreOpen, setDeskMoreOpen] = useState(false);
  const deskMoreButton = useRef<HTMLButtonElement | null>(null);
  const { historyButton: historyButtonRef, moreButtonRef } = props;
  const setMoreButton = (element: HTMLButtonElement | null) => {
    moreButton.current = element;
    historyButtonRef.current = element;
    if (moreButtonRef) moreButtonRef.current = element;
  };

  // Glyphe qui suit le pointeur (sans rendu React) et îlots à 25 % pendant un geste, sauf la capsule.
  const glyph = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const stage = props.host.current?.closest('.stage') ?? document.querySelector('.stage');
    const shellElement = props.shell.current;
    if (!stage) return;
    const move = (event: Event) => {
      const pointer = event as globalThis.PointerEvent,
        element = glyph.current;
      if (!element) return;
      element.style.transform = `translate(${pointer.clientX + 14}px, ${pointer.clientY + 14}px)`;
      element.dataset.visible = String(pointer.pointerType !== 'touch');
    };
    const leave = () => {
      if (glyph.current) glyph.current.dataset.visible = 'false';
    };
    // Gestes au doigt (mobile) : appui long immobile = pipette, double tap qui n'a rien déposé = recadrer.
    let press: {
      id: number;
      x: number;
      y: number;
      t: number;
      strokes: number;
      moved: boolean;
      track?: (event: globalThis.PointerEvent) => void;
      timer: number;
    } | null = null;
    let lastTap: { x: number; y: number; t: number; strokes: number } | null = null;
    const touches = new Set<number>();
    const strokes = () => latest.current.studio.current?.strokeCount ?? 0;
    let previewStudio: Studio | null = null;
    const stopLoupe = () => {
      if (previewStudio) previewStudio.touchPreview = null;
      previewStudio = null;
      if (lens.current) lens.current.hidden = true;
    };
    const touchDown = (pointer: globalThis.PointerEvent) => {
      stopLoupe();
      touches.add(pointer.pointerId);
      if (press) window.clearTimeout(press.timer);
      if (touches.size > 1) {
        press = null;
        lastTap = null;
        return;
      }
      const current = {
        id: pointer.pointerId,
        x: pointer.clientX,
        y: pointer.clientY,
        t: eventAt(pointer),
        strokes: strokes(),
        moved: false,
        timer: 0,
        track: undefined as ((event: globalThis.PointerEvent) => void) | undefined,
      };
      const active = latest.current;
      if (
        lens.current &&
        active.canPaint &&
        active.ready &&
        active.tool !== 'orbit' &&
        !active.gem &&
        active.studio.current
      ) {
        previewStudio = active.studio.current;
        let x = pointer.clientX,
          y = pointer.clientY;
        previewStudio.touchPreview = source => {
          if (!lens.current) return;
          try {
            drawLoupe(lens.current, source, x, y, paintOptions.left);
          } catch {
            stopLoupe();
          }
        };
        current.track = event => {
          x = event.clientX;
          y = event.clientY;
        };
      }
      // Seul le temps où la page répond compte. Figée un instant (chargement, zone à préparer), elle ne lit plus les
      // déplacements : la pipette se déclenchait alors sur un doigt déjà parti, et son trait était perdu.
      let still = 0,
        last = performance.now();
      const hold = () => {
        const now = performance.now(),
          elapsed = now - last;
        last = now;
        if (elapsed < HOLD_TICK_MS * 2) still += elapsed;
        if (press !== current || current.moved) return;
        if (still < TOUCH_GESTURES.longPressMs) {
          current.timer = window.setTimeout(hold, HOLD_TICK_MS);
          return;
        }
        // Pendant le chargement, l'appui est retenu pour être posé : la pipette n'a encore rien à lire.
        if (!latest.current.ready) return;
        press = null;
        lastTap = null;
        stopLoupe();
        latest.current.onPipette?.(current.x, current.y);
        navigator.vibrate?.(12);
      };
      current.timer = window.setTimeout(hold, HOLD_TICK_MS);
      press = current;
    };
    const touchMove = (event: Event) => {
      const pointer = event as globalThis.PointerEvent;
      if (!press || pointer.pointerId !== press.id) return;
      press.track?.(pointer);
      if (Math.hypot(pointer.clientX - press.x, pointer.clientY - press.y) > TOUCH_GESTURES.slop) {
        press.moved = true;
        window.clearTimeout(press.timer);
      }
    };
    const touchEnd = (event: Event) => {
      const pointer = event as globalThis.PointerEvent;
      if (pointer.pointerType !== 'touch') return;
      if (touches.delete(pointer.pointerId)) stopLoupe();
      const current = press;
      if (!current || pointer.pointerId !== current.id) return;
      window.clearTimeout(current.timer);
      press = null;
      const now = eventAt(pointer);
      if (event.type !== 'pointerup' || current.moved || now - current.t > TOUCH_GESTURES.tapMs) {
        lastTap = null;
        return;
      }
      const previous = lastTap;
      if (
        previous &&
        now - previous.t < TOUCH_GESTURES.doubleTapMs &&
        Math.hypot(current.x - previous.x, current.y - previous.y) < TOUCH_GESTURES.doubleTapSlop &&
        strokes() === previous.strokes
      ) {
        lastTap = null;
        setZoneSuggestion(null);
        latest.current.onReframe?.();
      } else {
        lastTap = { x: current.x, y: current.y, t: now, strokes: current.strokes };
        if (latest.current.mobile && latest.current.tool === 'orbit') {
          const hit = latest.current.studio.current?.regionAtScreen(current.x, current.y);
          const choices = hit ? suggestedStepsForRegion(hit.region).filter(id => id !== latest.current.step) : [];
          setZoneSuggestion(hit && choices.length ? { label: hit.label, steps: choices } : null);
        }
      }
    };
    let mouseTap: { id: number; x: number; y: number; t: number; moved: boolean } | null = null;
    const mouseMove = (event: Event) => {
      const pointer = event as globalThis.PointerEvent;
      if (!mouseTap || pointer.pointerId !== mouseTap.id) return;
      if (Math.hypot(pointer.clientX - mouseTap.x, pointer.clientY - mouseTap.y) > 6) mouseTap.moved = true;
    };
    const mouseUp = (event: Event) => {
      const pointer = event as globalThis.PointerEvent;
      if (!mouseTap || pointer.pointerId !== mouseTap.id) return;
      const current = mouseTap;
      mouseTap = null;
      const now = eventAt(pointer);
      if (
        event.type !== 'pointerup' ||
        current.moved ||
        now - current.t > TOUCH_GESTURES.tapMs ||
        latest.current.tool !== 'orbit' ||
        !latest.current.ready
      ) {
        setZoneSuggestion(null);
        return;
      }
      const hit = latest.current.studio.current?.regionAtScreen(current.x, current.y);
      const choices = hit ? suggestedStepsForRegion(hit.region).filter(id => id !== latest.current.step) : [];
      setZoneSuggestion(hit && choices.length ? { label: hit.label, steps: choices } : null);
    };
    const down = (event: Event) => {
      const pointer = event as globalThis.PointerEvent;
      if (latest.current.mobile && pointer.pointerType === 'touch') touchDown(pointer);
      else if (
        !latest.current.mobile &&
        pointer.pointerType !== 'touch' &&
        pointer.button === 0 &&
        latest.current.tool === 'orbit' &&
        pointer.target instanceof HTMLCanvasElement
      ) {
        mouseTap = { id: pointer.pointerId, x: pointer.clientX, y: pointer.clientY, t: eventAt(pointer), moved: false };
      }
      const root = latest.current.shell.current;
      if (pointer.button !== 0 || latest.current.tool === 'orbit' || !root) return;
      root.classList.add('is-stroking');
      const release = () => {
        root.classList.remove('is-stroking');
        window.removeEventListener('pointerup', release, true);
        window.removeEventListener('pointercancel', release, true);
      };
      window.addEventListener('pointerup', release, true);
      window.addEventListener('pointercancel', release, true);
    };
    const resetTouches = () => {
      if (press) window.clearTimeout(press.timer);
      press = null;
      mouseTap = null;
      lastTap = null;
      touches.clear();
      stopLoupe();
    };
    window.addEventListener('blur', resetTouches);
    stage.addEventListener('pointermove', move, true);
    stage.addEventListener('pointerleave', leave);
    stage.addEventListener('pointerdown', down, true);
    window.addEventListener('pointermove', touchMove, true);
    window.addEventListener('pointermove', mouseMove, true);
    // En bulle sur la fenêtre : le studio a déjà clos le geste quand le double tap compte les gestes.
    window.addEventListener('pointerup', touchEnd);
    window.addEventListener('pointercancel', touchEnd);
    window.addEventListener('pointerup', mouseUp, true);
    window.addEventListener('pointercancel', mouseUp, true);
    return () => {
      resetTouches();
      window.removeEventListener('blur', resetTouches);
      window.removeEventListener('pointermove', touchMove, true);
      window.removeEventListener('pointermove', mouseMove, true);
      window.removeEventListener('pointerup', touchEnd);
      window.removeEventListener('pointercancel', touchEnd);
      window.removeEventListener('pointerup', mouseUp, true);
      window.removeEventListener('pointercancel', mouseUp, true);
      stage.removeEventListener('pointermove', move, true);
      stage.removeEventListener('pointerleave', leave);
      stage.removeEventListener('pointerdown', down, true);
      shellElement?.classList.remove('is-stroking');
    };
  }, [props.host, props.shell, mobile, paintOptions]);
  useEffect(() => {
    const element = capsule.current;
    if (!element) return;
    const wheel = (event: WheelEvent) => {
      const current = latest.current;
      if (!current.adjustable || !current.canPaint) return;
      const delta = event.deltaY || event.deltaX;
      if (!delta) return;
      event.preventDefault();
      const direction = delta > 0 ? 1 : -1;
      if (event.target instanceof Element && event.target.closest('.capsule-size'))
        current.onRadius(stepRadius(current.radius, direction === 1 ? -1 : 1));
      else current.onTool(nextCapsuleTool(current.tool, direction));
    };
    element.addEventListener('wheel', wheel, { passive: false });
    return () => element.removeEventListener('wheel', wheel);
  }, []);

  // Glisser horizontal sur la taille : régler le diamètre (bureau et tactile). Glisser sur la capsule mobile : outil.
  const drag = useRef<{
    x: number;
    y: number;
    radius: number;
    id: number;
    moved: boolean;
    kind: 'size' | 'tool';
  } | null>(null);
  const startDrag = (kind: 'size' | 'tool') => (event: PointerEvent<HTMLElement>) => {
    if (!adjustable || !canPaint || (event.pointerType === 'mouse' && event.button !== 0)) return;
    drag.current = { x: event.clientX, y: event.clientY, radius, id: event.pointerId, moved: false, kind };
  };
  const moveDrag = (event: PointerEvent<HTMLElement>) => {
    const state = drag.current;
    if (!state || state.id !== event.pointerId) return;
    const dx = event.clientX - state.x,
      dy = event.clientY - state.y;
    if (!state.moved && Math.hypot(dx, dy) < 8) return;
    if (!state.moved) {
      state.moved = true;
      event.currentTarget.setPointerCapture?.(event.pointerId);
    }
    if (state.kind === 'size' || (mobile && Math.abs(dy) > Math.abs(dx))) {
      // Vers la droite ou vers le haut : plus grand. 0,0004 UV par pixel.
      const delta = state.kind === 'size' ? dx : -dy;
      const next = Math.min(RADIUS_RANGE.max, Math.max(RADIUS_RANGE.min, state.radius + delta * 0.0004));
      props.onRadius(Math.round(next * 1000) / 1000);
    } else if (Math.abs(dx) >= 48) {
      props.onTool(nextCapsuleTool(tool, dx > 0 ? 1 : -1));
      state.x = event.clientX;
    }
  };
  const endDrag = (event: PointerEvent<HTMLElement>) => {
    const state = drag.current;
    if (!state || state.id !== event.pointerId) return;
    drag.current = null;
    if (state.moved) {
      // Le clic qui suit un glisser ne doit pas ouvrir de menu.
      const swallow = (click: MouseEvent) => {
        click.stopPropagation();
        click.preventDefault();
      };
      window.addEventListener('click', swallow, { capture: true, once: true });
      setTimeout(() => window.removeEventListener('click', swallow, { capture: true }), 0);
    }
  };
  const sizeKeys = (event: KeyboardEvent<HTMLElement>) => {
    if (!adjustable) return;
    const direction =
      event.key === 'ArrowRight' || event.key === 'ArrowUp'
        ? 1
        : event.key === 'ArrowLeft' || event.key === 'ArrowDown'
          ? -1
          : 0;
    if (direction) {
      event.preventDefault();
      props.onRadius(stepRadius(radius, direction));
    } else if (event.key === 'Home' || event.key === 'End') {
      event.preventDefault();
      props.onRadius(event.key === 'Home' ? RADIUS_RANGE.min : RADIUS_RANGE.max);
    }
  };
  const openToolMenu = () => {
    const rect = toolButton.current?.getBoundingClientRect();
    props.onToolMenu(rect ? rect.left + rect.width / 2 : innerWidth / 2, rect ? rect.top - 150 : innerHeight - 200);
  };

  // Paysage mobile : les étapes restent affichées en rail à gauche, sans passer par le bouton de la capsule.
  const [landscape, setLandscape] = useState(() => matchMedia('(orientation: landscape)').matches);
  useEffect(() => {
    const query = matchMedia('(orientation: landscape)'),
      change = () => setLandscape(query.matches);
    query.addEventListener('change', change);
    return () => query.removeEventListener('change', change);
  }, []);
  const rail = mobile && landscape;
  // Portrait mobile : sélecteur 2 niveaux (3 familles -> sous-pilules) pour éviter le défilement de 14 étapes à plat.
  const currentGroup = workflowStep(step).group;
  const [selectedGroup, setSelectedGroup] = useState<WorkflowStepGroup>(currentGroup);
  const [wasStepsOpen, setWasStepsOpen] = useState(props.stepsOpen);
  if (wasStepsOpen !== props.stepsOpen) {
    setWasStepsOpen(props.stepsOpen);
    if (props.stepsOpen) setSelectedGroup(currentGroup);
  }
  const mobileBand = mobile && !rail;
  const visibleSteps = mobileBand ? STEP_LIST.filter(id => workflowStep(id).group === selectedGroup) : STEP_LIST;
  const steps = (props.stepsOpen || rail) && (
    <nav
      className={`capsule-steps lg-surface${rail ? ' is-rail' : mobileBand ? ' is-band' : ''}`}
      aria-label="Étapes du studio"
      onKeyDown={event => {
        if (event.key === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
          props.onSteps(false);
          stepsButton.current?.focus();
        }
      }}
    >
      {mobileBand ? (
        <>
          <div className="capsule-steps-families" role="tablist" aria-label="Catégories d’étapes">
            {STEP_GROUP_ORDER.map(groupId => (
              <button
                key={groupId}
                type="button"
                role="tab"
                aria-selected={selectedGroup === groupId}
                className="capsule-steps-family"
                onClick={() => setSelectedGroup(groupId)}
              >
                {WORKFLOW_STEP_GROUPS[groupId].shortLabel}
              </button>
            ))}
          </div>
          <div
            className="capsule-steps-subpills"
            role="tabpanel"
            aria-label={WORKFLOW_STEP_GROUPS[selectedGroup].label}
          >
            {visibleSteps.map(id => {
              const Icon = STEP_ICONS[id];
              const current = workflowStep(id);
              return (
                <button
                  key={id}
                  type="button"
                  aria-current={id === step ? 'step' : undefined}
                  onClick={() => {
                    props.onStep(id);
                    props.onSteps(false);
                  }}
                >
                  <Icon size={18} aria-hidden="true" />
                  <span>{current.label}</span>
                </button>
              );
            })}
          </div>
        </>
      ) : (
        STEP_LIST.map((id, index) => {
          const Icon = STEP_ICONS[id];
          const current = workflowStep(id);
          const prevGroup = index > 0 ? workflowStep(STEP_LIST[index - 1]!).group : null;
          const firstOfGroup = prevGroup !== current.group;
          return (
            <Fragment key={id}>
              {firstOfGroup && (
                <span className="capsule-steps-group" role="presentation">
                  {WORKFLOW_STEP_GROUPS[current.group].label}
                </span>
              )}
              <button
                type="button"
                aria-current={id === step ? 'step' : undefined}
                aria-label={rail ? current.label : undefined}
                onClick={() => {
                  props.onStep(id);
                  props.onSteps(false);
                }}
              >
                <Icon size={18} aria-hidden="true" />
                <span>{current.label}</span>
              </button>
            </Fragment>
          );
        })
      )}
    </nav>
  );

  return (
    <>
      {mobile && (
        <span className="sr-only" role="status" aria-atomic="true">
          {workflowStep(step).title}
          {canPaint ? ' · ' + product.label + ' · ' + toolLabel(tool) : ''}
        </span>
      )}
      {steps}
      {zoneSuggestion && !props.stepsOpen && (
        <div
          className="context-step-pill lg-surface"
          role="region"
          aria-label={`Zone touchée : ${zoneSuggestion.label}`}
        >
          <span className="context-step-label">{zoneSuggestion.label}</span>
          {zoneSuggestion.steps.map(id => {
            const Icon = STEP_ICONS[id];
            return (
              <button
                key={id}
                type="button"
                className="context-step-action"
                onClick={() => {
                  setZoneSuggestion(null);
                  props.onStep(id);
                }}
              >
                <Icon size={16} aria-hidden="true" />
                <span>{workflowStep(id).label}</span>
              </button>
            );
          })}
          <button
            type="button"
            className="context-step-close"
            aria-label="Fermer la suggestion"
            onClick={() => setZoneSuggestion(null)}
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>
      )}
      {mobile && paintOptions.loupe && (
        <canvas className="touch-loupe" width={208} height={208} hidden ref={lens} aria-hidden="true" />
      )}
      <div
        data-left={(mobile && paintOptions.left) || undefined}
        data-quick={(showBrush && canPaint && !gem) || undefined}
        ref={capsule}
        className={`tool-capsule lg-surface${mobile ? ' is-mobile' : ''}${canPaint || gem ? '' : ' is-idle'}${gem ? ' is-fx' : ''}`}
        role="toolbar"
        aria-label="Outil en main"
        onPointerDown={mobile ? startDrag('tool') : undefined}
        onPointerMove={moveDrag}
        onPointerUp={endDrag}
        onPointerCancel={() => {
          drag.current = null;
        }}
      >
        <button
          ref={stepsButton}
          type="button"
          hidden={rail}
          className="capsule-step"
          aria-expanded={props.stepsOpen}
          aria-label={`Étape : ${workflowStep(step).label}. Changer d’étape`}
          title="Changer d’étape"
          onClick={() => props.onSteps(!props.stepsOpen)}
        >
          <StepIcon size={18} aria-hidden="true" />
          <span>{workflowStep(step).label}</span>
        </button>
        {gem ? (
          <>
            <span className="capsule-fx" title="Atelier FX : cliquez sur le visage pour poser une gemme">
              <Gem size={18} aria-hidden="true" />
              <span>{FACE_GEM_LABELS[gem.kind]}</span>
            </span>
            <span className="capsule-sep" aria-hidden="true" />
            <button
              type="button"
              className="capsule-size"
              aria-label={`Taille du strass : ${gemDiameter(gem.size)}. Taille suivante`}
              title="Taille suivante"
              disabled={!ready}
              onClick={() => props.onGem?.({ kind: gem.kind, size: nextGemSize(gem.size) })}
            >
              {gemDiameter(gem.size)}
            </button>
            <span className="capsule-sep" aria-hidden="true" />
            <button
              type="button"
              className="capsule-icon"
              aria-pressed={symmetry}
              aria-label="Symétrie miroir"
              aria-keyshortcuts="M"
              title="Symétrie miroir (M)"
              disabled={!adjustable}
              onClick={() => props.onSymmetry(!symmetry)}
            >
              <FlipHorizontal2 size={18} aria-hidden="true" />
            </button>
            {props.previousSetup && props.onSwapSetup && (
              <button
                type="button"
                className="capsule-icon capsule-swap"
                aria-label={`Revenir au réglage précédent : ${props.previousSetup.label} (X)`}
                aria-keyshortcuts="X"
                title={`Revenir à ${props.previousSetup.label} (X)`}
                disabled={!ready}
                onClick={props.onSwapSetup}
              >
                <ArrowLeftRight size={17} aria-hidden="true" />
                {props.previousSetup.swatch && (
                  <span
                    className="capsule-swap-dot"
                    style={{ background: props.previousSetup.swatch }}
                    aria-hidden="true"
                  />
                )}
              </button>
            )}
            <button
              type="button"
              className="capsule-icon"
              aria-label="Arrêter la pose de strass"
              title="Arrêter la pose de strass"
              onClick={() => props.onGem?.(null)}
            >
              <X size={18} aria-hidden="true" />
            </button>
          </>
        ) : canPaint ? (
          <>
            <CapsuleProductButton
              product={product}
              swatch={swatch}
              drawerOpen={props.drawerOpen}
              ready={ready}
              mobile={mobile}
              readings={props.readings}
              brushUnlimited={props.brushUnlimited}
              fallbackReserve={reserve}
              onProduct={props.onProduct}
            />
            <span className="capsule-sep" aria-hidden="true" />
            <button
              ref={toolButton}
              type="button"
              className="capsule-tool"
              aria-haspopup="menu"
              aria-label={`Outil : ${toolLabel(tool)} (${TOOL_KEYS[tool]}). Choisir un outil`}
              title="Choisir l’outil (Tab sur le visage, molette sur la capsule)"
              disabled={!adjustable}
              onClick={openToolMenu}
            >
              <span key={halo} className={halo ? 'capsule-halo' : undefined} aria-hidden="true">
                <ToolIcon size={18} aria-hidden="true" />
              </span>
              <span>{toolLabel(tool)}</span>
            </button>
            {stencil && (
              <button
                type="button"
                className="capsule-fx capsule-stencil"
                aria-label={`Pochoir : ${STENCIL_LABELS[stencil]}. Retirer le pochoir`}
                title="Retirer le pochoir"
                disabled={!ready}
                onClick={() => props.onStencil?.(null)}
              >
                <Stamp size={16} aria-hidden="true" />
                <span>{STENCIL_LABELS[stencil]}</span>
                <X size={14} aria-hidden="true" />
              </button>
            )}
            <span className="capsule-sep" aria-hidden="true" />
            <div
              className="capsule-size"
              role="slider"
              tabIndex={adjustable ? 0 : -1}
              aria-label="Diamètre du pinceau"
              aria-valuemin={Math.round(RADIUS_RANGE.min * 1000)}
              aria-valuemax={Math.round(RADIUS_RANGE.max * 1000)}
              aria-valuenow={Math.round(radius * 1000)}
              aria-valuetext={formatBrushDiameter(radius)}
              aria-disabled={!adjustable || undefined}
              title="Glisser ou flèches : diamètre"
              onPointerDown={event => {
                event.stopPropagation();
                startDrag('size')(event);
              }}
              onKeyDown={sizeKeys}
            >
              {formatBrushDiameter(radius)}
            </div>
            <span className="capsule-sep" aria-hidden="true" />
            <button
              type="button"
              className="capsule-icon"
              aria-pressed={symmetry}
              aria-label="Symétrie miroir"
              aria-keyshortcuts="M"
              title="Symétrie miroir (M)"
              disabled={!adjustable}
              onClick={() => props.onSymmetry(!symmetry)}
            >
              <FlipHorizontal2 size={18} aria-hidden="true" />
            </button>
            {props.previousSetup && props.onSwapSetup && (
              <button
                type="button"
                className="capsule-icon capsule-swap"
                aria-label={`Revenir au réglage précédent : ${props.previousSetup.label} (X)`}
                aria-keyshortcuts="X"
                title={`Revenir à ${props.previousSetup.label} (X)`}
                disabled={!ready}
                onClick={props.onSwapSetup}
              >
                <ArrowLeftRight size={17} aria-hidden="true" />
                {props.previousSetup.swatch && (
                  <span
                    className="capsule-swap-dot"
                    style={{ background: props.previousSetup.swatch }}
                    aria-hidden="true"
                  />
                )}
              </button>
            )}
            {showBrush && (
              <button
                className="quick-brush"
                type="button"
                aria-label="Choisir un pinceau"
                aria-haspopup="dialog"
                disabled={!ready}
                onClick={e => props.onQuickBrush?.(e.currentTarget)}
              >
                <Paintbrush size={18} aria-hidden="true" />
              </button>
            )}
            <button
              ref={props.kitButton}
              type="button"
              className="capsule-icon"
              aria-expanded={props.kitOpen}
              aria-controls="studio-tools"
              aria-label="Produits et pinceau"
              title="Produits et réglages du pinceau"
              onClick={event => props.onKit(event.currentTarget)}
            >
              <ChevronDown size={18} aria-hidden="true" />
            </button>
          </>
        ) : (
          <>
            <span className="capsule-idle">{needsProduct ? 'Aucune teinte' : 'Rotation seule'}</span>
            <button
              type="button"
              className="capsule-product"
              aria-expanded={props.drawerOpen}
              aria-controls="studio-inspector"
              onClick={needsProduct ? props.onProduct : props.onSettings}
            >
              {needsProduct ? (
                <Palette size={18} aria-hidden="true" />
              ) : (
                <SlidersHorizontal size={18} aria-hidden="true" />
              )}
              <span>{needsProduct ? 'Choisir une teinte' : 'Réglages'}</span>
            </button>
          </>
        )}
      </div>
      {props.historySlot &&
        createPortal(
          <div className="top-island-history" role="group" aria-label="Historique et affichage">
            <button
              type="button"
              className="icon-button"
              aria-label="Annuler la dernière action"
              title="Annuler la dernière action"
              disabled={!ready || !props.canUndo}
              onClick={props.onUndo}
            >
              <Undo2 size={18} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="icon-button"
              aria-label="Rétablir la dernière action"
              title="Rétablir la dernière action"
              disabled={!ready || !props.canRedo}
              onClick={props.onRedo}
            >
              <Redo2 size={18} aria-hidden="true" />
            </button>
            {mobile && props.more && (
              <button
                ref={setMoreButton}
                type="button"
                className="icon-button more-toggle"
                aria-expanded={moreOpen}
                aria-controls={moreOpen ? 'mobile-more-menu' : undefined}
                aria-haspopup="dialog"
                aria-label="Plus d’actions"
                title="Mes looks, importer, historique, vues, essayage, zones"
                onClick={() => setMoreOpen(open => !open)}
              >
                <MoreHorizontal size={18} aria-hidden="true" />
              </button>
            )}
            <button
              ref={mobile && props.more ? undefined : props.historyButton}
              hidden={mobile && !!props.more}
              type="button"
              className="icon-button"
              title="Historique visuel"
              aria-label="Historique visuel"
              aria-expanded={props.historyOpen}
              aria-controls={props.historyOpen ? 'history-timeline' : undefined}
              disabled={!ready && !props.historyOpen}
              onClick={props.onHistory}
            >
              <History size={18} aria-hidden="true" />
            </button>
            {mobile && props.onLayers && (
              <button
                type="button"
                className="icon-button layers-toggle"
                aria-pressed={!!props.layersOpen}
                aria-controls="studio-inspector"
                aria-label="Calques de maquillage"
                title="Calques de maquillage"
                onClick={event => props.onLayers?.(event.currentTarget)}
              >
                <Layers size={18} aria-hidden="true" />
              </button>
            )}
            {!mobile && (
              <button
                ref={deskMoreButton}
                type="button"
                className="icon-button more-toggle desk-more-toggle"
                aria-expanded={deskMoreOpen}
                aria-controls={deskMoreOpen ? 'desk-more-menu' : undefined}
                aria-haspopup="menu"
                aria-label="Plus d’actions"
                title="Importer, accueil, commandes, Mode Zen, plein écran"
                onClick={() => setDeskMoreOpen(open => !open)}
              >
                <MoreHorizontal size={18} aria-hidden="true" />
              </button>
            )}
            {!mobile && deskMoreOpen && (
              <DesktopMoreMenu
                trigger={deskMoreButton}
                onClose={() => setDeskMoreOpen(false)}
                items={[
                  ...(props.onImport
                    ? [{ label: 'Importer un look…', icon: ArrowUpFromLine, disabled: !ready, run: props.onImport }]
                    : []),
                  ...(props.onWelcome ? [{ label: 'Revoir l’accueil', icon: House, run: props.onWelcome }] : []),
                  { label: 'Commandes du studio', icon: Command, keys: '⌘K', run: props.onCommands },
                  {
                    label: 'Mode Zen · aperçu pur',
                    icon: EyeOff,
                    keys: 'H',
                    checked: props.zenMode,
                    run: props.onZen,
                  },
                  {
                    label: fullscreen ? 'Quitter le plein écran' : 'Plein écran',
                    icon: fullscreen ? Minimize2 : Maximize2,
                    keys: 'F',
                    checked: fullscreen,
                    run: props.onFullscreen,
                  },
                  ...(props.onDefaults
                    ? [
                        {
                          label: 'Réinitialiser par défaut…',
                          icon: RotateCcw,
                          disabled: !ready,
                          run: props.onDefaults,
                        },
                      ]
                    : []),
                ]}
              />
            )}
          </div>,
          props.historySlot,
        )}
      {props.drawerSlot &&
        createPortal(
          <>
            <button
              type="button"
              className="icon-button"
              aria-pressed={props.drawerPinned}
              aria-label={props.drawerPinned ? 'Détacher le tiroir' : 'Épingler le tiroir'}
              title={
                props.drawerPinned
                  ? 'Détacher : le tiroir se repliera au prochain geste sur le visage'
                  : 'Épingler : le tiroir reste ouvert pendant les gestes'
              }
              onClick={() => props.onPin(!props.drawerPinned)}
            >
              {props.drawerPinned ? <PinOff size={17} aria-hidden="true" /> : <Pin size={17} aria-hidden="true" />}
            </button>
            <button
              type="button"
              className="icon-button"
              aria-label="Fermer le tiroir"
              title="Fermer le tiroir (Échap)"
              onClick={props.onCloseDrawer}
            >
              <X size={17} aria-hidden="true" />
            </button>
          </>,
          props.drawerSlot,
        )}
      {mobile && sheetOpen && <SheetGrabber detent={detent} onDetent={setDetent} />}
      {mobile && props.more && moreOpen && (
        <Suspense fallback={null}>
          <MobileMoreMenu
            paintOptions={paintOptions}
            onPaintOption={key => {
              const next = { ...paintOptions, [key]: !paintOptions[key] };
              setPaintOptions(next);
              saveMobilePaint(next);
            }}
            actions={{
              ...props.more,
              ...(canFullscreen ? { fullscreen: props.onFullscreen, fullscreenActive: fullscreen } : {}),
            }}
            ready={ready}
            canReset={props.canUndo || props.canRedo}
            historyOpen={props.historyOpen}
            onHistory={props.onHistory}
            trigger={moreButton}
            onClose={() => setMoreOpen(false)}
          />
        </Suspense>
      )}
      {!mobile && (
        <div ref={glyph} className="cursor-glyph" aria-hidden="true" data-visible="false">
          <span className={swatchClass('cursor-glyph-swatch', product)} style={{ background: swatch }} />
          <ToolIcon size={12} aria-hidden="true" />
        </div>
      )}
    </>
  );
}

/**
 * Poignée de la feuille mobile : toucher passe au cran suivant, glisser verticalement choisit le cran le plus proche,
 * flèches haut/bas au clavier. Cible de 44 px.
 */
function SheetGrabber({ detent, onDetent }: { detent: SheetDetent; onDetent: (detent: SheetDetent) => void }) {
  const drag = useRef<{ id: number; y: number; moved: boolean } | null>(null);
  const index = SHEET_DETENTS.indexOf(detent);
  return (
    <button
      type="button"
      className="sheet-grabber"
      aria-label={`Hauteur de la feuille : ${DETENT_LABELS[detent]}. Toucher ou glisser pour changer`}
      title="Glisser pour agrandir ou réduire"
      onPointerDown={event => {
        drag.current = { id: event.pointerId, y: event.clientY, moved: false };
        event.currentTarget.setPointerCapture?.(event.pointerId);
      }}
      onPointerMove={event => {
        const state = drag.current;
        if (!state || state.id !== event.pointerId || Math.abs(event.clientY - state.y) < 8) return;
        state.moved = true;
        onDetent(nearestDetent((innerHeight - event.clientY) / innerHeight));
      }}
      onPointerUp={() => {
        const state = drag.current;
        drag.current = null;
        if (state && !state.moved) onDetent(SHEET_DETENTS[(index + 1) % SHEET_DETENTS.length]!);
      }}
      onPointerCancel={() => {
        drag.current = null;
      }}
      onClick={event => {
        // Clavier et lecteurs d'écran : Entrée ou Espace (detail = 0) passent au cran suivant.
        if (event.detail === 0) onDetent(SHEET_DETENTS[(index + 1) % SHEET_DETENTS.length]!);
      }}
      onKeyDown={event => {
        const step = event.key === 'ArrowUp' ? 1 : event.key === 'ArrowDown' ? -1 : 0;
        if (!step) return;
        event.preventDefault();
        onDetent(SHEET_DETENTS[Math.min(SHEET_DETENTS.length - 1, Math.max(0, index + step))]!);
      }}
    >
      <GripHorizontal size={22} aria-hidden="true" />
    </button>
  );
}

interface DesktopMoreItem {
  label: string;
  icon: ComponentType<{ size?: number; 'aria-hidden'?: boolean | 'true' }>;
  keys?: string;
  checked?: boolean;
  disabled?: boolean;
  run: () => void;
}

/**
 * Menu « … » de la barre haute sur bureau (bilan UX du 8 décembre) : Importer, Revoir l'accueil, Commandes, Mode Zen et
 * Plein écran, qui étaient des icônes seules. Menu ARIA : flèches, Début/Fin, Échap rend le focus au bouton, Tab ou un
 * clic ailleurs le ferme. Chaque entrée appelle le même gestionnaire qu'avant.
 */
function DesktopMoreMenu({
  items,
  trigger,
  onClose,
}: {
  items: readonly DesktopMoreItem[];
  trigger: RefObject<HTMLButtonElement | null>;
  onClose: () => void;
}) {
  const menu = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  useLayoutEffect(() => {
    close.current = onClose;
  });
  useLayoutEffect(() => {
    menu.current?.querySelector<HTMLElement>('[role=menuitem]:not(:disabled), [role=menuitemcheckbox]')?.focus();
  }, []);
  useEffect(() => {
    const key = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      event.preventDefault();
      event.stopPropagation();
      close.current();
      trigger.current?.focus({ preventScroll: true });
    };
    const outside = (event: globalThis.PointerEvent) => {
      const target = event.target as Node | null;
      if (target && (menu.current?.contains(target) || trigger.current?.contains(target))) return;
      close.current();
    };
    window.addEventListener('keydown', key, true);
    window.addEventListener('pointerdown', outside, true);
    return () => {
      window.removeEventListener('keydown', key, true);
      window.removeEventListener('pointerdown', outside, true);
    };
  }, [trigger]);
  const move = (event: KeyboardEvent<HTMLDivElement>) => {
    const entries = [...(menu.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? [])];
    const at = entries.indexOf(document.activeElement as HTMLButtonElement);
    const next =
      event.key === 'ArrowDown'
        ? (at + 1) % entries.length
        : event.key === 'ArrowUp'
          ? (at - 1 + entries.length) % entries.length
          : event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? entries.length - 1
              : -1;
    if (event.key === 'Tab') close.current();
    if (next < 0) return;
    event.preventDefault();
    entries[next]?.focus();
  };
  const rect = trigger.current?.getBoundingClientRect();
  const host = trigger.current?.closest('.app-shell') ?? document.body;
  if (!rect) return null;
  return createPortal(
    <div
      ref={menu}
      id="desk-more-menu"
      className="view-menu desk-more-menu"
      role="menu"
      aria-label="Plus d’actions"
      style={{
        left: Math.max(8, Math.min(rect.right - 260, innerWidth - 268)),
        top: rect.bottom + 6,
        width: 260,
        maxHeight: innerHeight - rect.bottom - 18,
      }}
      onKeyDown={move}
    >
      {items.map(({ label, icon: Icon, keys, checked, disabled, run }) => (
        <button
          key={label}
          type="button"
          role={checked === undefined ? 'menuitem' : 'menuitemcheckbox'}
          aria-checked={checked}
          tabIndex={-1}
          disabled={disabled}
          className="view-menu-item"
          aria-keyshortcuts={keys === '⌘K' ? 'Control+K Meta+K' : keys}
          onClick={() => {
            close.current();
            trigger.current?.focus({ preventScroll: true });
            run();
          }}
        >
          <span className="stage-menu-label">
            <Icon size={16} aria-hidden="true" />
            {label}
          </span>
          <span className="desk-more-end">
            {checked && <Check size={15} aria-hidden="true" />}
            {keys && <kbd>{keys}</kbd>}
          </span>
        </button>
      ))}
    </div>,
    host,
  );
}

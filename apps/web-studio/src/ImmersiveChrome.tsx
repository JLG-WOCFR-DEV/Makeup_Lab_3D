import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type RefObject,
  type CSSProperties,
} from 'react';
import { createPortal } from 'react-dom';
import {
  ChevronDown,
  FlipHorizontal2,
  History,
  Maximize2,
  Minimize2,
  Palette,
  Pin,
  PinOff,
  Redo2,
  SlidersHorizontal,
  Undo2,
  X,
} from 'lucide-react';
import type { CosmeticProduct } from '../../../packages/domain/src';
import type { Tool } from './studio-types';
import type { Studio } from './studio';
import { preferredFullscreen, rememberFullscreen, toggleFullscreen } from './immersive-layout';
import { formatBrushDiameter } from './brush-assist';
import { productSwatch, swatchClass } from './kit';
import { RADIUS_RANGE, TOOL_KEYS, stepRadius } from './shortcuts';
import { STEP_ICONS } from './StepRail';
import { TOOL_CHOICES } from './ToolOverlay';
import { GUIDED_STEPS, workflowStep, type WorkflowStepId } from './workflow-steps';

/** Ordre de la molette et du glisser : Rotation ferme le cycle. */
export const CAPSULE_TOOLS: readonly Tool[] = ['deposit', 'smudge', 'erase', 'cotton', 'orbit'];
export const nextCapsuleTool = (tool: Tool, direction: 1 | -1): Tool =>
  CAPSULE_TOOLS[(CAPSULE_TOOLS.indexOf(tool) + direction + CAPSULE_TOOLS.length) % CAPSULE_TOOLS.length]!;
const toolLabel = (tool: Tool) => TOOL_CHOICES.find(choice => choice.id === tool)?.label ?? 'Rotation';
const STEP_LIST: readonly WorkflowStepId[] = [...GUIDED_STEPS.map(step => step.id), 'render'];

export interface ImmersiveChromeProps {
  mobile: boolean;
  ready: boolean;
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
  reserve: number | null;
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
  onKit: () => void;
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
  drawerPinned: boolean;
  onPin: (pinned: boolean) => void;
  onCloseDrawer: () => void;
}

/**
 * Lot 40 · capsule d'outil (`tool-capsule-v1`) : toujours au même endroit, en bas au centre, sur bureau, en plein écran
 * et sur mobile. Étape, produit, outil, taille et miroir ; « Rotation seule » quand rien ne peut être peint.
 * Le curseur parlant (glyphe d'outil teinté près du pointeur) est rendu ici, placé par App sans rendu React.
 */
export default function ImmersiveChrome(props: ImmersiveChromeProps) {
  const { mobile, ready, step, canPaint, needsProduct, product, tool, radius, symmetry, reserve } = props;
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

  // Le tiroir ouvert recadre le visage dans la zone libre par décalage de vue, sans toucher au canevas.
  const { studio, host, drawerOpen } = props;
  useLayoutEffect(() => {
    const instance = studio.current;
    if (!instance) return;
    const drawer = drawerOpen ? document.getElementById('studio-inspector') : null;
    if (!drawer) {
      instance.setViewInset(null);
      return;
    }
    const update = () => {
      const panel = drawer.getBoundingClientRect(),
        stage = host.current?.getBoundingClientRect();
      instance.setViewInset(panel.width && stage ? { right: Math.max(0, stage.right - panel.left) } : null);
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(drawer);
    window.addEventListener('resize', update);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', update);
    };
  }, [studio, host, drawerOpen, ready]);
  useEffect(() => () => studio.current?.setViewInset(null), [studio]);

  // Curseur parlant : l'anneau prend la teinte du produit au pinceau ; retour à la couleur historique en quittant.
  const { tint } = props;
  useEffect(() => studio.current?.setCursorTint(tint), [studio, tint, ready]);
  useEffect(() => () => studio.current?.setCursorTint(null), [studio]);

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
    const down = (event: Event) => {
      const root = latest.current.shell.current;
      if ((event as globalThis.PointerEvent).button !== 0 || latest.current.tool === 'orbit' || !root) return;
      root.classList.add('is-stroking');
      const release = () => {
        root.classList.remove('is-stroking');
        window.removeEventListener('pointerup', release, true);
        window.removeEventListener('pointercancel', release, true);
      };
      window.addEventListener('pointerup', release, true);
      window.addEventListener('pointercancel', release, true);
    };
    stage.addEventListener('pointermove', move, true);
    stage.addEventListener('pointerleave', leave);
    stage.addEventListener('pointerdown', down, true);
    return () => {
      stage.removeEventListener('pointermove', move, true);
      stage.removeEventListener('pointerleave', leave);
      stage.removeEventListener('pointerdown', down, true);
      shellElement?.classList.remove('is-stroking');
    };
  }, [props.host, props.shell]);
  useEffect(() => {
    const element = capsule.current;
    if (!element) return;
    const wheel = (event: WheelEvent) => {
      const current = latest.current;
      if (!current.ready || !current.canPaint) return;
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
    if (!ready || !canPaint || (event.pointerType === 'mouse' && event.button !== 0)) return;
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

  const steps = props.stepsOpen && (
    <nav
      className={`capsule-steps lg-surface${mobile ? ' is-band' : ''}`}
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
      {STEP_LIST.map(id => {
        const Icon = STEP_ICONS[id];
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
            <span>{workflowStep(id).label}</span>
          </button>
        );
      })}
    </nav>
  );

  return (
    <>
      {steps}
      <div
        ref={capsule}
        className={`tool-capsule lg-surface${mobile ? ' is-mobile' : ''}${canPaint ? '' : ' is-idle'}`}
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
          className="capsule-step"
          aria-expanded={props.stepsOpen}
          aria-label={`Étape : ${workflowStep(step).label}. Changer d’étape`}
          title="Changer d’étape"
          onClick={() => props.onSteps(!props.stepsOpen)}
        >
          <StepIcon size={18} aria-hidden="true" />
          <span>{workflowStep(step).label}</span>
        </button>
        {canPaint ? (
          <>
            <button
              type="button"
              className="capsule-product"
              aria-expanded={props.drawerOpen}
              aria-controls="studio-inspector"
              aria-label={`Teinte au pinceau : ${product.label}${reserve === 0 ? ' (pinceau vide)' : ''}. Ouvrir le nuancier`}
              title="Nuancier de l’étape"
              disabled={!ready && !mobile}
              onClick={props.onProduct}
            >
              <span
                className="capsule-reserve"
                data-reserve={reserve === null ? undefined : reserve === 0 ? 'empty' : 'finite'}
                style={
                  reserve === null ? undefined : ({ '--reserve': `${Math.round(reserve * 100)}%` } as CSSProperties)
                }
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
            <span className="capsule-sep" aria-hidden="true" />
            <button
              ref={toolButton}
              type="button"
              className="capsule-tool"
              aria-haspopup="menu"
              aria-label={`Outil : ${toolLabel(tool)} (${TOOL_KEYS[tool]}). Choisir un outil`}
              title="Choisir l’outil (Tab sur le visage, molette sur la capsule)"
              disabled={!ready}
              onClick={openToolMenu}
            >
              <span key={halo} className={halo ? 'capsule-halo' : undefined} aria-hidden="true">
                <ToolIcon size={18} aria-hidden="true" />
              </span>
              <span>{toolLabel(tool)}</span>
            </button>
            <span className="capsule-sep" aria-hidden="true" />
            <div
              className="capsule-size"
              role="slider"
              tabIndex={ready ? 0 : -1}
              aria-label="Diamètre du pinceau"
              aria-valuemin={Math.round(RADIUS_RANGE.min * 1000)}
              aria-valuemax={Math.round(RADIUS_RANGE.max * 1000)}
              aria-valuenow={Math.round(radius * 1000)}
              aria-valuetext={formatBrushDiameter(radius)}
              aria-disabled={!ready || undefined}
              title="Glisser ou flèches : diamètre"
              onPointerDown={event => {
                event.stopPropagation();
                startDrag('size')(event);
              }}
              onKeyDown={sizeKeys}
            >
              {formatBrushDiameter(radius)}
            </div>
            {!mobile && <span className="capsule-sep" aria-hidden="true" />}
            <button
              type="button"
              className="capsule-icon"
              aria-pressed={symmetry}
              aria-label="Symétrie miroir"
              aria-keyshortcuts="M"
              title="Symétrie miroir (M)"
              disabled={!ready}
              onClick={() => props.onSymmetry(!symmetry)}
            >
              <FlipHorizontal2 size={18} aria-hidden="true" />
            </button>
            {!mobile && (
              <button
                ref={props.kitButton}
                type="button"
                className="capsule-icon"
                aria-expanded={props.kitOpen}
                aria-controls="studio-tools"
                aria-label="Produits et pinceau"
                title="Produits et réglages du pinceau"
                onClick={props.onKit}
              >
                <ChevronDown size={18} aria-hidden="true" />
              </button>
            )}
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
            <button
              ref={props.historyButton}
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
            <button
              type="button"
              className="icon-button fullscreen-toggle"
              aria-pressed={fullscreen}
              aria-keyshortcuts="F"
              aria-label={fullscreen ? 'Quitter le plein écran' : 'Plein écran'}
              title={fullscreen ? 'Quitter le plein écran (F ou Échap)' : 'Plein écran (F)'}
              onClick={props.onFullscreen}
            >
              {fullscreen ? <Minimize2 size={18} aria-hidden="true" /> : <Maximize2 size={18} aria-hidden="true" />}
            </button>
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
      {!mobile && (
        <div ref={glyph} className="cursor-glyph" aria-hidden="true" data-visible="false">
          <span className={swatchClass('cursor-glyph-swatch', product)} style={{ background: swatch }} />
          <ToolIcon size={12} aria-hidden="true" />
        </div>
      )}
    </>
  );
}

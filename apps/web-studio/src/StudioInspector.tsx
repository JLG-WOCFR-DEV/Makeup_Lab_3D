import type { StudioReadings } from './studio-readings';
import { ChevronDown, RotateCcw, SlidersHorizontal } from 'lucide-react';
import { ATLAS, type CosmeticProduct, type MakeupLayer } from '../../../packages/domain/src';
import { lazy, Suspense, useLayoutEffect, useRef, type RefObject, type ReactNode } from 'react';
import type { StudioOptions, StudioSnapshot } from './studio';
import type { FaceProfile } from '../../../packages/domain/src/face-profile';
import './dialkit-sheet';
import { LayersPanel, type LayerControls } from './LayersPanel';
import type { CaptureLightingPreviews } from './lighting-previews';
import type { MetaHumanFaceId } from './metahuman-faces';
import { StepHeader } from './StepRail';
import { paintsAt, workflowStep, type WorkflowStepId } from './workflow-steps';
import type { TutorialAction } from './step-tutorials';
import type { RenderDetail } from './render-detail';
import type { DirectLightAngles } from './liquid-glass';

const FaceEditor = lazy(() => import('./FaceEditor').then(m => ({ default: m.FaceEditor })));
const FaceGallery = lazy(() => import('./FaceGallery').then(m => ({ default: m.FaceGallery })));
/** Réglages DialKit : la moitié du code d'interface, chargés dès que le tiroir se dessine, hors du démarrage. */
const RenderDials = lazy(() => import('./RenderDials').then(m => ({ default: m.RenderDials })));
const LightingPanel = lazy(() => import('./LightingPanel'));

type HairSalonLink = import('./HairGallery').HairSalonLink;
interface Props {
  layersOnly?: boolean;
  /** Calques dans le tiroir (mobile, bancs) ; sur bureau, ils sont dans le menu Calques du bas à gauche. */
  drawerLayers?: boolean;
  /** Lot 40 : commandes du tiroir plein écran (épingler, fermer), en tête du panneau. */
  drawerControls?: ReactNode;
  diagnosticsControl?: ReactNode;
  collections?: ReactNode;
  /** Panneau de l'étape Styles. */
  styles?: ReactNode;
  /** Étape du parcours : le panneau ne montre que ce qui la concerne. Absente : tout, comme avant. */
  step?: WorkflowStepId;
  onStep?: (id: WorkflowStepId) => void;
  /** Préparation d'interface demandée par un tutoriel (cadrage, outil Rotation). */
  onTutorialAction?: (action: TutorialAction) => void;
  ready: boolean;
  options: StudioOptions;
  products?: readonly CosmeticProduct[];
  layers: MakeupLayer[];
  snapshot: StudioSnapshot;
  readings?: StudioReadings;
  atlasCanvas: RefObject<HTMLCanvasElement | null>;
  patchOptions: (patch: Partial<StudioOptions>) => void;
  captureLightingPreviews: CaptureLightingPreviews;
  playLips: () => void;
  hairProbe?: (active: boolean) => Promise<boolean>;
  hairSalon?: HairSalonLink;
  onToggleLayer: (id: string) => void;
  reset: () => void;
  /** reset-defaults-v1 : bouton au bas du tiroir « Réglages » ; absent d'un onglet d'exemple. */
  onDefaults?: () => void;
  layerControls?: LayerControls;
  /** Clic sur une zone de calque : son produit au pinceau. */
  onSelectLayer?: (layer: MakeupLayer) => void;
  onMetaHumanFaceChange: (face: MetaHumanFaceId) => void;
  onFaceChange: (profile: FaceProfile, preview?: boolean) => void;
  onFaceCommit: () => void;
  onFaceUndo: () => void;
  onFaceRedo: () => void;
  onPortraitAppearance: (id: string) => void;
  onPortraitChange: (id: string) => void;
  /** render-detail-v1 : « simple » masque aussi vues techniques, atlas et mesures. Absent : tout, comme avant. */
  renderDetail?: RenderDetail;
  onRenderDetail?: (detail: RenderDetail) => void;
  /** Lot 41d : préférence Interface opaque (`.solid-ui`), hors look et hors projet. */
  solidUiPreference?: boolean;
  onSolidUiPreference?: (opaque: boolean) => void;
  /** Direction interactive de la lumière principale, intégrée à l'étape Éclairage (lot 41c). */
  directLight?: {
    angles: DirectLightAngles;
    hasOverride: boolean;
    presetLabel: string;
    onChange: (angles: DirectLightAngles) => void;
    onReset: () => void;
    /** fx-mood-v2 : ambiance de soirée, aussi proposée dans l'Atelier FX. */
    onFxMood?: import('./fx-mood').FxMoodTarget['setFxMood'];
    touch: import('./lighting').LightTouch;
    onTouch: (touch: import('./lighting').LightTouch) => void;
    faceShadow: boolean;
    onFaceShadow: (on: boolean) => void;
    greyValues: boolean;
    onGreyValues: (on: boolean) => void;
  };
}
export function StudioInspector({
  layersOnly = false,
  drawerLayers = true,
  drawerControls,
  diagnosticsControl,
  collections,
  styles,
  step,
  onStep,
  onTutorialAction,
  ready,
  options,
  products,
  layers,
  snapshot,
  readings,
  atlasCanvas,
  patchOptions,
  captureLightingPreviews,
  playLips,
  hairProbe,
  hairSalon,
  onToggleLayer,
  onSelectLayer,
  layerControls,
  onMetaHumanFaceChange,
  onFaceChange,
  onFaceCommit,
  onFaceUndo,
  onFaceRedo,
  onPortraitAppearance,
  onPortraitChange,
  reset,
  onDefaults,
  renderDetail,
  onRenderDetail,
  solidUiPreference,
  onSolidUiPreference,
  directLight,
}: Props) {
  const expert = renderDetail !== 'simple';
  const panel = useRef<HTMLElement>(null);
  const positions = useRef(new Map<string, number>());
  // Mémoriser pendant le défilement, avant le remplacement du contenu par une étape plus courte.
  useLayoutEffect(() => {
    const node = panel.current;
    if (!node) return;
    if (!node.closest('.is-mobile-immersive')) {
      node.scrollTop = 0;
      return;
    }
    const key = layersOnly ? 'layers' : (step ?? 'all');
    node.scrollTop = positions.current.get(key) ?? 0;
    const remember = () => {
      if (node.clientHeight) positions.current.set(key, node.scrollTop);
    };
    node.addEventListener('scroll', remember);
    return () => node.removeEventListener('scroll', remember);
  }, [step, layersOnly]);
  const on = (...steps: WorkflowStepId[]) => !layersOnly && (!step || steps.includes(step)),
    painting = !layersOnly && (!step || paintsAt(step));
  return (
    <aside
      ref={panel}
      id="studio-inspector"
      tabIndex={-1}
      className="inspector-panel"
      aria-label={layersOnly ? 'Calques de maquillage' : step ? workflowStep(step).title : 'Rendu, atlas et calques'}
    >
      {drawerControls}
      {!layersOnly && step && onStep && (
        <StepHeader step={step} onStep={onStep} ready={ready} onTutorialAction={onTutorialAction} />
      )}
      {painting && collections}
      {!layersOnly && step === 'styles' && styles}
      {!step && (
        <div className="panel-heading">
          <SlidersHorizontal size={17} />
          <h2>Le rendu</h2>
        </div>
      )}
      <div className="render-settings" hidden={layersOnly}>
        {on('lighting') && directLight && (
          <Suspense fallback={null}>
            <LightingPanel ready={ready} {...directLight} />
          </Suspense>
        )}
        {on('face') && (
          <Suspense fallback={null}>
            <FaceGallery ready={ready} face={snapshot.metahumanFace} onChange={onMetaHumanFaceChange} />
          </Suspense>
        )}
        {on('render') && expert && (
          <>
            <label className="select-label" htmlFor="view-mode">
              Afficher
            </label>
            <div className="select-wrap">
              <select
                id="view-mode"
                value={options.view}
                onChange={e => patchOptions({ view: e.target.value as StudioOptions['view'] })}
              >
                <option value="material">Matières</option>
                <option value="regions">Régions anatomiques</option>
                <option value="uv">Coordonnées UV</option>
                <option value="wireframe">Maillage</option>
              </select>
              <ChevronDown size={14} />
            </div>
          </>
        )}
        <Suspense fallback={null}>
          <RenderDials
            readings={readings}
            detail={renderDetail}
            onDetail={onRenderDetail}
            solidUiPreference={solidUiPreference}
            onSolidUiPreference={onSolidUiPreference}
            onFxMood={directLight?.onFxMood}
            extraAdvanced={on('render') ? 2 + (diagnosticsControl ? 1 : 0) : 0}
            groups={step ? workflowStep(step).dials : undefined}
            ready={ready}
            options={options}
            snapshot={snapshot}
            patchOptions={patchOptions}
            captureLightingPreviews={captureLightingPreviews}
            playLips={playLips}
            hairProbe={hairProbe}
            hairSalon={hairSalon}
          />
        </Suspense>
      </div>
      {on('render') && expert && diagnosticsControl}
      {on('face') && (
        <Suspense fallback={null}>
          <FaceEditor
            ready={ready}
            profile={snapshot.faceProfile}
            canUndo={snapshot.canUndoFace}
            canRedo={snapshot.canRedoFace}
            onChange={onFaceChange}
            onCommit={onFaceCommit}
            onUndo={onFaceUndo}
            onRedo={onFaceRedo}
            onPortraitAppearance={onPortraitAppearance}
            onPortraitChange={onPortraitChange}
            portraitContext={snapshot}
          />
        </Suspense>
      )}
      {/* Le canevas de l'atlas appartient au studio dès son montage : il reste dans le document, masqué hors de l'étape Rendu. */}
      <section className="atlas-section" hidden={!on('render') || !expert}>
        <div className="section-heading">
          <h3>Atlas du maquillage</h3>
          <span>1 024²</span>
        </div>
        <div className="atlas-window">
          <canvas
            width={ATLAS.width}
            height={ATLAS.height}
            ref={atlasCanvas}
            aria-label="Atlas UV des couches de maquillage, aperçu mis à jour après chaque geste"
          />
          <span className="atlas-label left">D</span>
          <span className="atlas-label right">G</span>
        </div>
        <p className="microcopy">La carte suit la peau, quel que soit l’angle du visage.</p>
      </section>
      {((painting && drawerLayers) || layersOnly) && (
        <LayersPanel
          layers={layers}
          products={products}
          ready={ready}
          onToggle={onToggleLayer}
          activeProductId={options.productId}
          onSelect={onSelectLayer}
          controls={layerControls}
        />
      )}
      {((painting && drawerLayers) || layersOnly) && (
        <button className="reset-button" onClick={reset} disabled={!ready || (!snapshot.canUndo && !snapshot.canRedo)}>
          <RotateCcw size={14} />
          Effacer tous les gestes
        </button>
      )}
      {!layersOnly && !painting && onDefaults && (
        <button type="button" className="reset-button" onClick={onDefaults} disabled={!ready}>
          <RotateCcw size={14} aria-hidden="true" />
          Réinitialiser par défaut…
        </button>
      )}
    </aside>
  );
}

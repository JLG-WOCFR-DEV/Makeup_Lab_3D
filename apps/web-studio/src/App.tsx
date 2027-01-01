import { ViewAngles } from './ViewAngles';
import type { CosmeticProduct } from '../../../packages/domain/src';
import { createStudioReadings, useStudioReading } from './studio-readings';
import { createHoverStore, HoverRegion } from './HoverRegion';
import { GuideNotes } from './guide-context';
import { TutorialButton } from './StepTutorial';
import { STEP_HELP } from './novice-help';
import { readPreference, writePreference } from './preference-store';
import { MobilePanelHeading } from './MobileStudio';
import { mobileTabFor, useMobileLayout, type MobilePanel, type MobileTab } from './mobile-layout';
import { ProductCollections } from './ProductCollections';
import { StepRail } from './StepRail';
import { loadStyleExample, requestedStyleExample } from './style-examples';
import { faceCarnation } from './carnation-advice';
import { hasCoach } from './coach-steps';
import { defaultProductForStep, defaultToolForStep } from './step-defaults';
import { openingEquipment } from './opening-equipment';
import type { GradientCollectionId } from './shade-gradient';
import {
  WORKFLOW_STEPS,
  initialWorkflowStep,
  makeupStepOf,
  paintsAt,
  rememberWorkflowStep,
  stepProducts,
  workflowStep,
  type WorkflowStepId,
} from './workflow-steps';
import { rememberEyelashes } from './render-preferences';
import { eyelashSettings, type EyelashStyleId } from './eyelash-styles';
import { FaceTargetControl } from './FaceTargetControl';
import { productBrushOptions } from './brush-presets';
import { BROW_STYLES, preferredBrows, preferredBrowTint } from './brows';
import { preferredEyelashes } from './render-preferences';
import { preferredJewelry } from './jewelry';
import { preferredJewelryMotion } from './jewelry-motion';
import {
  faceMotionSettings,
  preferredFaceMotion,
  preferredSalonTalk,
  rememberFaceMotion,
  type ForcedEyes,
} from './face-motion';
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import type { CaptureLightingPreviews } from './lighting-previews';
import { Palette, ChevronDown, Eye, House, Paintbrush, PenLine, RotateCcw, Sparkles, Trash2, X } from 'lucide-react';
import { rememberWelcome, shouldWelcome, type WelcomeChoice } from './welcome-preferences';
import { preferredRenderDetail, rememberRenderDetail, type RenderDetail } from './render-detail';
import type { TutorialAction } from './step-tutorials';
import {
  PRODUCTS,
  REGION_LABELS,
  catalogEntry,
  CATALOG,
  type CatalogEntry,
  shadeSwapRefusal,
  skinApplicationProduct,
  sourceProductId,
  type MakeupLayer,
  type MakeupLook,
} from '../../../packages/domain/src';
import { Studio, type StudioOptions, type StudioSnapshot, type Tool } from './studio';
import { StudioInspector } from './StudioInspector';
import { GraphicsStatus } from './GraphicsStatus';
import { EyesToggle, FORCED_EYES_LABEL, NEXT_FORCED_EYES } from './EyesToggle';
import { StageMenu } from './StageMenu';
import { IconButton } from './controls';
import { BrushSupply } from './BrushSupply';
import { preferredBrushUnlimited, rememberBrushUnlimited } from './brush-preferences';
import {
  STROKE_STABILIZATION_MODES,
  formatBrushDiameter,
  preferredBrushStabilization,
  preferredBrushSymmetry,
  rememberBrushStabilization,
  rememberBrushSymmetry,
  type StrokeStabilization,
} from './brush-assist';
import { BrushPalette } from './BrushPalette';
import { BlenderSupply } from './BlenderSupply';
import { SimulationControls } from './SimulationControls';
import { downloadLookJSON, downloadProjectFile, ProjectFiles } from './ProjectFiles';
import type { ComparisonState } from './LookComparison';
import type { VariantRequest } from './LookVariant';
import { LayerPreviewBar, LayersPanel, type LayerClearTarget, type LayerControls } from './LayersPanel';
import { LayersMenu } from './LayersMenu';
import { restoreLocalProject } from './project-storage';
import { useStudyRecovery } from './use-study-recovery';
import { DraftIndicator, draftLabel } from './DraftIndicator';
import { strokeBudgetStatus, workingCopyTitle, type StrokeBudgetLevel } from './stroke-budget';
import { HAIR_STYLES, preferredHair } from './avatar-hair';
import { StartupProgress, arrivingParts, startupSteps } from './StartupProgress';
import { StudioAnnouncer } from './StudioAnnouncer';
import {
  metaHumanFaceLabel,
  preferredMetaHumanFace,
  rememberMetaHumanFace,
  type MetaHumanFaceId,
} from './metahuman-faces';
import { preferredHairMotion } from './hair-motion';
import {
  preferredHairAppearance,
  preferredHairFibres,
  preferredHairFibreMode,
  preferredHairline,
  preferredHairRender,
} from './render-preferences';
import {
  DEFAULT_LIGHTING,
  LIGHTING_PRESETS,
  lightingPreset,
  lightingSettings,
  NO_TOUCH,
  preferredLighting,
  rememberLighting,
  type LightTouch,
} from './lighting';
import {
  directionToDirectLight,
  isBriefRightClick,
  preferredLiquidGlass,
  rememberLiquidGlass,
  hasLiquidGlassChoice,
  shouldUseSolidUi,
  type DirectLightAngles,
  type LiquidGlassMode,
  type RightClickSample,
} from './liquid-glass';
import { preferredGraphics } from './graphics-quality';
import {
  readStepMemory,
  rememberFullscreen,
  rememberStepChoice,
  shouldOpenDrawerInitially,
  toggleFullscreen,
  type StepMemory,
} from './immersive-layout';
import { preferredStudioGlass } from './studio-glass-preference';
import { preferredVitiligo } from './render-preferences';
import {
  preferredFreckles,
  preferredEyeColor,
  preferredEyeColorRight,
  preferredEyeShading,
  preferredEyeCaustics,
  preferredEarLight,
  preferredToothEnamel,
  preferredEyePupil,
  preferredHairBreeze,
  preferredHairDepth,
  preferredPearlLuster,
  preferredHairColor,
  preferredHairShading,
  preferredHairTint,
  preferredLashShadow,
  preferredPowderGrain,
  preferredLidFold,
  preferredFaceShadow,
  rememberFaceShadow,
  preferredLipMicrofold,
  preferredSkinVellus,
  preferredSkinWrinkles,
  preferredPigmentModel,
  preferredSkinSebum,
  preferredSkinShading,
  preferredSkinSubsurface,
  preferredSparkle,
  preferredTearModel,
  preferredTshirt,
} from './render-preferences';
import {
  ADJUSTMENTS,
  DETAIL_VIEWS,
  MOUTH_VIEWS,
  SHORTCUTS,
  nextView,
  shortcutAction,
  stepRadius,
  type ViewAngle,
} from './shortcuts';
import { ToolOverlay } from './ToolOverlay';
import { preferredZoneOutlines, rememberZoneOutlines } from './zone-outlines';
import {
  EMPTY_SETUP_PAIR,
  brushSetupSummary,
  createSetupSnapshot,
  myBrushMeta,
  productSearchMeta,
  recordSetup,
  savedMyBrushes,
  swapSetup,
  type SetupPair,
} from './quick-resume';
import { brushCompatible, brushPreset } from './brush-presets';
import { applicationKit, defaultRadius, productKind, productSwatch, rememberKit, swatchClass } from './kit';
// Mise en page du rail d'étapes, de l'en-tête d'étape et du corps du studio : doit rester chargée au démarrage,
// même si l'étagère (ShelfPanel) est chargée à la demande. Avant style.css, comme lorsque ShelfPanel était importé directement.
import './shelf.css';
import './style.css';
import './mobile-studio.css';
import './canvas-overlays.css';
import './liquid-glass.css';
import './immersive.css';
import './immersive-mobile.css';

const StylesPanel = lazy(() => import('./StylesPanel'));
const StudioDiagnostics = lazy(() => import('./StudioDiagnostics'));
const DeviceTrial = lazy(() => import('./DeviceTrial'));
const KitEditor = lazy(() => import('./KitEditor'));
const LookLibrary = lazy(() => import('./LookLibrary'));
const StyleReplay = lazy(() => import('./StyleReplay'));
const CommandPalette = lazy(() => import('./CommandPalette'));
const ResetDefaultsDialog = lazy(() => import('./ResetDefaultsDialog'));
const CoachCard = lazy(() => import('./CoachCard'));
const PhotoTryOn = lazy(() => import('./PhotoTryOn'));
const WelcomeCard = lazy(() => import('./WelcomeCard'));
const CameraTryOn = lazy(() => import('./CameraTryOn'));
const HistoryTimeline = lazy(() => import('./HistoryTimeline'));
const ChallengeMode = lazy(() => import('./ChallengeMode'));
const AtelierFxPanel = lazy(() => import('./AtelierFxPanel'));
const HairSalonPanel = lazy(() => import('./HairSalonPanel'));
/** Guides dessinés sur la peau, dans l'ordre du maquillage ; un seul ouvert à la fois. */
const GUIDES = {
  blush: { label: 'Guide du blush', step: 'sculpt', view: 'cheeks' },
  crease: { label: 'Guide du creux', step: 'eyes', view: 'eyes' },
  liner: { label: 'Guide de liner', step: 'eyes', view: 'eyes' },
  lips: { label: 'Guide des lèvres', step: 'lips', view: 'mouth-front' },
} as const;
type GuideId = keyof typeof GUIDES;
const BlushGuide = lazy(() => import('./BlushGuide'));
const CreaseGuide = lazy(() => import('./CreaseGuide'));
const LinerGuide = lazy(() => import('./LinerGuide'));
const LipGuide = lazy(() => import('./LipGuide'));
const BeautyProfile = lazy(() => import('./BeautyProfile'));
const PlacementGuide = lazy(() => import('./PlacementGuide'));
const MixPalette = lazy(() => import('./MixPalette'));
const ResetDialog = lazy(() => import('./ResetDialog'));
const LookComparison = lazy(() => import('./LookComparison'));
const LookVariant = lazy(() => import('./LookVariant'));
const ShootingStudio = lazy(() => import('./ShootingStudio'));
const BrushContextMenu = lazy(() => import('./BrushContextMenu'));
const RadialBrushMenu = lazy(() => import('./RadialBrushMenu'));
const DirectLightPad = lazy(() => import('./DirectLightPad'));
const ImmersiveChrome = lazy(() => import('./ImmersiveChrome'));
const StrokeBudgetBanner = lazy(() => import('./StrokeBudgetBanner'));
import { preferredStudioAudio, rememberStudioAudio } from './studio-audio-preference';

function lightingOptions() {
  const { preset, ...settings } = preferredLighting();
  return { lighting: preset, ...settings };
}
const INITIAL_OPTIONS: StudioOptions = {
  brush: 'powder',
  faceTarget: 'all',
  brushAngle: 0,
  tool: 'deposit',
  productId: PRODUCTS[0]!.id,
  radius: 0.045,
  pressure: 0.6,
  before: false,
  view: 'material',
  ...lightingOptions(),
  brushLoad: 0.65,
  brushUnlimited: preferredBrushUnlimited(),
  brushSymmetry: preferredBrushSymmetry(),
  brushStabilization: preferredBrushStabilization(),
  flow: 1,
  hairStyle: preferredHair(),
  hairMotion: preferredHairMotion(),
  hairBreeze: preferredHairBreeze(),
  hairDepth: preferredHairDepth(),
  pigmentModel: preferredPigmentModel(),
  sparkle: preferredSparkle(),
  skinSubsurface: preferredSkinSubsurface(),
  lipMicrofold: preferredLipMicrofold(),
  skinVellus: preferredSkinVellus(),
  skinWrinkles: preferredSkinWrinkles(),
  skinSebum: preferredSkinSebum(),
  lashShadow: preferredLashShadow(),
  powderGrain: preferredPowderGrain(),
  lidFold: preferredLidFold(),
  faceShadow: preferredFaceShadow(),
  tearModel: preferredTearModel(),
  tshirt: preferredTshirt(),
  skinShading: preferredSkinShading(),
  freckles: preferredFreckles(),
  vitiligo: preferredVitiligo(),
  zoneOutlines: preferredZoneOutlines(),
  graphics: preferredGraphics(),
  studioGlass: preferredStudioGlass(),
  eyeShading: preferredEyeShading(),
  eyeCaustics: preferredEyeCaustics(),
  eyePupil: preferredEyePupil(),
  earLight: preferredEarLight(),
  toothEnamel: preferredToothEnamel(),
  pearlLuster: preferredPearlLuster(),
  eyeColor: preferredEyeColor(),
  eyeColorRight: preferredEyeColorRight(),
  hairShading: preferredHairShading(),
  hairTint: preferredHairTint(),
  hairColor: preferredHairColor(),
  brows: preferredBrows(),
  browTint: preferredBrowTint(),
  eyelashes: preferredEyelashes(),
  jewelry: preferredJewelry(),
  jewelryMotion: preferredJewelryMotion(),
  faceMotion: { ...preferredFaceMotion(), salonTalk: preferredSalonTalk() },
  ...preferredHairAppearance(),
  hairFibres: preferredHairFibres(),
  hairFibreMode: preferredHairFibreMode(),
  hairRender: preferredHairRender(),
  hairline: preferredHairline(),
  metahumanFace: preferredMetaHumanFace(),
  mascaraContact: 'mascara-contact-v2',
  mascaraProfile: 'mascara-profile-v1',
  paintMapping: 'skin-uv1-repair-v1',
  skinWidth: 'brush-contact-v4',
};

type MobileMetrics = Pick<
  StudioSnapshot,
  | 'interactive'
  | 'strokes'
  | 'error'
  | 'backend'
  | 'paintingBackend'
  | 'adapter'
  | 'fps'
  | 'p95FrameMs'
  | 'dpr'
  | 'resolution'
  | 'textureBytes'
>;
declare global {
  interface Window {
    __makeupLab?: Studio;
    readMobileMetrics?: () => MobileMetrics;
  }
}

function download(name: string, content: string, type = 'application/json') {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function App() {
  const host = useRef<HTMLDivElement>(null),
    atlasCanvas = useRef<HTMLCanvasElement>(null),
    studio = useRef<Studio | null>(null);
  const captureLightingPreviews = useCallback<CaptureLightingPreviews>(request => {
    if (!studio.current) return Promise.reject(new Error('Le studio est encore en préparation.'));
    return studio.current.captureLightingPreviews(request);
  }, []);
  const [example] = useState(() => requestedStyleExample(location.search));
  const [mobileRecipe] = useState(
    () => example?.id === 'soft-glam' && new URLSearchParams(location.search).get('recette') === 'mobile',
  );
  const [exampleFailure, setExampleFailure] = useState('');
  // Journal complet de l'exemple ouvert : le lecteur pas à pas en rejoue des préfixes.
  const [exampleLook, setExampleLook] = useState<MakeupLook | null>(null);
  const [photoOpen, setPhotoOpen] = useState(false),
    [cameraOpen, setCameraOpen] = useState(false);
  const readCoachLook = useCallback(() => studio.current?.exportLook(), []);
  // Pointillés affichés le temps du coaching : la préférence enregistrée n'est pas réécrite.
  const coachOutlines = useRef<StudioOptions['zoneOutlines'] | null>(null);
  const [hoverStore] = useState(createHoverStore);
  const [readings] = useState(createStudioReadings);
  const snapshot = useSyncExternalStore(readings.subscribe, readings.panels);
  const brushEmpty = useStudioReading(readings, value => value.brushReserve === 0);
  // Le parcours peut s'ouvrir hors du maquillage : le clic gauche y tourne le visage.
  // L'étape mémorisée équipe son produit avant le chargement : un trait tracé pendant l'attente part avec lui.
  const [opening] = useState(() =>
    example
      ? null
      : openingEquipment(initialWorkflowStep(), faceCarnation(INITIAL_OPTIONS.metahumanFace), readStepMemory()),
  );
  const [openingOptions] = useState<StudioOptions>(() => ({
    ...INITIAL_OPTIONS,
    ...(opening?.options ?? (initialWorkflowStep() !== 'makeup' && { tool: 'orbit' })),
  }));
  const [options, setOptions] = useState(openingOptions);
  const [{ message: notice, priority: priorityNotice }, updateNotice] = useState({
    message: 'Choisissez un produit, puis peignez une joue.',
    priority: false,
  });
  const setNotice = useCallback((message: string, priority = false) => updateNotice({ message, priority }), []);
  const [comparison, setComparison] = useState<ComparisonState | null>(null);
  const [libraryOpen, setLibraryOpen] = useState(false);
  // Essai de variante (OP-08) : une seule demande à la fois, son composant est chargé à la demande.
  const [variant, setVariant] = useState<VariantRequest | null>(null);
  const variantSerial = useRef(0);
  const [studyTitle, setStudyTitle] = useState<string>();
  // welcome-v1 : accueil de la première ouverture, jamais modal ; rouvert par le bouton Accueil.
  const [welcome, setWelcome] = useState(() => !example && shouldWelcome());
  const [restoredStudy, setRestoredStudy] = useState(false);
  const [dismissedBudgetLevel, setDismissedBudgetLevel] = useState<StrokeBudgetLevel | null>(null);
  const lastStartupCancel = useRef<string | null>(null);
  const [renderDetail, setRenderDetail] = useState<RenderDetail>(preferredRenderDetail);
  const chooseRenderDetail = (detail: RenderDetail) => {
    rememberRenderDetail(detail);
    setRenderDetail(detail);
  };
  const [recoveryBaseline, setRecoveryBaseline] = useState<string | null>(null);
  /** Studio dont l'étude de départ est ouverte : il peut alors poser les appuis reçus pendant le chargement. */
  const [openedStudio, setOpenedStudio] = useState<Studio | null>(null);
  const draft = useStudyRecovery(studio, recoveryBaseline);
  // Après une interruption du rendu, une capture n'est plus fiable : le brouillon garde son dernier état validé.
  const haltDraft = draft.halt;
  useEffect(() => {
    if (snapshot.error) haltDraft();
  }, [snapshot.error, haltDraft]);
  const compareRequest = useRef(0);
  const [showDiagnostics, setShowDiagnostics] = useState(false);
  const [deviceTrial, setDeviceTrial] = useState(false);
  const [layerVersion, setLayerVersion] = useState(0);
  const [help, setHelp] = useState(() => readPreference('makeup-lab.guide.v1') === 'on');
  const [guideTab, setGuideTab] = useState('Tutoriel');
  const [commandsOpen, setCommandsOpen] = useState(false);
  /** Mode Défi (lot 29) : `null` fermé, sinon le style proposé à l'ouverture. */
  const [challenge, setChallenge] = useState<{ style?: string } | null>(null);
  /** Atelier FX (lot 30) : panneau à la demande ; l'ambiance d'avant le Club UV est rendue à la sortie. */
  const [atelierFx, setAtelierFx] = useState(false);
  const [hairSalon, setHairSalon] = useState(false);
  /** Guide sur la peau ouvert : outil et pose des yeux d'avant, rendus à la fermeture. */
  const [guide, setGuide] = useState<{ id: GuideId; eyes: ForcedEyes; tool: Tool } | null>(null);
  const guideStep = guide && GUIDES[guide.id].step;
  /** Conseil du profil beauté montré en pointillé sur le visage (beauty-profile-v1). */
  const [placement, setPlacement] = useState<import('./beauty-profile').BeautyAdvice | null>(null);
  const [salonShown, setSalonShown] = useState(false);
  /** Palette « Dos de la main » et audio ASMR synthétique (lot 31), chargés à la demande. */
  const [mixPaletteOpen, setMixPaletteOpen] = useState(false);
  /** Mode Shooting & « Inspire-moi » (lot 32), chargé à la demande. */
  const [shootingTab, setShootingTab] = useState<'shooting' | 'inspire' | null>(null);
  const [shootingShown, setShootingShown] = useState(false);
  const [reelRequest, setReelRequest] = useState<import('./timelapse-render').ReelExportOptions | null>(null);
  const [studioAudioOn, setStudioAudioOn] = useState(preferredStudioAudio);
  const audioRef = useRef<import('./studio-audio').StudioAudio | null>(null);
  const lightingBeforeUV = useRef<StudioOptions['lighting'] | null>(null);
  const [guideNotes, setGuideNotes] = useState<HTMLDivElement | null>(null);
  const tryOnButton = useRef<HTMLButtonElement>(null);
  const importInput = useRef<HTMLInputElement>(null);
  const guideButton = useRef<HTMLButtonElement>(null);
  const wasGuideOpen = useRef(help);
  const guideSection = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    if (help && !wasGuideOpen.current) guideSection.current?.focus({ preventScroll: true });
    wasGuideOpen.current = help;
  }, [help]);
  useEffect(() => writePreference('makeup-lab.guide.v1', help ? 'on' : 'off'), [help]);
  useEffect(() => {
    const stage = host.current;
    const adjust = (event: WheelEvent) => {
      if (
        !latest.current.adjustable ||
        latest.current.options.tool === 'orbit' ||
        event.ctrlKey ||
        event.metaKey ||
        !(event.altKey || event.shiftKey)
      )
        return;
      const delta = event.deltaY || event.deltaX;
      if (!delta) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      const direction = delta < 0 ? 1 : -1;
      setOptions(prev =>
        event.altKey
          ? { ...prev, radius: stepRadius(prev.radius, direction) }
          : { ...prev, pressure: Math.max(0.05, Math.min(1, Math.round(prev.pressure * 20 + direction) / 20)) },
      );
    };
    stage?.addEventListener('wheel', adjust, { capture: true, passive: false });
    return () => stage?.removeEventListener('wheel', adjust, true);
  }, []);
  const [products, setProducts] = useState<MakeupLook['products']>(opening?.kit ?? PRODUCTS);
  /** Lot 41d : Mode Zen / Aperçu pur (H), masque tous les îlots hors bouton discret de retour. */
  const [zenMode, setZenMode] = useState(false);
  const [drawerPinned, setDrawerPinned] = useState(false);
  const [stepsOpen, setStepsOpen] = useState(false);
  const stepMemory = useRef<StepMemory | null>(null);
  const shell = useRef<HTMLDivElement>(null);
  const mobileMoreButton = useRef<HTMLButtonElement | null>(null);
  // Emplacements des portails de la capsule (lazy) : îlot haut et en-tête du tiroir.
  const [historySlot, setHistorySlot] = useState<HTMLElement | null>(null);
  // Bureau (bilan UX du 8 décembre) : la barre des vues (haut gauche) est rendue en tête de la barre haute, pour que la
  // tabulation suive l'ordre visuel (haut gauche, haut droit, étapes, aperçu, capsule) au lieu de passer après la capsule.
  const [viewSlot, setViewSlot] = useState<HTMLElement | null>(null);
  const [drawerSlot, setDrawerSlot] = useState<HTMLElement | null>(null);
  const switchFullscreen = useCallback(() => {
    void toggleFullscreen().then(on => {
      if (on === null)
        setNotice('Plein écran indisponible ici. Sur iPhone, ajoutez le studio à l’écran d’accueil.', true);
      else rememberFullscreen(on);
    });
  }, [setNotice]);
  const [glassMode, setGlassMode] = useState<LiquidGlassMode>(preferredLiquidGlass);
  const [glassChosen, setGlassChosen] = useState(hasLiquidGlassChoice);
  const reducedTransparency = useSyncExternalStore(
    onStoreChange => {
      if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return () => {};
      const mq = window.matchMedia('(prefers-reduced-transparency: reduce)');
      mq.addEventListener('change', onStoreChange);
      return () => mq.removeEventListener('change', onStoreChange);
    },
    () =>
      typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-reduced-transparency: reduce)').matches
        : false,
    () => false,
  );
  const solidUi = shouldUseSolidUi(glassMode, reducedTransparency, glassChosen);
  const [brushMenu, setBrushMenu] = useState<{ x: number; y: number } | null>(null);
  const [radialMenu, setRadialMenu] = useState<{ x: number; y: number; openedAt: number } | null>(null);
  const radialHoverAction = useRef<(() => void) | null>(null);
  const handleRadialHover = useCallback((fn: (() => void) | null) => {
    radialHoverAction.current = fn;
  }, []);
  const [directLightOpen, setDirectLightOpen] = useState(false);
  /** Vue en noir et blanc de l'étape Éclairage : affichage seul, quittée avec l'étape pour ne pas rester oubliée. */
  const [greyValues, setGreyValues] = useState(false);
  const [directLightState, setDirectLightState] = useState<{ preset: string; angles: DirectLightAngles } | null>(null);
  const directLightOverride = directLightState?.preset === options.lighting;
  const directLightAngles = directLightOverride
    ? directLightState.angles
    : directionToDirectLight(lightingPreset(options.lighting).key.direction);
  /** light-touch-v1 : douceur et débouchage, oubliés comme l'orientation au changement d'ambiance. */
  const [lightTouchState, setLightTouchState] = useState<{ preset: string; touch: LightTouch } | null>(null);
  const touch = lightTouchState?.preset === options.lighting ? lightTouchState.touch : NO_TOUCH;
  const lastPointer = useRef({ x: 640, y: 400 });
  const rightClickStart = useRef<RightClickSample | null>(null);
  const [step, setStep] = useState<WorkflowStepId>(initialWorkflowStep);
  // Teintes essayées en cours de route : elles ne restent dans la trousse que si elles ont servi.
  const tried = useRef(new Set<string>(opening?.added ? [opening.added] : []));
  const mobile = useMobileLayout();
  const immersive = !mobile;
  const mobileImmersive = mobile;
  const [mobilePanel, setMobilePanel] = useState<MobilePanel>(() => (shouldOpenDrawerInitially() ? 'inspector' : null));
  const [mobileLayers, setMobileLayers] = useState(false);
  const mobileTab: MobileTab = mobileLayers ? 'layers' : mobileTabFor(step);
  const panelTrigger = useRef<HTMLButtonElement | null>(null);
  const openMobilePanel = (panel: Exclude<MobilePanel, null>, trigger: HTMLButtonElement) => {
    panelTrigger.current = trigger;
    setMobilePanel(panel);
  };
  const closeMobilePanel = useCallback(() => {
    setMobilePanel(null);
    const trigger = panelTrigger.current;
    requestAnimationFrame(() => {
      const fallback = document.querySelector<HTMLButtonElement>(
        '.tool-capsule .capsule-product, .tool-capsule .capsule-step',
      );
      (trigger?.isConnected && trigger.getClientRects().length ? trigger : fallback)?.focus({ preventScroll: true });
    });
  }, []);
  // Outil de peinture en vigueur avant de quitter le maquillage : il revient avec l'étape.
  const paintTool = useRef<Tool>('deposit');
  const [kitOpen, setKitOpen] = useState(false);
  const pipette = useRef<HTMLDialogElement>(null);
  const quickBrush = useRef<((button: HTMLButtonElement) => void) | null>(null);
  const [mobileKitPage, setMobileKitPage] = useState<'products' | 'brush'>('products');
  const [canvasMenu, setCanvasMenu] = useState<'products' | 'brush' | 'inspector' | null>(() =>
    shouldOpenDrawerInitially() ? 'inspector' : null,
  );
  const menuButton = useRef<HTMLButtonElement>(null);
  const inspectorButton = useRef<HTMLButtonElement>(null);
  const menuPanel = useRef<HTMLElement>(null);
  const closeCanvasMenu = () => {
    setCanvasMenu(null);
    (canvasMenu === 'inspector' ? inspectorButton : menuButton).current?.focus({ preventScroll: true });
  };
  const dismissCanvasMenu = useEffectEvent(closeCanvasMenu);
  const [collectionProduct, setCollectionProduct] = useState<string | undefined>();
  const [viewAngle, setViewAngle] = useState<ViewAngle>('front');
  // Keyboard handlers are bound once and read the latest state from here.
  const latest = useRef({
    options,
    products,
    ready: false,
    adjustable: false,
    viewAngle,
    mobile: false,
    zenMode: false,
    brushMenu: null as { x: number; y: number } | null,
    radialMenu: null as { x: number; y: number; openedAt: number } | null,
    directLightOpen: false,
    stepsOpen: false,
  });
  const selectedProduct = products.find(p => p.id === options.productId) ?? products[0]!;
  const [setupPair, setSetupPair] = useState<SetupPair>(EMPTY_SETUP_PAIR);
  const swapSetupRef = useRef<() => void>(() => {});

  const restoreProducts = useEffectEvent((kit: MakeupLook['products']) => {
    const candidates = stepProducts(kit, step);
    setProducts(kit);
    setOptions(previous => {
      const available = candidates.length ? candidates : kit;
      const kept = available.find(item => item.id === previous.productId);
      // Le produit déjà en main garde ses réglages, même modifiés pendant le chargement.
      if (kept && candidates.length) return previous;
      const product = kept ?? available[0]!;
      return {
        ...previous,
        ...productBrushOptions(product),
        productId: product.id,
        tool: candidates.length ? previous.tool : 'orbit',
      };
    });
  });

  const publishSnapshot = useEffectEvent((next: StudioSnapshot, hoverOnly?: boolean) => {
    hoverStore.update(next.hover);
    readings.publish(next, hoverOnly ?? false);
    if (next.region.startsWith('Geste annulé pendant le chargement') && lastStartupCancel.current !== next.region) {
      lastStartupCancel.current = next.region;
      setNotice(next.region, true);
    }
  });

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();
    const kit = opening?.kit;
    const publish = (next: StudioSnapshot, hoverOnly?: boolean) => {
      if (!cancelled) publishSnapshot(next, hoverOnly);
    };
    const instance = new Studio(host.current!, atlasCanvas.current!, openingOptions, publish, kit);
    studio.current = instance;
    instance.expectStudy();
    // Peindre pendant la vue « avant » ramène au maquillage : le dépôt ne reste jamais invisible.
    instance.onPaintHidden = () =>
      setOptions(previous => (previous.before ? { ...previous, before: false } : previous));
    instance.onHistoryTap = action => {
      void instance[action]().catch(error =>
        setNotice(`Historique indisponible : ${error instanceof Error ? error.message : String(error)}`),
      );
    };
    instance.onProductPicked = (picked, area) => {
      if (!picked) {
        setNotice(`Pipette : aucun produit posé à cet endroit (${area.toLowerCase()}).`);
        return;
      }
      setOptions(previous => ({
        ...previous,
        ...productBrushOptions(picked),
        productId: picked.id,
        tool: previous.tool === 'orbit' ? 'deposit' : previous.tool,
        before: false,
        view: 'material',
      }));
      setNotice(`Pipette : ${picked.label} repris au pinceau (${area.toLowerCase()}).`);
    };
    instance.onProductRenamed = (from, to) => {
      const kit = instance.getProducts(),
        product = kit.find(item => item.id === to);
      setProducts(kit);
      setLayerVersion(v => v + 1);
      if (product)
        setOptions(previous =>
          previous.productId === from ? { ...previous, ...productBrushOptions(product), productId: to } : previous,
        );
    };
    if (import.meta.env.DEV) window.__makeupLab = instance;
    if (mobileRecipe) {
      window.readMobileMetrics = () => {
        const {
          interactive,
          strokes,
          error,
          backend,
          paintingBackend,
          adapter,
          fps,
          p95FrameMs,
          dpr,
          resolution,
          textureBytes,
        } = instance.diagnostics();
        return {
          interactive,
          strokes,
          error,
          backend,
          paintingBackend,
          adapter,
          fps,
          p95FrameMs,
          dpr,
          resolution,
          textureBytes,
        };
      };
    }
    void instance.init().then(async () => {
      if (!instance.diagnostics().ready) return;
      if (cancelled) return;
      if (example) {
        try {
          await instance.withProjectIO(async () => {
            const look = await loadStyleExample(example, controller.signal);
            if (cancelled) return;
            if (mobileRecipe) await instance.loadProject({ look });
            else await instance.showStyleChapter(look, look.strokes.length);
            if (cancelled) return;
            const firstLayer = look.layers.find(layer => layer.id === look.strokes[0]?.layerId);
            const blush = mobileRecipe && look.products.find(item => sourceProductId(item) === 'blush-rose');
            const product = blush || look.products.find(item => item.id === firstLayer?.productId) || look.products[0]!;
            setProducts(look.products);
            setStep(makeupStepOf(product));
            setOptions(previous => ({
              ...previous,
              ...productBrushOptions(product),
              ...(example.eyelashes && { eyelashes: example.eyelashes }),
              productId: product.id,
              tool: 'deposit',
              before: false,
              view: 'material',
            }));
            setNotice(
              `${example.label} · ${look.strokes.length} gestes. Retouchez le visage ou comparez avant et après.`,
            );
            setExampleLook(look);
          });
        } catch (error) {
          if (!cancelled) setExampleFailure(error instanceof Error ? error.message : String(error));
        }
        if (!cancelled) setOpenedStudio(instance);
        return;
      }
      let restored = false;
      try {
        await instance.withProjectIO(async () => {
          const saved = await restoreLocalProject();
          if (!saved || cancelled) return;
          await instance.loadProject(saved.project);
          if (cancelled) return;
          restored = true;
          setRestoredStudy(saved.project.look.strokes.length > 0);
          setStudyTitle(saved.project.look.title);
          restoreProducts(saved.project.look.products);
          setNotice(
            saved.legacy
              ? 'Votre ancien look JSON a été restauré. Enregistrer conservera aussi ses champs.'
              : 'Votre étude et ses champs enregistrés ont été restaurés.',
          );
        });
      } catch {
        if (!cancelled) setNotice('Le brouillon local ne peut pas être restauré. Vous pouvez importer un autre look.');
      }
      // Une archive restaurée garde ses produits. Sinon, la trousse du studio : elle contient déjà le produit que
      // l'étape mémorisée a pu équiper pendant la restauration (la trousse de départ seule l'effaçait de l'interface).
      if (!restored && !cancelled && kit) restoreProducts(instance.getProducts());
      if (cancelled) return;
      setRecoveryBaseline(instance.recoveryKey(false));
      setOpenedStudio(instance);
    });
    return () => {
      cancelled = true;
      controller.abort();
      delete window.__makeupLab;
      delete window.readMobileMetrics;
      instance.dispose();
      studio.current = null;
    };
  }, [example, mobileRecipe, opening, openingOptions, setNotice]);
  useEffect(() => {
    studio.current?.setOptions(options);
  }, [options]);
  // Après les réglages ci-dessus, dans le même rendu : un appui retenu se pose avec le produit que l'interface affiche.
  useEffect(() => openedStudio?.studyOpened(), [openedStudio]);
  // Un produit prêt à peindre, choisi d'où que ce soit (raccourci, palette du mode focus, collection), ouvre son étape de maquillage.
  useEffect(() => {
    if (options.tool === 'orbit') return;
    const product = products.find(item => item.id === options.productId);
    if (!product) return;
    setStep(current => {
      const target = makeupStepOf(product);
      if (current === 'makeup' || current === target) return current;
      rememberWorkflowStep(target);
      return target;
    });
  }, [options.tool, options.productId, products]);
  // À l'inverse, une étape de maquillage qui a des produits en tient toujours un prêt : à l'ouverture du studio comme après un chargement.
  useEffect(() => {
    if (step === 'makeup') return;
    const candidates = stepProducts(products, step),
      product = candidates[0];
    if (!product || candidates.some(item => item.id === options.productId)) return;
    patchOptions({
      productId: product.id,
      tool: defaultToolForStep(step, stepMemory.current?.[step]?.tool, paintTool.current),
      before: false,
      view: 'material',
      radius: defaultRadius(product),
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, products]);
  useEffect(() => {
    const isTyping = (target: EventTarget | null) =>
      target instanceof HTMLElement && (!!target.closest('input, select, textarea') || target.isContentEditable);
    const isSpace = (event: KeyboardEvent) => event.code === 'Space' || event.key === ' ';
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      if (event.key === 'Escape' && !document.querySelector('dialog[open]')) {
        if (latest.current.radialMenu) {
          event.preventDefault();
          setRadialMenu(null);
          return;
        }
        if (latest.current.brushMenu) {
          event.preventDefault();
          setBrushMenu(null);
          return;
        }
        if (latest.current.directLightOpen) {
          event.preventDefault();
          setDirectLightOpen(false);
          return;
        }
        if (latest.current.stepsOpen) {
          event.preventDefault();
          setStepsOpen(false);
          return;
        }
        if (latest.current.zenMode) {
          event.preventDefault();
          setZenMode(false);
          return;
        }
        if (isTyping(event.target)) return;
        if (guideSection.current?.contains(document.activeElement)) guideButton.current?.focus();
        setHelp(false);
        setShowDiagnostics(false);
        return;
      }
      if (isTyping(event.target)) return;
      if (
        (event.metaKey || event.ctrlKey) &&
        event.key.toLowerCase() === 'k' &&
        !document.querySelector('dialog[open]')
      ) {
        event.preventDefault();
        setCommandsOpen(true);
        return;
      }
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'z' && studio.current?.canMutate()) {
        event.preventDefault();
        const operation = event.shiftKey ? studio.current.redo() : studio.current.undo();
        void operation.catch(error =>
          setNotice(`Historique indisponible : ${error instanceof Error ? error.message : String(error)}`),
        );
        return;
      }
      if (
        event.key === 'Tab' &&
        !event.shiftKey &&
        !event.metaKey &&
        !event.ctrlKey &&
        !event.altKey &&
        latest.current.adjustable &&
        !latest.current.mobile &&
        !document.querySelector('dialog[open]')
      ) {
        const target = event.target;
        const onCanvas =
          target instanceof HTMLCanvasElement && !!target.closest('.stage') && !latest.current.radialMenu;
        if (onCanvas) {
          event.preventDefault();
          if (!event.repeat) {
            setBrushMenu(null);
            setStepsOpen(false);
            const { x, y } = lastPointer.current;
            setRadialMenu({ x, y, openedAt: performance.now() });
          }
          return;
        }
      }
      // Space on a focused control keeps its native activation.
      if (isSpace(event)) {
        if (event.target instanceof HTMLElement && event.target.closest('button, a, summary, [role="slider"]')) return;
        event.preventDefault();
        if (!event.repeat) studio.current?.setTemporaryOrbit(true);
        return;
      }
      const action = shortcutAction(event);
      if (!action) return;
      const {
        options: current,
        products: kit,
        ready: canPaint,
        adjustable: canAdjust,
        viewAngle: angle,
      } = latest.current;
      if (action.type === 'help') setHelp(open => !open);
      else if (action.type === 'focus') {
        if (!document.querySelector('dialog[open]')) switchFullscreen();
      } else if (action.type === 'mirror') {
        if (!document.querySelector('dialog[open]')) {
          setBrushMenu(null);
          setRadialMenu(null);
          setStepsOpen(false);
          setZenMode(open => !open);
        }
      } else if (action.type === 'directLight') {
        if (canPaint && !latest.current.mobile && !document.querySelector('dialog[open]'))
          setDirectLightOpen(open => !open);
      } else if (!(ADJUSTMENTS.has(action.type) ? canAdjust : canPaint)) return;
      else if (action.type === 'tool')
        setOptions(previous => ({ ...previous, tool: action.tool, before: false, view: 'material' }));
      else if (action.type === 'product') {
        const product = kit[action.index];
        if (!product) return;
        setOptions(previous => ({
          ...previous,
          ...productBrushOptions(product),
          productId: product.id,
          tool: previous.tool === 'orbit' ? 'deposit' : previous.tool,
          before: false,
          view: 'material',
        }));
        setNotice(`${product.label} sélectionné.`);
      } else if (action.type === 'radius') {
        // Key repeat can outrun React renders: advance the shared copy immediately.
        const radius = stepRadius(current.radius, action.direction);
        latest.current.options = { ...current, radius };
        setOptions(previous => ({ ...previous, radius }));
        setNotice(`Diamètre : ${formatBrushDiameter(radius)}.`);
      } else if (action.type === 'compare')
        setOptions(previous => ({ ...previous, before: !previous.before, view: 'material' }));
      else if (action.type === 'symmetry') {
        const next = !current.brushSymmetry;
        rememberBrushSymmetry(next);
        latest.current.options = { ...current, brushSymmetry: next };
        setOptions(previous => ({ ...previous, brushSymmetry: next }));
        setNotice(next ? 'Symétrie miroir activée (gauche ↔ droite).' : 'Symétrie miroir désactivée.');
      } else if (action.type === 'eyes') {
        const currentEyes = faceMotionSettings(current.faceMotion).eyes ?? 'auto';
        const nextEyes = NEXT_FORCED_EYES[currentEyes];
        const faceMotion = faceMotionSettings({ ...faceMotionSettings(current.faceMotion), eyes: nextEyes });
        rememberFaceMotion(faceMotion);
        latest.current.options = { ...current, faceMotion };
        setOptions(previous => ({
          ...previous,
          faceMotion: faceMotionSettings({ ...faceMotionSettings(previous.faceMotion), eyes: nextEyes }),
        }));
        setNotice(`Yeux : ${FORCED_EYES_LABEL[nextEyes]}.`);
      } else if (action.type === 'outlines') {
        const next = (current.zoneOutlines ?? 'off') === 'off' ? 'product' : 'off';
        rememberZoneOutlines(next);
        latest.current.options = { ...current, zoneOutlines: next };
        setOptions(previous => ({ ...previous, zoneOutlines: next }));
        setNotice(
          next === 'off' ? 'Contours des zones masqués.' : 'Contours des zones du produit affichés en pointillés.',
        );
      } else if (action.type === 'swapSetup') {
        if (!document.querySelector('dialog[open]')) swapSetupRef.current();
      } else {
        const next = nextView(angle);
        latest.current.viewAngle = next;
        studio.current?.view(next);
        setViewAngle(next);
      }
      event.preventDefault();
    };
    const onKeyUp = (event: KeyboardEvent) => {
      if (isSpace(event)) studio.current?.setTemporaryOrbit(false);
      if (event.key === 'Tab' && latest.current.radialMenu) {
        if (performance.now() - latest.current.radialMenu.openedAt >= 180) {
          radialHoverAction.current?.();
          radialHoverAction.current = null;
          setRadialMenu(null);
        }
      }
    };
    const release = () => studio.current?.setTemporaryOrbit(false);
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', release);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', release);
    };
  }, [setNotice, switchFullscreen]);

  /** Yeux forcés : seule `eyes` change, les autres réglages du visage vivant restent ceux du moment. */
  const forceEyes = (eyes: ForcedEyes) => {
    const faceMotion = faceMotionSettings({ ...faceMotionSettings(latest.current.options.faceMotion), eyes });
    rememberFaceMotion(faceMotion);
    setOptions(previous => ({
      ...previous,
      faceMotion: faceMotionSettings({ ...faceMotionSettings(previous.faceMotion), eyes }),
    }));
  };
  const patchOptions = (patch: Partial<StudioOptions>) => {
    if (patch.lighting !== undefined && patch.lighting !== latest.current.options.lighting) {
      setDirectLightState(null);
      setLightTouchState(null);
    }
    const product = patch.productId
      ? (products.find(item => item.id === patch.productId) ??
        studio.current?.getProducts().find(item => item.id === patch.productId))
      : undefined;
    const applicator = product ? productBrushOptions(product) : {};
    setOptions(previous => ({ ...previous, ...(patch.productId !== previous.productId ? applicator : {}), ...patch }));
  };
  const chooseTool = (tool: Tool) => {
    audioRef.current?.playClick(tool === 'cotton' ? 'cotton' : 'tool');
    patchOptions({ tool, before: false, view: 'material' });
  };
  const audioClickPending = useRef(false);
  const toggleStudioAudio = () => {
    const next = !studioAudioOn;
    rememberStudioAudio(next);
    audioClickPending.current = next;
    setStudioAudioOn(next);
    setNotice(next ? 'Sons ASMR synthétiques activés.' : 'Sons ASMR coupés.');
  };
  useEffect(() => {
    if (!studioAudioOn) {
      audioRef.current?.setEnabled(false);
      studio.current?.setAudioSink(null);
      return;
    }
    let cancelled = false;
    void import('./studio-audio').then(({ createStudioAudio }) => {
      if (cancelled) return;
      const audio = (audioRef.current ??= createStudioAudio());
      audio.setEnabled(true);
      if (audioClickPending.current) {
        audioClickPending.current = false;
        audio.playClick('case');
      }
      studio.current?.setAudioSink(event => audio.handleEvent(event));
    });
    return () => {
      cancelled = true;
    };
  }, [studioAudioOn, snapshot.ready]);
  useEffect(() => () => audioRef.current?.dispose(), []);
  /** Calque touché : son produit passe au pinceau avec son applicateur ; Estomper et Effacer restent, Rotation repasse à Déposer. */
  const selectLayer = (layer: MakeupLayer) => {
    const product =
      products.find(item => item.id === layer.productId) ??
      studio.current?.getProducts().find(item => item.id === layer.productId);
    if (!product) return;
    setOptions(previous => ({
      ...previous,
      ...productBrushOptions(product),
      productId: product.id,
      tool: previous.tool === 'orbit' ? 'deposit' : previous.tool,
      before: false,
      view: 'material',
    }));
    setNotice(`${product.label} au pinceau, pour retoucher ${REGION_LABELS[layer.region].toLowerCase()}.`);
  };
  const choosePortraitAppearance = async (id: string) => {
    const instance = studio.current;
    if (!instance?.diagnostics().interactive) return;
    const { portraitAppearancePatch, rememberPortraitAppearance } = await import('./portrait-appearance');
    if (studio.current !== instance) return;
    const patch = portraitAppearancePatch(id, latest.current.options);
    if (!patch) return;
    rememberPortraitAppearance(patch);
    patchOptions(patch);
  };
  const choosePortrait = async (id: string) => {
    const instance = studio.current;
    if (!instance) return;
    try {
      const [{ FACE_PORTRAITS }, { applyPortrait, rememberPortraitSelection }] = await Promise.all([
        import('../../../packages/domain/src/face-portraits'),
        import('./portrait-selection'),
      ]);
      if (studio.current !== instance) return;
      const label = FACE_PORTRAITS.find(p => p.id === id)?.label ?? 'Forme d’origine';
      setNotice(`Préparation de ${label}…`);
      const selection = await applyPortrait(instance, id, () => latest.current.options);
      if (studio.current !== instance) return;
      rememberPortraitSelection(selection);
      patchOptions(selection.patch);
      setNotice(`${label} appliqué. Vous pouvez ajuster chaque trait et chaque détail.`);
    } catch (error) {
      if (studio.current === instance)
        setNotice(`Portrait non appliqué : ${error instanceof Error ? error.message : String(error)}`);
    }
  };
  const applyKit = async (ids: string[]) => {
    try {
      await studio.current?.setKit(applicationKit(ids));
      const kit = studio.current?.getProducts() ?? products;
      rememberKit(ids);
      setProducts(kit);
      patchOptions({
        productId: kit[0]!.id,
        tool: 'deposit',
        before: false,
        view: 'material',
        radius: defaultRadius(kit[0]!),
      });
      setLayerVersion(v => v + 1);
      setKitOpen(false);
      setNotice(
        `Nouvelle étude avec ${kit.length} produit${kit.length > 1 ? 's' : ''}. Touches 1 à ${kit.length} pour les choisir.`,
      );
    } catch (error) {
      setNotice(`Trousse inchangée : ${error instanceof Error ? error.message : String(error)}`);
    }
  };
  // Teinte choisie pendant la préparation du pinceau, ajoutée dès que possible.
  const pendingShade = useRef<{ id: string | CatalogEntry | CosmeticProduct; resolve: () => void } | null>(null);
  /** Cette teinte rejoint la trousse : l'équipement automatique de l'étape lui laisse la place. */
  const takingShade = useRef(false);
  // Garde anti-concurrence lors de clics rapides entre catégories (lot 41c).
  const stepRequest = useRef(0);
  // Teinte sur mesure issue du dégradé continu : réutilise le slot custom non peint de cette collection si possible.
  const applyCustomShade = async (
    collectionId: GradientCollectionId,
    customProduct: CosmeticProduct,
  ): Promise<void> => {
    const instance = studio.current;
    if (!instance) return;
    const prepared = skinApplicationProduct(customProduct);
    const kit = instance.getProducts();
    const existing = kit.find(item => item.id === prepared.id);
    if (existing) {
      patchOptions({
        productId: existing.id,
        tool: 'deposit',
        before: false,
        view: 'material',
        radius: defaultRadius(existing),
      });
      setNotice(`${existing.label} sélectionné.`);
      return;
    }
    const paintedIds = instance.getPaintedLayerIds();
    const paintedProducts = new Set(
      instance
        .getLayers()
        .filter(layer => paintedIds.has(layer.id))
        .map(layer => layer.productId),
    );
    const prefix = `custom-shade-${collectionId}-`;
    const reusable = kit.find(
      item =>
        sourceProductId(item).startsWith(prefix) &&
        !paintedProducts.has(item.id) &&
        shadeSwapRefusal(item, prepared) === null,
    );
    if (reusable && instance.canMutate()) {
      try {
        await instance.swapShade(reusable.id, prepared);
        if (studio.current !== instance) return;
        tried.current.add(prepared.id);
        setProducts(instance.getProducts());
        setLayerVersion(v => v + 1);
        patchOptions({
          productId: prepared.id,
          tool: 'deposit',
          before: false,
          view: 'material',
          radius: defaultRadius(prepared),
        });
        setNotice(`${prepared.label} prêt au pinceau.`);
        return;
      } catch {
        // Repli propre sur l'ajout si l'étude ouverte ne supporte pas shade-swap-v1.
      }
    }
    await addProduct(prepared);
  };
  // Identifiant du catalogue, entrée créative (Atelier FX) ou produit sur mesure (Palette Dos de la main).
  const addProduct = async (id: string | CatalogEntry | CosmeticProduct): Promise<void> => {
    const instance = studio.current;
    const product =
      typeof id === 'string'
        ? catalogEntry(id) && skinApplicationProduct(catalogEntry(id)!.product)
        : 'product' in id
          ? skinApplicationProduct(id.product)
          : id;
    if (!instance || !product) return;
    // startup-progress-v1 : visage affiché mais pinceau pas encore prêt (fin du démarrage, ouverture d'une étude) :
    // la teinte attend son tour au lieu d'être refusée. La dernière choisie l'emporte.
    // Une zone en préparation ne change pas `ready` : on l'attend ici, sinon la teinte retenue ne serait jamais reprise.
    for (let zone = instance.preparingZone; zone; zone = instance.preparingZone) await zone.catch(() => {});
    if (studio.current !== instance) return;
    const { ready: shown, error } = instance.diagnostics();
    if (shown && !error && !instance.canMutate()) {
      pendingShade.current?.resolve();
      return new Promise<void>(resolve => {
        pendingShade.current = { id, resolve };
        setNotice(`${product.label} retenu : il rejoindra la trousse dès que le pinceau sera prêt.`, true);
      });
    }
    try {
      await instance.addProduct(product);
      if (studio.current !== instance) return;
      tried.current.add(product.id);
      setProducts(instance.getProducts());
      if (typeof id !== 'string' && !('product' in id)) {
        const targetStep = makeupStepOf(product);
        if (step !== 'makeup' && step !== targetStep) {
          rememberWorkflowStep(targetStep);
          setStep(targetStep);
        }
      }
      patchOptions({
        productId: product.id,
        tool: 'deposit',
        before: false,
        view: 'material',
        radius: defaultRadius(product),
      });
      setLayerVersion(v => v + 1);
      setNotice(`${product.label} rejoint la trousse. Votre maquillage reste tel quel.`);
    } catch (error) {
      setNotice(`Produit non ajouté : ${error instanceof Error ? error.message : String(error)}`);
    }
  };
  // Un style ajoute ses produits sans changer d'étape ni d'outil ; l'étude s'arrête d'elle-même à sa capacité.
  const prepareStyle = async (label: string, ids: readonly string[], selectId?: string) => {
    const instance = studio.current;
    if (!instance) return;
    const owned = new Set(instance.getProducts().map(product => sourceProductId(product)));
    let added = 0,
      refusal = '';
    for (const id of ids) {
      if (owned.has(id)) continue;
      const entry = catalogEntry(id);
      if (!entry) continue;
      try {
        await instance.addProduct(skinApplicationProduct(entry.product));
        added++;
        owned.add(id);
      } catch (error) {
        refusal = error instanceof Error ? error.message : String(error);
        break;
      }
      if (studio.current !== instance) return;
    }
    const nextProducts = instance.getProducts();
    setProducts(nextProducts);
    setLayerVersion(v => v + 1);
    if (selectId) {
      const target = nextProducts.find(p => sourceProductId(p) === selectId || p.id === selectId);
      if (target)
        patchOptions({
          productId: target.id,
          tool: 'deposit',
          before: false,
          view: 'material',
          radius: defaultRadius(target),
        });
    }
    setNotice(
      refusal
        ? `${label} : ${added} produit${added > 1 ? 's' : ''} sur ${ids.length} ajouté${added > 1 ? 's' : ''}. ${refusal}`
        : `${label} : ${added ? `${added} produit${added > 1 ? 's' : ''} ajouté${added > 1 ? 's' : ''}` : 'produits déjà prêts'}.`,
    );
  };
  const [confirmReset, setConfirmReset] = useState(false);
  // reset-defaults-v1 : absent d'un onglet d'exemple, qui rouvre son exemple et non l'étude de l'utilisateur.
  const [confirmDefaults, setConfirmDefaults] = useState(false);
  const askDefaults = example ? undefined : () => setConfirmDefaults(true);
  const [layerClear, setLayerClear] = useState<LayerClearTarget | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const historyButton = useRef<HTMLButtonElement>(null);
  const closeHistory = () => {
    setHistoryOpen(false);
    historyButton.current?.focus({ preventScroll: true });
  };
  const reset = () => {
    setConfirmReset(false);
    const instance = studio.current;
    if (!instance) return;
    if (!instance.clear()) {
      setNotice(`Gestes conservés. ${instance.refusal()}`);
      return;
    }
    setDismissedBudgetLevel(null);
    patchOptions({ before: false });
    setNotice('Tous les gestes ont été effacés. Le fichier enregistré reste disponible.');
  };
  const eraseLayerPaint = async (target: LayerClearTarget) => {
    const instance = studio.current;
    if (!instance) return;
    try {
      const changed = await instance.clearLayerPaint(target.ids);
      if (!changed) {
        setNotice('Aucun geste à effacer sur cette sélection.', true);
        return;
      }
      setLayerVersion(v => v + 1);
      patchOptions({ before: false });
      setNotice(`Maquillage effacé · ${target.label}`, true);
    } catch (error) {
      setNotice(`Effacement impossible. ${error instanceof Error ? error.message : String(error)}`, true);
    }
  };
  /** Aperçus de calques en cours (layer-session-v1) : ce que le bandeau nomme et la teinte qu'il propose de garder. */
  const isolatedLabel = useRef(''),
    triedShade = useRef<{ productId: string; shade: MakeupLook['products'][number] } | null>(null);
  const swapShade = async (productId: string, shade: MakeupLook['products'][number]) => {
    const instance = studio.current;
    if (!instance) return;
    setNotice(`Changement de teinte : les gestes sont rejoués avec ${shade.label}…`, true);
    try {
      const placed = await instance.swapShade(productId, shade);
      patchOptions({ before: false });
      setNotice(`Teinte remplacée par ${placed.label}. Annuler revient à la précédente.`, true);
    } catch (error) {
      setNotice(`Teinte conservée. ${error instanceof Error ? error.message : String(error)}`, true);
    }
  };
  const openComparison = async () => {
    const instance = studio.current;
    if (!instance) return;
    const request = ++compareRequest.current;
    setComparison({ phase: 'loading' });
    await new Promise<void>(resolve => requestAnimationFrame(() => setTimeout(resolve, 0)));
    if (request !== compareRequest.current || instance !== studio.current) return;
    try {
      const images = await instance.captureLookImages('comparison');
      if (request === compareRequest.current) setComparison({ phase: 'ready', images });
    } catch (error) {
      if (request === compareRequest.current)
        setComparison({ phase: 'error', message: error instanceof Error ? error.message : String(error) });
    }
  };
  const changeMetaHumanFace = async (face: MetaHumanFaceId) => {
    setNotice(`Préparation de ${metaHumanFaceLabel(face)}. Votre maquillage est conservé.`);
    const error = await studio.current?.switchAvatar('metahuman', face);
    if (!error) {
      rememberMetaHumanFace(face);
      patchOptions({ metahumanFace: face });
    }
    setNotice(
      error
        ? `${error} Le visage précédent et votre étude sont conservés.`
        : `Même étude sur ${metaHumanFaceLabel(face)}. Correspondance expérimentale.`,
    );
  };
  const ready = snapshot.interactive;
  // Le brouillon automatique ne désactive ni l'outil, ni la taille, ni la symétrie.
  const { adjustable } = snapshot;
  // Le visage est à l'écran : étapes, produits de la trousse et teintes se choisissent déjà, sans geste ni ajout immédiat.
  const selectable = snapshot.ready && !snapshot.error;
  const [startupDone, setStartupDone] = useState(false);
  useEffect(() => {
    if (startupDone || !snapshot.ready) return;
    if (
      snapshot.interactive ||
      (!snapshot.completingStartup && !snapshot.preparingShaders && !snapshot.retainingFrame) ||
      snapshot.error
    )
      setStartupDone(true);
  }, [
    startupDone,
    snapshot.ready,
    snapshot.interactive,
    snapshot.completingStartup,
    snapshot.preparingShaders,
    snapshot.retainingFrame,
    snapshot.error,
  ]);
  // La teinte retenue rejoint la trousse dès que le studio accepte les mutations.
  useEffect(() => {
    const pending = pendingShade.current;
    if (!ready || !pending || !studio.current?.canMutate()) return;
    pendingShade.current = null;
    takingShade.current = true;
    void addProduct(pending.id).finally(() => {
      takingShade.current = false;
      pending.resolve();
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);
  const startup = snapshot.ready && !startupDone && !snapshot.error;
  const hairLabel =
    (options.hairStyle ?? 'bob') === 'none'
      ? null
      : (HAIR_STYLES.find(style => style.id === options.hairStyle)?.label.toLocaleLowerCase('fr-FR') ?? 'choisie');
  const browLabel =
    (options.brows ?? 'none') === 'none'
      ? null
      : (BROW_STYLES.find(style => style.id === options.brows)?.label.toLocaleLowerCase('fr-FR') ?? 'choisis');
  const arriving = arrivingParts(snapshot);
  // Synced after each commit, never during render (a render can be replayed or dropped); the radius and view
  // shortcuts also advance it themselves when key repeat outruns React.
  useLayoutEffect(() => {
    latest.current = {
      options,
      products,
      ready,
      adjustable,
      viewAngle,
      mobile,
      zenMode,
      brushMenu,
      radialMenu,
      directLightOpen,
      stepsOpen,
    };
  }, [
    options,
    products,
    ready,
    adjustable,
    viewAngle,
    mobile,
    zenMode,
    brushMenu,
    radialMenu,
    directLightOpen,
    stepsOpen,
  ]);
  const toggleZenMode = useCallback(() => {
    setBrushMenu(null);
    setRadialMenu(null);
    setStepsOpen(false);
    setZenMode(open => !open);
  }, []);
  const toggleDirectLight = useCallback(() => {
    if (mobile) return;
    setDirectLightOpen(open => !open);
  }, [mobile]);
  const updateDirectLight = useCallback((angles: DirectLightAngles) => {
    studio.current?.setDirectLight(angles);
    setDirectLightState({ preset: latest.current.options.lighting, angles });
  }, []);
  const resetDirectLight = useCallback(() => {
    studio.current?.setDirectLight(null);
    studio.current?.setLightTouch(null);
    setDirectLightState(null);
    setLightTouchState(null);
  }, []);
  const updateLightTouch = useCallback((next: LightTouch) => {
    studio.current?.setLightTouch(next);
    setLightTouchState({ preset: latest.current.options.lighting, touch: next });
  }, []);
  const updateGlassMode = useCallback((mode: LiquidGlassMode) => {
    rememberLiquidGlass(mode);
    setGlassMode(mode);
    setGlassChosen(true);
  }, []);
  const toggleSymmetry = useCallback(
    (enabled: boolean) => {
      rememberBrushSymmetry(enabled);
      setOptions(previous => ({ ...previous, brushSymmetry: enabled }));
      setNotice(enabled ? 'Symétrie miroir activée (gauche ↔ droite).' : 'Symétrie miroir désactivée.');
    },
    [setNotice],
  );
  const rechargeBrush = useCallback(() => {
    if (studio.current?.refillBrush()) setNotice('Pinceau rechargé. Le maquillage déjà posé est conservé.');
  }, [setNotice]);
  const undoStroke = useCallback(() => {
    if (!studio.current?.canMutate()) return;
    void studio.current
      .undo()
      .catch(error => setNotice(`Historique indisponible : ${error instanceof Error ? error.message : String(error)}`));
  }, [setNotice]);
  const redoStroke = useCallback(() => {
    if (!studio.current?.canMutate()) return;
    void studio.current
      .redo()
      .catch(error => setNotice(`Historique indisponible : ${error instanceof Error ? error.message : String(error)}`));
  }, [setNotice]);
  const cycleNextProduct = useCallback(() => {
    const kit = latest.current.products;
    if (kit.length < 2) return;
    const index = kit.findIndex(item => item.id === latest.current.options.productId);
    const next = kit[(index + 1) % kit.length]!;
    setOptions(previous => ({
      ...previous,
      ...productBrushOptions(next),
      productId: next.id,
      tool: previous.tool === 'orbit' ? 'deposit' : previous.tool,
      before: false,
      view: 'material',
    }));
    setNotice(`${next.label} sélectionné.`);
  }, [setNotice]);
  const showView = (angle: ViewAngle) => {
    studio.current?.view(angle);
    setViewAngle(angle);
  };
  /** Avant / Après / Rideau : sélecteur de la barre des vues et menu Plus du plein écran mobile (lot 40e). */
  const startVariant = (point: { count: number; label: string } | null) => {
    if (variant) {
      setNotice('Un essai de variante est déjà en cours : comparez, gardez ou revenez à l’original d’abord.', true);
      return;
    }
    if (!ready) {
      setNotice('L’atelier se prépare : essayez une variante dans un instant.', true);
      return;
    }
    const id = ++variantSerial.current;
    if (point) setHistoryOpen(false);
    setVariant(point ? { id, from: 'point', ...point } : { id, from: 'current' });
  };
  const chooseCompare = (value: string) => {
    if (value === 'variant') startVariant(null);
    else if (value === 'curtain') void openComparison();
    else patchOptions({ before: value === 'before', view: 'material' });
  };
  const toggleOutlines = () => {
    const next = (options.zoneOutlines ?? 'off') === 'off' ? 'product' : 'off';
    rememberZoneOutlines(next);
    patchOptions({ zoneOutlines: next });
  };
  // Le guide tient les yeux ouverts ou fermés pour son contrôle, sans toucher à la préférence.
  const poseEyes = (eyes: ForcedEyes) =>
    setOptions(previous => ({
      ...previous,
      faceMotion: faceMotionSettings({ ...faceMotionSettings(previous.faceMotion), eyes }),
    }));
  const showPlacement = (advice: import('./beauty-profile').BeautyAdvice | null) => {
    if (!advice) return setPlacement(null);
    // Un seul tracé guidé à la fois. Le pinceau reste en main : on peint dans les pointillés.
    closeGuide();
    if (step !== advice.step) chooseStep(advice.step);
    setMobilePanel(null);
    patchOptions({ before: false, view: 'material' });
    showView(advice.view);
    setPlacement(advice);
  };
  const beautyProfile = (step === 'sculpt' || step === 'eyes' || step === 'lips' || step === 'styles') && !example && (
    <Suspense fallback={null}>
      <BeautyProfile
        step={step}
        ready={ready}
        shown={placement?.id ?? null}
        onShow={showPlacement}
        faceProfile={snapshot.faceProfile}
        onFace={profile => {
          // Refusé pendant qu'un produit se prépare : le dire, au lieu d'un bouton sans effet.
          if (studio.current?.setFaceProfile(profile) === false)
            setNotice('L’atelier termine une préparation : réessayez dans un instant.', true);
        }}
      />
    </Suspense>
  );
  const openGuide = (id: GuideId) => {
    const { step: target, view } = GUIDES[id];
    if (guide?.id === id) return;
    closeGuide();
    setPlacement(null);
    if (step !== target) chooseStep(target);
    // Le changement d'étape rouvre le tiroir : un seul panneau à la fois, le guide.
    setCanvasMenu(null);
    setMobilePanel(null);
    setGuide({
      id,
      eyes: guideStep === 'eyes' ? guide!.eyes : (faceMotionSettings(options.faceMotion).eyes ?? 'auto'),
      tool: guide?.tool ?? (step === target ? options.tool : 'deposit'),
    });
    if (target === 'eyes') poseEyes('open');
    patchOptions({ tool: 'orbit', before: false, view: 'material' });
    showView(view);
  };
  const closeGuide = () => {
    if (!guide) return;
    setGuide(null);
    if (guideStep === 'eyes') poseEyes(guide.eyes);
    if (latest.current.options.tool === 'orbit') patchOptions({ tool: guide.tool });
  };
  const toggleAtelierFx = () => {
    if (atelierFx) {
      setAtelierFx(false);
      patchOptions({ faceGem: null });
    } else {
      setMixPaletteOpen(false);
      setAtelierFx(true);
    }
  };
  // Un tutoriel prépare seulement l'affichage : cadrage ou outil Rotation, jamais de dépôt.
  const tutorialAction = (action: TutorialAction) => {
    if (action.kind === 'view') showView(action.view);
    else patchOptions({ tool: action.tool });
  };
  const painting = paintsAt(step),
    offered = stepProducts(products, step);
  // Interface plein écran Liquid Glass unifiée : le tiroir de droite existe à chaque étape, par-dessus la scène.
  const drawerMode = immersive;
  const canvasTools = drawerMode;
  const overlay = canvasTools && canvasMenu ? (canvasMenu === 'inspector' ? 'inspector' : 'kit') : null;
  const menuOpen = overlay === 'kit';
  const inspectorOpen = overlay === 'inspector';
  useEffect(() => {
    if (!canvasTools) setCanvasMenu(null);
  }, [canvasTools]);
  useLayoutEffect(() => {
    if (!overlay) return;
    const panel = overlay === 'kit' ? menuPanel.current : document.getElementById('studio-inspector');
    const trigger = (overlay === 'kit' ? menuButton : inspectorButton).current;
    panel?.focus({ preventScroll: true });
    const dismissOutside = (event: PointerEvent) => {
      if (
        !(event.target instanceof Element) ||
        panel?.contains(event.target) ||
        trigger?.contains(event.target) ||
        event.target.closest('dialog[open], :popover-open, .canvas-menu-dismiss')
      )
        return;
      // Plein écran : le tiroir se replie au premier appui sur le visage, sauf épinglé ; les autres îlots le gardent.
      if (immersive && overlay === 'inspector' && (drawerPinned || !event.target.closest('.stage'))) return;
      setCanvasMenu(null);
    };
    const escape = (event: KeyboardEvent) => {
      if (
        event.key !== 'Escape' ||
        event.defaultPrevented ||
        latest.current.zenMode ||
        document.querySelector('dialog[open], :popover-open')
      )
        return;
      // Échap ferme d'abord le menu le plus récent (roue, menu du pinceau, étapes, lumière) ; le tiroir ensuite.
      const { radialMenu, brushMenu, stepsOpen, directLightOpen } = latest.current;
      if (radialMenu || brushMenu || stepsOpen || directLightOpen) return;
      event.preventDefault();
      dismissCanvasMenu();
    };
    document.addEventListener('pointerdown', dismissOutside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', dismissOutside);
      document.removeEventListener('keydown', escape);
    };
  }, [overlay, immersive, drawerPinned]);
  // single-panel-v1 : un seul panneau ouvert à la fois. Le dernier ouvert (tiroir ou trousse, Atelier FX, Palette,
  // Shooting, Défi) ferme les autres ; fermer un panneau ne rouvre rien.
  const panelsOpen = {
    menu: !!canvasMenu,
    fx: atelierFx,
    salon: hairSalon,
    guide: !!guide,
    mix: mixPaletteOpen,
    shooting: !!shootingTab,
    challenge: !!challenge,
  };
  const panelsBefore = useRef(panelsOpen);
  useLayoutEffect(() => {
    const before = panelsBefore.current;
    panelsBefore.current = panelsOpen;
    const opened = (Object.keys(panelsOpen) as (keyof typeof panelsOpen)[]).find(
      key => panelsOpen[key] && !before[key],
    );
    if (!opened) return;
    if (opened !== 'menu' && canvasMenu) setCanvasMenu(null);
    if (opened !== 'fx' && atelierFx) {
      setAtelierFx(false);
      if (options.faceGem) patchOptions({ faceGem: null });
    }
    if (opened !== 'salon' && hairSalon) setHairSalon(false);
    if (opened !== 'guide') closeGuide();
    if (opened !== 'mix' && mixPaletteOpen) setMixPaletteOpen(false);
    if (opened !== 'shooting' && shootingTab) setShootingTab(null);
    if (opened !== 'challenge' && challenge) setChallenge(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [!!canvasMenu, atelierFx, hairSalon, !!guide, mixPaletteOpen, !!shootingTab, !!challenge]);
  // Garde anti-concurrence : ajoute et équipe le produit par défaut d'une étape de maquillage vide (lot 41c).
  const equipStepDefault = async (
    targetStep: WorkflowStepId,
    request: number,
    memoryTool?: Tool,
    memoryProduct?: string,
  ) => {
    const instance = studio.current;
    // La zone de l'étape quittée se prépare encore (verrou invisible) : attendre, personne ne relancerait cet ajout.
    while (instance && request === stepRequest.current && studio.current === instance) {
      const zone = instance.preparingZone;
      if (!zone) break;
      await zone.catch(() => {});
    }
    if (!instance || request !== stepRequest.current || studio.current !== instance || !instance.canMutate()) return;
    const base = defaultProductForStep(targetStep, faceCarnation(latest.current.options.metahumanFace), memoryProduct);
    if (!base) return;
    const prepared = skinApplicationProduct(base);
    const targetTool = defaultToolForStep(targetStep, memoryTool, paintTool.current);
    try {
      if (!instance.getProducts().some(item => item.id === prepared.id)) await instance.addProduct(prepared);
      if (request !== stepRequest.current || studio.current !== instance) return;
      tried.current.add(prepared.id);
      setProducts(instance.getProducts());
      setLayerVersion(v => v + 1);
      patchOptions({
        productId: prepared.id,
        tool: targetTool,
        before: false,
        view: 'material',
        radius: defaultRadius(prepared),
      });
      setNotice(`${prepared.label} prêt au pinceau.`);
    } catch {
      // L'étude peut être figée ou à capacité maximale : l'utilisateur peut toujours choisir une teinte manuellement.
    }
  };
  // Dès que le studio devient interactif sur une étape de maquillage vide, équipe son produit par défaut.
  const stepEmpty = offered.length === 0;
  useEffect(() => {
    if (!ready || example || !paintsAt(step) || step === 'makeup' || !snapshot.canAddProducts) return;
    if (stepProducts(products, step).length > 0) return;
    // Une teinte choisie pendant l'attente est en train de rejoindre la trousse : le choix par défaut l'écraserait.
    if (takingShade.current) return;
    const memory = (stepMemory.current ??= readStepMemory())[step];
    const request = ++stepRequest.current;
    void equipStepDefault(step, request, memory?.tool, memory?.product);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, step, example, snapshot.canAddProducts, stepEmpty]);
  // Hors maquillage : outil Rotation (navigation libre). En maquillage : outil de peinture actif + produit par défaut automatique.
  /** L'accueil se retire dès qu'on se sert de l'atelier (étape, geste, historique) : il ne recouvre plus rien. */
  const dismissWelcome = () => {
    if (!welcome) return;
    rememberWelcome('closed');
    setWelcome(false);
  };
  const chooseStep = (next: WorkflowStepId) => {
    dismissWelcome();
    if (next === step) {
      if (!mobile && !inspectorOpen) setCanvasMenu('inspector');
      return;
    }
    if (next !== guideStep) closeGuide();
    setPlacement(null);
    const request = ++stepRequest.current;
    setCanvasMenu(!mobile ? 'inspector' : null);
    if (options.tool !== 'orbit') paintTool.current = options.tool;
    rememberWorkflowStep(next);
    setStep(next);
    if (!paintsAt(next)) {
      patchOptions({ tool: 'orbit' });
      return;
    }
    // Mémoire par étape (lot 40) : revenir sur une étape rend le produit et l'outil quittés.
    const memory = (stepMemory.current ??= readStepMemory())[next];
    const candidates = stepProducts(products, next),
      product =
        (memory?.product && candidates.find(item => sourceProductId(item) === memory.product)) ||
        candidates.find(item => item.id === options.productId) ||
        candidates[0];
    if (!product) {
      // Suspend le dépôt le temps d'équiper le produit par défaut de cette catégorie.
      patchOptions({ tool: 'orbit' });
      if (snapshot.canAddProducts && studio.current?.canMutate())
        void equipStepDefault(next, request, memory?.tool, memory?.product);
      return;
    }
    patchOptions({
      tool: defaultToolForStep(next, memory?.tool, paintTool.current),
      before: false,
      view: 'material',
      ...(product.id !== options.productId && { productId: product.id, radius: defaultRadius(product) }),
    });
    setNotice(`${product.label} prêt au pinceau.`);
  };
  // Retient le dernier outil et le dernier produit de chaque étape de maquillage (préférence locale).
  useEffect(() => {
    if (!paintsAt(step) || step === 'makeup') return;
    const product = products.find(item => item.id === options.productId);
    if (!product || makeupStepOf(product) !== step) return;
    stepMemory.current = rememberStepChoice(
      stepMemory.current ?? readStepMemory(),
      step,
      options.tool,
      sourceProductId(product),
    );
  }, [step, options.tool, options.productId, products]);
  /** Un choix de l'accueil est mémorisé : l'accueil ne revient plus seul. Il ne touche ni au look ni à l'étude. */
  const chooseWelcome = (choice: WelcomeChoice, library: boolean) => {
    if (choice === 'style' || choice === 'free') {
      chooseStep(choice === 'style' ? 'styles' : 'complexion');
      if (mobile) {
        setMobileLayers(false);
        setMobilePanel('inspector');
      }
    }
    // Après chooseStep, qui retient « closed » : le choix fait l'emporte.
    rememberWelcome(choice);
    setWelcome(false);
    if (choice === 'resume') {
      if (library) setLibraryOpen(true);
      else setNotice('Votre étude enregistrée est déjà ouverte : reprenez où vous en étiez.', true);
    }
  };
  // Le meuble se referme au clic, jamais à la fin d'une tâche : la scène ne doit pas changer de taille pendant un geste.
  const chooseMobileTab = (tab: MobileTab, trigger: HTMLButtonElement) => {
    if (tab === mobileTab && mobilePanel) {
      closeMobilePanel();
      return;
    }
    setMobileLayers(tab === 'layers');
    openMobilePanel('inspector', trigger);
    if (tab === 'character' && mobileTabFor(step) !== tab) chooseStep('face');
    if (tab === 'makeup' && mobileTabFor(step) !== tab) chooseStep('complexion');
    if (tab === 'render' && mobileTabFor(step) !== tab) chooseStep('render');
  };
  const hasStepProduct = offered.length > 0;
  const activeSetup =
    painting && hasStepProduct && selectedProduct ? createSetupSnapshot(step, selectedProduct, options) : null;
  const currentSetupPair = activeSetup ? recordSetup(setupPair, activeSetup) : setupPair;
  if (currentSetupPair !== setupPair) setSetupPair(currentSetupPair);
  const previousSetup = currentSetupPair.previous;
  /** Change d'étape sans choisir de produit : l'appelant le fait aussitôt, et un ajout par défaut en attente s'arrête. */
  const moveToStep = (target: WorkflowStepId) => {
    stepRequest.current++;
    if (target === step) return;
    if (target !== guideStep) closeGuide();
    setPlacement(null);
    rememberWorkflowStep(target);
    setStep(target);
  };
  /** Teinte du catalogue trouvée par la recherche : elle rejoint la trousse, sur son étape. */
  const takeCatalogShade = (entry: CatalogEntry) => {
    dismissWelcome();
    takingShade.current = true;
    moveToStep(makeupStepOf(entry.product));
    void addProduct(entry.product.id).finally(() => {
      takingShade.current = false;
    });
  };
  const swapLastSetup = () => {
    const swapped = swapSetup(currentSetupPair);
    if (!swapped) return;
    const { pair, target } = swapped;
    const targetProduct = products.find(item => item.id === target.productId);
    if (!targetProduct) {
      setNotice('Le réglage précédent n’est plus dans la trousse.', true);
      return;
    }
    setSetupPair(pair);
    const targetStep = paintsAt(target.step) ? target.step : makeupStepOf(targetProduct);
    moveToStep(targetStep);
    patchOptions({
      productId: targetProduct.id,
      brush: target.brush,
      radius: target.radius,
      pressure: target.pressure,
      flow: target.flow,
      brushLoad: target.brushLoad,
      brushAngle: target.brushAngle,
      tool: target.tool === 'orbit' ? 'deposit' : target.tool,
      before: false,
      view: 'material',
    });
    setNotice(`Réglage repris : ${brushSetupSummary(target)}.`);
  };
  useLayoutEffect(() => {
    swapSetupRef.current = swapLastSetup;
  });
  /** Capsule (lot 40) : la pastille ouvre le nuancier, en tiroir sur bureau et en feuille sur mobile. */
  const toggleInspectorSheet = () => {
    if (!mobile) {
      setCanvasMenu(inspectorOpen ? null : 'inspector');
      return;
    }
    if (mobilePanel === 'inspector' && !mobileLayers) {
      closeMobilePanel();
      return;
    }
    setMobileLayers(false);
    const trigger = document.querySelector<HTMLButtonElement>('.tool-capsule .capsule-product');
    if (trigger) openMobilePanel('inspector', trigger);
    else setMobilePanel('inspector');
  };
  /** Appui long au doigt (lot 40b) : l'appui abandonné ne laisse aucun dépôt, puis pipette au même point. */
  const touchPipette = (x: number, y: number) => {
    const instance = studio.current;
    if (!instance) return;
    if (instance.cancelPress())
      void instance
        .undo()
        .catch(() => undefined)
        .then(() => instance.pickAt(x, y));
    else instance.pickAt(x, y);
  };
  // Retour de focus après fermeture de Photo ou Caméra : bouton « Plus » sur mobile, « Essayer » sur bureau.
  const focusTryOnTrigger = () => {
    const target = mobile ? mobileMoreButton.current : tryOnButton.current;
    requestAnimationFrame(() => target?.focus({ preventScroll: true }));
  };
  // Curseur parlant (lot 40) : l'anneau prend la teinte du produit au pinceau.
  const cursorTint = painting && hasStepProduct ? (productSwatch(selectedProduct) ?? null) : null;
  const visibleMobilePanel = mobilePanel === 'tools' && !hasStepProduct ? 'inspector' : mobilePanel;
  const kitPage = mobile && visibleMobilePanel === 'tools' ? mobileKitPage : menuOpen ? canvasMenu : null;
  const selectKitPage = mobile ? setMobileKitPage : setCanvasMenu;
  const previewShade = useCallback((product: CosmeticProduct | null) => studio.current?.previewShade(product), []);
  const collectionProps = {
    onPreview: previewShade,
    depositing: options.tool === 'deposit' && !options.before && options.view === 'material',
    compact: mobile,
    needsProduct: painting && offered.length === 0,
    carnation: faceCarnation(options.metahumanFace),
    products,
    activeId: options.productId,
    ready: selectable,
    // Le présentoir 3D ouvre son appareil quand la coiffure et les sourcils sont arrivés.
    interactive: ready && !snapshot.completingStartup,
    canChangeKit: snapshot.canChangeKit,
    canAddProducts: snapshot.canAddProducts,
    eyelashes: options.eyelashes,
    onProduct: (id: string) => {
      patchOptions({ productId: id, tool: 'deposit', before: false, view: 'material' });
    },
    onAdd: (id: string) => addProduct(id),
    onCustomShade: (collectionId: GradientCollectionId, product: CosmeticProduct) =>
      applyCustomShade(collectionId, product),
    onCompose: (id?: string) => {
      if (!painting || (mobile && !hasStepProduct)) chooseStep('makeup');
      if (mobile) {
        setMobileKitPage('products');
        setMobilePanel('tools');
      } else setCanvasMenu('products');
      setCollectionProduct(id);
      setKitOpen(true);
    },
    onLashes: (style: EyelashStyleId) => {
      const current = eyelashSettings(options.eyelashes),
        eyelashes = { ...current, upper: { ...current.upper, style } };
      rememberEyelashes(eyelashes);
      patchOptions({ eyelashes });
      setNotice('Faux cils appliqués en haut.');
    },
  };
  const toolNotice =
    priorityNotice || step === 'styles'
      ? notice
      : !painting
        ? `${workflowStep(step).hint} Glissez sur le visage pour le tourner.`
        : !offered.length
          ? 'Choisissez une teinte pour commencer cette étape.'
          : brushEmpty && options.tool === 'deposit'
            ? 'Pinceau vide. Utilisez Recharger pour continuer.'
            : notice;
  const instance = studio.current;
  const exportDiagnosticReport = async () => {
    const { buildDiagnosticReport } = await import('./diagnostic-report');
    let rawDiagnostics = null;
    let lookSchemaVersion: string | null = null;
    if (instance) {
      try {
        rawDiagnostics = instance.diagnostics();
      } catch {
        rawDiagnostics = null;
      }
      try {
        lookSchemaVersion = instance.exportLook().schemaVersion;
      } catch {
        lookSchemaVersion = null;
      }
    }
    const report = buildDiagnosticReport({
      snapshot,
      rawDiagnostics,
      step,
      mobile,
      graphics: options.graphics ?? 'high',
      pigmentModel: options.pigmentModel ?? 'pigment-km-v1',
      lookSchemaVersion,
      draft: draft.status,
    });
    download('makeup-lab-diagnostic.json', JSON.stringify(report, null, 2));
    setNotice('Diagnostic local expurgé exporté (sans portrait ni contenu du look).', true);
  };
  const startDeviceTrial = () => {
    setShowDiagnostics(false);
    // Le visage doit rester visible et accessible au doigt.
    if (mobile) setMobilePanel(null);
    setDeviceTrial(true);
  };
  const layers = instance?.getLayers() ?? [];
  const strokeBudget = strokeBudgetStatus(snapshot.strokes);
  /** Après une ouverture depuis Mes looks ou un retour à l'original : trousse, pinceau et brouillon suivent l'étude. */
  const openedLook = (look: MakeupLook, message: string) => {
    setStudyTitle(look.title);
    setProducts(look.products);
    setLayerVersion(v => v + 1);
    patchOptions({
      ...productBrushOptions(look.products[0]!),
      productId: look.products[0]!.id,
      before: false,
    });
    if (!example) setRecoveryBaseline(studio.current?.recoveryKey(false) ?? null);
    setDismissedBudgetLevel(null);
    setNotice(message, true);
  };
  const exportCurrentProject = () => {
    const active = studio.current;
    if (!active) return;
    setNotice('Préparation du projet .makeup…');
    void downloadProjectFile(active).then(
      () => setNotice('Projet .makeup exporté : visage, gestes, temps et champs conservés.', true),
      error => setNotice(`Export impossible : ${error instanceof Error ? error.message : String(error)}`, true),
    );
  };
  const saveWorkingCopy = async () => {
    const active = studio.current;
    if (!active) return;
    setNotice('Enregistrement d’une copie de travail dans Mes looks…');
    try {
      const [{ project, thumbnail }, { encodeStudyInWorker }, { encodeLookPNG }, { saveLibraryLook }] =
        await Promise.all([
          active.captureLibraryProject(),
          import('./study-encoding'),
          import('./look-images'),
          import('./look-library-storage'),
        ]);
      const copyName = workingCopyTitle(
        project.look.title || studyTitle || example?.label || 'Étude',
        project.look.strokes.length,
      );
      project.look.title = copyName;
      const [bytes, preview] = await Promise.all([
        encodeStudyInWorker(project),
        thumbnail ? encodeLookPNG(thumbnail).catch(() => undefined) : undefined,
      ]);
      await saveLibraryLook(copyName, bytes, preview);
      setNotice(`Copie « ${copyName} » enregistrée dans Mes looks.`, true);
    } catch (error) {
      setNotice(`Copie impossible : ${error instanceof Error ? error.message : String(error)}`, true);
    }
  };
  // Compteur affiché : les appuis, comme Annuler (la recharge du pinceau illimité découpe un glisser en plusieurs gestes).
  const presses = snapshot.presses ?? snapshot.strokes;
  const viewTarget = mobile ? null : viewSlot;
  const inViewSlot = (node: ReactNode) => (viewTarget ? createPortal(node, viewTarget) : node);
  const paintedLayers = useMemo(() => instance?.getPaintedLayerIds(), [instance, snapshot.strokes, layerVersion]);
  const toggleLayer = (id: string) => {
    if (studio.current?.toggleLayer(id)) setLayerVersion(v => v + 1);
  };
  const layerControls: LayerControls = {
    painted: paintedLayers,
    onClear: setLayerClear,
    onSwapShade: (id, shade) => {
      void swapShade(id, shade);
    },
    onOpacity: (id, value) => {
      if (studio.current?.setLayerOpacity(id, value)) setLayerVersion(v => v + 1);
    },
    onOpacityEnd: () => studio.current?.commitLayerEdit(),
    session: snapshot.layerSession,
    onIsolate: (ids, label) => {
      isolatedLabel.current = label;
      if (studio.current?.isolateLayers(ids)) patchOptions({ before: false, view: 'material' });
    },
    onLock: (target, locked) => studio.current?.setLayerLock(target, locked),
    onLink: linked => studio.current?.setLayersLinked(linked),
    onPreviewShade: (productId, shade) => {
      triedShade.current = shade && { productId, shade };
      if (studio.current?.previewLayerShade(productId, shade)) patchOptions({ before: false, view: 'material' });
    },
  };
  // Ces actions ont les mêmes libellés et les mêmes effets dans Plus et la palette de commandes.
  const touchActions = {
    pipette: { label: 'Pipette', run: () => pipette.current?.showModal() },
    reframe: { label: 'Recadrer la vue', run: () => showView(viewAngle) },
    variant: { label: 'Essayer une variante', run: () => startVariant(null) },
  };
  // La liste garde les produits de la trousse, le produit du pinceau et les teintes essayées qui ont servi.
  const used = new Set(layers.map(layer => layer.productId));
  const listed = offered.filter(
    product => !tried.current.has(product.id) || used.has(product.id) || product.id === options.productId,
  );

  return (
    <div
      ref={shell}
      className={`app-shell${zenMode ? ' is-zen' : ''}${solidUi ? ' solid-ui' : ''}${mobile ? ' is-mobile is-mobile-immersive' : ' is-immersive'}`}
      data-layout="immersive"
      data-render-detail={renderDetail}
      data-guide={help}
      data-mobile-panel={visibleMobilePanel ?? 'none'}
    >
      {mobile && (
        <dialog
          ref={pipette}
          className="mobile-pipette"
          aria-label="Pipette"
          onClose={() => mobileMoreButton.current?.focus({ preventScroll: true })}
          onClick={e => {
            if (e.target !== e.currentTarget) return;
            if (!studio.current?.pickAt(e.clientX, e.clientY)) setNotice('Pipette indisponible pendant le chargement.');
            e.currentTarget.close();
          }}
        >
          <button type="button" className="secondary-button" onClick={() => pipette.current?.close()}>
            Touchez une teinte · Annuler
          </button>
        </dialog>
      )}
      {commandsOpen && (
        <Suspense fallback={null}>
          <CommandPalette
            onClose={() => setCommandsOpen(false)}
            commands={[
              ...(mobile && ready ? Object.values(touchActions) : []),
              ...WORKFLOW_STEPS.filter(s => !('hidden' in s && s.hidden)).map(s => ({
                label: 'Étape · ' + s.label,
                run: () => chooseStep(s.id),
              })),
              ...(ready && previousSetup
                ? [
                    {
                      label: `Basculer · ${brushSetupSummary(previousSetup)} (X)`,
                      keywords: 'precedent bascule retour echanger swap',
                      run: swapLastSetup,
                    },
                  ]
                : []),
              ...(ready
                ? products.map(p => ({
                    label: 'Teinte · ' + p.label,
                    ...productSearchMeta(p),
                    run: () => {
                      chooseStep(makeupStepOf(p));
                      patchOptions({ productId: p.id, tool: 'deposit', before: false, view: 'material' });
                    },
                  }))
                : []),
              ...(ready && snapshot.canAddProducts
                ? CATALOG.entries
                    .filter(entry => !products.some(p => sourceProductId(p) === entry.product.id))
                    .map(entry => ({
                      label: 'Ajouter · ' + entry.product.label,
                      ...productSearchMeta(entry.product),
                      searchOnly: true,
                      run: () => takeCatalogShade(entry),
                    }))
                : []),
              ...(ready && painting && hasStepProduct
                ? savedMyBrushes().map(saved => ({
                    label: 'Mes pinceaux · ' + saved.name,
                    meta: myBrushMeta(saved),
                    keywords: `pinceau ${brushPreset(saved.brush)?.label ?? saved.brush} reglage favori`,
                    run: () => {
                      const target = brushPreset(saved.brush);
                      if (!target) return;
                      if (!brushCompatible(target, selectedProduct)) {
                        setNotice(
                          `« ${saved.name} » (${target.label}) ne s’utilise pas sur ${selectedProduct.label}.`,
                          true,
                        );
                        return;
                      }
                      patchOptions({
                        ...saved.settings,
                        brush: saved.brush,
                        brushAngle: saved.angle,
                        tool: options.tool === 'orbit' ? 'deposit' : options.tool,
                        before: false,
                        view: 'material',
                      });
                      setNotice(`Pinceau « ${saved.name} » appliqué.`);
                    },
                  }))
                : []),
              ...(ready
                ? LIGHTING_PRESETS.map(p => ({
                    label: 'Ambiance · ' + p.label,
                    run: () => {
                      const settings = { ...lightingSettings(options), preset: p.id, kelvin: p.kelvin, exposureEV: 0 };
                      rememberLighting(settings);
                      patchOptions({ lighting: p.id, kelvin: p.kelvin, exposureEV: 0 });
                    },
                  }))
                : []),
              ...(ready
                ? Object.entries({
                    front: 'Face',
                    left: '¾ gauche',
                    right: '¾ droit',
                    lips: 'Lèvres',
                    eyes: 'Yeux',
                    neck: 'Cou',
                    ...DETAIL_VIEWS,
                    ...MOUTH_VIEWS,
                  }).map(([id, label]) => ({ label: 'Vue · ' + label, run: () => showView(id as ViewAngle) }))
                : []),
              ...(ready && askDefaults
                ? [
                    {
                      label: 'Réinitialiser par défaut…',
                      keywords: 'remettre origine zero reset reglages effacer',
                      run: askDefaults,
                    },
                  ]
                : []),
              { label: 'Ouvrir le Guide', run: () => setHelp(true) },
              { label: 'Plein écran (F)', run: switchFullscreen },
              { label: 'Mode Zen · Aperçu pur (H)', run: toggleZenMode },
              {
                label: solidUi ? 'Interface · Verre liquide' : 'Interface · Opaque',
                run: () => updateGlassMode(solidUi ? 'glass' : 'solid'),
              },
              ...(!mobile && ready ? [{ label: 'Lumière directe (L)', run: toggleDirectLight }] : []),
              ...(ready
                ? [
                    { label: 'Essayer sur une photo', run: () => setPhotoOpen(true) },
                    { label: 'Essayer à la caméra', run: () => setCameraOpen(true) },
                    { label: 'Comparer avec le rideau', run: () => void openComparison() },
                    { label: 'Lancer un défi', run: () => setChallenge({}) },
                    { label: 'Mode Shooting', run: () => setShootingTab('shooting') },
                    { label: 'Inspire-moi', run: () => setShootingTab('inspire') },
                    { label: 'Guide de liner', run: () => openGuide('liner') },
                    { label: 'Guide du creux', run: () => openGuide('crease') },
                    { label: 'Guide du blush', run: () => openGuide('blush') },
                    { label: 'Guide des lèvres', run: () => openGuide('lips') },
                    { label: 'Mon profil beauté', run: () => chooseStep('styles') },
                    { label: 'Ouvrir l’Atelier FX', run: () => setAtelierFx(true) },
                    {
                      label: 'Ouvrir la Palette Dos de la main',
                      run: () => {
                        setAtelierFx(false);
                        setMixPaletteOpen(true);
                      },
                    },
                    { label: 'Outil · Coton micellaire', run: () => chooseTool('cotton') },
                    {
                      label: studioAudioOn ? 'Couper les sons ASMR' : 'Activer les sons ASMR',
                      run: toggleStudioAudio,
                    },
                  ]
                : []),
            ]}
          />
        </Suspense>
      )}
      <header className="topbar">
        {!mobile && <span ref={setViewSlot} className="top-view-slot" />}
        <a className="brand" href="/" aria-label="Makeup Lab, accueil du studio">
          <span className="brand-symbol" aria-hidden="true">
            m.
          </span>
          <span>
            Makeup <strong>Lab</strong>
            <small>Studio de maquillage 3D</small>
          </span>
        </a>
        <div className="project-name">
          <span className="project-dot" />
          <span className="project-study-title">{studyTitle ?? example?.label ?? 'Étude de maquillage'}</span>
          <span className="version-label">Prototype P0</span>
        </div>
        <button
          ref={guideButton}
          type="button"
          className="secondary-button studio-guide-toggle"
          aria-expanded={help}
          aria-controls="studio-help"
          aria-keyshortcuts="?"
          onClick={() => {
            if (welcome) chooseWelcome('closed', false);
            setHelp(v => !v);
          }}
        >
          Guide
        </button>
        <ProjectFiles
          leading={
            <>
              <span ref={setHistorySlot} className="top-island-slot" />
              {!example && (
                <button
                  type="button"
                  className="icon-button welcome-reopen"
                  aria-label="Revoir l’accueil"
                  title="Revoir l’accueil"
                  aria-expanded={welcome}
                  onClick={() => setWelcome(open => !open)}
                >
                  <House size={18} aria-hidden="true" />
                </button>
              )}
            </>
          }
          exampleId={example?.id}
          studio={studio}
          ready={ready}
          canExportJSON={!!studio.current && (!!snapshot.error || (snapshot.ready && !snapshot.busy))}
          notice={message => setNotice(message, true)}
          onLibrary={() => setLibraryOpen(true)}
          importInput={importInput}
          currentTitle={studyTitle ?? example?.label ?? 'Étude de maquillage'}
          currentStrokes={snapshot.strokes}
          hasUnsavedDraft={draft.status.unsaved}
          reelRequest={reelRequest}
          onReelDone={() => setReelRequest(null)}
          onLoaded={look => {
            setDismissedBudgetLevel(null);
            setStudyTitle(look.title);
            setProducts(look.products);
            patchOptions({ productId: look.products[0]!.id, before: false });
            setLayerVersion(v => v + 1);
          }}
        />
      </header>

      <div className="studio-body">
        {!mobile && (
          <StepRail
            step={step}
            onStep={chooseStep}
            fx={atelierFx || !!options.faceGem || !!options.stencil}
            onFx={toggleAtelierFx}
          />
        )}
        <main
          className={`studio-layout${inspectorOpen ? ' inspector-open' : ''}${!mobile ? ' canvas-tools-layout' : ''}`}
        >
          {mobile && (
            <MobilePanelHeading
              tab={mobileTab}
              step={step}
              panel={visibleMobilePanel}
              hasProducts={hasStepProduct}
              ready={ready}
              onTutorialAction={tutorialAction}
              onStep={next => {
                chooseStep(next);
                setMobilePanel('inspector');
              }}
              onPanel={setMobilePanel}
              onClose={closeMobilePanel}
            />
          )}
          <aside
            id="studio-tools"
            ref={menuPanel}
            tabIndex={-1}
            className={`products-panel${menuOpen ? ' canvas-menu-open' : ''}`}
            aria-label="Produits et pinceau"
          >
            {kitPage && (
              <div className="canvas-menu-heading">
                <div role="group" aria-label="Contenu de la trousse">
                  <button aria-pressed={kitPage === 'products'} onClick={() => selectKitPage('products')}>
                    Produits
                  </button>
                  <button
                    aria-pressed={kitPage === 'brush'}
                    disabled={!hasStepProduct}
                    onClick={() => selectKitPage('brush')}
                  >
                    Pinceau
                  </button>
                </div>
                {!mobile && (
                  <button aria-label="Fermer la trousse" onClick={closeCanvasMenu}>
                    <X size={18} />
                  </button>
                )}
              </div>
            )}
            <div hidden={kitPage === 'brush'}>
              <div className="panel-heading">
                <Paintbrush size={17} />
                <h2>{step === 'makeup' ? 'La trousse' : workflowStep(step).title}</h2>
              </div>
              {canvasTools ? (
                <button
                  className="text-button"
                  aria-controls="studio-inspector"
                  onClick={() => setCanvasMenu('inspector')}
                >
                  Voir les teintes de cette étape
                </button>
              ) : (
                <p className="panel-intro">
                  {listed.length
                    ? `${listed.length} produit${listed.length > 1 ? 's' : ''} pour cette étape. ${mobile ? 'Dans Teintes' : 'À droite'}, touchez une autre teinte pour la prendre au pinceau.`
                    : `${mobile ? 'Dans Teintes' : 'Dans les collections à droite'}, touchez une teinte : elle se pose aussitôt sur le pinceau, avec ses outils et ses réglages.`}
                </p>
              )}
              <div className="product-list" role="group" aria-label="Choisir un produit">
                {listed.map(product => (
                  <button
                    key={product.id}
                    disabled={!selectable}
                    className={`product ${product.id === options.productId ? 'selected' : ''}`}
                    aria-pressed={product.id === options.productId}
                    onClick={() => {
                      if (menuOpen) closeCanvasMenu();
                      patchOptions({
                        productId: product.id,
                        tool: 'deposit',
                        before: false,
                        view: 'material',
                        radius: defaultRadius(product),
                      });
                    }}
                  >
                    <span
                      className={swatchClass('product-swatch', product)}
                      style={{ background: productSwatch(product) }}
                      aria-hidden="true"
                    >
                      {product.family === 'gloss' && <Sparkles size={18} />}
                    </span>
                    <span>
                      <strong>{productKind(product)}</strong>
                      <small>{product.label}</small>
                    </span>
                    {product.id === options.productId && <span className="selection-mark" aria-hidden="true" />}
                  </button>
                ))}
              </div>
              {step === 'makeup' && (
                <button
                  className="text-button kit-button"
                  onClick={() => {
                    setCollectionProduct(undefined);
                    setKitOpen(open => !open);
                  }}
                  aria-expanded={kitOpen}
                  aria-controls="kit-editor"
                >
                  <Paintbrush size={15} />
                  Composer la trousse
                </button>
              )}
              {kitOpen && (
                <Suspense fallback={null}>
                  <KitEditor
                    initialProductId={collectionProduct}
                    products={products}
                    canChange={snapshot.canChangeKit}
                    busy={!ready}
                    onApply={ids => {
                      void applyKit(ids);
                    }}
                    onClose={() => setKitOpen(false)}
                  />
                </Suspense>
              )}
            </div>
            <div hidden={kitPage === 'products'}>
              {offered.length > 0 && (
                <>
                  <FaceTargetControl
                    product={selectedProduct}
                    value={options.faceTarget}
                    disabled={!ready}
                    onChange={faceTarget => patchOptions({ faceTarget })}
                  />
                  <BrushPalette
                    quickBrush={quickBrush}
                    product={selectedProduct}
                    options={options}
                    ready={ready}
                    onOptions={patchOptions}
                  />
                  <section className="tools-section">
                    <h3>Tracé</h3>
                    <label className="range-label" htmlFor="brush-size">
                      <span>Diamètre</span>
                      <output>{formatBrushDiameter(options.radius)}</output>
                    </label>
                    <input
                      id="brush-size"
                      aria-label="Diamètre du pinceau"
                      type="range"
                      min=".006"
                      max=".09"
                      step=".001"
                      value={options.radius}
                      onChange={e => patchOptions({ radius: Number(e.target.value) })}
                      disabled={!ready || options.tool === 'orbit'}
                    />
                    <label className="range-label" htmlFor="brush-pressure">
                      <span>Pression souris</span>
                      <output>
                        {Math.round(options.pressure * 100)} <small>%</small>
                      </output>
                    </label>
                    <input
                      id="brush-pressure"
                      type="range"
                      min=".05"
                      max="1"
                      step=".05"
                      value={options.pressure}
                      onChange={e => patchOptions({ pressure: Number(e.target.value) })}
                      disabled={!ready || options.tool === 'orbit'}
                    />
                    <p className="microcopy">
                      Au stylet, la pression vient directement du geste. Alt + clic reprend une teinte posée.
                    </p>

                    <label className="range-label" htmlFor="brush-stabilization">
                      <span>Stabilisateur</span>
                      <output>
                        {
                          STROKE_STABILIZATION_MODES.find(mode => mode.id === (options.brushStabilization ?? 'off'))
                            ?.label
                        }
                      </output>
                    </label>
                    <select
                      id="brush-stabilization"
                      className="stabilization-select"
                      aria-label="Stabilisateur de tracé"
                      disabled={!ready || options.tool === 'orbit'}
                      value={options.brushStabilization ?? 'off'}
                      onChange={e => {
                        const mode = e.target.value as StrokeStabilization;
                        rememberBrushStabilization(mode);
                        patchOptions({ brushStabilization: mode });
                      }}
                    >
                      {STROKE_STABILIZATION_MODES.map(mode => (
                        <option key={mode.id} value={mode.id}>
                          {mode.label} — {mode.hint}
                        </option>
                      ))}
                    </select>
                  </section>
                  {options.tool === 'smudge' || options.tool === 'cotton' ? (
                    <BlenderSupply
                      ready={ready}
                      reserve={snapshot.blenderReserve}
                      readings={readings}
                      productLabel={selectedProduct.label}
                      product={selectedProduct}
                      cotton={options.tool === 'cotton'}
                      onClean={() => {
                        const isCotton = options.tool === 'cotton';
                        void studio.current
                          ?.cleanBlender()
                          .then(() => {
                            audioRef.current?.playClick('cotton');
                            setNotice(
                              isCotton
                                ? 'Nouveau coton prêt. La matière déjà retirée est conservée dans l’historique.'
                                : 'Estompeur nettoyé. La matière déjà posée est conservée.',
                            );
                          })
                          .catch(error =>
                            setNotice(
                              `Nettoyage impossible : ${error instanceof Error ? error.message : String(error)}`,
                            ),
                          );
                      }}
                    />
                  ) : (
                    <BrushSupply
                      ready={ready}
                      reserve={snapshot.brushReserve}
                      readings={readings}
                      options={options}
                      onOptions={patchOptions}
                      onUnlimited={enabled => {
                        rememberBrushUnlimited(enabled);
                        patchOptions({ brushUnlimited: enabled });
                      }}
                      onRefill={() => {
                        if (studio.current?.refillBrush())
                          setNotice('Pinceau rechargé. Le maquillage déjà posé est conservé.');
                      }}
                    />
                  )}
                  <SimulationControls
                    ready={ready}
                    readings={readings}
                    snapshot={snapshot}
                    onToggle={() => studio.current?.toggleSimulation()}
                    onAdvance={() => {
                      void studio.current
                        ?.advanceSimulation(30)
                        .catch(error =>
                          setNotice(
                            `Évolution interrompue : ${error instanceof Error ? error.message : String(error)}`,
                          ),
                        );
                    }}
                    onFlow={enabled => {
                      void studio.current
                        ?.setSurfaceFlow(enabled)
                        .catch(error =>
                          setNotice(
                            `Étalement indisponible : ${error instanceof Error ? error.message : String(error)}`,
                          ),
                        );
                    }}
                  />
                  <div className="material-note">
                    <span
                      className={swatchClass('tiny-swatch', selectedProduct)}
                      style={{ background: productSwatch(selectedProduct) }}
                    />
                    <p>
                      {selectedProduct.surfaceCosmetic?.kind === 'mascara'
                        ? 'Glissez le goupillon le long des cils : il accroche les brins proches du geste, qui se courbent et se séparent au contact. Plus vous déposez de mascara, plus les pointes se regroupent en petits paquets. La tenue suit le séchage.'
                        : selectedProduct.surfaceCosmetic?.kind === 'fuzz'
                          ? 'Ce voile colore et matifie le duvet simulé. Activez « Peau vivante » dans Le rendu pour voir son effet.'
                          : selectedProduct.browCosmetic?.kind === 'pencil'
                            ? 'Tracez de petits traits entre les poils. La gomme et l’estompe permettent de reprendre le dessin.'
                            : selectedProduct.browCosmetic?.kind === 'gel'
                              ? 'Coiffez les poils, racines fixes : ils se repoussent au contact. Le gel freine leur retour au repos et renforce la tenue en séchant. Lancez la simulation pour voir cette évolution.'
                              : selectedProduct.family === 'powder'
                                ? 'Dépôt diffus et granuleux. L’estompe redistribue le pigment.'
                                : selectedProduct.family === 'cream'
                                  ? selectedProduct.allowedRegions.some(region => region.endsWith('Lip'))
                                    ? 'Dépôt dense et plus lisse. Appliquez ensuite le gloss pour ajouter du reflet.'
                                    : 'Dépôt dense et plus lisse. Estompez les bords pour fondre la matière dans la peau.'
                                  : 'Film transparent : le reflet se superpose à la couleur du rouge.'}
                    </p>
                  </div>
                </>
              )}
            </div>
          </aside>

          <section className="viewport-section" aria-label="Atelier 3D">
            <div className="viewport-heading">
              <StageMenu
                ready={ready}
                compare={options.before ? 'before' : 'after'}
                onCompare={chooseCompare}
                onVariant={() => startVariant(null)}
                onPhoto={() => setPhotoOpen(true)}
                onCamera={() => setCameraOpen(true)}
                shooting={shootingTab}
                onShooting={tab => setShootingTab(prev => (prev === tab ? null : tab))}
                triggerRef={tryOnButton}
              />
              {canvasTools && (
                <button
                  ref={inspectorButton}
                  className="compare-button inspector-toggle"
                  type="button"
                  aria-controls="studio-inspector"
                  aria-expanded={inspectorOpen}
                  onClick={() => setCanvasMenu(inspectorOpen ? null : 'inspector')}
                >
                  <Palette size={16} aria-hidden="true" />
                  {!painting ? 'Réglages' : hasStepProduct ? 'Teintes' : 'Choisir une teinte'}
                  <ChevronDown size={14} aria-hidden="true" />
                </button>
              )}
            </div>
            {greyValues && step === 'lighting' && (
              // Luminance en lumière linéaire : `grayscale()` compte les valeurs codées et assombrit trop les rouges.
              <svg className="value-filter" aria-hidden="true">
                <filter id="grey-values" x="0" y="0" width="1" height="1" colorInterpolationFilters="linearRGB">
                  <feColorMatrix values=".2126 .7152 .0722 0 0 .2126 .7152 .0722 0 0 .2126 .7152 .0722 0 0 0 0 0 1 0" />
                </filter>
              </svg>
            )}
            <div
              className="stage"
              ref={host}
              data-testid="stage"
              data-values={(greyValues && step === 'lighting') || undefined}
              onPointerMoveCapture={e => {
                lastPointer.current = { x: e.clientX, y: e.clientY };
              }}
              onPointerDownCapture={e => {
                if (e.button === 0) dismissWelcome();
                if (e.button === 2) {
                  rightClickStart.current = { x: e.clientX, y: e.clientY, time: performance.now() };
                }
              }}
              onPointerUpCapture={e => {
                if (e.button === 2) {
                  const brief = isBriefRightClick(rightClickStart.current, {
                    x: e.clientX,
                    y: e.clientY,
                    time: performance.now(),
                  });
                  rightClickStart.current = null;
                  if (brief && ready && !mobile) {
                    setRadialMenu(null);
                    setStepsOpen(false);
                    setBrushMenu({ x: e.clientX, y: e.clientY });
                  }
                }
              }}
              onPointerCancelCapture={() => {
                rightClickStart.current = null;
              }}
            />
            {/* Sans teinte, l'îlot n'a aucun bouton : il ne s'affiche pas (il restait un point vide de 8 px). */}
            {!mobile && painting && hasStepProduct && (
              <ToolOverlay
                menuRef={menuButton}
                menuOpen={menuOpen}
                swatch={hasStepProduct ? productSwatch(selectedProduct) : undefined}
                productLabel={hasStepProduct ? selectedProduct.label : undefined}
                hasProduct={hasStepProduct}
                tools={false}
                tool={options.tool}
                disabled={!ready}
                onChoose={chooseTool}
                symmetry={options.brushSymmetry}
                onSymmetry={enabled => {
                  rememberBrushSymmetry(enabled);
                  patchOptions({ brushSymmetry: enabled });
                  setNotice(enabled ? 'Symétrie miroir activée (gauche ↔ droite).' : 'Symétrie miroir désactivée.');
                }}
                outlines={options.zoneOutlines}
                onOutlines={mode => {
                  rememberZoneOutlines(mode);
                  patchOptions({ zoneOutlines: mode });
                }}
                fx={atelierFx || !!options.faceGem || !!options.stencil}
                onFx={toggleAtelierFx}
                mix={mixPaletteOpen}
                onMix={() => {
                  audioRef.current?.playClick('case');
                  setMixPaletteOpen(open => {
                    if (!open) setAtelierFx(false);
                    return !open;
                  });
                }}
                audio={studioAudioOn}
                onAudio={toggleStudioAudio}
                layers={
                  <LayersMenu count={layers.length}>
                    <LayersPanel
                      open
                      layers={layers}
                      products={products}
                      ready={ready}
                      onToggle={toggleLayer}
                      activeProductId={options.productId}
                      onSelect={selectLayer}
                      controls={layerControls}
                    />
                    <button
                      className="reset-button"
                      onClick={() => setConfirmReset(true)}
                      disabled={!ready || (!snapshot.canUndo && !snapshot.canRedo)}
                    >
                      <RotateCcw size={14} />
                      Effacer tous les gestes
                    </button>
                  </LayersMenu>
                }
              />
            )}
            <Suspense fallback={null}>
              <ImmersiveChrome
                glass={options.studioGlass === 'studio-glass-v1' && !solidUi}
                mobile={mobile}
                ready={ready}
                adjustable={adjustable}
                step={step}
                canPaint={painting && hasStepProduct}
                needsProduct={painting && !hasStepProduct}
                product={selectedProduct}
                tool={options.tool}
                radius={options.radius}
                symmetry={!!options.brushSymmetry}
                readings={readings}
                brushUnlimited={!!options.brushUnlimited}
                drawerOpen={mobile ? visibleMobilePanel === 'inspector' && !mobileLayers : inspectorOpen}
                gem={options.faceGem ?? null}
                onGem={faceGem => {
                  patchOptions({ faceGem });
                  if (!faceGem) setNotice('Pose de strass arrêtée.');
                }}
                stencil={options.stencil ?? null}
                onStencil={stencil => patchOptions({ stencil })}
                kitOpen={mobile ? visibleMobilePanel === 'tools' : menuOpen}
                sheetOpen={mobileImmersive && !!visibleMobilePanel}
                cardOpen={salonShown || (!!shootingTab && shootingShown)}
                layersOpen={mobileLayers && !!visibleMobilePanel}
                onLayers={trigger => chooseMobileTab('layers', trigger)}
                onPipette={touchPipette}
                onReframe={touchActions.reframe.run}
                stepsOpen={stepsOpen}
                kitButton={menuButton}
                onSteps={open => {
                  // Un seul menu de la capsule à la fois : la liste des étapes ferme la roue des outils.
                  if (open) {
                    setRadialMenu(null);
                    setBrushMenu(null);
                  }
                  setStepsOpen(open);
                }}
                onStep={next => {
                  chooseStep(next);
                  // Mobile : l'étape choisie ouvre sa feuille (nuancier ou réglages).
                  if (mobileImmersive) {
                    setMobileLayers(false);
                    setMobilePanel('inspector');
                  }
                }}
                onProduct={toggleInspectorSheet}
                onSettings={toggleInspectorSheet}
                onToolMenu={(x, y) => {
                  setBrushMenu(null);
                  setStepsOpen(false);
                  setRadialMenu({ x, y, openedAt: performance.now() });
                }}
                onTool={chooseTool}
                onRadius={radius => patchOptions({ radius })}
                onSymmetry={toggleSymmetry}
                previousSetup={
                  previousSetup ? { label: brushSetupSummary(previousSetup), swatch: previousSetup.swatch } : null
                }
                onSwapSetup={swapLastSetup}
                onQuickBrush={button => quickBrush.current?.(button)}
                onKit={trigger => {
                  if (!mobile) setCanvasMenu(menuOpen ? null : 'brush');
                  else if (visibleMobilePanel === 'tools') closeMobilePanel();
                  else {
                    setMobileLayers(false);
                    setMobileKitPage('products');
                    openMobilePanel('tools', trigger);
                  }
                }}
                studio={studio}
                host={host}
                shell={shell}
                tint={cursorTint}
                historySlot={historySlot}
                drawerSlot={drawerMode ? drawerSlot : null}
                canUndo={snapshot.canUndo}
                canRedo={snapshot.canRedo}
                onUndo={undoStroke}
                onRedo={redoStroke}
                historyOpen={historyOpen}
                historyButton={historyButton}
                moreButtonRef={mobileMoreButton}
                onHistory={() => {
                  if (historyOpen) closeHistory();
                  else {
                    dismissWelcome();
                    setHistoryOpen(true);
                  }
                }}
                onFullscreen={switchFullscreen}
                zenMode={zenMode}
                onZen={toggleZenMode}
                onCommands={() => setCommandsOpen(true)}
                onImport={() => importInput.current?.click()}
                onWelcome={example ? undefined : () => setWelcome(true)}
                onDefaults={askDefaults}
                more={
                  mobileImmersive
                    ? {
                        touchActions,
                        library: () => setLibraryOpen(true),
                        importInput,
                        welcome: example ? undefined : () => setWelcome(true),
                        commands: () => setCommandsOpen(true),
                        guide: () => {
                          if (welcome) chooseWelcome('closed', false);
                          setHelp(v => !v);
                        },
                        guideOpen: help,
                        view: showView,
                        viewAngle,
                        details: snapshot.avatar === 'metahuman',
                        compare: chooseCompare,
                        before: options.before,
                        photo: () => setPhotoOpen(true),
                        camera: () => setCameraOpen(true),
                        shooting: setShootingTab,
                        styles: () => {
                          chooseStep('styles');
                          setMobileLayers(false);
                          setMobilePanel('inspector');
                        },
                        lighting: () => {
                          chooseStep('lighting');
                          setMobileLayers(false);
                          setMobilePanel('inspector');
                        },
                        atelierFx: () => {
                          if (atelierFx) {
                            setAtelierFx(false);
                            patchOptions({ faceGem: null });
                          } else {
                            setMixPaletteOpen(false);
                            setAtelierFx(true);
                          }
                        },
                        atelierFxOpen: atelierFx || !!options.faceGem || !!options.stencil,
                        mixPalette: () => {
                          audioRef.current?.playClick('case');
                          setMixPaletteOpen(open => {
                            if (!open) setAtelierFx(false);
                            return !open;
                          });
                        },
                        mixPaletteOpen,
                        zen: toggleZenMode,
                        solidUi,
                        toggleSolidUi: () => updateGlassMode(solidUi ? 'glass' : 'solid'),
                        audio: studioAudioOn,
                        toggleAudio: toggleStudioAudio,
                        eyes: snapshot.faceMotionAvailable ? faceMotionSettings(options.faceMotion).eyes : null,
                        setEyes: forceEyes,
                        graphicsLevel: options.graphics,
                        autoQuality: snapshot.autoQuality,
                        readings,
                        studioReady: snapshot.ready,
                        openRender: trigger => {
                          chooseStep('render');
                          setMobileLayers(false);
                          openMobilePanel('inspector', trigger);
                        },
                        outlines: (options.zoneOutlines ?? 'off') !== 'off',
                        toggleOutlines,
                        trial: startDeviceTrial,
                        reset: () => setConfirmReset(true),
                        defaults: askDefaults,
                      }
                    : undefined
                }
                drawerPinned={drawerPinned}
                onPin={setDrawerPinned}
                onCloseDrawer={closeCanvasMenu}
              />
            </Suspense>
            {ready && options.tool !== 'orbit' && <HoverRegion store={hoverStore} product={selectedProduct.label} />}
            {zenMode && (
              <button
                type="button"
                className={`lg-surface zen-exit-button${solidUi ? ' solid-ui' : ''}`}
                aria-keyshortcuts="Escape H"
                aria-label="Afficher les outils (H)"
                title="Afficher les outils (H ou Échap)"
                onClick={() => setZenMode(false)}
              >
                <Eye size={16} aria-hidden="true" />
                <span>Afficher les outils (H)</span>
              </button>
            )}
            {brushMenu && !mobile && (
              <Suspense fallback={null}>
                <BrushContextMenu
                  x={brushMenu.x}
                  y={brushMenu.y}
                  solidUi={solidUi}
                  ready={ready}
                  canUndo={snapshot.canUndo}
                  options={options}
                  selectedProduct={selectedProduct}
                  onPatchOptions={patchOptions}
                  onChooseTool={chooseTool}
                  onSymmetry={toggleSymmetry}
                  onRecharge={rechargeBrush}
                  onUndo={undoStroke}
                  onClose={() => setBrushMenu(null)}
                />
              </Suspense>
            )}
            {radialMenu && !mobile && (
              <Suspense fallback={null}>
                <RadialBrushMenu
                  x={radialMenu.x}
                  y={radialMenu.y}
                  solidUi={solidUi}
                  ready={adjustable}
                  zenMode={zenMode}
                  directLightOpen={directLightOpen}
                  options={options}
                  products={products}
                  selectedProduct={selectedProduct}
                  onChooseTool={chooseTool}
                  onSymmetry={toggleSymmetry}
                  onToggleDirectLight={toggleDirectLight}
                  onToggleZen={toggleZenMode}
                  onNextProduct={cycleNextProduct}
                  onHoverAction={handleRadialHover}
                  onClose={() => setRadialMenu(null)}
                />
              </Suspense>
            )}
            {directLightOpen && !mobile && (
              <Suspense fallback={null}>
                <DirectLightPad
                  solidUi={solidUi}
                  ready={ready}
                  angles={directLightAngles}
                  hasOverride={directLightOverride}
                  presetLabel={lightingPreset(options.lighting).label}
                  onChange={updateDirectLight}
                  onReset={resetDirectLight}
                  onClose={() => setDirectLightOpen(false)}
                />
              </Suspense>
            )}
            {(!snapshot.ready || snapshot.preparingShaders) &&
              !snapshot.retainingFrame &&
              !startup &&
              !snapshot.error && (
                <div className="stage-message">
                  <span className="loading-dot" aria-hidden="true" />
                  <strong>{snapshot.preparingShaders ? 'Préparation du rendu' : 'Préparation du visage'}</strong>
                  <p>
                    {snapshot.preparingShaders
                      ? 'Les matières et les pinceaux se préparent…'
                      : 'Chargement du maillage et vérification du GPU…'}
                  </p>
                </div>
              )}
            {startup && <StartupProgress steps={startupSteps(snapshot, hairLabel, browLabel)} canChoose={!example} />}
            {arriving && !startup && !snapshot.retainingFrame && !snapshot.error && (
              <div className="stage-progress" role="status">
                <span className="loading-dot" aria-hidden="true" />
                {arriving} en chemin, vous pouvez déjà peindre
              </div>
            )}
            {snapshot.skinError && !arriving && !startup && !snapshot.retainingFrame && !snapshot.error && (
              <div className="stage-progress" role="status">
                Peau affichée en qualité réduite : rechargez la page
              </div>
            )}
            {snapshot.retainingFrame && !startup && !snapshot.error && (
              <div className="stage-progress">
                <span className="loading-dot" aria-hidden="true" />
                Mise à jour du rendu…
              </div>
            )}
            {snapshot.ready &&
              snapshot.busy &&
              !startup &&
              !snapshot.preparingShaders &&
              !snapshot.retainingFrame &&
              !snapshot.error && (
                <div className="stage-progress" role="status">
                  <span className="loading-dot" />
                  {snapshot.historyAction === 'undo'
                    ? 'Annulation en cours…'
                    : snapshot.historyAction === 'redo'
                      ? 'Rétablissement en cours…'
                      : example && !snapshot.strokes
                        ? `Ouverture de ${example.label}…`
                        : 'Opération en cours…'}
                </div>
              )}
            {strokeBudget && (strokeBudget.blocking || dismissedBudgetLevel !== strokeBudget.level) && (
              <Suspense fallback={null}>
                <StrokeBudgetBanner
                  status={strokeBudget}
                  busy={!snapshot.ready || snapshot.busy}
                  onExport={exportCurrentProject}
                  onSaveCopy={() => {
                    void saveWorkingCopy();
                  }}
                  onDismiss={strokeBudget.blocking ? undefined : () => setDismissedBudgetLevel(strokeBudget.level)}
                />
              </Suspense>
            )}
            {example && exampleLook && !mobileRecipe && (
              <Suspense fallback={null}>
                <StyleReplay
                  compact={mobile}
                  look={exampleLook}
                  label={example.label}
                  ready={ready}
                  onShow={async count => {
                    const instance = studio.current;
                    if (instance) await instance.showStyleChapter(exampleLook, count);
                  }}
                  onStep={next => {
                    if (next !== step && paintsAt(next)) {
                      rememberWorkflowStep(next);
                      setStep(next);
                    }
                  }}
                />
              </Suspense>
            )}
            {welcome && (
              <Suspense fallback={null}>
                <WelcomeCard
                  onGuide={() => {
                    chooseWelcome('closed', false);
                    setHelp(true);
                    guideButton.current?.focus();
                  }}
                  restoredStudy={restoredStudy}
                  onChoose={chooseWelcome}
                />
              </Suspense>
            )}
            {photoOpen && (
              <Suspense fallback={null}>
                <PhotoTryOn
                  onSwitch={() => {
                    setPhotoOpen(false);
                    setCameraOpen(true);
                  }}
                  onClose={() => {
                    setPhotoOpen(false);
                    focusTryOnTrigger();
                  }}
                  getOverlay={() => {
                    const instance = studio.current;
                    if (!instance) return Promise.reject(new Error('Le studio est encore en préparation.'));
                    return instance.composeOverlay();
                  }}
                />
              </Suspense>
            )}
            {cameraOpen && (
              <Suspense fallback={null}>
                <CameraTryOn
                  onSwitch={() => {
                    setCameraOpen(false);
                    setPhotoOpen(true);
                  }}
                  onClose={() => {
                    setCameraOpen(false);
                    focusTryOnTrigger();
                  }}
                  getOverlay={() => {
                    const instance = studio.current;
                    if (!instance) return Promise.reject(new Error('Le studio est encore en préparation.'));
                    return instance.composeOverlay();
                  }}
                />
              </Suspense>
            )}
            {challenge && (
              <Suspense fallback={null}>
                <ChallengeMode
                  studio={studio}
                  ready={ready}
                  face={options.metahumanFace}
                  heatmapVisible={!!snapshot.challengeHeatmap}
                  initialStyle={challenge.style}
                  onClose={() => setChallenge(null)}
                />
              </Suspense>
            )}
            {hairSalon && step === 'hair' && (
              <Suspense fallback={null}>
                <HairSalonPanel
                  studio={studio.current!}
                  onClose={() => setHairSalon(false)}
                  onNotice={setNotice}
                  onShown={setSalonShown}
                />
              </Suspense>
            )}
            {placement && studio.current && (
              <Suspense fallback={null}>
                <PlacementGuide studio={studio.current} advice={placement} onClose={() => setPlacement(null)} />
              </Suspense>
            )}
            {guide?.id === 'blush' && studio.current && (
              <Suspense fallback={null}>
                <BlushGuide
                  studio={studio.current}
                  product={selectedProduct}
                  face={options.metahumanFace}
                  ready={ready}
                  onTake={async id => {
                    await addProduct(id);
                    patchOptions({ tool: 'orbit' });
                  }}
                  onClose={closeGuide}
                  onNotice={setNotice}
                  onShown={setSalonShown}
                />
              </Suspense>
            )}
            {guide?.id === 'crease' && studio.current && (
              <Suspense fallback={null}>
                <CreaseGuide
                  studio={studio.current}
                  product={selectedProduct}
                  face={options.metahumanFace}
                  ready={ready}
                  eyes={faceMotionSettings(options.faceMotion).eyes === 'closed' ? 'closed' : 'open'}
                  onEyes={poseEyes}
                  onTake={async id => {
                    await addProduct(id);
                    patchOptions({ tool: 'orbit' });
                  }}
                  onClose={closeGuide}
                  onNotice={setNotice}
                  onShown={setSalonShown}
                />
              </Suspense>
            )}
            {guide?.id === 'liner' && studio.current && (
              <Suspense fallback={null}>
                <LinerGuide
                  studio={studio.current}
                  product={selectedProduct}
                  ready={ready}
                  eyes={faceMotionSettings(options.faceMotion).eyes === 'closed' ? 'closed' : 'open'}
                  onEyes={poseEyes}
                  onTake={async id => {
                    await addProduct(id);
                    patchOptions({ tool: 'orbit' });
                  }}
                  onClose={closeGuide}
                  onNotice={setNotice}
                  onShown={setSalonShown}
                />
              </Suspense>
            )}
            {guide?.id === 'lips' && studio.current && (
              <Suspense fallback={null}>
                <LipGuide
                  studio={studio.current}
                  product={selectedProduct}
                  ready={ready}
                  onTake={async id => {
                    await addProduct(id);
                    patchOptions({ tool: 'orbit' });
                  }}
                  onClose={closeGuide}
                  onNotice={setNotice}
                  onShown={setSalonShown}
                />
              </Suspense>
            )}
            {atelierFx && (
              <Suspense fallback={null}>
                <AtelierFxPanel
                  ready={ready}
                  gem={options.faceGem ?? null}
                  onGem={faceGem => {
                    patchOptions({ faceGem });
                    if (faceGem) setNotice('Strass : cliquez sur le visage pour poser une gemme.');
                  }}
                  stencil={options.stencil ?? null}
                  onStencil={stencil => patchOptions({ stencil })}
                  clubUV={options.lighting === 'clubuv'}
                  onClubUV={enabled => {
                    if (enabled) lightingBeforeUV.current = options.lighting;
                    patchOptions({
                      lighting: enabled ? 'clubuv' : (lightingBeforeUV.current ?? DEFAULT_LIGHTING),
                    });
                  }}
                  activeProductId={options.productId}
                  onTakeProduct={entry => void addProduct(entry)}
                  gems={snapshot.faceGems ?? 0}
                  onFxMood={mood => studio.current?.setFxMood(mood)}
                  onClose={() => {
                    setAtelierFx(false);
                    patchOptions({ faceGem: null });
                  }}
                />
              </Suspense>
            )}
            {mixPaletteOpen && (
              <Suspense fallback={null}>
                <MixPalette
                  ready={ready}
                  canAddProducts={snapshot.canAddProducts}
                  kitProducts={products}
                  onAddProduct={product => void addProduct(product)}
                  onClose={() => setMixPaletteOpen(false)}
                />
              </Suspense>
            )}
            {shootingTab && (
              <Suspense fallback={null}>
                <ShootingStudio
                  tab={shootingTab}
                  onTab={setShootingTab}
                  studio={studio}
                  ready={ready}
                  canAdd={snapshot.canAddProducts}
                  face={options.metahumanFace}
                  animated={snapshot.faceMotionAvailable}
                  openSmile={snapshot.openSmileAvailable}
                  onShown={setShootingShown}
                  painting={options.tool !== 'orbit'}
                  onFreeHand={() => {
                    if (options.tool !== 'orbit') patchOptions({ tool: 'orbit', before: false });
                  }}
                  onLighting={preset => {
                    const def = LIGHTING_PRESETS.find(p => p.id === preset);
                    if (!def) return;
                    const settings = { ...lightingSettings(options), preset, kelvin: def.kelvin, exposureEV: 0 };
                    rememberLighting(settings);
                    patchOptions({ lighting: preset, kelvin: def.kelvin, exposureEV: 0 });
                  }}
                  onPrepareKit={prepareStyle}
                  onExportReel={setReelRequest}
                  onNotice={text => setNotice(text, true)}
                  onClose={() => setShootingTab(null)}
                />
              </Suspense>
            )}
            {exampleFailure && (
              <div className="stage-message error" role="alert">
                <strong>Exemple indisponible</strong>
                <p>{exampleFailure}</p>
                <button className="secondary-button" onClick={() => location.reload()}>
                  Réessayer
                </button>
              </div>
            )}
            {snapshot.error && (
              <div className="stage-message error">
                <strong>Le rendu est interrompu</strong>
                <p>{snapshot.error}</p>
                {draft.active && (
                  <p className="stage-error-draft" data-draft-state={draft.status.state}>
                    {draftLabel(draft.status)?.detail ?? 'Aucun brouillon de cette séance.'}{' '}
                    {draft.status.savedAt !== null && 'Après rechargement, il se rouvre depuis Mes looks.'}
                  </p>
                )}
                <div className="stage-error-actions">
                  <button type="button" className="secondary-button" onClick={() => location.reload()}>
                    Recharger le studio
                  </button>
                  {studio.current && (
                    <button
                      type="button"
                      className="secondary-button"
                      onClick={() => {
                        downloadLookJSON(studio.current!);
                        setNotice('Gestes JSON exportés : ils se rejouent après rechargement.', true);
                      }}
                    >
                      Exporter les gestes
                    </button>
                  )}
                  <button
                    type="button"
                    className="secondary-button"
                    onClick={() => {
                      void exportDiagnosticReport();
                    }}
                  >
                    Exporter le diagnostic
                  </button>
                </div>
              </div>
            )}
            {inViewSlot(
              <div className="view-toolbar">
                <ViewAngles
                  mobile={mobile}
                  ready={ready}
                  viewAngle={viewAngle}
                  hasDetailViews={snapshot.avatar === 'metahuman'}
                  showView={showView}
                />
                <div className="history-buttons">
                  <GraphicsStatus
                    level={options.graphics}
                    autoQuality={snapshot.autoQuality}
                    readings={readings}
                    ready={snapshot.ready}
                    onOpen={trigger => {
                      chooseStep('render');
                      setMobileLayers(false);
                      if (mobile) openMobilePanel('inspector', trigger);
                    }}
                  />
                  {snapshot.faceMotionAvailable && (
                    <EyesToggle eyes={faceMotionSettings(options.faceMotion).eyes} onChange={forceEyes} />
                  )}
                  <IconButton
                    label="Tout effacer…"
                    onClick={() => setConfirmReset(true)}
                    disabled={!ready || (!snapshot.canUndo && !snapshot.canRedo)}
                  >
                    <Trash2 size={18} />
                  </IconButton>
                </div>
                {historyOpen && (
                  <Suspense fallback={null}>
                    <HistoryTimeline
                      studio={studio}
                      ready={ready}
                      onClose={closeHistory}
                      onNotice={message => setNotice(message, true)}
                      onVariant={point => startVariant(point)}
                      revision={`${snapshot.strokes}|${snapshot.faceGems ?? 0}|${snapshot.canUndo}|${snapshot.canRedo}|${snapshot.historyAction ?? ''}|${layerVersion}`}
                    />
                  </Suspense>
                )}
                {confirmReset && (
                  <Suspense fallback={null}>
                    <ResetDialog strokes={presses} onConfirm={reset} onClose={() => setConfirmReset(false)} />
                  </Suspense>
                )}
              </div>,
            )}
            {help && (
              <section
                ref={guideSection}
                tabIndex={-1}
                id="studio-help"
                className="help-popover"
                aria-label="Aide du studio"
              >
                <button
                  className="close-button"
                  aria-label="Fermer l’aide"
                  onClick={() => {
                    setHelp(false);
                    guideButton.current?.focus();
                  }}
                >
                  <X size={16} />
                </button>
                <h2>Guide · {workflowStep(step).label}</h2>
                <div className="guide-choices" role="group" aria-label="Rubriques du Guide">
                  {['Tutoriel', 'Coaching', 'Raccourcis'].map(tab => (
                    <button
                      type="button"
                      className="text-button"
                      key={tab}
                      aria-pressed={tab === guideTab}
                      onClick={() => setGuideTab(tab)}
                    >
                      {tab}
                    </button>
                  ))}
                </div>
                {guideTab === 'Tutoriel' && (
                  <>
                    <p>{STEP_HELP[step]}</p>
                    <div ref={setGuideNotes} />
                    <TutorialButton step={step} ready={ready} onAction={tutorialAction} onStep={chooseStep} />
                  </>
                )}
                {guideTab === 'Coaching' && (
                  <>
                    {!example && painting && hasStepProduct && hasCoach(step) && (
                      <Suspense fallback={null}>
                        <CoachCard
                          key={step}
                          step={step}
                          lastClosedStrokeId={snapshot.lastClosedStrokeId}
                          readLook={readCoachLook}
                          onView={showView}
                          onOutlines={show => {
                            if (show) {
                              if ((options.zoneOutlines ?? 'off') === 'off') {
                                coachOutlines.current = options.zoneOutlines ?? 'off';
                                patchOptions({ zoneOutlines: 'product' });
                              }
                            } else if (coachOutlines.current !== null) {
                              const previous = coachOutlines.current;
                              coachOutlines.current = null;
                              setOptions(current => ({ ...current, zoneOutlines: previous }));
                            }
                          }}
                        />
                      </Suspense>
                    )}
                    {(!painting || !hasStepProduct || !hasCoach(step) || example) && (
                      <p>Le coaching est disponible aux étapes de maquillage avec un produit sélectionné.</p>
                    )}
                  </>
                )}
                {guideTab === 'Raccourcis' && (
                  <>
                    <dl className="shortcut-list">
                      {SHORTCUTS.map(({ keys, label }) => (
                        <div key={label}>
                          <dt>
                            {keys.map(key => (
                              <kbd key={key}>{key}</kbd>
                            ))}
                          </dt>
                          <dd>{label}</dd>
                        </div>
                      ))}
                    </dl>
                    <p className="microcopy">
                      Enregistrer conserve le look sur ce navigateur ; Exporter crée un fichier portable. Gauche et
                      droite désignent celles du sujet. La correspondance anatomique du MetaHuman reste expérimentale.
                    </p>
                    <button className="secondary-button" onClick={() => setCommandsOpen(true)}>
                      Commandes du studio
                    </button>
                  </>
                )}
              </section>
            )}
          </section>

          <GuideNotes.Provider value={guideNotes}>
            <StudioInspector
              drawerControls={drawerMode && <div ref={setDrawerSlot} className="drawer-controls" />}
              readings={readings}
              renderDetail={renderDetail}
              onRenderDetail={chooseRenderDetail}
              solidUiPreference={solidUi}
              onSolidUiPreference={opaque => updateGlassMode(opaque ? 'solid' : 'glass')}
              directLight={{
                angles: directLightAngles,
                hasOverride: directLightOverride || lightTouchState?.preset === options.lighting,
                presetLabel: lightingPreset(options.lighting).label,
                onChange: updateDirectLight,
                onReset: resetDirectLight,
                onFxMood: mood => studio.current?.setFxMood(mood),
                touch,
                onTouch: updateLightTouch,
                faceShadow: (options.faceShadow ?? 'off') !== 'off',
                onFaceShadow: on => {
                  rememberFaceShadow(on);
                  patchOptions({ faceShadow: on ? 'face-shadow-v1' : 'off' });
                },
                greyValues,
                onGreyValues: setGreyValues,
              }}
              diagnosticsControl={
                mobile && (
                  <button className="secondary-button" onClick={() => setShowDiagnostics(true)}>
                    Mesures de performance
                  </button>
                )
              }
              layersOnly={mobile && mobileLayers}
              step={step}
              onStep={chooseStep}
              onTutorialAction={tutorialAction}
              styles={
                <Suspense
                  fallback={
                    <p className="collection-loading" role="status">
                      Chargement des styles…
                    </p>
                  }
                >
                  {beautyProfile}
                  <StylesPanel
                    onMeasure={() => studio.current!.measureCheeks()}
                    products={products}
                    ready={ready}
                    canAdd={snapshot.canAddProducts}
                    onPrepare={prepareStyle}
                    face={options.metahumanFace}
                    onChallenge={style => setChallenge({ style })}
                    onInspire={() => setShootingTab('inspire')}
                  />
                </Suspense>
              }
              collections={
                <>
                  {beautyProfile}
                  {(Object.keys(GUIDES) as GuideId[])
                    .filter(id => GUIDES[id].step === step)
                    .map(id => (
                      <button
                        key={id}
                        type="button"
                        className="hair-salon-open"
                        disabled={!ready}
                        onClick={() => openGuide(id)}
                      >
                        <PenLine size={16} aria-hidden="true" /> {GUIDES[id].label}
                      </button>
                    ))}
                  <ProductCollections {...collectionProps} only={workflowStep(step).collections} />
                </>
              }
              ready={ready}
              options={options}
              products={products}
              layers={layers}
              snapshot={snapshot}
              atlasCanvas={atlasCanvas}
              patchOptions={patchOptions}
              captureLightingPreviews={captureLightingPreviews}
              playLips={() => studio.current?.playLipFinish()}
              hairProbe={async active => (await studio.current?.setHairProbe(active)) ?? false}
              hairSalon={{
                open: () => {
                  setMobilePanel(null);
                  patchOptions({ tool: 'orbit', before: false });
                  setHairSalon(true);
                },
                wear: async (style, id) => studio.current?.wearHairstyle(style, id),
              }}
              onMetaHumanFaceChange={face => {
                void changeMetaHumanFace(face);
              }}
              reset={() => setConfirmReset(true)}
              onDefaults={askDefaults}
              onToggleLayer={toggleLayer}
              onSelectLayer={selectLayer}
              onFaceChange={(profile, preview) => studio.current?.setFaceProfile(profile, preview)}
              onFaceCommit={() => studio.current?.commitFaceEdit()}
              layerControls={layerControls}
              drawerLayers={mobile}
              onPortraitAppearance={choosePortraitAppearance}
              onPortraitChange={id => {
                void choosePortrait(id);
              }}
              onFaceUndo={() => studio.current?.undoFace()}
              onFaceRedo={() => studio.current?.redoFace()}
            />
          </GuideNotes.Provider>
        </main>
      </div>

      {comparison && (
        <Suspense fallback={null}>
          <LookComparison
            state={comparison}
            onClose={() => {
              compareRequest.current++;
              setComparison(null);
            }}
          />
        </Suspense>
      )}
      {libraryOpen && (
        <Suspense fallback={null}>
          <LookLibrary
            studio={studio}
            ready={ready}
            onClose={() => setLibraryOpen(false)}
            onOpened={look => openedLook(look, `« ${look.title} » ouvert depuis Mes looks.`)}
          />
        </Suspense>
      )}
      <LayerPreviewBar
        session={snapshot.layerSession}
        label={isolatedLabel.current}
        ready={ready}
        onKeep={() => {
          const tried = triedShade.current;
          if (tried) void swapShade(tried.productId, tried.shade);
        }}
        onLeave={() => {
          const shade = snapshot.layerSession?.shade;
          if (shade) studio.current?.previewLayerShade(shade.productId, null);
          studio.current?.isolateLayers(null);
        }}
      />
      {variant && (
        <Suspense fallback={null}>
          <LookVariant
            key={variant.id}
            studio={studio}
            ready={ready}
            request={variant}
            onEnd={() => setVariant(null)}
            onNotice={setNotice}
            onOpened={openedLook}
            onExport={exportCurrentProject}
            onRestoreLight={({ directLight, lightTouch, ...light }) => {
              patchOptions(light);
              studio.current?.setDirectLight(directLight);
              studio.current?.setLightTouch(lightTouch ?? null);
              setDirectLightState(directLight && { preset: light.lighting, angles: directLight });
              setLightTouchState(lightTouch ? { preset: light.lighting, touch: lightTouch } : null);
            }}
          />
        </Suspense>
      )}
      {confirmDefaults && (
        <Suspense fallback={null}>
          <ResetDefaultsDialog studio={studio} onClose={() => setConfirmDefaults(false)} />
        </Suspense>
      )}
      {layerClear && (
        <Suspense fallback={null}>
          <ResetDialog
            strokes={snapshot.strokes}
            target={layerClear}
            onConfirm={() => {
              void eraseLayerPaint(layerClear);
            }}
            onClose={() => setLayerClear(null)}
          />
        </Suspense>
      )}
      <StudioAnnouncer snapshot={snapshot} startupDone={startupDone} />
      <footer className="statusbar">
        <p role="status" aria-live="polite">
          {toolNotice}
        </p>
        <div className="status-details">
          {draft.active && (
            <DraftIndicator status={draft.status} onRetry={draft.retry} onExport={exportCurrentProject} />
          )}
          <span
            title={`Un geste par appui du pinceau · ${snapshot.strokes} tracé${snapshot.strokes > 1 ? 's' : ''} enregistré${snapshot.strokes > 1 ? 's' : ''}`}
          >
            {presses} geste{presses > 1 ? 's' : ''}
          </span>
          <span className="backend-status">
            <i className={snapshot.backend === 'WebGPU' ? 'ok-dot' : ''} />
            {snapshot.backend}
          </span>
          <button
            aria-expanded={showDiagnostics}
            aria-controls="diagnostics"
            onClick={() => setShowDiagnostics(v => !v)}
          >
            Diagnostics
          </button>
        </div>
      </footer>
      {showDiagnostics && (
        <Suspense fallback={null}>
          <StudioDiagnostics
            readings={readings}
            onClose={() => setShowDiagnostics(false)}
            onExport={() => {
              void exportDiagnosticReport();
            }}
            onTrial={ready ? startDeviceTrial : undefined}
          />
        </Suspense>
      )}
      {deviceTrial && instance && (
        <Suspense fallback={null}>
          <DeviceTrial
            studio={instance}
            readings={readings}
            onClose={() => setDeviceTrial(false)}
            onDownload={download}
          />
        </Suspense>
      )}
    </div>
  );
}

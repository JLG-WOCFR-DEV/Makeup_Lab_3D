/**
 * Revue à l'aveugle des 10 effets de réalisme déjà codés mais éteints par défaut (OP-22, 29, 32 et 33).
 * Outil isolé dans `scripts/` : zéro octet dans le bundle du studio, aucune écriture dans localStorage,
 * aucune capture du visage. Les votes restent dans l'onglet (sessionStorage) : un rechargement ne les perd pas.
 * Contrôle : `scripts/realism-blind-review-drive.mjs`.
 */
import * as THREE from 'three/webgpu';
import { Studio, type StudioOptions } from '../apps/web-studio/src/studio';
import { METAHUMAN_FACES, type MetaHumanFaceId } from '../apps/web-studio/src/metahuman-faces';
import { lightingPreset, type LightingPreset } from '../apps/web-studio/src/lighting';
import { JEWELRY_MODEL, jewelrySettings } from '../apps/web-studio/src/jewelry';
import { STYLE_EXAMPLES, loadStyleExample } from '../apps/web-studio/src/style-examples';
import type { ViewAngle } from '../apps/web-studio/src/shortcuts';
import type { MakeupLook } from '../packages/domain/src';

type Side = 'A' | 'B';
type Vote = 'A' | 'B' | 'tie' | null;

interface TrialSpec {
  id: string;
  effectName: string;
  model: string;
  blindTitle: string;
  hint: string;
  view: ViewAngle;
  lighting: LightingPreset;
  lights: readonly LightingPreset[];
  defaultLook: string | null;
  altLook: string | null;
  defaultJewelry: boolean;
  /** Caméra devant la joue, à la distance la plus proche permise. */
  cheek?: true;
  /** Caméra de face devant l'oreille droite, à la même distance. */
  ear?: true;
  pose?: ReadonlyArray<readonly [number, number]>;
  onPatch: Partial<StudioOptions>;
  offPatch: Partial<StudioOptions>;
}

const TRIALS: readonly TrialSpec[] = [
  {
    id: 'face-shadow',
    effectName: 'Ombres du visage',
    model: 'face-shadow-v1',
    blindTitle: 'Essai 1 · Ombres sur les reliefs du visage',
    hint: 'Regarde l’ombre du nez, des arcades, des lèvres et du menton sur la joue. Essaie aussi les autres éclairages.',
    view: 'front',
    lighting: 'rembrandt',
    lights: ['rembrandt', 'butterfly', 'sun', 'softbox', 'sidelight'],
    defaultLook: null,
    altLook: 'old-hollywood',
    defaultJewelry: false,
    onPatch: { faceShadow: 'face-shadow-v1' },
    offPatch: { faceShadow: 'off' },
  },
  {
    id: 'lip-microfold',
    effectName: 'Plis des lèvres dynamiques',
    model: 'lip-microfold-v1',
    blindTitle: 'Essai 2 · Texture des lèvres en gros plan',
    hint: 'Observe les fins plis verticaux sur les lèvres. Compare avec le rouge mat puis en peau nue.',
    view: 'mouth-front',
    lighting: 'softbox',
    lights: ['softbox', 'raking', 'ringlight', 'sidelight'],
    defaultLook: null,
    altLook: 'old-hollywood',
    defaultJewelry: false,
    onPatch: { lipMicrofold: 'lip-microfold-v1' },
    offPatch: { lipMicrofold: 'off' },
  },
  {
    id: 'skin-sebum',
    effectName: 'Brillance de la zone T (poudre v2)',
    model: 'skin-sebum-v2',
    blindTitle: 'Essai 3 · Reflets du front, du nez et du menton',
    hint: 'Observe la brillance naturelle de la zone T en peau nue, puis active le maquillage poudré pour voir la matification.',
    view: 'front',
    lighting: 'phoneflash',
    lights: ['phoneflash', 'softbox', 'ringlight', 'sidelight'],
    defaultLook: null,
    altLook: 'old-hollywood',
    defaultJewelry: false,
    onPatch: { skinSebum: 'skin-sebum-v2' },
    offPatch: { skinSebum: 'off' },
  },
  {
    id: 'lash-shadow',
    effectName: 'Ombre douce des cils',
    model: 'lash-shadow-v1',
    blindTitle: 'Essai 4 · Paupière supérieure au ras des cils',
    hint: 'Regarde la paupière mobile juste au-dessus de la ligne des cils supérieurs.',
    view: 'eyes',
    lighting: 'softbox',
    lights: ['softbox', 'daylight', 'clamshell', 'ringlight'],
    defaultLook: null,
    altLook: 'soft-glam',
    defaultJewelry: false,
    onPatch: { lashShadow: 'lash-shadow-v1' },
    offPatch: { lashShadow: 'off' },
  },
  {
    id: 'skin-vellus',
    effectName: 'Duvet du visage en vrais poils',
    model: 'skin-vellus-v1',
    blindTitle: 'Essai 5 · Micro-duvet sur la peau',
    hint: 'Observe la lèvre supérieure, la joue et la mâchoire sous lumière rasante. Tourne légèrement la tête pour juger le bord.',
    view: 'mouth-front',
    lighting: 'raking',
    lights: ['raking', 'sidelight', 'softbox', 'backlight'],
    defaultLook: null,
    altLook: 'clean-girl',
    defaultJewelry: false,
    onPatch: { skinVellus: 1 },
    offPatch: { skinVellus: 0 },
  },
  {
    id: 'eye-caustics',
    effectName: 'Caustiques de la cornée sur l’iris',
    model: 'eye-caustics-v1',
    blindTitle: 'Essai 6 · Lumière concentrée dans l’iris',
    hint: 'Regarde la partie de l’iris opposée à la lampe (lumière rasante). Tourne légèrement de biais pour voir la profondeur.',
    view: 'eyes',
    lighting: 'raking',
    lights: ['raking', 'sidelight', 'sun', 'softbox'],
    defaultLook: null,
    altLook: 'smoky',
    defaultJewelry: false,
    onPatch: { eyeCaustics: 'eye-caustics-v1' },
    offPatch: { eyeCaustics: 'off' },
  },
  {
    id: 'pearl-luster',
    effectName: 'Perles nacrées',
    model: 'pearl-luster-v1',
    blindTitle: 'Essai 7 · Matière des perles',
    hint: 'Regarde la perle de la boucle d’oreille (profondeur du bord et irisation). Active le maquillage et recule pour voir aussi les perles sur la peau.',
    view: 'right-ear',
    lighting: 'softbox',
    lights: ['softbox', 'ringlight', 'sidelight', 'raking'],
    defaultLook: null,
    altLook: 'euphoria-chrome-pearls',
    defaultJewelry: true,
    onPatch: { pearlLuster: 'pearl-luster-v1' },
    offPatch: { pearlLuster: 'off' },
  },
  {
    id: 'skin-wrinkles',
    effectName: 'Plis et rougeurs d’expression',
    model: 'skin-wrinkles-v1',
    blindTitle: 'Essai 8 · Plis et teint pendant un sourire',
    hint: 'Regarde les sillons autour de la bouche, les pattes d’oie et les rougeurs de peau sur un sourire franc.',
    view: 'front',
    lighting: 'softbox',
    lights: ['softbox', 'raking', 'sidelight', 'daylight'],
    defaultLook: null,
    altLook: 'clean-girl',
    defaultJewelry: false,
    pose: [
      [12, 1],
      [14, 0.45],
    ],
    onPatch: { skinWrinkles: 'skin-wrinkles-v1' },
    offPatch: { skinWrinkles: 'off' },
  },
  {
    id: 'powder-grain',
    effectName: 'Poudre sur le grain de peau',
    model: 'powder-grain-v1',
    blindTitle: 'Essai 9 · Joue poudrée en gros plan',
    hint: 'Regarde le grain de la joue poudrée : les reliefs et le fond des pores. L’effet n’existe que de près.',
    view: 'front',
    lighting: 'raking',
    lights: ['raking', 'softbox', 'sidelight', 'phoneflash'],
    defaultLook: 'old-hollywood',
    altLook: 'old-hollywood',
    defaultJewelry: false,
    cheek: true,
    onPatch: { powderGrain: 'powder-grain-v1' },
    offPatch: { powderGrain: 'off' },
  },
  {
    id: 'glint-shadow',
    effectName: 'Paillettes dans l’ombre',
    model: 'glint-shadow-v1',
    blindTitle: 'Essai 10 · Paillettes à l’ombre du nez',
    hint: 'Regarde les paillettes de la joue et du nez, là où l’ombre tombe : brillent-elles comme en pleine lumière ? Les ombres du visage sont allumées des deux côtés.',
    view: 'front',
    lighting: 'rembrandt',
    lights: ['rembrandt', 'sun', 'sidelight', 'butterfly'],
    defaultLook: 'euphoria-glitter-tears',
    altLook: 'larmes-de-verre',
    defaultJewelry: false,
    onPatch: { faceShadow: 'face-shadow-v1', glintShadow: 'glint-shadow-v1' },
    offPatch: { faceShadow: 'face-shadow-v1', glintShadow: 'off' },
  },
  {
    id: 'eye-pupil',
    effectName: 'Pupilles sensibles à la lumière',
    model: 'eye-pupil-v1',
    blindTitle: 'Essai 11 · Regard au soleil et le soir',
    hint: 'Compare la taille des pupilles au soleil, puis choisis « Soirée tamisée » : le regard change-t-il de façon naturelle ?',
    view: 'eyes',
    lighting: 'sun',
    lights: ['sun', 'evening', 'clubuv', 'softbox'],
    defaultLook: null,
    altLook: 'smoky',
    defaultJewelry: false,
    onPatch: { eyePupil: 'eye-pupil-v1' },
    offPatch: { eyePupil: 'off' },
  },
  {
    id: 'ear-light',
    effectName: 'Oreilles à contre-jour',
    model: 'ear-light-v1',
    blindTitle: 'Essai 12 · Oreille à contre-jour',
    hint: 'Regarde l’oreille éclairée par derrière : quelle version ressemble le plus à une vraie oreille traversée par la lumière ?',
    view: 'right',
    ear: true,
    lighting: 'backlight',
    // Seule ambiance dont la lampe principale est derrière la tête : ailleurs, A et B seraient identiques.
    lights: ['backlight'],
    defaultLook: null,
    altLook: 'old-hollywood',
    defaultJewelry: false,
    onPatch: { earLight: 'ear-light-v1' },
    offPatch: { earLight: 'off' },
  },
];

const ALL_OFF: Partial<StudioOptions> = {
  faceShadow: 'off',
  lipMicrofold: 'off',
  skinSebum: 'off',
  lashShadow: 'off',
  skinVellus: 0,
  eyeCaustics: 'off',
  eyePupil: 'off',
  earLight: 'off',
  pearlLuster: 'off',
  skinWrinkles: 'off',
  powderGrain: 'off',
  glintShadow: 'off',
};

// Sans `model`, jewelrySettings() ignore tout le reste et ne pose aucun bijou.
const EMPTY_JEWELRY = jewelrySettings({ model: JEWELRY_MODEL, slots: {} });
const PEARL_JEWELRY = jewelrySettings({
  model: JEWELRY_MODEL,
  metal: 'gold',
  size: 1.2,
  slots: {
    rightLobe1: 'atelier-pearl-chain',
    leftLobe1: 'atelier-pearl-chain',
  },
});

const $ = <T extends HTMLElement>(selector: string) => document.querySelector<T>(selector)!;
const els = {
  stage: $<HTMLDivElement>('#stage'),
  atlas: $<HTMLCanvasElement>('#atlas'),
  badgeSide: $<HTMLSpanElement>('#badge-side'),
  progress: $<HTMLSpanElement>('#progress'),
  dots: $<HTMLDivElement>('#dots'),
  trialView: $<HTMLElement>('#trial-view'),
  summary: $<HTMLElement>('#summary'),
  title: $<HTMLHeadingElement>('#trial-title'),
  hint: $<HTMLParagraphElement>('#trial-hint'),
  status: $<HTMLDivElement>('#status'),
  btnA: $<HTMLButtonElement>('#btn-a'),
  btnB: $<HTMLButtonElement>('#btn-b'),
  voteA: $<HTMLButtonElement>('#vote-a'),
  voteTie: $<HTMLButtonElement>('#vote-tie'),
  voteB: $<HTMLButtonElement>('#vote-b'),
  faceSelect: $<HTMLSelectElement>('#face-select'),
  lightSelect: $<HTMLSelectElement>('#light-select'),
  btnReframe: $<HTMLButtonElement>('#btn-reframe'),
  btnMakeup: $<HTMLButtonElement>('#btn-makeup'),
  btnHair: $<HTMLButtonElement>('#btn-hair'),
  btnPrev: $<HTMLButtonElement>('#btn-prev'),
  btnNext: $<HTMLButtonElement>('#btn-next'),
  summaryRows: $<HTMLTableSectionElement>('#summary-rows'),
  summaryText: $<HTMLTextAreaElement>('#summary-text'),
  btnBack: $<HTMLButtonElement>('#btn-back'),
  btnCopy: $<HTMLButtonElement>('#btn-copy'),
};

const params = new URLSearchParams(location.search);
const seedParam = params.get('seed');
const rng = (() => {
  if (!seedParam) return () => Math.random();
  let s = [...seedParam].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 1);
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
})();

/** Tirage, votes et essai en cours, gardés tant que l'onglet reste ouvert. `?new=1` recommence une revue. */
const SAVED = `blind-review.v1.${seedParam ?? 'draw'}`;
interface SavedReview {
  trials: string;
  effectSide: Side[];
  votes: Vote[];
  seen: string[];
  index: number;
}
const saved = ((): SavedReview | null => {
  if (params.has('new')) return null;
  try {
    const review = JSON.parse(sessionStorage.getItem(SAVED) ?? 'null') as SavedReview | null;
    if (!review) return null;
    // Un essai ajouté à la fin garde les votes déjà donnés.
    const known = review.trials.split(',').length;
    if (
      TRIALS.slice(0, known)
        .map(t => t.model)
        .join() !== review.trials
    )
      return null;
    for (const _ of TRIALS.slice(known)) {
      review.effectSide.push(Math.random() < 0.5 ? 'A' : 'B');
      review.votes.push(null);
      review.seen.push('');
    }
    return review;
  } catch {
    return null;
  }
})();
/** Pour chaque essai, quel côté (A ou B) porte le nouvel effet activé. */
const effectSide: Side[] = saved?.effectSide ?? TRIALS.map(() => (rng() < 0.5 ? 'A' : 'B'));
const votes: Vote[] = saved?.votes ?? TRIALS.map(() => null);
/** Visage, éclairage et maquillage affichés au moment du vote. */
const seen: string[] = saved?.seen ?? TRIALS.map(() => '');
const lookCache = new Map<string, MakeupLook>();

let index = saved?.index ?? 0;
let shownSide: Side = 'A';
let makeupOn = false;
let hairOn = false;
let currentFace: MetaHumanFaceId = 'makeup-neutral';
let currentLookId: string | null = null;
let busy = true;

const save = () =>
  sessionStorage.setItem(
    SAVED,
    JSON.stringify({
      trials: TRIALS.map(t => t.model).join(),
      effectSide,
      votes,
      seen,
      index,
    } satisfies SavedReview),
  );

const frames = (n: number) =>
  new Promise<void>(resolve => {
    const step = (left: number) => (left <= 0 ? resolve() : requestAnimationFrame(() => step(left - 1)));
    step(n);
  });

const initialOptions: StudioOptions = {
  tool: 'orbit',
  productId: 'blush-rose',
  radius: 0.02,
  pressure: 0.65,
  before: false,
  view: 'material',
  lighting: TRIALS[0]!.lighting,
  graphics: 'high',
  skinShading: true,
  skinDetails: true,
  eyeShading: true,
  eyeColor: 'blue',
  hairStyle: 'none',
  hairMotion: false,
  brows: 'arch',
  jewelryMotion: false,
  jewelry: EMPTY_JEWELRY,
  metahumanFace: currentFace,
  ...ALL_OFF,
};

const studio = new Studio(els.stage, els.atlas, initialOptions, () => {});
type StudioInternal = {
  options: StudioOptions;
  snapshot: { error: string | null; skinLoading: boolean; preparingShaders: boolean; hairLoading: boolean };
  surface: {
    root: THREE.Object3D;
    paintWorldPoint(uv: { u: number; v: number }, surface: 'skin'): THREE.Vector3 | null;
    jewelry: { anchors: Map<string, { sample(): { position: THREE.Vector3 } }> } | null;
  };
  camera: THREE.PerspectiveCamera;
  controls: { target: THREE.Vector3; minDistance: number; update(): void };
  renderRequested: boolean;
  arriving?: boolean;
  needsShaderPreparation?: boolean;
  vellusJob?: Promise<void> | null;
  skinWrinklesJob?: Promise<void> | null;
  pearlJob?: Promise<void> | null;
  eyeCausticsJob?: Promise<void> | null;
  pupilJob?: Promise<void> | null;
  earJob?: Promise<void> | null;
  pupils?: { moving: boolean } | null;
  faceShadowOn?: boolean;
};
const lab = studio as unknown as StudioInternal;
let lastError: string | null = null;

/** Attend que plus rien ne charge ni ne compile. Un délai dépassé est une erreur : jamais « Prêt » sur une scène incomplète. */
async function waitStudioSettled() {
  await frames(3);
  const limit = performance.now() + 180_000;
  const loading = () =>
    lab.arriving ||
    lab.snapshot.skinLoading ||
    lab.snapshot.preparingShaders ||
    lab.snapshot.hairLoading ||
    lab.needsShaderPreparation ||
    lab.vellusJob ||
    lab.skinWrinklesJob ||
    lab.pearlJob ||
    lab.eyeCausticsJob ||
    lab.pupilJob ||
    lab.earJob ||
    // Une pupille encore en route montrerait une taille intermédiaire.
    lab.pupils?.moving ||
    !!lab.faceShadowOn !== (lab.options.faceShadow === 'face-shadow-v1');
  // Deux relevés calmes de suite : un module chargé peut demander une compilation à l'image suivante.
  for (let calm = 0; calm < 2;) {
    if (lab.snapshot.error) throw new Error(lab.snapshot.error);
    if (performance.now() > limit) throw new Error('la scène n’a pas fini de se préparer. Réessaie avec « Recadrer ».');
    if (loading()) {
      calm = 0;
      await new Promise(resolve => setTimeout(resolve, 25));
    } else {
      calm++;
      await frames(3);
    }
  }
}

/** Change le maquillage dès que le studio l'accepte. */
async function whenReady() {
  for (let i = 0; i < 2400 && !studio.canMutate(); i++) await new Promise(resolve => setTimeout(resolve, 25));
}

function setBusy(next: boolean, text?: string) {
  busy = next;
  if (text !== undefined) els.status.textContent = text;
  els.status.classList.toggle('busy', next);
  for (const control of [
    els.btnA,
    els.btnB,
    els.voteA,
    els.voteTie,
    els.voteB,
    els.faceSelect,
    els.lightSelect,
    els.btnReframe,
    els.btnMakeup,
    els.btnHair,
    els.btnPrev,
    els.btnNext,
  ]) {
    control.disabled = next;
  }
}

function renderDots() {
  els.dots.innerHTML = '';
  TRIALS.forEach((trial, i) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'dot';
    if (i === index && !els.summary.classList.contains('visible')) button.classList.add('current');
    if (votes[i] !== null) button.classList.add('done');
    button.title = `${trial.blindTitle}${votes[i] ? ` (${votes[i] === 'tie' ? 'égalité' : `préfère ${votes[i]}`})` : ''}`;
    button.setAttribute('aria-label', button.title);
    button.onclick = () => {
      if (busy) return;
      showTrialView();
      void enterTrial(i);
    };
    els.dots.appendChild(button);
  });
}

function renderControlsState() {
  const trial = TRIALS[index]!;
  const answered = votes.filter(v => v !== null).length;
  els.progress.textContent = `${index + 1} / ${TRIALS.length} · ${answered} jugé${answered > 1 ? 's' : ''}`;
  els.title.textContent = trial.blindTitle;
  els.hint.textContent = trial.hint;
  els.badgeSide.textContent = `Version ${shownSide}`;
  els.btnA.classList.toggle('active', shownSide === 'A');
  els.btnB.classList.toggle('active', shownSide === 'B');
  els.voteA.classList.toggle('chosen', votes[index] === 'A');
  els.voteTie.classList.toggle('chosen', votes[index] === 'tie');
  els.voteB.classList.toggle('chosen', votes[index] === 'B');
  els.btnMakeup.textContent = makeupOn ? 'Maquillage : oui' : 'Maquillage : non';
  els.btnMakeup.classList.toggle('on', makeupOn);
  els.btnHair.textContent = hairOn ? 'Cheveux : oui' : 'Cheveux : non';
  els.btnHair.classList.toggle('on', hairOn);
  els.btnPrev.disabled = busy || index === 0;
  els.btnNext.textContent = index === TRIALS.length - 1 ? 'Voir le bilan →' : 'Suivant →';
  renderDots();
}

function populateLightSelect(trial: TrialSpec) {
  els.lightSelect.innerHTML = '';
  for (const id of trial.lights) {
    const opt = document.createElement('option');
    opt.value = id;
    opt.textContent = lightingPreset(id).label;
    els.lightSelect.appendChild(opt);
  }
  els.lightSelect.value = trial.lighting;
}

async function ensureLook(id: string | null) {
  if (id === currentLookId) return;
  if (!id) {
    await whenReady();
    if (studio.clear() === false) throw new Error('le maquillage n’a pas pu être retiré.');
    currentLookId = null;
    await frames(3);
    return;
  }
  let look = lookCache.get(id);
  if (!look) {
    const style = STYLE_EXAMPLES.find(entry => entry.id === id);
    if (!style) return;
    const controller = new AbortController();
    look = await loadStyleExample(style, controller.signal);
    lookCache.set(id, look);
  }
  await whenReady();
  await studio.load(look);
  currentLookId = id;
  await waitStudioSettled();
}

function applyPose(trial: TrialSpec) {
  const weights = new Float32Array(16);
  if (trial.pose) {
    for (const [channel, value] of trial.pose) weights[channel] = value;
  }
  studio.pinFaceMotion(weights);
}

async function showSide(side: Side) {
  const trial = TRIALS[index]!;
  shownSide = side;
  const isNew = effectSide[index] === side;
  studio.setOptions({
    ...lab.options,
    ...ALL_OFF,
    ...(isNew ? trial.onPatch : trial.offPatch),
  });
  await waitStudioSettled();
  renderControlsState();
}

/** Bascule demandée par la personne : une seule à la fois, sinon deux réglages se croisent. */
let switching = false;
async function toggleSide(side: Side) {
  if (busy || switching || side === shownSide) return;
  switching = true;
  try {
    await showSide(side);
  } catch (error) {
    lastError = error instanceof Error ? error.message : String(error);
    els.status.textContent = `Erreur : ${lastError}`;
  } finally {
    switching = false;
  }
}

const earring = () => {
  let found: THREE.Mesh | null = null;
  lab.surface.root.traverse(object => {
    if (object.name === 'pearl_rightLobe1') found = object as THREE.Mesh;
  });
  return found as THREE.Mesh | null;
};

/** Vue de l'essai ; pour les perles, la caméra vient devant celle de la boucle d'oreille. */
function frameTrial(trial: TrialSpec) {
  studio.view(trial.view);
  if (trial.cheek) {
    const point = lab.surface.paintWorldPoint({ u: 0.29, v: 0.5 }, 'skin');
    if (!point) return;
    lab.controls.target.copy(point);
    lab.camera.position
      .copy(point)
      .addScaledVector(new THREE.Vector3(Math.sign(point.x) * 0.55, 0, 0.83), lab.controls.minDistance);
    lab.controls.update();
    lab.renderRequested = true;
    return;
  }
  const lobe = trial.ear ? lab.surface.jewelry?.anchors.get('rightLobe1') : null;
  if (lobe) {
    // Milieu de l'oreille, deux unités au-dessus du lobe ; vue de face, la lampe est juste derrière.
    const point = lab.surface.root.localToWorld(lobe.sample().position.clone()).add(new THREE.Vector3(0, 2, 0));
    lab.controls.target.copy(point);
    lab.camera.position
      .copy(point)
      .addScaledVector(new THREE.Vector3(-0.1, 0, 0.995), Math.max(14, lab.controls.minDistance));
    lab.controls.update();
    lab.renderRequested = true;
    return;
  }
  const mesh = trial.defaultJewelry ? earring() : null;
  if (!mesh) return;
  const roles = mesh.geometry.userData.jewelryRoles as string[],
    group = mesh.geometry.groups.find(entry => roles[entry.materialIndex ?? 0] === 'pearl')!,
    position = mesh.geometry.getAttribute('position'),
    box = new THREE.Box3();
  for (let i = group.start; i < group.start + group.count; i++)
    box.expandByPoint(new THREE.Vector3().fromBufferAttribute(position, mesh.geometry.index?.getX(i) ?? i));
  mesh.updateWorldMatrix(true, false);
  const radius = ((box.max.x - box.min.x) / 2) * mesh.matrixWorld.getMaxScaleOnAxis(),
    centre = mesh.localToWorld(box.getCenter(new THREE.Vector3()));
  lab.controls.target.copy(centre);
  lab.camera.position.copy(centre).addScaledVector(new THREE.Vector3(-0.55, 0.05, 0.85).normalize(), radius * 14);
  lab.controls.update();
  lab.renderRequested = true;
}

async function enterTrial(nextIndex: number) {
  index = nextIndex;
  save();
  const trial = TRIALS[index]!;
  lastError = null;
  setBusy(true, 'Préparation de la scène et préchauffage A / B…');
  populateLightSelect(trial);
  makeupOn = trial.defaultLook !== null;
  renderControlsState();

  try {
    const targetLook = makeupOn ? (trial.defaultLook ?? trial.altLook) : null;
    await ensureLook(targetLook);

    // Préchauffage de l'option active avant d'afficher A : la bascule A ↔ B reste instantanée
    // et le temps de chargement ne révèle jamais quel côté porte le nouvel effet.
    studio.setOptions({
      ...lab.options,
      ...ALL_OFF,
      lighting: trial.lighting,
      hairStyle: hairOn ? 'bob' : 'none',
      jewelry: trial.defaultJewelry ? PEARL_JEWELRY : EMPTY_JEWELRY,
      ...trial.onPatch,
    });
    applyPose(trial);
    await waitStudioSettled();

    if (trial.defaultJewelry) {
      for (let i = 0; i < 2400 && !earring(); i++) await new Promise(resolve => setTimeout(resolve, 25));
      if (!earring()) throw new Error('la boucle d’oreille n’a pas pu être chargée.');
      await waitStudioSettled();
    }
    frameTrial(trial);
    await showSide('A');
    setBusy(false, 'Prêt · bascule A ↔ B avec Espace');
  } catch (error) {
    lastError = error instanceof Error ? error.message : String(error);
    setBusy(false, `Erreur : ${lastError}`);
  }
  renderControlsState();
}

function verdictFor(i: number): {
  label: string;
  cls: string;
  raw: string;
  decision: 'garder' | 'retirer' | 'egalite' | 'non-juge';
} {
  const v = votes[i];
  if (v === null)
    return {
      label: 'Non jugé',
      cls: 'tag-tie',
      raw: '—',
      decision: 'non-juge',
    };
  if (v === 'tie')
    return {
      label: 'Égalité (garder existant)',
      cls: 'tag-tie',
      raw: 'Égalité',
      decision: 'egalite',
    };
  const pickedNew = v === effectSide[i];
  return pickedNew
    ? {
        label: 'Garder (nouveau préféré)',
        cls: 'tag-keep',
        raw: `Préfère ${v}`,
        decision: 'garder',
      }
    : {
        label: 'Retirer (existant préféré)',
        cls: 'tag-drop',
        raw: `Préfère ${v}`,
        decision: 'retirer',
      };
}

function showSummary() {
  els.trialView.classList.add('hidden');
  els.summary.classList.add('visible');
  els.badgeSide.textContent = 'Bilan';
  els.summaryRows.innerHTML = '';
  const lines = ['# Bilan revue à l’aveugle (OP-22, 29, 32 et 33)', ''];
  TRIALS.forEach((trial, i) => {
    const res = verdictFor(i);
    const tr = document.createElement('tr');
    tr.innerHTML = `<td>${trial.effectName}</td><td>${res.raw}</td><td class="${res.cls}">${res.label}</td>`;
    els.summaryRows.appendChild(tr);
    lines.push(
      `- ${trial.effectName} (\`${trial.model}\`) : **${res.decision}** (${res.raw}, nouveau = ${effectSide[i]}${seen[i] ? ` ; ${seen[i]}` : ''})`,
    );
  });
  els.summaryText.value = lines.join('\n');
  renderDots();
}

function showTrialView() {
  els.summary.classList.remove('visible');
  els.trialView.classList.remove('hidden');
  renderControlsState();
}

function recordVote(choice: Exclude<Vote, null>) {
  if (busy) return;
  votes[index] = choice;
  seen[index] = [
    els.faceSelect.selectedOptions[0]?.textContent,
    els.lightSelect.selectedOptions[0]?.textContent,
    makeupOn ? 'maquillé' : 'peau nue',
  ].join(', ');
  save();
  renderControlsState();
}

async function settleOrSay() {
  try {
    await waitStudioSettled();
    setBusy(false, 'Prêt · bascule A ↔ B avec Espace');
  } catch (error) {
    lastError = error instanceof Error ? error.message : String(error);
    setBusy(false, `Erreur : ${lastError}`);
  }
}

// Peupler la liste des 9 visages.
for (const face of METAHUMAN_FACES) {
  const opt = document.createElement('option');
  opt.value = face.id;
  opt.textContent = face.label;
  els.faceSelect.appendChild(opt);
}
els.faceSelect.value = currentFace;

els.btnA.onclick = () => {
  void toggleSide('A');
};
els.btnB.onclick = () => {
  void toggleSide('B');
};
els.voteA.onclick = () => recordVote('A');
els.voteTie.onclick = () => recordVote('tie');
els.voteB.onclick = () => recordVote('B');
els.btnReframe.onclick = () => {
  if (!busy) frameTrial(TRIALS[index]!);
};
els.btnMakeup.onclick = async () => {
  if (busy) return;
  const trial = TRIALS[index]!;
  const target = !makeupOn;
  setBusy(true, target ? 'Application du maquillage…' : 'Retour en peau nue…');
  try {
    await ensureLook(target ? (trial.altLook ?? trial.defaultLook) : null);
    makeupOn = target;
    setBusy(false, 'Prêt · bascule A ↔ B avec Espace');
  } catch (error) {
    lastError = error instanceof Error ? error.message : String(error);
    setBusy(false, `Erreur maquillage : ${lastError}`);
  }
  renderControlsState();
};
els.btnHair.onclick = async () => {
  if (busy) return;
  hairOn = !hairOn;
  setBusy(true, hairOn ? 'Chargement de la coiffure…' : 'Retrait de la coiffure…');
  studio.setOptions({ ...lab.options, hairStyle: hairOn ? 'bob' : 'none' });
  await settleOrSay();
  renderControlsState();
};
els.lightSelect.onchange = async () => {
  if (busy) return;
  const lighting = els.lightSelect.value as LightingPreset;
  setBusy(true, 'Changement d’éclairage…');
  studio.setOptions({ ...lab.options, lighting });
  await settleOrSay();
  renderControlsState();
};
els.faceSelect.onchange = async () => {
  if (busy) return;
  const nextFace = els.faceSelect.value as MetaHumanFaceId;
  setBusy(true, `Chargement du visage ${els.faceSelect.selectedOptions[0]?.textContent ?? nextFace}…`);
  await whenReady();
  const refused = await studio.switchAvatar('metahuman', nextFace);
  if (refused) {
    els.faceSelect.value = currentFace;
    setBusy(false, refused);
    renderControlsState();
    return;
  }
  currentFace = nextFace;
  studio.setOptions({ ...lab.options, metahumanFace: nextFace });
  await enterTrial(index);
};
els.btnPrev.onclick = () => {
  if (!busy && index > 0) void enterTrial(index - 1);
};
els.btnNext.onclick = () => {
  if (busy) return;
  if (index < TRIALS.length - 1) void enterTrial(index + 1);
  else showSummary();
};
els.btnBack.onclick = () => showTrialView();
els.btnCopy.onclick = async () => {
  try {
    await navigator.clipboard.writeText(els.summaryText.value);
    els.btnCopy.textContent = 'Copié ✓';
    setTimeout(() => (els.btnCopy.textContent = 'Copier le bilan'), 1800);
  } catch {
    els.summaryText.select();
    document.execCommand('copy');
    els.btnCopy.textContent = 'Copié ✓';
    setTimeout(() => (els.btnCopy.textContent = 'Copier le bilan'), 1800);
  }
};

window.addEventListener('keydown', event => {
  if (busy || switching) return;
  const tag = (event.target as HTMLElement | null)?.tagName;
  if (tag === 'SELECT' || tag === 'TEXTAREA' || tag === 'INPUT') return;
  if (els.summary.classList.contains('visible')) return;
  if (event.code === 'Space') {
    event.preventDefault();
    void toggleSide(shownSide === 'A' ? 'B' : 'A');
  } else if (event.key === 'a' || event.key === 'A') {
    void toggleSide('A');
  } else if (event.key === 'b' || event.key === 'B') {
    void toggleSide('B');
  } else if (event.key === '1') {
    recordVote('A');
  } else if (event.key === '2') {
    recordVote('tie');
  } else if (event.key === '3') {
    recordVote('B');
  } else if (event.key === 'ArrowLeft' && index > 0) {
    void enterTrial(index - 1);
  } else if (event.key === 'ArrowRight') {
    if (index < TRIALS.length - 1) void enterTrial(index + 1);
    else showSummary();
  }
});

// Expose minimal diagnostic hooks for automated headless verification (no screenshots).
(window as unknown as Record<string, unknown>).__blindReview = {
  trials: TRIALS.map(t => t.id),
  getState: () => ({
    index,
    shownSide,
    busy,
    lastError,
    votes: [...votes],
    effectSide: [...effectSide],
  }),
  enterTrial,
  studio,
};

async function boot() {
  try {
    await studio.init();
    studio.setViewInset({ right: 380 });
    await waitStudioSettled();
    await enterTrial(index);
  } catch (error) {
    setBusy(false, `Erreur : ${error instanceof Error ? error.message : String(error)}`);
  }
}
void boot();

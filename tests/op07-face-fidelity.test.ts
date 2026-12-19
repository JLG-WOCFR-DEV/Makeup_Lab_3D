/**
 * OP-07 · Fidélité d'un visage à l'autre (moteur CPU, Node).
 *
 * Sur les neuf visages MetaHuman, dix trajectoires déterministes passent par le vrai chemin du studio :
 * points d'ancrage en coordonnées de look → point du visage déformé (`surfacePaintPoint`) → projection
 * écran → lancer de rayon (BVH du studio) → UV de peinture (`surfacePaintUV`) → `Studio.paintPointer`
 * sur l'atlas CPU. Aucune capture d'image : tout se lit dans les champs, le masque et la composition.
 *
 * Contrôles : dépôt dans une région interdite (nul exigé), trous le long des transitions autorisées,
 * symétrie anatomique et symétrie des dépôts, bilan de masse de dix estompes sans apport (poudre, crème,
 * gloss), projection du look du visage Neutre sur les huit autres visages et sur le canonique.
 * Les relevés complets sont écrits dans `output/op07/cpu-node.json` (dossier ignoré par git).
 */
import { readFile } from 'node:fs/promises';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { afterAll, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { METAHUMAN_FACES } from '../apps/web-studio/src/metahuman-faces';
import { loadNeckMapping } from '../apps/web-studio/src/neck-mapping';
import { loadFaceMotion, type FaceMotionRig } from '../apps/web-studio/src/face-motion-rig';
import { FaceMotionDirector } from '../apps/web-studio/src/face-motion';
import { prepareAlarMapping, setAlarMapping } from '../apps/web-studio/src/alar-mapping';
import {
  prepareNeckSeam,
  prepareSkinBoundary,
  setBoundaryAccess,
  setNeckSeam,
  setSkinBoundary,
} from '../apps/web-studio/src/skin-boundary';
import { loadPaintUVRepair, setPaintUVRepair } from '../apps/web-studio/src/paint-uv-repair';
import { surfacePaintPoint, surfacePaintUV } from '../apps/web-studio/src/surface-picking';
import { HairPicker } from '../apps/web-studio/src/hair-picking';
import { applicationKit } from '../apps/web-studio/src/kit';
import { Studio } from '../apps/web-studio/src/studio';
import { LayerSession } from '../apps/web-studio/src/layer-session';
import { PendingPointerStroke } from '../apps/web-studio/src/pending-pointer-stroke';
import { HoverReservations } from '../apps/web-studio/src/hover-reservations';
import { RegionMasks } from '../apps/web-studio/src/region-masks';
import { StrokeStabilizer } from '../apps/web-studio/src/brush-assist';
import {
  createStudyLook,
  deferredLayersLook,
  paintMappingLook,
  type CanonicalUV,
  type CosmeticProduct,
  type FaceRegion,
  type MakeupLook,
} from '../packages/domain/src';
import { wideBrowsLook } from '../packages/domain/src/outer-skin';
import { canonicalPoint, parseCanonicalOBJ, regionAt, REGION_IDS } from '../packages/face-canonical/src/model';
import { PaintAtlas } from '../packages/paint-engine/src/atlas';

const canonical = parseCanonicalOBJ(
  readFileSync('apps/web-studio/public/assets/canonical/canonical_face_model.obj', 'utf8'),
);
const ATLAS_SIZE = 1024;
/** Pas d'échantillonnage écran entre deux ancres, comme un glisser d'environ 60 Hz. */
const STEPS = 14;
const MAIN_FACE: readonly FaceRegion[] = [
  'faceSkin',
  'rightCheek',
  'leftCheek',
  'rightEyelid',
  'leftEyelid',
  'rightEyebrow',
  'leftEyebrow',
  'upperLip',
  'lowerLip',
];

type View = 'front' | 'eyes' | 'low' | 'side';
interface Trajectory {
  id: string;
  label: string;
  product: string;
  brush: 'kabuki' | 'shader' | 'lip' | 'concealer' | 'powder';
  radius: number;
  pose: 'open' | 'closed';
  view: View;
  /** Ancres en coordonnées de look (îlots visage, cou ou peau périphérique). */
  anchors: CanonicalUV[];
}
const mirror = (points: CanonicalUV[]) => points.map(p => ({ u: 1 - p.u, v: p.v }));
const RIGHT_TEMPLE: CanonicalUV[] = [
  { u: 0.26, v: 0.44 },
  { u: 0.16, v: 0.5 },
  { u: 0.08, v: 0.58 },
  { u: 0.06, v: 0.64 },
];
const RIGHT_LID: CanonicalUV[] = [
  { u: 0.29, v: 0.665 },
  { u: 0.35, v: 0.68 },
  { u: 0.42, v: 0.67 },
];
export const OP07_TRAJECTORIES: Trajectory[] = [
  {
    id: 'T01',
    label: 'joue → tempe droite',
    product: 'fond-teint-dore',
    brush: 'kabuki',
    radius: 0.06,
    pose: 'open',
    view: 'side',
    anchors: RIGHT_TEMPLE,
  },
  {
    id: 'T02',
    label: 'joue → tempe gauche',
    product: 'fond-teint-dore',
    brush: 'kabuki',
    radius: 0.06,
    pose: 'open',
    view: 'side',
    anchors: mirror(RIGHT_TEMPLE),
  },
  {
    id: 'T03',
    label: 'paupière droite fermée',
    product: 'fard-taupe',
    brush: 'shader',
    radius: 0.03,
    pose: 'closed',
    view: 'eyes',
    anchors: RIGHT_LID,
  },
  {
    id: 'T04',
    label: 'paupière gauche fermée',
    product: 'fard-taupe',
    brush: 'shader',
    radius: 0.03,
    pose: 'closed',
    view: 'eyes',
    anchors: mirror(RIGHT_LID),
  },
  {
    id: 'T05',
    label: 'arête du nez → aile droite',
    product: 'fond-teint-dore',
    brush: 'concealer',
    radius: 0.035,
    pose: 'open',
    view: 'front',
    anchors: [
      { u: 0.5, v: 0.6 },
      { u: 0.5, v: 0.5 },
      { u: 0.455, v: 0.43 },
    ],
  },
  {
    id: 'T06',
    label: 'menton → cou',
    product: 'teint-cou-dore',
    brush: 'kabuki',
    radius: 0.06,
    pose: 'open',
    view: 'low',
    anchors: [
      { u: 0.5, v: 0.2 },
      { u: 0.5, v: 0.12 },
      { u: 0.09, v: 0.1 },
      { u: 0.09, v: 0.05 },
    ],
  },
  {
    id: 'T07',
    label: 'lèvre supérieure, commissure à commissure',
    product: 'rouge-framboise',
    brush: 'lip',
    radius: 0.018,
    pose: 'open',
    view: 'front',
    anchors: [
      { u: 0.392, v: 0.318 },
      { u: 0.45, v: 0.327 },
      { u: 0.55, v: 0.327 },
      { u: 0.608, v: 0.318 },
    ],
  },
  {
    id: 'T08',
    label: 'lèvre inférieure au gloss',
    product: 'gloss-clear',
    brush: 'lip',
    radius: 0.018,
    pose: 'open',
    view: 'front',
    anchors: [
      { u: 0.4, v: 0.292 },
      { u: 0.5, v: 0.284 },
      { u: 0.6, v: 0.292 },
    ],
  },
  {
    id: 'T09',
    label: 'contour de bouche côté peau',
    product: 'fond-teint-dore',
    brush: 'concealer',
    radius: 0.02,
    pose: 'open',
    view: 'front',
    anchors: [
      { u: 0.38, v: 0.33 },
      { u: 0.44, v: 0.362 },
      { u: 0.56, v: 0.362 },
      { u: 0.62, v: 0.33 },
    ],
  },
  {
    id: 'T10',
    label: 'mâchoire droite → cou latéral',
    product: 'teint-cou-dore',
    brush: 'kabuki',
    radius: 0.06,
    pose: 'open',
    view: 'side',
    anchors: [
      { u: 0.2, v: 0.3 },
      { u: 0.17, v: 0.24 },
      { u: 0.05, v: 0.1 },
      { u: 0.05, v: 0.05 },
    ],
  },
];
const MIRRORED_PAIRS = [
  ['T01', 'T02'],
  ['T03', 'T04'],
] as const;
/** Trois familles, chacune sur sa zone : dix estompes sans apport après un dépôt. */
const BLEND_CASES = [
  {
    family: 'poudre',
    product: 'poudre-libre-beige',
    brush: 'powder' as const,
    radius: 0.06,
    anchors: RIGHT_TEMPLE.slice(0, 3),
    view: 'side' as View,
  },
  {
    family: 'crème',
    product: 'fond-teint-dore',
    brush: 'kabuki' as const,
    radius: 0.06,
    anchors: RIGHT_TEMPLE.slice(0, 3),
    view: 'side' as View,
  },
  {
    family: 'gloss',
    product: 'gloss-clear',
    brush: 'lip' as const,
    radius: 0.018,
    anchors: OP07_TRAJECTORIES[7]!.anchors,
    view: 'front' as View,
  },
];

const report: Record<string, unknown> = {
  model: 'op07-face-fidelity-v1',
  engine: 'cpu (PaintAtlas, Node)',
  atlas: ATLAS_SIZE,
  steps: STEPS,
  faces: {} as Record<string, unknown>,
};
const neutralSamples = new Map<string, CanonicalUV[]>();

async function loadFace(id: string) {
  const folder = `apps/web-studio/public/assets/avatars/${id}/`;
  const manifest = JSON.parse(await readFile(folder + 'manifest.json', 'utf8'));
  const { scene } = await new GLTFLoader().parseAsync(
    Uint8Array.from(await readFile(folder + manifest.geometry)).buffer,
    '',
  );
  let mesh!: THREE.Mesh;
  scene.traverse(o => {
    if (o instanceof THREE.Mesh && (o.material as THREE.Material).userData.makeupSurface === 'skin') mesh = o;
  });
  let rig: FaceMotionRig | null = null;
  vi.stubGlobal('fetch', async (p: string) => new Response(Uint8Array.from(await readFile(p))));
  try {
    await loadNeckMapping(mesh, folder, manifest.sha256);
    rig = await loadFaceMotion(folder, manifest.sha256);
    if (rig) {
      rig.bind(mesh, 'skin');
      rig.bindLidUV(mesh);
    }
    await loadPaintUVRepair(mesh, folder, manifest.sha256, rig?.sha256 ?? null);
  } finally {
    vi.unstubAllGlobals();
  }
  const g = mesh.geometry;
  prepareAlarMapping(g);
  prepareSkinBoundary(g);
  prepareNeckSeam(g);
  scene.updateMatrixWorld(true);
  // Même normalisation que loadAvatarSurface : 18 unités pour la hauteur du domaine peignable.
  const bounds = new THREE.Box3(),
    position = g.getAttribute('position'),
    uv1 = g.getAttribute('uv1');
  for (let i = 0; i < position.count; i++) {
    if (uv1.getX(i) < 0 || uv1.getX(i) > 1 || uv1.getY(i) < 0 || uv1.getY(i) > 1) continue;
    bounds.expandByPoint(new THREE.Vector3().fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld));
  }
  const height = bounds.getSize(new THREE.Vector3()).y,
    centre = bounds.getCenter(new THREE.Vector3()),
    scale = 18 / height;
  scene.scale.setScalar(scale);
  scene.position
    .copy(centre)
    .multiplyScalar(-scale)
    .add(new THREE.Vector3(0, -0.6, 2));
  scene.updateMatrixWorld(true);
  const picker = new HairPicker(g, 1.5);
  mesh.raycast = (ray, hits) => picker.raycast(mesh, ray, hits);
  return {
    scene,
    mesh,
    rig,
    scale,
    repair: !!g.userData.paintUVRepair,
    repairError: g.userData.paintUVRepairError,
  };
}

/** Pose figée des yeux, comme l'étape Yeux : `settle()` du réalisateur, sans micro-vie. */
function applyPose(rig: FaceMotionRig | null, pose: 'open' | 'closed') {
  if (!rig) return;
  const director = new FaceMotionDirector(7);
  const weights = director.settle(1 / 60, {
    live: false,
    intensity: 0,
    pose: pose === 'closed' ? 'closed' : null,
    holdEyes: false,
    holdMouth: false,
  });
  rig.apply(Float32Array.from(weights));
}

function cameraFor(view: View, side: number) {
  const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 150);
  const at =
    view === 'side'
      ? {
          pos: new THREE.Vector3(24 * side, -3, 30),
          target: new THREE.Vector3(0, -3, 2),
        }
      : view === 'low'
        ? {
            pos: new THREE.Vector3(0, -16, 36),
            target: new THREE.Vector3(0, -6, 2),
          }
        : view === 'eyes'
          ? {
              pos: new THREE.Vector3(0, 3.5, 36),
              target: new THREE.Vector3(0, 2.5, 2),
            }
          : {
              pos: new THREE.Vector3(0, -0.6, 39),
              target: new THREE.Vector3(0, -0.6, 2),
            };
  camera.position.copy(at.pos);
  camera.lookAt(at.target);
  camera.updateMatrixWorld(true);
  return camera;
}

function makeStudio(mesh: THREE.Mesh, products: CosmeticProduct[]) {
  const g = mesh.geometry;
  const created = deferredLayersLook(createStudyLook(products));
  const look = paintMappingLook(wideBrowsLook(created), 'p1-regions-v9') as MakeupLook;
  for (const product of look.products)
    (look as { brushReserves: Record<string, number> }).brushReserves[product.id] = 0.65;
  const regions = new RegionMasks(canonical);
  const atlas = new PaintAtlas(ATLAS_SIZE, regions.mask(look), regions.gridsFor(look));
  atlas.configureSimulation(look);
  const studio = Object.assign(Object.create(Studio.prototype), {
    layerSession: new LayerSession(),
    face: canonical,
    regions,
    atlas,
    look,
    gpu: null,
    ioLocks: 0,
    layerJob: null,
    disposed: false,
    pointerId: null,
    press: 0,
    strokeStart: 0,
    segmentStart: 0,
    active: null,
    activeStampCount: 0,
    refilledPress: -1,
    strokeContinuation: null,
    redoStack: [],
    pressOf: new Map<string, number>(),
    pendingStroke: new PendingPointerStroke(),
    hoverReservations: new HoverReservations(),
    stabilizer: new StrokeStabilizer(),
    paintingFace: { strokeReleased: 0, glancePending: false, lipFinishAt: 0 },
    faceClock: { seconds: 0 },
    snapshot: { ready: true, error: null, uv: null },
    options: {
      productId: products[0]!.id,
      tool: 'deposit',
      brush: 'kabuki',
      brushAngle: 0,
      faceTarget: 'all',
      radius: 0.06,
      pressure: 0.8,
      flow: 1,
      brushLoad: 0.65,
      brushUnlimited: true,
      brushSymmetry: false,
      brushStabilization: 'off',
      paintMapping: 'skin-uv1-repair-v1',
      before: false,
    },
    // Même effet que AvatarSurface sur la géométrie réelle : la peinture lit les coordonnées qu'elle affiche.
    surface: {
      setPaintUVRepair: (enabled: boolean) => setPaintUVRepair(g, enabled),
      setSkinBoundary: (enabled: boolean) => {
        setSkinBoundary(g, enabled);
        setAlarMapping(g, enabled);
        setNeckSeam(g, enabled);
      },
      setBoundaryAccess: (enabled: boolean) => setBoundaryAccess(g, enabled),
      setOuterSkin: (_enabled: boolean, access: boolean) => {
        g.userData.outerSkinAccess = access;
      },
      setGroom: () => {},
    },
    emit() {},
    inspectGPU() {},
    updateHover() {},
  });
  return studio as unknown as {
    look: MakeupLook;
    atlas: PaintAtlas;
    options: Record<string, unknown>;
    press: number;
    pointerId: number | null;
    paintPointer: (e: PointerEvent, hit: null, at: number, frozenUV: CanonicalUV | null) => void;
    finishStroke: (keepContinuation?: boolean, keepTouch?: boolean) => void;
    syncSkinBoundary: () => void;
  };
}
type Harness = ReturnType<typeof makeStudio>;

interface Sample {
  uv: CanonicalUV | null;
  world: THREE.Vector3 | null;
  /** Sans coordonnée de peinture : région du masque sous l'UV1 du triangle touché, ou absence d'impact. */
  hole?: string;
}
/** Ancres projetées sur le visage affiché, puis glisser écran interpolé et lancer de rayon par échantillon. */
function trace(mesh: THREE.Mesh, anchors: CanonicalUV[], view: View) {
  const raycaster = new THREE.Raycaster();
  const points = anchors.map(uv => surfacePaintPoint(mesh, uv, false));
  const missing = points.filter(p => !p).length;
  const valid = points.filter((p): p is THREE.Vector3 => !!p);
  const side = Math.sign(valid.reduce((sum, p) => sum + p.x, 0)) || 1;
  const camera = cameraFor(view, side);
  const ndc = points.map(p => p?.clone().project(camera) ?? null);
  // Aller-retour par ancre : le rayon visé retrouve-t-il le même point et la même coordonnée ?
  const roundTrip = points.map((point, i) => {
    if (!point) return null;
    raycaster.setFromCamera(new THREE.Vector2(ndc[i]!.x, ndc[i]!.y), camera);
    const hit = raycaster.intersectObject(mesh, false)[0];
    const uv = hit ? surfacePaintUV(hit, false) : null;
    return {
      mm: hit ? (hit.point.distanceTo(point) / mesh.matrixWorld.getMaxScaleOnAxis()) * 10 : null,
      uv: uv ? Math.hypot(uv.u - anchors[i]!.u, uv.v - anchors[i]!.v) : null,
    };
  });
  const samples: Sample[] = [];
  for (let i = 0; i + 1 < ndc.length; i++) {
    const a = ndc[i],
      b = ndc[i + 1];
    if (!a || !b) continue;
    for (let k = 0; k < STEPS + (i + 2 === ndc.length ? 1 : 0); k++) {
      const t = k / STEPS;
      raycaster.setFromCamera(new THREE.Vector2(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t), camera);
      const hit = raycaster.intersectObject(mesh, false)[0];
      const uv = hit ? surfacePaintUV(hit, false) : null;
      const hole = uv
        ? undefined
        : !hit
          ? 'sans impact'
          : hit.uv1
            ? (regionAt(canonical, { u: hit.uv1.x, v: 1 - hit.uv1.y }, 'p1-regions-v9') ?? 'hors masque')
            : 'sans UV1';
      samples.push({
        uv,
        world: hit?.point.clone() ?? null,
        ...(hole ? { hole } : {}),
      });
    }
  }
  return { missing, roundTrip, samples, points, camera };
}

const pointer = { pointerType: 'mouse', pressure: 0.8 } as PointerEvent;
/** Vitesse constante sur la peau (90 mm/s), pas à l'écran : un raccourci de perspective ne fait pas un trait plus rapide. */
const SURFACE_SPEED_MM_PER_MS = 0.09;
function drag(studio: Harness, samples: Sample[], press: number, start: number, mmPerWorld: number) {
  studio.pointerId = 1;
  studio.press = press;
  let at = start;
  samples.forEach((sample, i) => {
    const previous = samples[i - 1]?.world;
    if (i)
      at +=
        previous && sample.world
          ? Math.min(48, Math.max(4, (previous.distanceTo(sample.world) * mmPerWorld) / SURFACE_SPEED_MM_PER_MS))
          : 16;
    studio.paintPointer(pointer, null, at, sample.uv);
  });
  studio.finishStroke();
  studio.pointerId = null;
}

const cellOf = (uv: CanonicalUV) => {
  const x = Math.min(ATLAS_SIZE - 1, Math.max(0, Math.floor(uv.u * ATLAS_SIZE))),
    y = Math.min(ATLAS_SIZE - 1, Math.max(0, Math.floor((1 - uv.v) * ATLAS_SIZE)));
  return y * ATLAS_SIZE + x;
};
const codeOf = (region: FaceRegion) => REGION_IDS.indexOf(region) + 1;
const regionOfCode = (code: number) => (code ? (REGION_IDS[code - 1] as FaceRegion) : null);
/** Couverture d'un texel : film pigmenté, ou baisse de la rugosité (gloss incolore). */
function coverage(atlas: PaintAtlas, look: MakeupLook) {
  atlas.compose(look, undefined, undefined, true, 'pigment-km-v1');
  const { color, surface } = atlas as unknown as {
    color: Uint8Array;
    surface: Uint8Array;
  };
  const out = new Uint8Array(ATLAS_SIZE * ATLAS_SIZE);
  for (let i = 0; i < out.length; i++) out[i] = Math.max(color[i * 4 + 3]!, 255 - surface[i * 4 + 2]!);
  return out;
}
function forbiddenTexels(cover: Uint8Array, mask: Uint8Array, allowed: ReadonlySet<FaceRegion>) {
  let forbidden = 0,
    covered = 0;
  const forbiddenByRegion: Record<string, number> = {};
  for (let i = 0; i < cover.length; i++) {
    if (cover[i]! <= 2) continue;
    covered++;
    const region = regionOfCode(mask[i]!);
    if (!region || !allowed.has(region)) {
      forbidden++;
      forbiddenByRegion[region ?? 'ouverture'] = (forbiddenByRegion[region ?? 'ouverture'] ?? 0) + 1;
    }
  }
  return { forbidden, covered, forbiddenByRegion };
}
/** Échantillons peints dont la couverture tombe sous le quart de la médiane du tracé, hors deux échantillons à chaque bout. */
function coverageGaps(cover: Uint8Array, samples: Sample[], mask: Uint8Array, allowed: ReadonlySet<FaceRegion>) {
  const painted = samples.filter(s => s.uv && allowed.has(regionOfCode(mask[cellOf(s.uv)]!) ?? ('none' as FaceRegion)));
  const values = painted.map(s => cover[cellOf(s.uv!)]!);
  const median = quantile(values, 0.5) ?? 0;
  const interior = values.slice(2, -2);
  return {
    painted,
    median,
    interior,
    gaps: interior.filter(v => v < 0.25 * median).length,
  };
}
const conserved = (atlas: PaintAtlas) =>
  atlas.materialTotals().released +
  atlas.mass() +
  [...atlas.brushFields.values()].reduce((sum, f) => sum + f.reduce((a, b) => a + b, 0), 0);

const quantile = (values: number[], q: number) => {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))]!;
};

describe('OP-07 · fidélité d’un visage à l’autre (CPU)', () => {
  afterAll(() => {
    mkdirSync('output/op07', { recursive: true });
    writeFileSync('output/op07/cpu-node.json', JSON.stringify(report, null, 2));
  });

  it.each(METAHUMAN_FACES)(
    '$label : dix trajectoires sans dépôt interdit, transitions continues et estompes conservatives',
    async ({ id }) => {
      const { scene, mesh, rig, repair, repairError } = await loadFace(id);
      const mmPerWorld = 10 / mesh.matrixWorld.getMaxScaleOnAxis();
      const faceReport: Record<string, unknown> = {
        repair,
        repairError: repairError ?? null,
      };
      (report.faces as Record<string, unknown>)[id] = faceReport;
      const maps = new Map<string, Uint8Array>();
      const masses = new Map<string, number>();
      const anchorsWorld = new Map<string, (THREE.Vector3 | null)[]>();
      const trajectories: Record<string, unknown> = {};
      faceReport.trajectories = trajectories;
      let forbiddenTotal = 0,
        gapTotal = 0,
        holeTotal = 0,
        missingAnchors = 0;
      try {
        for (const traj of OP07_TRAJECTORIES) {
          applyPose(rig, traj.pose);
          const [product] = applicationKit([traj.product]);
          const studio = makeStudio(mesh, [product!]);
          Object.assign(studio.options, {
            productId: product!.id,
            brush: traj.brush,
            radius: traj.radius,
          });
          studio.syncSkinBoundary();
          const { missing, roundTrip, samples, points } = trace(mesh, traj.anchors, traj.view);
          anchorsWorld.set(
            traj.id,
            points.map(p => (p ? mesh.worldToLocal(p.clone()) : null)),
          );
          missingAnchors += missing;
          drag(studio, samples, 1, 0, mmPerWorld);
          const look = studio.look;
          if (id === 'makeup-neutral')
            neutralSamples.set(
              traj.id,
              look.strokes.flatMap(stroke => stroke.samples.map(sample => sample.uv)),
            );
          // 1. Régions interdites : calques hors des régions permises et texels couverts hors région permise.
          const allowed = new Set<FaceRegion>(product!.allowedRegions);
          if (allowed.has('neck')) allowed.add('outerSkin');
          const strayLayers = look.layers.filter(layer => !allowed.has(layer.region)).map(layer => layer.region);
          const cover = coverage(studio.atlas, look);
          const mask = studio.atlas.mask;
          const { forbidden, covered, forbiddenByRegion } = forbiddenTexels(cover, mask, allowed);
          forbiddenTotal += forbidden + strayLayers.length;
          // 2. Continuité : couverture sous chaque échantillon peint, comparée à la médiane du tracé.
          const { painted, median, interior, gaps } = coverageGaps(cover, samples, mask, allowed);
          gapTotal += gaps;
          // Contrôles négatifs, une fois : les deux détecteurs signalent un défaut fabriqué.
          if (id === 'makeup-neutral' && traj.id === 'T09') {
            const lipsOnly = new Set<FaceRegion>(['upperLip', 'lowerLip']);
            expect(
              forbiddenTexels(cover, mask, lipsOnly).forbidden,
              'témoin : fond de teint jugé comme un rouge',
            ).toBeGreaterThan(0);
            const holed = cover.slice();
            for (const sample of painted.slice(10, 13)) holed[cellOf(sample.uv!)] = 0;
            expect(coverageGaps(holed, samples, mask, allowed).gaps, 'témoin : trois texels vidés').toBe(3);
          }
          const pickHoles = samples.filter(s => !s.uv).length;
          const holes = samples.flatMap((s, i) => (s.hole ? [`${i}:${s.hole}`] : []));
          // Un trou n'est un défaut que si le triangle touché appartient à une région permise.
          const allowedHoles = samples.filter(s => s.hole && allowed.has(s.hole as FaceRegion)).length;
          holeTotal += allowedHoles;
          if ((process.env.OP07_DUMP ?? '').split(',').includes(`${id}:${traj.id}`))
            console.log(
              `${id}:${traj.id}`,
              samples
                .map((s, i) => {
                  if (!s.uv) return `${i}:—`;
                  const c = cellOf(s.uv);
                  return `${i}:${s.uv.u.toFixed(3)},${s.uv.v.toFixed(3)}:${regionOfCode(mask[c]!) ?? 0}:${cover[c]}`;
                })
                .join(' '),
            );
          const sampleRegions: Record<string, number> = {};
          for (const s of samples) {
            const key = s.uv ? (regionOfCode(mask[cellOf(s.uv)]!) ?? 'code0') : 'sansUV';
            sampleRegions[key] = (sampleRegions[key] ?? 0) + 1;
          }
          maps.set(traj.id, cover);
          masses.set(traj.id, studio.atlas.mass());
          trajectories[traj.id] = {
            label: traj.label,
            product: product!.id,
            pose: traj.pose,
            anchorsMissing: missing,
            roundTripMm: roundTrip.map(r => (r?.mm == null ? null : +r.mm.toFixed(3))),
            occludedAnchors: roundTrip.filter(r => r && (r.mm == null || r.mm > 1)).length,
            roundTripUV: roundTrip.map(r => (r?.uv == null ? null : +r.uv.toFixed(5))),
            samples: samples.length,
            pickHoles,
            holes,
            allowedHoles,
            sampleRegions,
            paintedSamples: painted.length,
            strokes: look.strokes.length,
            layers: [...new Set(look.layers.map(layer => layer.region))],
            strayLayers,
            coveredTexels: covered,
            forbiddenTexels: forbidden,
            forbiddenByRegion,
            coverageMedian: median,
            coverageMin: interior.length ? Math.min(...interior) : null,
            gaps,
            mass: +studio.atlas.mass().toExponential(6),
          };
        }
        applyPose(rig, 'open');

        // 3. Symétrie : anatomique (ancres miroir, millimètres) et dépôts miroir (IoU de couverture, masse).
        const symmetry: Record<string, unknown> = {};
        const mainCodes = new Set(MAIN_FACE.map(codeOf));
        const mask = new RegionMasks(canonical).mask(
          paintMappingLook(
            wideBrowsLook(deferredLayersLook(createStudyLook(applicationKit(['fond-teint-dore'])))),
            'p1-regions-v9',
          ) as MakeupLook,
        );
        for (const [a, b] of MIRRORED_PAIRS) {
          const pa = anchorsWorld.get(a)!,
            pb = anchorsWorld.get(b)!;
          const offsets = pa.flatMap((p, i) => {
            const q = pb[i];
            return p && q ? [Math.hypot(p.x + q.x, p.y - q.y, p.z - q.z) * 10] : [];
          });
          const ma = maps.get(a)!,
            mb = maps.get(b)!;
          let inter = 0,
            union = 0;
          for (let y = 0; y < ATLAS_SIZE; y++)
            for (let x = 0; x < ATLAS_SIZE; x++) {
              const i = y * ATLAS_SIZE + x,
                j = y * ATLAS_SIZE + (ATLAS_SIZE - 1 - x);
              if (!mainCodes.has(mask[i]!)) continue;
              const ca = ma[i]! > 8,
                cb = mb[j]! > 8;
              if (ca || cb) union++;
              if (ca && cb) inter++;
            }
          const massA = masses.get(a)!,
            massB = masses.get(b)!;
          symmetry[`${a}/${b}`] = {
            anchorMirrorMm: offsets.map(v => +v.toFixed(2)),
            coverageIoU: union ? +(inter / union).toFixed(4) : null,
            massRatio: +(Math.min(massA, massB) / Math.max(massA, massB)).toFixed(4),
          };
        }
        faceReport.symmetry = symmetry;

        // 4. Dix estompes sans apport après un dépôt, par famille de produit.
        const blends: Record<string, unknown> = {};
        for (const blend of BLEND_CASES) {
          const [product] = applicationKit([blend.product]);
          const studio = makeStudio(mesh, [product!]);
          Object.assign(studio.options, {
            productId: product!.id,
            brush: blend.brush,
            radius: blend.radius,
          });
          studio.syncSkinBoundary();
          const { samples } = trace(mesh, blend.anchors, blend.view);
          drag(studio, samples, 1, 0, mmPerWorld);
          const deposited = conserved(studio.atlas);
          Object.assign(studio.options, { tool: 'smudge', brush: 'blending' });
          for (let pass = 0; pass < 10; pass++)
            drag(studio, pass % 2 ? [...samples].reverse() : samples, 2 + pass, 2000 + pass * 4000, mmPerWorld);
          const after = conserved(studio.atlas);
          const blendStrokes = studio.look.strokes.filter(stroke => stroke.mode === 'smudge').length;
          blends[blend.family] = {
            product: product!.id,
            deposited: +deposited.toExponential(6),
            afterTenBlends: +after.toExponential(6),
            relativeDrift: deposited ? +((after - deposited) / deposited).toExponential(4) : null,
            blendStrokes,
            fieldMass: +studio.atlas.mass().toExponential(6),
          };
          expect(deposited, `${blend.family} : dépôt initial`).toBeGreaterThan(0);
          expect(blendStrokes, `${blend.family} : gestes d’estompe`).toBeGreaterThanOrEqual(10);
          expect(Math.abs(after - deposited) / deposited, `${blend.family} : bilan de masse`).toBeLessThanOrEqual(0.02);
        }
        faceReport.blends = blends;

        // 5. Look du visage Neutre projeté ici sans repeindre, et sur le canonique (seconde topologie).
        if (neutralSamples.size) {
          const projection: Record<string, unknown> = {};
          // Toutes les coordonnées de peinture d'une étude récente : correctif, bords, raccords et peau périphérique.
          const g = mesh.geometry;
          setPaintUVRepair(g, true);
          setSkinBoundary(g, true);
          setAlarMapping(g, true);
          setNeckSeam(g, true);
          setBoundaryAccess(g, true);
          g.userData.outerSkinAccess = true;
          for (const traj of OP07_TRAJECTORIES) {
            applyPose(rig, traj.pose);
            const uvs = (neutralSamples.get(traj.id) ?? []).filter((_, i) => i % 3 === 0);
            let onFace = 0,
              onCanonical = 0,
              canonicalCandidates = 0;
            for (const uv of uvs) {
              if (surfacePaintPoint(mesh, uv, false)) onFace++;
              const region = regionOfCode(mask[cellOf(uv)]!);
              if (region && region !== 'neck' && region !== 'outerSkin') {
                canonicalCandidates++;
                if (canonicalPoint(canonical, uv)) onCanonical++;
              }
            }
            projection[traj.id] = {
              samples: uvs.length,
              onFace,
              canonicalCandidates,
              onCanonical,
            };
            expect(onFace, `${traj.id} : projection du look Neutre`).toBe(uvs.length);
            expect(onCanonical, `${traj.id} : projection sur le canonique`).toBe(canonicalCandidates);
          }
          applyPose(rig, 'open');
          faceReport.projection = projection;
        }

        faceReport.summary = {
          forbiddenTotal,
          gapTotal,
          holeTotal,
          missingAnchors,
        };
        expect(missingAnchors, 'ancres sans point sur ce visage').toBe(0);
        expect(forbiddenTotal, 'dépôts dans une région interdite').toBe(0);
        expect(gapTotal, 'baisses de couverture le long des transitions autorisées').toBe(0);
        expect(holeTotal, 'échantillons sans coordonnée sur une région permise').toBe(0);
      } finally {
        scene.traverse(object => {
          if (object instanceof THREE.Mesh) object.geometry.dispose();
        });
      }
    },
    600_000,
  );
});

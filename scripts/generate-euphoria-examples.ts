// Génère les exemples 3D de l'Atelier FX (quatre looks Euphoria et « Éclats de verre » ; MakeupLook v0.25.0 +
// Atelier FX + strass face-gems-v1 + pochoirs brush-stencil-v1) depuis `apps/web-studio/src/data/look-templates.json`
// et vérifie chaque fichier par `parseLook`, rejeu `PaintAtlas` (`replayFilmTimelineAsync` + `compose`) et chapitres
// `style-replay`. `STYLES=id1,id2` limite la génération à ces exemples (les autres fichiers restent intacts).
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  CATALOG,
  addFaceGems,
  catalogEntry,
  cellTable,
  compatibleSurfaceLayers,
  createStudyLook,
  deferredLayersLook,
  faceGem,
  lookFxProfile,
  makeupFxLook,
  regionCells,
  skinApplicationProduct,
  studyCapacity,
  withProductLayers,
  type BrushStroke,
  type CosmeticProduct,
  type FaceGemKind,
  type FaceGemSize,
  type FaceRegion,
  type MakeupLook,
  type StencilShape,
  type StrokeSample,
} from '../packages/domain/src';
import { creativeEntry } from '../packages/domain/src/creative-catalog';
import { wideBrowsLook } from '../packages/domain/src/outer-skin';
import { parseLook } from '../packages/domain/src/parse-look';
import { isContactBrush } from '../packages/domain/src/brush-contact';
import { parseCanonicalOBJ, regionClassifier } from '../packages/face-canonical/src/model';
import { PaintAtlas } from '../packages/paint-engine/src/atlas';
import { replayFilmTimelineAsync } from '../packages/paint-engine/src/film';
import { RegionMasks } from '../apps/web-studio/src/region-masks';
import { brushPreset, recommendedBrush } from '../apps/web-studio/src/brush-presets';
import { lookPrefix, replayChapters } from '../apps/web-studio/src/style-replay';

type UV = [number, number];
interface Zone {
  mirror?: boolean;
  pose?: string;
  surface?: string;
  regions?: FaceRegion[];
  faceTarget?: string;
  paths: UV[][];
  pathRadii?: number[];
  zigzag?: { turns?: number; amplitudePx?: number; reach?: number };
}
interface RecipeStep {
  product: string;
  zones: string[];
  radius: number;
  coats: number;
  tool: 'deposit' | 'smudge';
  brush?: string;
  settings?: { pressure?: number; flow?: number; brushLoad?: number };
  /** Pochoir graphique (brush-contact-v3) : retourné sur les chemins miroirs. */
  stencil?: StencilShape;
}
interface Template {
  id: string;
  label: string;
  steps: RecipeStep[];
}
interface GemSpec {
  kind: FaceGemKind;
  size: FaceGemSize;
  u: number;
  v: number;
  twist?: number;
  mirror?: boolean;
}
interface FxEnhancement {
  steps: RecipeStep[];
  gems: GemSpec[];
}

const STYLE_IDS = [
  'euphoria-glitter-tears',
  'euphoria-neon-liner',
  'euphoria-rhinestone-cat',
  'euphoria-chrome-pearls',
  'eclats-de-verre',
  'larmes-de-verre',
] as const;
type StyleId = (typeof STYLE_IDS)[number];

const FX_ENHANCEMENTS: Record<StyleId, FxEnhancement> = {
  'euphoria-glitter-tears': {
    steps: [
      {
        product: 'paillettes-festival-or',
        zones: ['euphoria_larmes_halo', 'euphoria_larmes_coulees'],
        radius: 0.009,
        coats: 2,
        tool: 'deposit',
        brush: 'shader',
        settings: { pressure: 0.78, flow: 0.9, brushLoad: 0.8 },
      },
      {
        product: 'paillettes-galaxie',
        zones: ['paupiere_voile', 'coin_interne'],
        radius: 0.012,
        coats: 1,
        tool: 'deposit',
        brush: 'shader',
        settings: { pressure: 0.62, flow: 0.78, brushLoad: 0.68 },
      },
    ],
    gems: [
      // Cascade centrale de larmes cristal sous les yeux
      { kind: 'crystal', size: 'M', u: 0.345, v: 0.588, twist: 0, mirror: true },
      { kind: 'crystal', size: 'S', u: 0.343, v: 0.568, twist: 0.2, mirror: true },
      { kind: 'crystal', size: 'S', u: 0.341, v: 0.548, twist: -0.15, mirror: true },
      { kind: 'star', size: 'S', u: 0.34, v: 0.528, twist: 0.3, mirror: true },
      // Traînée interne et externe
      { kind: 'crystal', size: 'S', u: 0.372, v: 0.588, twist: 0.1, mirror: true },
      { kind: 'crystal', size: 'S', u: 0.374, v: 0.564, twist: -0.2, mirror: true },
      { kind: 'crystal', size: 'S', u: 0.318, v: 0.59, twist: 0.15, mirror: true },
      { kind: 'star', size: 'S', u: 0.314, v: 0.566, twist: -0.25, mirror: true },
    ],
  },
  'euphoria-neon-liner': {
    steps: [
      {
        product: 'fard-neon-rose-uv',
        zones: ['paupiere_mobile', 'euphoria_creux_graphique'],
        radius: 0.015,
        coats: 2,
        tool: 'deposit',
        brush: 'shader',
        settings: { pressure: 0.72, flow: 0.85, brushLoad: 0.74 },
      },
      {
        product: 'eyeliner-neon-uv',
        zones: ['euphoria_liner_interne', 'euphoria_liner_flottant'],
        radius: 0.0045,
        coats: 2,
        tool: 'deposit',
        brush: 'liner',
        settings: { pressure: 0.85, flow: 0.85, brushLoad: 0.78 },
      },
      {
        product: 'fard-duochrome-emeraude',
        zones: ['ras_cils_inf'],
        radius: 0.007,
        coats: 1,
        tool: 'deposit',
        brush: 'liner',
        settings: { pressure: 0.68, flow: 0.78, brushLoad: 0.68 },
      },
    ],
    gems: [
      // Accents graphiques étoiles + cristaux au coin interne et à la pointe externe
      { kind: 'star', size: 'S', u: 0.422, v: 0.612, twist: 0.2, mirror: true },
      { kind: 'crystal', size: 'S', u: 0.394, v: 0.672, twist: 0, mirror: true },
      { kind: 'star', size: 'M', u: 0.268, v: 0.664, twist: -0.2, mirror: true },
      { kind: 'crystal', size: 'S', u: 0.252, v: 0.648, twist: 0.1, mirror: true },
      { kind: 'crystal', size: 'S', u: 0.332, v: 0.688, twist: 0.3, mirror: true },
    ],
  },
  'euphoria-rhinestone-cat': {
    steps: [
      {
        product: 'paillettes-galaxie',
        zones: ['euphoria_cat_prune', 'smoky_aile'],
        radius: 0.013,
        coats: 2,
        tool: 'deposit',
        brush: 'shader',
        settings: { pressure: 0.7, flow: 0.82, brushLoad: 0.72 },
      },
      {
        product: 'highlighter-multichrome-aurore',
        zones: ['coin_interne', 'dy_os_sourcil'],
        radius: 0.01,
        coats: 1,
        tool: 'deposit',
        brush: 'shader',
        settings: { pressure: 0.62, flow: 0.76, brushLoad: 0.65 },
      },
    ],
    gems: [
      // Éclat coin interne
      { kind: 'crystal', size: 'M', u: 0.421, v: 0.613, twist: 0, mirror: true },
      // Arche de strass cristal suivant le creux de paupière jusqu'à l'aile cat-eye
      { kind: 'crystal', size: 'S', u: 0.392, v: 0.668, twist: 0.1, mirror: true },
      { kind: 'crystal', size: 'S', u: 0.368, v: 0.68, twist: 0.15, mirror: true },
      { kind: 'crystal', size: 'M', u: 0.342, v: 0.686, twist: 0, mirror: true },
      { kind: 'crystal', size: 'S', u: 0.316, v: 0.684, twist: -0.1, mirror: true },
      { kind: 'crystal', size: 'S', u: 0.292, v: 0.675, twist: -0.15, mirror: true },
      { kind: 'crystal', size: 'M', u: 0.27, v: 0.663, twist: 0.2, mirror: true },
      { kind: 'crystal', size: 'S', u: 0.252, v: 0.65, twist: -0.2, mirror: true },
      // Éclats sous l'arcade sourcilière
      { kind: 'crystal', size: 'S', u: 0.322, v: 0.706, twist: 0, mirror: true },
      { kind: 'crystal', size: 'S', u: 0.295, v: 0.701, twist: 0.1, mirror: true },
    ],
  },
  'euphoria-chrome-pearls': {
    steps: [
      {
        product: 'highlighter-multichrome-aurore',
        zones: ['paupiere_mobile', 'dy_os_sourcil', 'haut_pommette'],
        radius: 0.014,
        coats: 2,
        tool: 'deposit',
        brush: 'shader',
        settings: { pressure: 0.66, flow: 0.8, brushLoad: 0.68 },
      },
      {
        product: 'paillettes-galaxie',
        zones: ['centre_paupiere', 'coin_interne'],
        radius: 0.011,
        coats: 1,
        tool: 'deposit',
        brush: 'shader',
        settings: { pressure: 0.56, flow: 0.72, brushLoad: 0.6 },
      },
    ],
    gems: [
      // Collier de perles nacrées au coin interne, sur l'arche du creux et vers la tempe
      { kind: 'pearl', size: 'M', u: 0.421, v: 0.614, twist: 0, mirror: true },
      { kind: 'pearl', size: 'S', u: 0.395, v: 0.666, twist: 0, mirror: true },
      { kind: 'pearl', size: 'S', u: 0.37, v: 0.679, twist: 0, mirror: true },
      { kind: 'pearl', size: 'M', u: 0.343, v: 0.684, twist: 0, mirror: true },
      { kind: 'pearl', size: 'S', u: 0.316, v: 0.682, twist: 0, mirror: true },
      { kind: 'pearl', size: 'S', u: 0.292, v: 0.673, twist: 0, mirror: true },
      { kind: 'pearl', size: 'M', u: 0.272, v: 0.659, twist: 0, mirror: true },
      { kind: 'pearl', size: 'S', u: 0.254, v: 0.648, twist: 0, mirror: true },
      { kind: 'pearl', size: 'S', u: 0.308, v: 0.705, twist: 0, mirror: true },
    ],
  },
  // Paillettes de studio (vidéo Three.js WebGPU) : paillettes fines sur la paupière, glass irisé mouillé sous l'œil et
  // sur la pommette (duochrome-gloss-v1), constellation dorée au pochoir au-dessus de la queue du sourcil, strass cristal.
  'eclats-de-verre': {
    steps: [
      {
        product: 'paillettes-galaxie',
        zones: ['paupiere_mobile', 'paupiere_voile', 'coin_interne'],
        radius: 0.012,
        coats: 2,
        tool: 'deposit',
        brush: 'shader',
        settings: { pressure: 0.68, flow: 0.84, brushLoad: 0.72 },
      },
      {
        product: 'highlighter-glass-irise',
        zones: ['euphoria_larmes_halo', 'haut_pommette'],
        radius: 0.014,
        coats: 2,
        tool: 'deposit',
        brush: 'shader',
        settings: { pressure: 0.62, flow: 0.8, brushLoad: 0.66 },
      },
      {
        product: 'paillettes-festival-or',
        zones: ['eclats_pochoir'],
        radius: 0.028,
        coats: 2,
        tool: 'deposit',
        brush: 'shader',
        stencil: 'constellation',
        settings: { pressure: 0.8, flow: 0.9, brushLoad: 0.8 },
      },
    ],
    gems: [
      // Éclat au coin interne et rappel sous le centre de l'œil
      { kind: 'crystal', size: 'M', u: 0.421, v: 0.613, twist: 0, mirror: true },
      { kind: 'crystal', size: 'S', u: 0.345, v: 0.588, twist: 0.2, mirror: true },
      // Arc de strass sous le coin externe, remontant vers la tempe
      { kind: 'crystal', size: 'S', u: 0.3, v: 0.6, twist: -0.1, mirror: true },
      { kind: 'crystal', size: 'S', u: 0.284, v: 0.612, twist: 0.15, mirror: true },
      { kind: 'crystal', size: 'M', u: 0.271, v: 0.628, twist: 0, mirror: true },
      { kind: 'crystal', size: 'S', u: 0.262, v: 0.646, twist: -0.2, mirror: true },
    ],
  },
  // Paillettes de studio en gros plan (vidéo de cl0ne2k, 18 décembre) : semis dense de paillettes argent-violet sous les
  // yeux et sur le haut des pommettes, paupières pailletées, reflets irisés mouillés en traînées (duochrome-gloss-v1),
  // perles posées comme des piercings.
  'larmes-de-verre': {
    steps: [
      {
        product: 'paillettes-holo-argent',
        zones: ['verre_larmes'],
        radius: 0.012,
        coats: 2,
        tool: 'deposit',
        // Pinceau rond : le pinceau plat (« shader », aspect 0,37) laissait une rayure par passage.
        brush: 'blending',
        settings: { pressure: 0.78, flow: 0.9, brushLoad: 0.8 },
      },
      {
        product: 'paillettes-galaxie',
        zones: ['paupiere_mobile', 'paupiere_voile', 'coin_interne'],
        radius: 0.012,
        coats: 2,
        tool: 'deposit',
        brush: 'blending',
        settings: { pressure: 0.68, flow: 0.84, brushLoad: 0.72 },
      },
      {
        product: 'highlighter-glass-irise',
        zones: ['verre_reflet', 'euphoria_larmes_halo'],
        radius: 0.01,
        coats: 2,
        tool: 'deposit',
        brush: 'shader',
        settings: { pressure: 0.62, flow: 0.8, brushLoad: 0.66 },
      },
    ],
    gems: [
      // Perles au-dessus de la queue du sourcil, au coin interne, sous le coin externe et sur l'arête du nez.
      { kind: 'pearl', size: 'S', u: 0.292, v: 0.742, twist: 0, mirror: true },
      { kind: 'pearl', size: 'S', u: 0.421, v: 0.613, twist: 0, mirror: true },
      { kind: 'pearl', size: 'S', u: 0.292, v: 0.606, twist: 0, mirror: true },
      { kind: 'pearl', size: 'S', u: 0.5, v: 0.6, twist: 0 },
    ],
  },
};

const recipes = JSON.parse(readFileSync(resolve('apps/web-studio/src/data/look-templates.json'), 'utf8')) as {
  zones: Record<string, Zone>;
  templates: Template[];
};
const face = parseCanonicalOBJ(
  readFileSync(resolve('apps/web-studio/public/assets/canonical/canonical_face_model.obj'), 'utf8'),
);
const classify = regionClassifier(face, 'p1-regions-v8');
const regionMasks = new RegionMasks(face);

function lookupProduct(id: string): CosmeticProduct {
  const entry = catalogEntry(id) ?? creativeEntry(id);
  if (!entry) throw new Error(`Produit introuvable dans les catalogues : ${id}`);
  return skinApplicationProduct(entry.product);
}

function resamplePolyline(path: readonly UV[], stepUV: number, zigzag?: Zone['zigzag']): StrokeSample[] {
  const pts: UV[] = [];
  if (path.length === 1) {
    pts.push(path[0]!);
  } else {
    for (let i = 0; i + 1 < path.length; i++) {
      const [ax, ay] = path[i]!;
      const [bx, by] = path[i + 1]!;
      const dist = Math.hypot(bx - ax, by - ay);
      const segments = Math.max(2, Math.min(18, Math.ceil(dist / stepUV)));
      for (let k = i === 0 ? 0 : 1; k <= segments; k++) {
        const t = k / segments;
        pts.push([ax + (bx - ax) * t, ay + (by - ay) * t]);
      }
    }
  }
  if (zigzag && pts.length >= 4) {
    const turns = zigzag.turns ?? 4;
    const reach = zigzag.reach ?? 0.3;
    const a = pts[0]!;
    const b = pts.at(-1)!;
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    const amp = 0.0008;
    for (let i = 1; i < Math.floor(pts.length * reach); i++) {
      const side = (i % 2 ? 1 : -1) * Math.sin((i / Math.max(1, turns)) * Math.PI);
      pts[i] = [pts[i]![0] + nx * amp * side, pts[i]![1] + ny * amp * side];
    }
  }
  return pts.map(([u, v], index) => ({
    uv: { u: Number(u.toFixed(6)), v: Number(v.toFixed(6)) },
    pressure: 0.5,
    angleRad: 0,
    tMs: index * 18,
    simulationTick: 0,
  }));
}

function ensureProduct(look: MakeupLook, product: CosmeticProduct): MakeupLook {
  if (look.products.some(entry => entry.id === product.id)) return look;
  return {
    ...look,
    products: [...look.products, structuredClone(product)],
    brushReserves: { ...look.brushReserves, [product.id]: 0.65 },
  } as MakeupLook;
}

function resolveBrush(product: CosmeticProduct, requested?: string) {
  const preset = (requested ? brushPreset(requested) : undefined) ?? recommendedBrush(product);
  const brushId = isContactBrush(preset.id) ? preset.id : recommendedBrush(product).id;
  if (!isContactBrush(brushId)) throw new Error(`Applicateur sans contact : ${brushId}`);
  return { id: brushId, settings: preset.settings };
}

function regionsTouchedByPath(product: CosmeticProduct, path: readonly UV[], zone: Zone): FaceRegion[] {
  const found = new Set<FaceRegion>();
  if (zone.surface === 'eyelashes') {
    for (const region of zone.regions ?? []) {
      if (product.allowedRegions.includes(region)) found.add(region);
    }
    return [...found];
  }
  for (const [u, v] of path) {
    const region = classify({ u, v });
    if (region && product.allowedRegions.includes(region)) found.add(region);
  }
  // Ajoute les régions déclarées si un segment survole la frontière entre deux points
  for (const region of zone.regions ?? []) {
    if (product.allowedRegions.includes(region) && found.size === 0) found.add(region);
  }
  return [...found];
}

async function generateLook(id: StyleId) {
  const template = recipes.templates.find(entry => entry.id === id);
  if (!template) throw new Error(`Template absent : ${id}`);
  const enhancement = FX_ENHANCEMENTS[id];

  const defaultProducts = CATALOG.defaultKit.map(pid => skinApplicationProduct(catalogEntry(pid)!.product));
  let look: MakeupLook = makeupFxLook(wideBrowsLook(deferredLayersLook(createStudyLook(defaultProducts))));
  look.id = `lot41b-${id}`;
  look.title = template.label;
  look.createdAt = '2026-12-06T17:00:00.000Z';

  const allSteps: RecipeStep[] = [...template.steps, ...enhancement.steps];
  let strokeCounter = 0;

  for (const step of allSteps) {
    const product = lookupProduct(step.product);
    look = ensureProduct(look, product);
    const brush = resolveBrush(product, step.brush);
    const pressure = step.settings?.pressure ?? brush.settings.pressure;
    const flow = step.settings?.flow ?? brush.settings.flow;
    const load = step.settings?.brushLoad ?? brush.settings.brushLoad;
    const isMascara = product.surfaceCosmetic?.kind === 'mascara';
    const isBrow = !!product.browCosmetic;
    const isLip = product.application?.zone === 'lips';

    for (let coat = 0; coat < step.coats; coat++) {
      for (const zoneName of step.zones) {
        const zone = recipes.zones[zoneName];
        if (!zone) throw new Error(`Zone inconnue : ${zoneName}`);
        const rawPaths = zone.mirror
          ? [...zone.paths, ...zone.paths.map(path => path.map(([u, v]) => [1 - u, v] as UV))]
          : zone.paths;

        for (let pathIdx = 0; pathIdx < rawPaths.length; pathIdx++) {
          const path = rawPaths[pathIdx]!;
          const radiusUV = Math.max(
            0.002,
            Math.min(0.12, zone.pathRadii?.[pathIdx % zone.paths.length] ?? step.radius),
          );
          const mirrored = pathIdx >= zone.paths.length;
          const touched = regionsTouchedByPath(product, path, zone);
          if (!touched.length) continue;

          const missing = touched.filter(
            region => !look.layers.some(layer => layer.productId === product.id && layer.region === region),
          );
          if (missing.length) {
            look = withProductLayers(look, product, missing);
          }

          const primaryRegion = touched[0]!;
          const primaryLayer = look.layers.find(
            layer => layer.productId === product.id && layer.region === primaryRegion,
          );
          if (!primaryLayer) throw new Error(`Calque introuvable : ${product.id} / ${primaryRegion}`);

          const stepUV = isMascara ? 0.0012 : radiusUV < 0.01 ? 0.0035 : radiusUV < 0.025 ? 0.006 : 0.018;
          const samples = resamplePolyline(path, stepUV, zone.zigzag).map(sample => ({
            ...sample,
            pressure: Number(pressure.toFixed(4)),
          }));
          strokeCounter++;
          const strokeId = `${id}-s${String(strokeCounter).padStart(3, '0')}`;

          if (isMascara) {
            const stroke: BrushStroke = {
              id: strokeId,
              layerId: primaryLayer.id,
              mode: 'deposit',
              applicator: 'precision-tip',
              radiusUV,
              load,
              seed: product.parameters.seed,
              samples,
              material: { model: 'surface-film-v1' },
              grooming: { model: 'fiber-groom-v3' },
              contact: {
                model: 'brush-contact-v1',
                brush: 'spoolie',
                target: primaryRegion,
              },
              transfer: {
                model: 'finite-brush-v1',
                flow,
                profile: 'mascara-root-tip-v1',
              },
            };
            look.strokes.push(stroke);
            continue;
          }

          if (isBrow) {
            const stroke: BrushStroke = {
              id: strokeId,
              layerId: primaryLayer.id,
              mode: 'deposit',
              applicator: 'precision-tip',
              radiusUV,
              load,
              seed: product.parameters.seed,
              samples,
              material: { model: 'surface-film-v1' },
              contact: {
                model: 'brush-contact-v2',
                brush: 'brow-pencil',
                target: 'all',
              },
              transfer: {
                model: 'finite-brush-v2',
                flow,
              },
            };
            look.strokes.push(stroke);
            continue;
          }

          const compatLayers = compatibleSurfaceLayers(look, product, primaryRegion).map(layer => layer.id);
          const surface = {
            model: 'continuous-skin-v1' as const,
            response: 'cosmetic-surface-v1' as const,
            layerIds: compatLayers,
            ...(isLip ? {} : { boundary: 'skin-boundary-v1' as const }),
          };

          if (step.tool === 'smudge') {
            const stroke: BrushStroke = {
              id: strokeId,
              layerId: primaryLayer.id,
              mode: 'smudge',
              applicator: 'precision-tip',
              radiusUV,
              load,
              seed: product.parameters.seed,
              samples,
              material: { model: 'surface-film-v1' },
              surface,
              contact: {
                model: 'brush-contact-v2',
                brush: brush.id,
                target: 'all',
              },
              pickup: { model: 'brush-pickup-v2' },
            };
            look.strokes.push(stroke);
          } else {
            const stroke: BrushStroke = {
              id: strokeId,
              layerId: primaryLayer.id,
              mode: 'deposit',
              applicator: 'precision-tip',
              radiusUV,
              load,
              seed: product.parameters.seed,
              samples,
              material: { model: 'surface-film-v1' },
              surface,
              contact: step.stencil
                ? {
                    model: 'brush-contact-v3',
                    brush: brush.id,
                    target: 'all',
                    stencil: { model: 'brush-stencil-v1', shape: step.stencil, flip: mirrored },
                  }
                : {
                    model: 'brush-contact-v2',
                    brush: brush.id,
                    target: 'all',
                  },
              transfer: {
                model: 'finite-brush-v2',
                flow,
              },
            };
            look.strokes.push(stroke);
          }
        }
      }
    }
  }

  // Pose des strass / perles 3D (`face-gems-v1`), ancrés après le dernier geste.
  let gemIndex = 0;
  let groupIndex = 0;
  for (const spec of enhancement.gems) {
    const region = classify({ u: spec.u, v: spec.v });
    if (!region || region === 'rightEyebrow' || region === 'leftEyebrow') {
      throw new Error(`Gemme ${id} hors peau valide : (${spec.u}, ${spec.v}) => ${String(region)}`);
    }
    groupIndex++;
    const pair = [
      faceGem(
        look,
        spec.kind,
        spec.size,
        { u: spec.u, v: spec.v },
        spec.twist ?? 0,
        groupIndex,
        `${id}-g${String(++gemIndex).padStart(2, '0')}`,
      ),
    ];
    if (spec.mirror) {
      const mirroredU = Number((1 - spec.u).toFixed(6));
      const mirrorRegion = classify({ u: mirroredU, v: spec.v });
      if (!mirrorRegion) {
        throw new Error(`Gemme miroir ${id} hors peau valide : (${mirroredU}, ${spec.v})`);
      }
      pair.push(
        faceGem(
          look,
          spec.kind,
          spec.size,
          { u: mirroredU, v: spec.v },
          -(spec.twist ?? 0),
          groupIndex,
          `${id}-g${String(++gemIndex).padStart(2, '0')}`,
        ),
      );
    }
    look = addFaceGems(look, pair);
  }

  const serialized = JSON.stringify(look);
  const parsed = parseLook(serialized);
  const capacity = studyCapacity(parsed);
  const cells = regionCells(
    parsed.layers.map(layer => layer.region),
    cellTable(parsed),
  );
  const totalSamples = parsed.strokes.reduce((sum, stroke) => sum + stroke.samples.length, 0);
  const fx = lookFxProfile(parsed);
  const chapters = replayChapters(parsed);
  if (chapters.length < 2) throw new Error(`${id} : trop peu de chapitres (${chapters.length})`);
  for (const chapter of chapters) lookPrefix(parsed, chapter.to);

  // Vérifie le dépôt réel dans PaintAtlas à la résolution native 1024².
  const atlas = new PaintAtlas(1024, regionMasks.mask(parsed), regionMasks.gridsFor(parsed));
  atlas.configureSimulation(parsed);
  await replayFilmTimelineAsync(parsed, atlas, async () => {});
  const composed = atlas.compose(parsed, undefined, undefined, true, 'pigment-km-v1');
  let paintedPixels = 0;
  for (let i = 3; i < composed.color.length; i += 4) if (composed.color[i]! > 8) paintedPixels++;
  let fxPixels = 0;
  if (composed.fx) {
    for (let i = 3; i < composed.fx.duo.length; i += 4)
      if (composed.fx.duo[i]! > 0 || composed.fx.glow[i]! > 0 || composed.fx.glow[i - 3]! > 0) fxPixels++;
  }
  if (paintedPixels < 200) throw new Error(`${id} : dépôt trop faible (${paintedPixels} pixels)`);
  if (fxPixels < 10) throw new Error(`${id} : rendu FX absent (${fxPixels} pixels)`);

  const target = resolve(`apps/web-studio/src/assets/style-examples/${id}.look.json`);
  writeFileSync(target, serialized);
  console.log(
    JSON.stringify({
      id,
      schemaVersion: parsed.schemaVersion,
      products: parsed.products.length,
      layers: parsed.layers.length,
      strokes: parsed.strokes.length,
      samples: totalSamples,
      gems: parsed.schemaVersion === '0.25.0' ? parsed.faceGems.length : 0,
      fx,
      cells,
      maxCells: capacity.cells,
      chapters: chapters.length,
      paintedPixels,
      fxPixels,
      bytes: serialized.length,
    }),
  );
}

const only = process.env.STYLES?.split(',').filter(Boolean);
for (const id of STYLE_IDS) {
  if (!only || only.includes(id)) await generateLook(id);
}

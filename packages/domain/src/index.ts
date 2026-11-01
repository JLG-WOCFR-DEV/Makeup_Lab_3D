import Ajv2020 from 'ajv/dist/2020.js';
import schema from '../../../02_DOSSIER_TECHNIQUE/contracts/makeup-look.schema.json';
import finiteSchema from '../schemas/makeup-look.v0.2.schema.json';
import filmSchema from '../schemas/makeup-look.v0.3.schema.json';
import flowSchema from '../schemas/makeup-look.v0.4.schema.json';
import pickupSchema from '../schemas/makeup-look.v0.5.schema.json';
import regionsSchema from '../schemas/makeup-look.v0.6.schema.json';
import densitySchema from '../schemas/makeup-look.v0.7.schema.json';
import type { MakeupLook, FiniteBrushLook, LegacyLook, FilmLook, FlowLook, PickupLook, RegionsLook, DensityLook, BrushStroke, CosmeticProduct, FaceRegion } from './types';
import { defaultKit } from './catalog';
export type * from '../../../02_DOSSIER_TECHNIQUE/contracts/domain';
export type { MakeupLook, BrushStroke, BrushSample, FiniteBrushLook, FilmLook, FlowLook, FlowEvent, PickupLook, RegionsLook, DensityLook, ToolCleanEvent, FaceRegion, CosmeticProduct, MakeupLayer } from './types';

export const ATLAS = {
  id: 'mediapipe-canonical-468', atlasVersion: '1.0.0', topologyVersion: '468-v1',
  width: 1024, height: 1024, regionMaskVersion: 'p0-polygons-v1', handedness: 'subject',
} as const;

/** Same atlas on the p1-regions-v2 mask: the four p0 regions unchanged, plus eyelids and face skin. */
export const ATLAS_V2 = { ...ATLAS, regionMaskVersion: 'p1-regions-v2' } as const;
/** Regions of the p0-polygons-v1 mask; any other region needs MakeupLook v0.6 and ATLAS_V2. */
export const V1_REGIONS: readonly FaceRegion[] = ['rightCheek', 'leftCheek', 'upperLip', 'lowerLip'];

export const REGION_LABELS: Record<FaceRegion, string> = {
  leftCheek: 'Joue gauche', rightCheek: 'Joue droite', upperLip: 'Lèvre supérieure',
  lowerLip: 'Lèvre inférieure', leftEyelid: 'Paupière gauche', rightEyelid: 'Paupière droite', faceSkin: 'Teint',
};

/** Looks with autonomous flow events (v0.4 and later). */
export const hasFlow = (look: MakeupLook): look is FlowLook | PickupLook | RegionsLook | DensityLook => look.schemaVersion === '0.4.0' || hasPickup(look);
/** Looks with retained brush pickup and clean events (v0.5 and later). */
export const hasPickup = (look: MakeupLook): look is PickupLook | RegionsLook | DensityLook => look.schemaVersion === '0.5.0' || hasRegionsV2(look);
/** Looks on the p1-regions-v2 mask (v0.6 and later). */
export const hasRegionsV2 = (look: MakeupLook): look is RegionsLook | DensityLook => look.schemaVersion === '0.6.0' || look.schemaVersion === '0.7.0';

/** Default kit of makeup-catalog-v1; kept as a constant for older callers and harnesses. */
export const PRODUCTS: CosmeticProduct[] = defaultKit();
export { CATALOG, catalogEntry, defaultKit, kitFrom, parseCatalog, BASE_LABELS, COVERAGE_LABELS, FINISH_LABELS, MAX_LOOK_LAYERS, MAX_SKIN_PRODUCTS, type CatalogEntry, type ProductCatalog } from './catalog';
export { ROUTINE, parseRoutine, routineStepOf, type MakeupRoutine, type RoutineOption, type RoutineStep } from './routine';

/** A new look copies its kit; layers are product × allowed region, in kit order. */
export function createLook(products: CosmeticProduct[] = PRODUCTS): LegacyLook {
  return { schemaVersion: '0.1.0', id: crypto.randomUUID(), title: 'Étude de maquillage', createdAt: new Date().toISOString(),
    atlas: { ...ATLAS }, products: structuredClone(products), layers: products.flatMap((p, order) => p.allowedRegions.map(region => ({
      id: `${p.id}-${region}`, productId: p.id, label: `${p.label} / ${REGION_LABELS[region]}`, region, visible: true, opacity: 1, order,
    }))), strokes: [], checkpoints: [], metadata: { notes: 'P0 : dépôt surfacique expérimental, champs normalisés sans calibration physique.' } };
}

/** Old strokes retain their solver; the new format adds replayable finite transfers. */
export function finiteBrushLook(look: LegacyLook | FiniteBrushLook, fill?: number): FiniteBrushLook;
export function finiteBrushLook(look: MakeupLook, fill?: number): FiniteBrushLook | FilmLook | FlowLook | PickupLook | RegionsLook | DensityLook;
export function finiteBrushLook(look: MakeupLook, fill = .65): FiniteBrushLook | FilmLook | FlowLook | PickupLook | RegionsLook | DensityLook {
  return look.schemaVersion !== '0.1.0' ? look : { ...look, schemaVersion: '0.2.0',
    brushReserves: Object.fromEntries(look.products.map(product => [product.id, fill])) };
}

export function createFiniteLook(products?: CosmeticProduct[]): FiniteBrushLook { return finiteBrushLook(createLook(products)); }
export function filmLook(look: LegacyLook | FiniteBrushLook | FilmLook): FilmLook;
export function filmLook(look: MakeupLook): FilmLook | FlowLook | PickupLook | RegionsLook | DensityLook;
export function filmLook(look: MakeupLook): FilmLook | FlowLook | PickupLook | RegionsLook | DensityLook {
  return 'simulation' in look ? look : { ...finiteBrushLook(look), schemaVersion: '0.3.0', simulation: { model: 'surface-film-v1', tick: 0 } };
}
export function createFilmLook(products?: CosmeticProduct[]): FilmLook { return filmLook(createFiniteLook(products)); }
export function setLookFlow(look: LegacyLook | FiniteBrushLook | FilmLook | FlowLook, enabled: boolean): FlowLook;
export function setLookFlow(look: PickupLook, enabled: boolean): PickupLook;
export function setLookFlow(look: RegionsLook, enabled: boolean): RegionsLook;
export function setLookFlow(look: DensityLook, enabled: boolean): DensityLook;
export function setLookFlow(look: MakeupLook, enabled: boolean): FlowLook | PickupLook | RegionsLook | DensityLook;
export function setLookFlow(look: MakeupLook, enabled: boolean): FlowLook | PickupLook | RegionsLook | DensityLook {
  const prepared = filmLook(look);
  const next: FlowLook | PickupLook | RegionsLook | DensityLook = hasFlow(prepared) ? structuredClone(prepared) : { ...prepared, schemaVersion: '0.4.0',
    simulation: { model: 'surface-flow-v1', tick: prepared.simulation.tick, flowEvents: [] } };
  const events = next.simulation.flowEvents, tick = next.simulation.tick;
  if (events.at(-1)?.tick === tick) events[events.length - 1] = { tick, enabled };
  else if (events.at(-1)?.enabled !== enabled) events.push({ tick, enabled });
  if (events.length > 100) throw new Error('Limite de cent changements d’étalement atteinte.');
  return next;
}
export function createFlowLook(products?: CosmeticProduct[]): FlowLook { return setLookFlow(createFilmLook(products), true); }
export function pickupLook(look: RegionsLook): RegionsLook;
export function pickupLook(look: DensityLook): DensityLook;
export function pickupLook(look: MakeupLook): PickupLook | RegionsLook | DensityLook;
export function pickupLook(look: MakeupLook): PickupLook | RegionsLook | DensityLook {
  if (hasPickup(look)) return look;
  const prepared = look.schemaVersion === '0.4.0' ? look : setLookFlow(look, false) as FlowLook;
  return { ...prepared, schemaVersion: '0.5.0', toolCleanEvents: [] };
}
export function createPickupLook(products?: CosmeticProduct[]): PickupLook { return pickupLook(createFlowLook(products)) as PickupLook; }
/**
 * v0.6 on the p1-regions-v2 mask. The four p0 regions keep their codes and polygons, so their tiles and
 * fields are unchanged; only new regions appear.
 */
export function regionsLook(look: MakeupLook): RegionsLook | DensityLook {
  const prepared = pickupLook(look);
  return hasRegionsV2(prepared) ? prepared : { ...prepared, schemaVersion: '0.6.0', atlas: { ...ATLAS_V2 } };
}
/**
 * v0.7: the v2 regions on an adaptive atlas (atlas-density-v1). Only for a study without gesture:
 * the layer resolutions change, so existing fields could not be carried over.
 */
export function densityLook(look: MakeupLook): DensityLook {
  const prepared = regionsLook(look);
  if (prepared.schemaVersion === '0.7.0') return prepared;
  if (prepared.strokes.length || prepared.toolCleanEvents.length) throw new Error('La densité adaptative ne s’applique qu’à une étude vide.');
  return { ...prepared, schemaVersion: '0.7.0', atlasDensity: { model: 'atlas-density-v1' } };
}
export const needsRegionsV2 = (products: readonly CosmeticProduct[]) => products.some(product => product.allowedRegions.some(region => !V1_REGIONS.includes(region)));
/**
 * New study for a kit: v0.4 on the historical mask, or v0.7 (v2 regions, adaptive atlas) when a
 * product reaches eyelids or face skin. v0.6 stays readable but is no longer created.
 */
export function createStudyLook(products?: CosmeticProduct[]): FlowLook | DensityLook {
  const look = createFlowLook(products);
  return needsRegionsV2(look.products) ? densityLook(look) : look;
}

const ajv = new Ajv2020({ allErrors: true });
ajv.addFormat('date-time', (s: string) => /^\d{4}-\d\d-\d\dT/.test(s) && Number.isFinite(Date.parse(s)));
const validateSchema = ajv.compile<LegacyLook>(schema);
const validateFiniteSchema = ajv.compile<FiniteBrushLook>(finiteSchema);
const validateFilmSchema = ajv.compile<FilmLook>(filmSchema);
const validateFlowSchema = ajv.compile<FlowLook>(flowSchema);
const validatePickupSchema = ajv.compile<PickupLook>(pickupSchema);
const validateRegionsSchema = ajv.compile<RegionsLook>(regionsSchema);
const validateDensitySchema = ajv.compile<DensityLook>(densitySchema);

export function parseLook(text: string): MakeupLook {
  if (text.length > 5_000_000) throw new Error('Le fichier dépasse la limite de 5 Mo du prototype.');
  let value: unknown;
  try { value = JSON.parse(text); } catch { throw new Error('Ce fichier ne contient pas un JSON valide.'); }
  const version = typeof value === 'object' && value !== null && 'schemaVersion' in value ? value.schemaVersion : null;
  const validate = version === '0.7.0' ? validateDensitySchema : version === '0.6.0' ? validateRegionsSchema : version === '0.5.0' ? validatePickupSchema : version === '0.4.0' ? validateFlowSchema : version === '0.3.0' ? validateFilmSchema : version === '0.2.0' ? validateFiniteSchema : validateSchema;
  if (!validate(value)) throw new Error(`Format de look invalide : ${ajv.errorsText(validate.errors, { separator: ' ; ' })}`);
  const look = value as MakeupLook;
  if (hasFlow(look)) {
    let previous = -1;
    for (const event of look.simulation.flowEvents) {
      if (event.tick <= previous || event.tick > look.simulation.tick) throw new Error('Chronologie d’étalement invalide.');
      previous = event.tick;
    }
  }
  const atlas = hasRegionsV2(look) ? ATLAS_V2 : ATLAS;
  if (Object.entries(atlas).some(([key, v]) => look.atlas[key as keyof typeof ATLAS] !== v)) throw new Error('Cet atlas ne correspond pas à la version canonique du studio.');
  if (look.checkpoints.length) throw new Error('Ce prototype rejoue les gestes ; les checkpoints binaires ne sont pas encore pris en charge.');
  const unique = (ids: string[]) => new Set(ids).size === ids.length;
  if (!unique(look.products.map(p => p.id)) || !unique(look.layers.map(l => l.id)) || !unique(look.strokes.map(s => s.id))) throw new Error('Identifiants de produits, calques ou gestes dupliqués.');
  if (look.schemaVersion !== '0.1.0' && (Object.keys(look.brushReserves).length !== look.products.length ||
      look.products.some(product => !Object.hasOwn(look.brushReserves, product.id)))) throw new Error('Réserves de pinceaux incompatibles avec les produits.');
  for (const layer of look.layers) {
    const product = look.products.find(p => p.id === layer.productId);
    if (!product || !product.allowedRegions.includes(layer.region)) throw new Error('Un calque référence un produit ou une région incompatible.');
    if (!hasRegionsV2(look) && !V1_REGIONS.includes(layer.region)) throw new Error('Les paupières et le teint exigent le format v0.6 et le masque p1-regions-v2.');
  }
  let sampleCount = 0, lastTick = 0, materialStarted = false;
  for (const savedStroke of look.strokes) {
    const stroke = savedStroke as BrushStroke;
    if (stroke.pickup && (!hasPickup(look) || stroke.mode !== 'smudge' || !stroke.material || stroke.transfer)) throw new Error('Prélèvement incompatible avec le geste ou le format.');
    if (stroke.material) {
      if (!('simulation' in look) || stroke.mode === 'deposit' && !stroke.transfer) throw new Error('Dépôt matière sans réserve ou horloge.');
      materialStarted = true;
      for (const sample of stroke.samples) {
        if (sample.simulationTick === undefined || sample.simulationTick < lastTick || sample.simulationTick > look.simulation.tick) throw new Error('Chronologie matière invalide.');
        lastTick = sample.simulationTick;
      }
    } else if (materialStarted || stroke.samples.some(sample => sample.simulationTick !== undefined)) throw new Error('Les gestes historiques doivent précéder la simulation matière.');
    if ('transfer' in stroke && stroke.transfer && stroke.mode !== 'deposit') throw new Error('Une réserve de dépôt ne peut pas modifier une gomme ou une estompe.');
    if (!look.layers.some(l => l.id === stroke.layerId)) throw new Error('Un geste référence un calque absent.');
    if (stroke.radiusUV < .002 || stroke.radiusUV > .12) throw new Error('Rayon de pinceau incompatible avec le prototype.');
    let previousTime = -1;
    for (const sample of stroke.samples) {
      if (sample.tMs < previousTime) throw new Error('Les échantillons du geste doivent être ordonnés.');
      previousTime = sample.tMs;
    }
    sampleCount += stroke.samples.length;
  }
  if (sampleCount > 50_000 || look.layers.length > 32 || look.strokes.length > 2000) throw new Error('Ce look dépasse les capacités de rejeu du prototype.');
  if (hasPickup(look)) {
    if (!unique([...look.strokes.map(stroke => stroke.id), ...look.toolCleanEvents.map(event => event.id)])) throw new Error('Identifiants d’historique dupliqués.');
    let previousAnchor = -1, previousTick = 0;
    for (const event of look.toolCleanEvents) {
      const anchor = event.afterStrokeId === null ? -1 : look.strokes.findIndex(stroke => stroke.id === event.afterStrokeId);
      if (event.afterStrokeId !== null && anchor < 0 || anchor < previousAnchor || !look.products.some(product => product.id === event.productId)) throw new Error('Nettoyage sans ancrage ou produit valide.');
      const before = look.strokes[anchor], after = look.strokes[anchor + 1];
      const from = before?.samples.at(-1)?.simulationTick ?? 0, until = after?.samples[0]?.simulationTick ?? look.simulation.tick;
      if (after && !after.material || event.tick < Math.max(from, previousTick) || event.tick > Math.min(until, look.simulation.tick)) throw new Error('Chronologie de nettoyage invalide.');
      previousAnchor = anchor; previousTick = event.tick;
    }
  }
  return structuredClone(look);
}

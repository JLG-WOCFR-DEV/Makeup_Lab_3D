import Ajv2020 from 'ajv/dist/2020.js';
import schema from '../../../02_DOSSIER_TECHNIQUE/contracts/makeup-look.schema.json';
import finiteSchema from '../schemas/makeup-look.v0.2.schema.json';
import filmSchema from '../schemas/makeup-look.v0.3.schema.json';
import flowSchema from '../schemas/makeup-look.v0.4.schema.json';
import pickupSchema from '../schemas/makeup-look.v0.5.schema.json';
import type { CosmeticProduct, FaceRegion } from '../../../02_DOSSIER_TECHNIQUE/contracts/domain';
import type { MakeupLook, FiniteBrushLook, LegacyLook, FilmLook, FlowLook, PickupLook, BrushStroke } from './types';
export type * from '../../../02_DOSSIER_TECHNIQUE/contracts/domain';
export type { MakeupLook, BrushStroke, BrushSample, FiniteBrushLook, FilmLook, FlowLook, FlowEvent, PickupLook, ToolCleanEvent } from './types';

export const ATLAS = {
  id: 'mediapipe-canonical-468', atlasVersion: '1.0.0', topologyVersion: '468-v1',
  width: 1024, height: 1024, regionMaskVersion: 'p0-polygons-v1', handedness: 'subject',
} as const;

export const REGION_LABELS: Record<FaceRegion, string> = {
  leftCheek: 'Joue gauche', rightCheek: 'Joue droite', upperLip: 'Lèvre supérieure',
  lowerLip: 'Lèvre inférieure', leftEyelid: 'Paupière gauche', rightEyelid: 'Paupière droite',
};

export const PRODUCTS: CosmeticProduct[] = [
  { id: 'blush-rose', label: 'Blush · rose boisé', family: 'powder', allowedRegions: ['leftCheek', 'rightCheek'],
    parameters: { viscosity: 0, adhesion: .65, grain: .35, pigmentStrength: .8, spread: .6, wetness: 0, roughness: .8, specular: .2, opticalTintLinear: [.48, .07, .11], seed: 41 } },
  { id: 'lipstick-carmin', label: 'Rouge · carmin', family: 'cream', allowedRegions: ['upperLip', 'lowerLip'],
    parameters: { viscosity: .8, adhesion: .9, grain: 0, pigmentStrength: .95, spread: .3, wetness: .3, roughness: .4, specular: .45, opticalTintLinear: [.38, .018, .035], seed: 92 } },
  { id: 'gloss-clear', label: 'Gloss · transparent', family: 'gloss', allowedRegions: ['upperLip', 'lowerLip'],
    parameters: { viscosity: .4, adhesion: .8, grain: 0, pigmentStrength: 0, spread: .5, wetness: .9, roughness: .12, specular: .9, opticalTintLinear: [1, 1, 1], seed: 17 } },
];

export function createLook(): LegacyLook {
  return { schemaVersion: '0.1.0', id: crypto.randomUUID(), title: 'Étude de maquillage', createdAt: new Date().toISOString(),
    atlas: { ...ATLAS }, products: structuredClone(PRODUCTS), layers: PRODUCTS.flatMap((p, order) => p.allowedRegions.map(region => ({
      id: `${p.id}-${region}`, productId: p.id, label: `${p.label} / ${REGION_LABELS[region]}`, region, visible: true, opacity: 1, order,
    }))), strokes: [], checkpoints: [], metadata: { notes: 'P0 : dépôt surfacique expérimental, champs normalisés sans calibration physique.' } };
}

/** Old strokes retain their solver; the new format adds replayable finite transfers. */
export function finiteBrushLook(look: LegacyLook | FiniteBrushLook, fill?: number): FiniteBrushLook;
export function finiteBrushLook(look: MakeupLook, fill?: number): FiniteBrushLook | FilmLook | FlowLook | PickupLook;
export function finiteBrushLook(look: MakeupLook, fill = .65): FiniteBrushLook | FilmLook | FlowLook | PickupLook {
  return look.schemaVersion !== '0.1.0' ? look : { ...look, schemaVersion: '0.2.0',
    brushReserves: Object.fromEntries(look.products.map(product => [product.id, fill])) };
}

export function createFiniteLook(): FiniteBrushLook { return finiteBrushLook(createLook()); }
export function filmLook(look: LegacyLook | FiniteBrushLook | FilmLook): FilmLook;
export function filmLook(look: MakeupLook): FilmLook | FlowLook | PickupLook;
export function filmLook(look: MakeupLook): FilmLook | FlowLook | PickupLook {
  return 'simulation' in look ? look : { ...finiteBrushLook(look), schemaVersion: '0.3.0', simulation: { model: 'surface-film-v1', tick: 0 } };
}
export function createFilmLook(): FilmLook { return filmLook(createFiniteLook()); }
export function setLookFlow(look: LegacyLook | FiniteBrushLook | FilmLook | FlowLook, enabled: boolean): FlowLook;
export function setLookFlow(look: PickupLook, enabled: boolean): PickupLook;
export function setLookFlow(look: MakeupLook, enabled: boolean): FlowLook | PickupLook;
export function setLookFlow(look: MakeupLook, enabled: boolean): FlowLook | PickupLook {
  const prepared = filmLook(look);
  const next: FlowLook | PickupLook = prepared.schemaVersion === '0.4.0' || prepared.schemaVersion === '0.5.0' ? structuredClone(prepared) : { ...prepared, schemaVersion: '0.4.0',
    simulation: { model: 'surface-flow-v1', tick: prepared.simulation.tick, flowEvents: [] } };
  const events = next.simulation.flowEvents, tick = next.simulation.tick;
  if (events.at(-1)?.tick === tick) events[events.length - 1] = { tick, enabled };
  else if (events.at(-1)?.enabled !== enabled) events.push({ tick, enabled });
  if (events.length > 100) throw new Error('Limite de cent changements d’étalement atteinte.');
  return next;
}
export function createFlowLook(): FlowLook { return setLookFlow(createFilmLook(), true); }
export function pickupLook(look: MakeupLook): PickupLook {
  if (look.schemaVersion === '0.5.0') return look;
  const prepared = look.schemaVersion === '0.4.0' ? look : setLookFlow(look, false);
  return { ...prepared, schemaVersion: '0.5.0', toolCleanEvents: [] };
}
export function createPickupLook(): PickupLook { return pickupLook(createFlowLook()); }

const ajv = new Ajv2020({ allErrors: true });
ajv.addFormat('date-time', (s: string) => /^\d{4}-\d\d-\d\dT/.test(s) && Number.isFinite(Date.parse(s)));
const validateSchema = ajv.compile<LegacyLook>(schema);
const validateFiniteSchema = ajv.compile<FiniteBrushLook>(finiteSchema);
const validateFilmSchema = ajv.compile<FilmLook>(filmSchema);
const validateFlowSchema = ajv.compile<FlowLook>(flowSchema);
const validatePickupSchema = ajv.compile<PickupLook>(pickupSchema);

export function parseLook(text: string): MakeupLook {
  if (text.length > 5_000_000) throw new Error('Le fichier dépasse la limite de 5 Mo du prototype.');
  let value: unknown;
  try { value = JSON.parse(text); } catch { throw new Error('Ce fichier ne contient pas un JSON valide.'); }
  const version = typeof value === 'object' && value !== null && 'schemaVersion' in value ? value.schemaVersion : null;
  const validate = version === '0.5.0' ? validatePickupSchema : version === '0.4.0' ? validateFlowSchema : version === '0.3.0' ? validateFilmSchema : version === '0.2.0' ? validateFiniteSchema : validateSchema;
  if (!validate(value)) throw new Error(`Format de look invalide : ${ajv.errorsText(validate.errors, { separator: ' ; ' })}`);
  const look = value as MakeupLook;
  if (look.schemaVersion === '0.4.0' || look.schemaVersion === '0.5.0') {
    let previous = -1;
    for (const event of look.simulation.flowEvents) {
      if (event.tick <= previous || event.tick > look.simulation.tick) throw new Error('Chronologie d’étalement invalide.');
      previous = event.tick;
    }
  }
  if (Object.entries(ATLAS).some(([key, v]) => look.atlas[key as keyof typeof ATLAS] !== v)) throw new Error('Cet atlas ne correspond pas à la version canonique du studio.');
  if (look.checkpoints.length) throw new Error('Ce prototype rejoue les gestes ; les checkpoints binaires ne sont pas encore pris en charge.');
  const unique = (ids: string[]) => new Set(ids).size === ids.length;
  if (!unique(look.products.map(p => p.id)) || !unique(look.layers.map(l => l.id)) || !unique(look.strokes.map(s => s.id))) throw new Error('Identifiants de produits, calques ou gestes dupliqués.');
  if (look.schemaVersion !== '0.1.0' && (Object.keys(look.brushReserves).length !== look.products.length ||
      look.products.some(product => !Object.hasOwn(look.brushReserves, product.id)))) throw new Error('Réserves de pinceaux incompatibles avec les produits.');
  for (const layer of look.layers) {
    const product = look.products.find(p => p.id === layer.productId);
    if (!product || !product.allowedRegions.includes(layer.region)) throw new Error('Un calque référence un produit ou une région incompatible.');
    if (layer.region === 'leftEyelid' || layer.region === 'rightEyelid') throw new Error('La peinture des paupières n’est pas encore prise en charge.');
  }
  let sampleCount = 0, lastTick = 0, materialStarted = false;
  for (const savedStroke of look.strokes) {
    const stroke = savedStroke as BrushStroke;
    if (stroke.pickup && (look.schemaVersion !== '0.5.0' || stroke.mode !== 'smudge' || !stroke.material || stroke.transfer)) throw new Error('Prélèvement incompatible avec le geste ou le format.');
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
  if (look.schemaVersion === '0.5.0') {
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

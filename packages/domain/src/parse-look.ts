import { validateSkinWidth } from './skin-width';
import { lookValidators } from './look-validators.generated.mjs';
import { ATLAS, ATLAS_V2, ATLAS_V3, ATLAS_V4, ATLAS_V5, V1_REGIONS, hasFlow, hasRegionsV2, hasPickup } from './index';
import type { BrushStroke, MakeupLook } from './types';
import { allowsPaintRegion } from './outer-skin';
import { validateShadeSwaps } from './shade-swap';
import { validateMakeupFx } from './makeup-fx-validation';
import { hasPaintMapping } from './paint-mapping';
import { validateContinuousStroke } from './continuous-skin';
import { validateMascaraProfile } from './mascara-profile';
import { cellTable, regionCells, studyCapacity } from './layer-allocation';
import { validateSkinApplication } from './skin-application';
import { needsExtendedSurfaces, validateSurfaceProduct } from './surface-cosmetics';
import { validateBrowProduct } from './brow-cosmetics';

export function parseLook(text: string): MakeupLook {
  if (text.length > 5_000_000) throw new Error('Le fichier dépasse la limite de 5 Mo du prototype.');
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new Error('Ce fichier ne contient pas un JSON valide.');
  }
  const version = typeof value === 'object' && value !== null && 'schemaVersion' in value ? value.schemaVersion : null;
  const validate =
    typeof version === 'string' && Object.hasOwn(lookValidators, version)
      ? lookValidators[version]!
      : lookValidators['0.1.0']!;
  if (!validate(value)) {
    const details = validate.errors?.map(error => `data${error.instancePath} ${error.message}`).join(' ; ');
    throw new Error(`Format de look invalide : ${details || 'No errors'}`);
  }
  const look = value as MakeupLook;
  if (hasFlow(look)) {
    let previous = -1;
    for (const event of look.simulation.flowEvents) {
      if (event.tick <= previous || event.tick > look.simulation.tick)
        throw new Error('Chronologie d’étalement invalide.');
      previous = event.tick;
    }
  }
  if ('atlasDensity' in look && look.atlasDensity && !hasRegionsV2(look))
    throw new Error('La densité adaptative exige le masque v2.');
  const atlas =
    look.schemaVersion === '0.21.0' ||
    look.schemaVersion === '0.26.0' ||
    look.schemaVersion === '0.25.0' ||
    look.schemaVersion === '0.24.0' ||
    look.schemaVersion === '0.23.0' ||
    look.schemaVersion === '0.22.0'
      ? {
          ...ATLAS_V5,
          regionMaskVersion:
            (look.schemaVersion === '0.24.0' ||
              look.schemaVersion === '0.26.0' ||
              (look.schemaVersion === '0.25.0' && hasPaintMapping(look))) &&
            look.atlas.regionMaskVersion === 'p1-regions-v9'
              ? 'p1-regions-v9'
              : 'p1-regions-v8',
        }
      : look.schemaVersion === '0.20.0'
        ? { ...ATLAS_V5, regionMaskVersion: 'p1-regions-v7' }
        : look.schemaVersion === '0.19.0'
          ? { ...ATLAS_V5, regionMaskVersion: 'p1-regions-v6' }
          : 'atlasDensity' in look && look.atlasDensity?.model === 'atlas-density-v4'
            ? ATLAS_V5
            : look.schemaVersion === '0.18.0' ||
                look.schemaVersion === '0.17.0' ||
                look.schemaVersion === '0.16.0' ||
                look.schemaVersion === '0.15.0' ||
                look.schemaVersion === '0.14.0' ||
                look.schemaVersion === '0.13.0' ||
                look.schemaVersion === '0.12.0' ||
                look.schemaVersion === '0.11.0'
              ? look.atlasDensity.model === 'atlas-density-v3'
                ? ATLAS_V4
                : ATLAS_V3
              : look.schemaVersion === '0.10.0'
                ? ATLAS_V4
                : look.schemaVersion === '0.9.0'
                  ? ATLAS_V3
                  : hasRegionsV2(look)
                    ? ATLAS_V2
                    : ATLAS;
  if (Object.entries(atlas).some(([key, v]) => look.atlas[key as keyof typeof ATLAS] !== v))
    throw new Error('Cet atlas ne correspond pas à la version canonique du studio.');
  if (look.checkpoints.length)
    throw new Error('Ce prototype rejoue les gestes ; les checkpoints binaires ne sont pas encore pris en charge.');
  for (const product of look.products) {
    validateSkinApplication(product);
    validateBrowProduct(product);
    validateSurfaceProduct(product);
  }
  if (
    (look.schemaVersion === '0.26.0' ||
      look.schemaVersion === '0.25.0' ||
      look.schemaVersion === '0.24.0' ||
      look.schemaVersion === '0.23.0' ||
      look.schemaVersion === '0.22.0' ||
      look.schemaVersion === '0.21.0' ||
      look.schemaVersion === '0.20.0' ||
      look.schemaVersion === '0.19.0' ||
      look.schemaVersion === '0.18.0' ||
      look.schemaVersion === '0.17.0' ||
      look.schemaVersion === '0.16.0' ||
      look.schemaVersion === '0.15.0' ||
      look.schemaVersion === '0.14.0' ||
      look.schemaVersion === '0.13.0' ||
      look.schemaVersion === '0.12.0' ||
      look.schemaVersion === '0.11.0') &&
    look.atlas.regionMaskVersion !== ATLAS_V4.regionMaskVersion &&
    look.atlas.regionMaskVersion !== ATLAS_V5.regionMaskVersion &&
    look.atlas.regionMaskVersion !== 'p1-regions-v6' &&
    look.atlas.regionMaskVersion !== 'p1-regions-v7' &&
    look.atlas.regionMaskVersion !== 'p1-regions-v8' &&
    look.atlas.regionMaskVersion !== 'p1-regions-v9' &&
    needsExtendedSurfaces(look.products)
  )
    throw new Error('Ces produits exigent les îlots du masque v4.');
  const unique = (ids: string[]) => new Set(ids).size === ids.length;
  if (
    !unique(look.products.map(p => p.id)) ||
    !unique(look.layers.map(l => l.id)) ||
    !unique(look.strokes.map(s => s.id))
  )
    throw new Error('Identifiants de produits, calques ou gestes dupliqués.');
  if (
    look.schemaVersion !== '0.1.0' &&
    (Object.keys(look.brushReserves).length !== look.products.length ||
      look.products.some(product => !Object.hasOwn(look.brushReserves, product.id)))
  )
    throw new Error('Réserves de pinceaux incompatibles avec les produits.');
  for (const layer of look.layers) {
    const product = look.products.find(p => p.id === layer.productId);
    if (!product || !allowsPaintRegion(product, layer.region))
      throw new Error('Un calque référence un produit ou une région incompatible.');
    if (!hasRegionsV2(look) && !V1_REGIONS.includes(layer.region))
      throw new Error('Les paupières et le teint exigent le format v0.6 et le masque p1-regions-v2.');
  }
  let sampleCount = 0,
    lastTick = 0,
    materialStarted = false,
    individualGroomStarted = false,
    interactiveGroomStarted = false;
  for (const savedStroke of look.strokes) {
    const stroke = savedStroke as BrushStroke;
    validateContinuousStroke(look, stroke);
    validateMascaraProfile(look, stroke);
    validateSkinWidth(look, stroke);
    if (stroke.grooming) {
      if (interactiveGroomStarted && stroke.grooming.model !== 'fiber-groom-v3')
        throw new Error('Les gestes historiques doivent précéder les collisions entre poils.');
      if (stroke.grooming.model === 'fiber-groom-v3') {
        interactiveGroomStarted = true;
        individualGroomStarted = true;
      } else if (stroke.grooming.model === 'fiber-groom-v2') individualGroomStarted = true;
      else if (individualGroomStarted)
        throw new Error('Le coiffage historique doit précéder les gestes de poils individuels.');
      const layer = look.layers.find(layer => layer.id === stroke.layerId),
        product = look.products.find(product => product.id === layer?.productId);
      if (
        ![
          '0.11.0',
          '0.12.0',
          '0.13.0',
          '0.14.0',
          '0.15.0',
          '0.16.0',
          '0.17.0',
          '0.18.0',
          '0.19.0',
          '0.20.0',
          '0.21.0',
          '0.22.0',
          '0.23.0',
          '0.24.0',
          '0.25.0',
          '0.26.0',
        ].includes(look.schemaVersion) ||
        stroke.contact?.brush !== 'spoolie' ||
        stroke.mode !== 'deposit' ||
        !product ||
        !(product.browCosmetic?.kind === 'gel' || product.surfaceCosmetic?.kind === 'mascara')
      )
        throw new Error('Coiffage incompatible avec le geste ou le produit.');
    }
    if (stroke.contact && (!stroke.material || (stroke.mode === 'smudge' && !stroke.pickup)))
      throw new Error('Contact sans matière ou prélèvement versionné.');
    if (stroke.pickup && (!hasPickup(look) || stroke.mode !== 'smudge' || !stroke.material || stroke.transfer))
      throw new Error('Prélèvement incompatible avec le geste ou le format.');
    if (stroke.material) {
      if (!('simulation' in look) || (stroke.mode === 'deposit' && !stroke.transfer))
        throw new Error('Dépôt matière sans réserve ou horloge.');
      materialStarted = true;
      for (const sample of stroke.samples) {
        if (
          sample.simulationTick === undefined ||
          sample.simulationTick < lastTick ||
          sample.simulationTick > look.simulation.tick
        )
          throw new Error('Chronologie matière invalide.');
        lastTick = sample.simulationTick;
      }
    } else if (materialStarted || stroke.samples.some(sample => sample.simulationTick !== undefined))
      throw new Error('Les gestes historiques doivent précéder la simulation matière.');
    if ('transfer' in stroke && stroke.transfer && stroke.mode !== 'deposit')
      throw new Error('Une réserve de dépôt ne peut pas modifier une gomme ou une estompe.');
    if (!look.layers.some(l => l.id === stroke.layerId)) throw new Error('Un geste référence un calque absent.');
    if (stroke.radiusUV < 0.002 || stroke.radiusUV > 0.12)
      throw new Error('Rayon de pinceau incompatible avec le prototype.');
    let previousTime = -1;
    for (const sample of stroke.samples) {
      if (sample.tMs < previousTime) throw new Error('Les échantillons du geste doivent être ordonnés.');
      previousTime = sample.tMs;
    }
    sampleCount += stroke.samples.length;
  }
  if (sampleCount > 50_000 || look.layers.length > studyCapacity(look).layers || look.strokes.length > 2000)
    throw new Error('Ce look dépasse les capacités de rejeu du prototype.');
  if (
    (look.schemaVersion === '0.26.0' ||
      look.schemaVersion === '0.25.0' ||
      look.schemaVersion === '0.24.0' ||
      look.schemaVersion === '0.23.0' ||
      look.schemaVersion === '0.22.0' ||
      look.schemaVersion === '0.21.0' ||
      look.schemaVersion === '0.20.0' ||
      look.schemaVersion === '0.19.0' ||
      look.schemaVersion === '0.18.0' ||
      look.schemaVersion === '0.17.0' ||
      look.schemaVersion === '0.16.0' ||
      look.schemaVersion === '0.15.0') &&
    regionCells(
      look.layers.map(layer => layer.region),
      cellTable(look),
    ) > studyCapacity(look).cells
  )
    throw new Error('Ce look dépasse la capacité de cellules de l’étude.');
  if (hasPickup(look)) {
    if (!unique([...look.strokes.map(stroke => stroke.id), ...look.toolCleanEvents.map(event => event.id)]))
      throw new Error('Identifiants d’historique dupliqués.');
    let previousAnchor = -1,
      previousTick = 0;
    for (const event of look.toolCleanEvents) {
      const anchor =
        event.afterStrokeId === null ? -1 : look.strokes.findIndex(stroke => stroke.id === event.afterStrokeId);
      if (
        (event.afterStrokeId !== null && anchor < 0) ||
        anchor < previousAnchor ||
        !look.products.some(product => product.id === event.productId)
      )
        throw new Error('Nettoyage sans ancrage ou produit valide.');
      const before = look.strokes[anchor],
        after = look.strokes[anchor + 1];
      const from = before?.samples.at(-1)?.simulationTick ?? 0,
        until = after?.samples[0]?.simulationTick ?? look.simulation.tick;
      if (
        (after && !after.material) ||
        event.tick < Math.max(from, previousTick) ||
        event.tick > Math.min(until, look.simulation.tick)
      )
        throw new Error('Chronologie de nettoyage invalide.');
      previousAnchor = anchor;
      previousTick = event.tick;
    }
  }
  validateShadeSwaps(look);
  validateMakeupFx(look);
  return structuredClone(look);
}

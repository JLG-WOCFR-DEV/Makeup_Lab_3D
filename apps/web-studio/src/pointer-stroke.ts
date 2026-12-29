import {
  compatibleSurfaceLayers,
  contactLook,
  cosmeticSurfaceLook,
  filmLook,
  interactiveGroomingLook,
  MASCARA_PROFILE,
  mascaraProfileLook,
  pickupLook,
  type BrushMode,
  type BrushSample,
  type BrushStroke,
  type CosmeticProduct,
  type MakeupLayer,
  type MakeupLook,
} from '../../../packages/domain/src';
import { canUseMakeupFx, makeupFxLook } from '../../../packages/domain/src/makeup-fx';
import { hasSkinWidth } from '../../../packages/domain/src/skin-width';
import { BRUSH_STENCIL } from '../../../packages/domain/src/brush-stencil';
import { micellarStrokeId } from '../../../packages/paint-engine/src/micellar-cotton';
import type { StudioOptions } from './studio-types';

interface PointerContact {
  product: CosmeticProduct;
  layer: MakeupLayer;
  radius: number;
  supply: number;
  continuous: boolean;
  boundary: boolean;
  grooming: boolean;
  previous?: BrushSample;
  /** brush-contact-v4 : les échantillons portent l'ovale lu sur la peau. */
  skinWidth?: boolean;
  /** layer-session-v1 : calques verrouillés, exclus des participants d'un geste continu. */
  locked?: (layer: MakeupLayer) => boolean;
}

/** Choisit le format du look et les modèles inscrits dans un nouveau geste au premier contact. */
export function createPointerStroke(look: MakeupLook, options: StudioOptions, contact: PointerContact) {
  const { product, layer, continuous, grooming, previous } = contact;
  const cotton = options.tool === 'cotton';
  let next: MakeupLook;
  if (continuous) next = cosmeticSurfaceLook(look);
  else if (grooming) next = interactiveGroomingLook(look);
  else if (options.brush) next = contactLook(look);
  else if (options.tool === 'smudge' || cotton) next = pickupLook(look);
  else next = filmLook(look);

  const deposit = options.tool === 'deposit';
  const profiled =
    !continuous &&
    deposit &&
    options.mascaraProfile === 'mascara-profile-v1' &&
    product.surfaceCosmetic?.kind === 'mascara' &&
    (next.schemaVersion === '0.21.0' ||
      next.schemaVersion === '0.26.0' ||
      next.schemaVersion === '0.25.0' ||
      next.schemaVersion === '0.24.0' ||
      next.schemaVersion === '0.23.0' ||
      next.schemaVersion === '0.22.0');
  if (profiled) next = mascaraProfileLook(next);
  // brush-stencil-v1 : pochoir sur un nouveau geste continu avec applicateur (hors estompeur et coton) ; l'étude passe en v0.25 au premier usage.
  const stencil =
    !!options.stencil && !!options.brush && continuous && options.tool !== 'smudge' && !cotton && canUseMakeupFx(next)
      ? options.stencil
      : null;
  if (stencil) next = makeupFxLook(next);

  const stroke: BrushStroke = {
    id: cotton ? micellarStrokeId() : crypto.randomUUID(),
    layerId: layer.id,
    mode: (cotton ? 'erase' : options.tool) as BrushMode,
    applicator: product.family === 'powder' ? 'soft-brush' : 'precision-tip',
    radiusUV: contact.radius,
    load: deposit ? contact.supply : 0.65,
    seed: product.parameters.seed,
    samples: previous ? [{ ...previous, tMs: 0 }] : [],
    material: { model: 'surface-film-v1' },
  };
  if (continuous) {
    stroke.surface = {
      model: 'continuous-skin-v1',
      response: 'cosmetic-surface-v1',
      layerIds: compatibleSurfaceLayers(next, product, layer.region)
        .filter(entry => !contact.locked?.(entry))
        .map(entry => entry.id),
    };
    if (contact.boundary) stroke.surface.boundary = 'skin-boundary-v1';
    if (previous) stroke.surface.continuation = true;
  }
  if (grooming) stroke.grooming = { model: 'fiber-groom-v3' };
  const onSkin = !!contact.skinWidth && continuous && hasSkinWidth(next);
  // Une suite de trait reprend l'échantillon précédent : sans contact en mm, son ovale n'a plus de sens.
  if (!onSkin) for (const sample of stroke.samples) delete sample.footprint;
  if (options.brush)
    stroke.contact = stencil
      ? {
          model: onSkin ? 'brush-contact-v4' : 'brush-contact-v3',
          brush: options.brush,
          target: options.faceTarget ?? 'all',
          stencil: { model: BRUSH_STENCIL.model, shape: stencil, flip: false },
        }
      : {
          model: onSkin ? 'brush-contact-v4' : continuous ? 'brush-contact-v2' : 'brush-contact-v1',
          brush: options.brush,
          target: options.faceTarget ?? 'all',
        };
  if (options.tool === 'smudge') stroke.pickup = { model: continuous ? 'brush-pickup-v2' : 'brush-pickup-v1' };
  if (deposit) {
    stroke.transfer = { model: continuous ? 'finite-brush-v2' : 'finite-brush-v1', flow: options.flow ?? 1 };
    if (profiled) stroke.transfer.profile = MASCARA_PROFILE.profile;
  }
  return { look: next, stroke };
}

import { allowsPaintRegion } from './outer-skin';
import type { BrushStroke, CosmeticProduct, FaceRegion, MakeupLayer, MakeupLook } from './types';

const SKIN: readonly FaceRegion[] = [
  'rightCheek',
  'leftCheek',
  'rightEyelid',
  'leftEyelid',
  'faceSkin',
  'rightEyebrow',
  'leftEyebrow',
  'neck',
];
const LIPS: readonly FaceRegion[] = ['upperLip', 'lowerLip'];
/** Independent anatomical islands (lashes, fuzz, grooming) never enter a skin film. */
export function compatibleSurfaceRegions(product: CosmeticProduct, primary: FaceRegion): FaceRegion[] {
  if (product.surfaceCosmetic || product.browCosmetic) return [primary];
  const group = LIPS.includes(primary) ? LIPS : SKIN.includes(primary) ? SKIN : [primary];
  return group.filter(region => allowsPaintRegion(product, region));
}
export function compatibleSurfaceLayers(
  look: Pick<MakeupLook, 'layers'>,
  product: CosmeticProduct,
  primary: FaceRegion,
): MakeupLayer[] {
  const regions = compatibleSurfaceRegions(product, primary);
  return look.layers.filter(layer => layer.productId === product.id && regions.includes(layer.region));
}
/** Explicit next gesture only. Older masks/solvers require their historical application path. */
export function continuousSkinLook(look: MakeupLook): MakeupLook {
  if (
    look.schemaVersion === '0.26.0' ||
    look.schemaVersion === '0.25.0' ||
    look.schemaVersion === '0.24.0' ||
    look.schemaVersion === '0.23.0' ||
    look.schemaVersion === '0.22.0' ||
    look.schemaVersion === '0.21.0' ||
    look.schemaVersion === '0.20.0' ||
    look.schemaVersion === '0.19.0' ||
    look.schemaVersion === '0.18.0' ||
    look.schemaVersion === '0.17.0' ||
    look.schemaVersion === '0.16.0'
  )
    return look;
  if (look.schemaVersion !== '0.14.0' && look.schemaVersion !== '0.15.0')
    throw new Error('La surface continue exige une étude en pose libre v0.14 ou ultérieure.');
  return { ...look, schemaVersion: '0.16.0' };
}
export function validateContinuousStroke(look: MakeupLook, stroke: BrushStroke) {
  if (
    stroke.surface?.response &&
    look.schemaVersion !== '0.18.0' &&
    look.schemaVersion !== '0.19.0' &&
    look.schemaVersion !== '0.20.0' &&
    look.schemaVersion !== '0.21.0' &&
    look.schemaVersion !== '0.22.0' &&
    look.schemaVersion !== '0.23.0' &&
    look.schemaVersion !== '0.24.0' &&
    look.schemaVersion !== '0.25.0' &&
    look.schemaVersion !== '0.26.0'
  )
    throw new Error('Réponse cosmétique incompatible avec le format.');
  if (
    stroke.pickup?.model === 'brush-pickup-v2' &&
    (!stroke.surface ||
      !['0.17.0', '0.18.0', '0.19.0', '0.20.0', '0.21.0', '0.22.0', '0.23.0', '0.24.0', '0.25.0', '0.26.0'].includes(
        look.schemaVersion,
      ))
  )
    throw new Error('Estompe v2 sans surface continue versionnée.');
  if (!stroke.surface) return;
  if (
    stroke.surface.boundary &&
    (!['0.17.0', '0.18.0', '0.19.0', '0.20.0', '0.21.0', '0.22.0', '0.23.0', '0.24.0', '0.25.0', '0.26.0'].includes(
      look.schemaVersion,
    ) ||
      !stroke.surface.layerIds.length)
  )
    throw new Error('Finition de bord incompatible avec le format.');
  if (
    ![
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
    !stroke.material ||
    stroke.grooming ||
    (stroke.mode === 'smudge' && !stroke.pickup)
  )
    throw new Error('Surface continue incompatible avec le geste ou le format.');
  const primary = look.layers.find(layer => layer.id === stroke.layerId),
    product = look.products.find(p => p.id === primary?.productId);
  if (!primary || !product || product.surfaceCosmetic || product.browCosmetic)
    throw new Error('Surface continue incompatible avec les fibres.');
  const ids = stroke.surface.layerIds,
    allowed = compatibleSurfaceLayers(look, product, primary.region);
  if (!ids.includes(primary.id) || ids.some(id => !allowed.some(layer => layer.id === id)))
    throw new Error('Calques incompatibles avec la surface continue.');
  const regions = ids.map(id => look.layers.find(layer => layer.id === id)!.region);
  if (new Set(regions).size !== regions.length) throw new Error('Région dupliquée dans la surface continue.');
}

export const hasBoundaryFinish = (look: MakeupLook) =>
  look.strokes.some(stroke => (stroke as BrushStroke).surface?.boundary === 'skin-boundary-v1');
/** An explicit new gesture activates finishing, leaving historical fields and markers unchanged. */
export function boundaryFinishLook(look: MakeupLook): MakeupLook {
  if (
    look.schemaVersion === '0.26.0' ||
    look.schemaVersion === '0.25.0' ||
    look.schemaVersion === '0.24.0' ||
    look.schemaVersion === '0.23.0' ||
    look.schemaVersion === '0.22.0' ||
    look.schemaVersion === '0.21.0' ||
    look.schemaVersion === '0.20.0' ||
    look.schemaVersion === '0.19.0' ||
    look.schemaVersion === '0.18.0'
  )
    return look;
  return { ...continuousSkinLook(look), schemaVersion: '0.17.0' } as MakeupLook;
}

export const hasCosmeticSurface = (look: MakeupLook) =>
  look.strokes.some(stroke => (stroke as BrushStroke).surface?.response === 'cosmetic-surface-v1');
/** Explicit new gesture only; material fields and historical products stay unchanged. */
export function cosmeticSurfaceLook(look: MakeupLook): MakeupLook {
  if (
    look.schemaVersion === '0.19.0' ||
    look.schemaVersion === '0.20.0' ||
    look.schemaVersion === '0.21.0' ||
    look.schemaVersion === '0.26.0' ||
    look.schemaVersion === '0.25.0' ||
    look.schemaVersion === '0.24.0' ||
    look.schemaVersion === '0.23.0' ||
    look.schemaVersion === '0.22.0'
  )
    return look;
  return { ...boundaryFinishLook(look), schemaVersion: '0.18.0' } as MakeupLook;
}

import data from '../catalog/face-subzones.v1.json';
import type { CanonicalUV, FaceRegion } from './index';
import { SURFACE_ISLANDS } from './surface-cosmetics';

/** face-subzones-v1. Overlapping guides clipped by the look's existing anatomical mask. */
const regionsOf = (id: string): FaceRegion[] =>
  id === 'rightLid' || id === 'rightCrease'
    ? ['rightEyelid']
    : id === 'leftLid' || id === 'leftCrease'
      ? ['leftEyelid']
      : id === 'rightCheekbone' || id === 'rightHollow'
        ? ['rightCheek', 'faceSkin']
        : id === 'leftCheekbone' || id === 'leftHollow'
          ? ['leftCheek', 'faceSkin']
          : id === 'rightInnerEye'
            ? ['rightEyelid', 'faceSkin']
            : id === 'leftInnerEye'
              ? ['leftEyelid', 'faceSkin']
              : ['faceSkin'];
export const FACE_SUBZONES = data.map((zone, index) => ({ ...zone, bit: 1 << index, regions: regionsOf(zone.id) }));
/** Les 23 guides historiques gardent leurs bits ; les îlots v0.10 occupent les bits suivants. */
export const APPLICATION_SUBZONES = [
  ...FACE_SUBZONES,
  ...Object.entries(SURFACE_ISLANDS).map(([id, island], index) => ({
    id,
    label: id === 'neck' ? 'Cou' : id === 'rightEyelashes' ? 'Cils droits' : 'Cils gauches',
    group: 'Cou et cils',
    bit: 1 << (23 + index),
    regions: [id as FaceRegion],
    polygon: [
      [island.u0, island.v0],
      [island.u0 + island.width, island.v0],
      [island.u0 + island.width, island.v0 + island.height],
      [island.u0, island.v0 + island.height],
    ],
  })),
];
const bits = (ids: string[]) => ids.reduce((mask, id) => mask | FACE_SUBZONES.find(zone => zone.id === id)!.bit, 0);
export const FACE_TARGETS = [
  { id: 'all', label: 'Toutes les zones du produit', group: 'Ensemble', bits: 0 },
  {
    id: 'tZone',
    label: 'Zone T',
    group: 'Ensemble',
    bits: bits(['forehead', 'noseBridge', 'noseTip', 'rightNoseWing', 'leftNoseWing', 'chin']),
  },
  {
    id: 'highlights',
    label: 'Points de lumière',
    group: 'Ensemble',
    bits: bits(['rightCheekbone', 'leftCheekbone', 'noseBridge', 'noseTip', 'cupid']),
  },
  ...APPLICATION_SUBZONES.map(zone => ({ id: zone.id, label: zone.label, group: zone.group, bits: zone.bit })),
];
export const faceTarget = (id = 'all') => FACE_TARGETS.find(target => target.id === id) ?? FACE_TARGETS[0]!;
export function subzoneAt(uv: CanonicalUV, target = 'all', region?: FaceRegion | null): boolean {
  const mask = faceTarget(target).bits;
  if (!mask) return true;
  return APPLICATION_SUBZONES.some(zone => {
    if (!(zone.bit & mask) || (region && !zone.regions.includes(region))) return false;
    let inside = false;
    for (let i = 0, j = zone.polygon.length - 1; i < zone.polygon.length; j = i++) {
      const [u, v] = zone.polygon[i]!,
        [a, b] = zone.polygon[j]!;
      if (v! > uv.v !== b! > uv.v && uv.u < ((a! - u!) * (uv.v - v!)) / (b! - v!) + u!) inside = !inside;
    }
    return inside;
  });
}

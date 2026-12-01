import * as THREE from 'three/webgpu';
import { HEAD_CENTRE } from './hair-motion';

/** Nombre de brins, pas diamètre : aucune fibre artificiellement grossie à distance. */
export const HAIR_FIBRE_DETAIL = { budgets: [1200, 3000, 4800], thresholds: [360, 520], hysteresis: 0.06 } as const;
/** v5 : mêmes plateaux et maximum ; remplacement des sauts par deux transitions en taille projetée. */
export const HAIR_FIBRE_DETAIL_V2 = {
  model: 'hair-fibre-detail-v2',
  bands: [
    [338.4, 381.6],
    [488.8, 551.2],
  ],
} as const;
export function progressiveFibreBudget(pixels: number) {
  const [low, middle, high] = HAIR_FIBRE_DETAIL.budgets;
  const [a, b] = HAIR_FIBRE_DETAIL_V2.bands;
  return Math.round(
    low +
      (middle - low) * THREE.MathUtils.smoothstep(pixels, a[0], a[1]) +
      (high - middle) * THREE.MathUtils.smoothstep(pixels, b[0], b[1]),
  );
}
export type FibreDetailLevel = 0 | 1 | 2;
export function fibreDetailLevel(pixels: number, previous?: FibreDetailLevel): FibreDetailLevel {
  const [low, high] = HAIR_FIBRE_DETAIL.thresholds,
    h = HAIR_FIBRE_DETAIL.hysteresis;
  if (previous === 0 && pixels < low * (1 + h)) return 0;
  if (previous === 1 && pixels >= low * (1 - h) && pixels < high * (1 + h)) return 1;
  if (previous === 2 && pixels >= high * (1 - h)) return 2;
  return pixels < low ? 0 : pixels < high ? 1 : 2;
}
const centre = new THREE.Vector3(),
  cameraPosition = new THREE.Vector3();
export function hairHeadPixels(root: THREE.Object3D, camera: THREE.PerspectiveCamera, height: number) {
  root.updateWorldMatrix(true, false);
  camera.updateWorldMatrix(true, false);
  centre.copy(HEAD_CENTRE).applyMatrix4(root.matrixWorld);
  camera.getWorldPosition(cameraPosition);
  const distance = Math.max(0.001, cameraPosition.distanceTo(centre));
  return (
    (0.1 * root.matrixWorld.getMaxScaleOnAxis() * Math.max(1, height) * camera.zoom) /
    (distance * Math.tan(THREE.MathUtils.degToRad(camera.fov) * 0.5))
  );
}

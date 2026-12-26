import type * as THREE from 'three/webgpu';

/**
 * lid-fold-v1 : une paupière qui se ferme déplie son pli. La couleur de peau est prise yeux ouverts, et l'ombre du pli y
 * est peinte : elle restait en bande sombre au milieu de la paupière close, sous un bloc éclairci d'un seul tenant
 * (`lidLift` de face-motion-v1). `scripts/prepare-lid-fold.py` mesure, sommet par sommet, l'éclaircissement qui raccorde
 * la paupière à l'arcade. Il prend la place du masque dans `lidUV.w` : ni attribut, ni texture de plus. Le relief peint du
 * pli s'atténue au même endroit et au même rythme ; il en reste une ligne fine, comme sur une vraie paupière close.
 * Hors look et projet, désactivé par défaut.
 */
export const LID_FOLD = {
  model: 'lid-fold-v1',
  /** Part du relief retirée là où l'éclaircissement atteint `full`. */
  relief: 0.6,
  full: 0.12,
} as const;
export type LidFoldModel = 'off' | typeof LID_FOLD.model;
export interface LidFold {
  ids: Uint32Array;
  gains: Float32Array;
}

export function parseLidFold(value: unknown, geometrySha256: string, colorSha256: string): LidFold | null {
  const file = value as {
    model?: string;
    geometrySha256?: string;
    colorSha256?: string;
    scale?: number;
    steps?: number[];
    gains?: number[];
  } | null;
  if (
    file?.model !== LID_FOLD.model ||
    file.geometrySha256 !== geometrySha256 ||
    file.colorSha256 !== colorSha256 ||
    !(file.scale! > 0 && file.scale! <= 1) ||
    !Array.isArray(file.steps) ||
    file.steps.length !== file.gains?.length ||
    !file.steps.every((step, i) => Number.isInteger(step) && step >= (i ? 1 : 0)) ||
    !file.gains.every(gain => Number.isInteger(gain) && gain > 0 && gain <= 255)
  )
    return null;
  let id = 0;
  return {
    ids: Uint32Array.from(file.steps, step => (id += step)),
    gains: Float32Array.from(file.gains, gain => (gain / 255) * file.scale!),
  };
}
export async function loadLidFold(directory: string, geometrySha256: string, colorSha256: string) {
  const response = await fetch(directory + 'lid-fold.json').catch(() => null);
  if (!response?.ok) return null;
  return parseLidFold(await response.json().catch(() => null), geometrySha256, colorSha256);
}

/** Pose le gain mesuré à la place du masque d'origine, ou rend ce dernier au bit près. Vrai si l'attribut a changé. */
export function applyLidFold(geometry: THREE.BufferGeometry, fold: LidFold | null) {
  const lid = geometry.getAttribute('lidUV') as THREE.BufferAttribute | undefined;
  if (!lid || lid.itemSize < 4) return false;
  const kept = geometry.userData.lidMask as Float32Array | undefined;
  if (!fold === !kept) return false;
  if (fold) {
    if (fold.ids.some(id => id >= lid.count)) return false;
    geometry.userData.lidMask = Float32Array.from({ length: lid.count }, (_, i) => lid.getW(i));
    for (let i = 0; i < lid.count; i++) lid.setW(i, 0);
    fold.ids.forEach((id, k) => lid.setW(id, fold.gains[k]!));
  } else {
    kept!.forEach((mask, i) => lid.setW(i, mask));
    delete geometry.userData.lidMask;
  }
  lid.needsUpdate = true;
  return true;
}

/**
 * Where a layer's cells live. A historical look keeps the whole atlas grid (global indices);
 * atlas-density-v1 stores a layer on its tile, at its region's resolution, with a local mask.
 */
export interface LayerGrid {
  resolution: number;
  x0: number;
  y0: number;
  width: number;
  height: number;
  mask: Uint8Array;
}
/**
 * Composition d'un calque dense : cellules essayées autour de celle du fragment, dans cet ordre, sur CPU comme sur GPU.
 * Chaque région classe ses cellules par leur centre, à sa propre résolution : le long d'une frontière, la cellule qui
 * contient un fragment peut n'appartenir à aucune des deux régions (trait non maquillé) ou aux deux (trait doublé).
 * Le fragment suit donc la région du masque de l'atlas, et lit la plus proche cellule de cette région.
 */
export const SEAM_NEIGHBOURS: readonly (readonly [number, number])[] = [
  [0, 0],
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1],
  [-1, -1],
  [1, -1],
  [-1, 1],
  [1, 1],
];
export const uniformGrid = (size: number, mask: Uint8Array): LayerGrid => ({
  resolution: size,
  x0: 0,
  y0: 0,
  width: size,
  height: size,
  mask,
});

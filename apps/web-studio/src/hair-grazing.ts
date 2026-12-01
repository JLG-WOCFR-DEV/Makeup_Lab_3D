/** v8 : couverture locale des cartes vues de biais. Aucun bruit écran, aucune géométrie ajoutée.
 * Le mip fixe conserve les petits interstices à incidence frontale et soutient les mèches
 * voisines à incidence rasante. Paramètres visuels, sans calibration physique. */
export const HAIR_GRAZING = {
  model: 'hair-shading-v8',
  mip: 5,
  incidence: [0.25, 0.85],
  depth: 3,
} as const;

export const HAIR_GRAZING_V9 = { model: 'hair-shading-v9', depth: 5 } as const;

export function grazingWeight(cosine: number) {
  const [low, high] = HAIR_GRAZING.incidence;
  const x = Math.min(1, Math.max(0, (Math.abs(cosine) - low) / (high - low)));
  return 1 - x * x * (3 - 2 * x);
}

export function grazingCoverage(
  coverage: number,
  localCoverage: number,
  cosine: number,
  opticalDepth: number = HAIR_GRAZING.depth,
) {
  const depth = grazingWeight(cosine) * opticalDepth;
  return depth > 0 ? 1 - (1 - coverage) * (1 - localCoverage) ** depth : coverage;
}

interface Coverage {
  width: number;
  height: number;
  red: Uint8Array;
}
/** Seulement les texels consultés par le pinceau ; aucune construction synchrone de
 * l'atlas entier. Au plus 64 Kio par atlas 4096², libérés avec son masque. */
const localMasks = new WeakMap<Coverage, Float32Array>();
export function localHairCoverage(mask: Coverage, u: number, v: number) {
  const width = Math.max(1, mask.width >> HAIR_GRAZING.mip),
    height = Math.max(1, mask.height >> HAIR_GRAZING.mip);
  let cache = localMasks.get(mask);
  if (!cache) {
    cache = new Float32Array(width * height).fill(-1);
    localMasks.set(mask, cache);
  }
  const read = (x: number, y: number) => {
    x = Math.min(x, width - 1);
    y = Math.min(y, height - 1);
    const index = y * width + x;
    if (cache![index]! >= 0) return cache![index]!;
    const x0 = Math.floor((x * mask.width) / width),
      x1 = Math.floor(((x + 1) * mask.width) / width);
    const y0 = Math.floor((y * mask.height) / height),
      y1 = Math.floor(((y + 1) * mask.height) / height);
    let sum = 0;
    for (let j = y0; j < y1; j++) for (let i = x0; i < x1; i++) sum += mask.red[j * mask.width + i]!;
    return (cache![index] = sum / (255 * (x1 - x0) * (y1 - y0)));
  };
  const x = Math.min(width - 1, Math.max(0, u * width - 0.5)),
    y = Math.min(height - 1, Math.max(0, v * height - 0.5));
  const a = Math.floor(x),
    b = Math.floor(y),
    dx = x - a,
    dy = y - b;
  return (
    (read(a, b) * (1 - dx) + read(a + 1, b) * dx) * (1 - dy) +
    (read(a, b + 1) * (1 - dx) + read(a + 1, b + 1) * dx) * dy
  );
}

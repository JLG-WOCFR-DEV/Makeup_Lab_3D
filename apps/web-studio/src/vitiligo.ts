/**
 * skin-vitiligo-v1 : plages dépigmentées ajoutées à la peau, hors MakeupLook et hors projet.
 * Motif déterministe ; approximation visuelle, sans prétention médicale ni mesure de carnation.
 */
export const VITILIGO = {
  model: 'skin-vitiligo-v1',
  resolution: 1024,
  field: 512,
  inside: 128,
  octaves: 5,
  frequency: 6.5,
  warp: 0.07,
  maxSeed: 65535,
  /**
   * Peau sans mélanine. La peau native est d'abord éclaircie par une puissance (`lift`) puis teintée (`tint`), ce qui garde son grain ;
   * `cover` est la part de la teinte claire uniforme `pale` (albédo linéaire) mêlée au cœur d'une plage.
   */
  lift: 0.42,
  tint: [0.93, 0.8, 0.74],
  pale: [0.8, 0.59, 0.51],
  cover: 0.35,
  /** Poids du bruit face aux zones de prédilection (contours des yeux et de la bouche, front, menton). */
  noise: 0.78,
  /** Retrait du champ à l'approche du bord de la peau maquillable : les plages s'y éteignent avec le relief du bruit, pas le long du masque. */
  edge: 0.45,
} as const;
export interface VitiligoSettings {
  enabled: boolean;
  coverage: number;
  intensity: number;
  softness: number;
  symmetry: number;
  seed: number;
}
export const DEFAULT_VITILIGO: Readonly<VitiligoSettings> = Object.freeze({
  enabled: false,
  coverage: 0.35,
  intensity: 0.9,
  softness: 0.3,
  symmetry: 0.7,
  seed: 2611,
});
type Unit = 'coverage' | 'intensity' | 'softness' | 'symmetry';
/** Préférences anciennes, partielles ou corrompues : valeurs finies et bornées uniquement. */
export function vitiligoSettings(value: unknown = {}): VitiligoSettings {
  const source = value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
  const unit = (key: Unit) =>
    typeof source[key] === 'number' && Number.isFinite(source[key])
      ? Math.min(1, Math.max(0, source[key]))
      : DEFAULT_VITILIGO[key];
  return {
    enabled: typeof source.enabled === 'boolean' ? source.enabled : DEFAULT_VITILIGO.enabled,
    coverage: unit('coverage'),
    intensity: unit('intensity'),
    softness: unit('softness'),
    symmetry: unit('symmetry'),
    seed:
      typeof source.seed === 'number' && Number.isFinite(source.seed)
        ? Math.max(0, Math.min(VITILIGO.maxSeed, Math.round(source.seed)))
        : DEFAULT_VITILIGO.seed,
  };
}

const smooth = (t: number) => t * t * (3 - 2 * t);
const smoothstep = (a: number, b: number, x: number) => smooth(Math.max(0, Math.min(1, (x - a) / (b - a))));
const gaussian = (u: number, v: number, x: number, y: number, rx: number, ry: number) =>
  Math.exp(-2 * (((u - x) / rx) ** 2 + ((v - y) / ry) ** 2));
/** Zones où le vitiligo du visage apparaît le plus souvent : autour des yeux et de la bouche, puis front et menton. */
export function vitiligoFocus(u: number, v: number) {
  const eyes = Math.max(gaussian(u, v, 0.31, 0.64, 0.13, 0.09), gaussian(u, v, 0.69, 0.64, 0.13, 0.09));
  const mouth = gaussian(u, v, 0.5, 0.3, 0.17, 0.11);
  return Math.min(
    1,
    Math.max(eyes, mouth, gaussian(u, v, 0.5, 0.14, 0.16, 0.08) * 0.8, gaussian(u, v, 0.5, 0.84, 0.26, 0.09) * 0.7),
  );
}
function lattice(seed: number) {
  return (x: number, y: number) => {
    let n = Math.imul(x ^ seed, 374761393) ^ Math.imul(y + seed, 668265263);
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
  };
}
function fbm(hash: (x: number, y: number) => number, x: number, y: number) {
  let sum = 0,
    weight = 0.5,
    total = 0;
  for (let octave = 0; octave < VITILIGO.octaves; octave++, x *= 2, y *= 2, weight *= 0.5) {
    const x0 = Math.floor(x),
      y0 = Math.floor(y),
      fx = smooth(x - x0),
      fy = smooth(y - y0);
    const a = hash(x0 + octave * 131, y0),
      b = hash(x0 + 1 + octave * 131, y0),
      c = hash(x0 + octave * 131, y0 + 1),
      d = hash(x0 + 1 + octave * 131, y0 + 1);
    sum += weight * (a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy);
    total += weight;
  }
  return sum / total;
}
/** Poids 0–1 de la peau maquillable, adouci : une plage s'éteint avant le bord du masque, les lèvres et les ouvertures. */
export function vitiligoInside(mask: Uint8Array): Float32Array {
  const n = VITILIGO.resolution,
    m = VITILIGO.inside,
    block = n / m;
  if (mask.length !== n * n) throw new Error('Masque de peau incompatible avec le vitiligo.');
  let grid = new Float32Array(m * m);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const code = mask[y * n + x];
      if (SKIN(code)) grid[Math.floor(y / block) * m + Math.floor(x / block)]! += 1 / (block * block);
    }
  // Trois passes de moyenne 7 × 7, bords prolongés hors peau.
  for (let pass = 0; pass < 3; pass++) {
    const next = new Float32Array(m * m);
    for (let y = 0; y < m; y++)
      for (let x = 0; x < m; x++) {
        let sum = 0;
        for (let dy = -3; dy <= 3; dy++)
          for (let dx = -3; dx <= 3; dx++) {
            const yy = y + dy,
              xx = x + dx;
            if (yy >= 0 && yy < m && xx >= 0 && xx < m) sum += grid[yy * m + xx]!;
          }
        next[y * m + x] = sum / 49;
      }
    grid = next;
  }
  for (let i = 0; i < grid.length; i++) grid[i] = smoothstep(0.5, 1, grid[i]!);
  return grid;
}
const bilinear = (grid: Float32Array, size: number, x: number, y: number) => {
  const cx = Math.max(0, Math.min(size - 1, x)),
    cy = Math.max(0, Math.min(size - 1, y));
  const x0 = Math.floor(cx),
    y0 = Math.floor(cy),
    x1 = Math.min(size - 1, x0 + 1),
    y1 = Math.min(size - 1, y0 + 1),
    fx = cx - x0,
    fy = cy - y0;
  const top = grid[y0 * size + x0]! + (grid[y0 * size + x1]! - grid[y0 * size + x0]!) * fx,
    bottom = grid[y1 * size + x0]! + (grid[y1 * size + x1]! - grid[y1 * size + x0]!) * fx;
  return top + (bottom - top) * fy;
};
/** Champ 0–1 dont le seuillage donne les plages ; ne dépend que de la disposition et de la symétrie. Lignes du haut vers le bas. */
export function vitiligoField(
  settings: Pick<VitiligoSettings, 'seed' | 'symmetry'>,
  inside: Float32Array,
): Float32Array {
  const size = VITILIGO.field,
    field = new Float32Array(size * size),
    hash = lattice(settings.seed >>> 0),
    f = VITILIGO.frequency;
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const u = (x + 0.5) / size,
        v = 1 - (y + 0.5) / size;
      // Le vitiligo est souvent bilatéral : une part du motif est lue sur la demi-face repliée.
      // Déformation du domaine : des contours découpés, comme une carte, plutôt que des taches rondes.
      const side = 0.5 + Math.abs(u - 0.5),
        wu = VITILIGO.warp * (fbm(hash, side * 3 + 41.7, v * 3 + 9.2) - 0.5),
        wv = VITILIGO.warp * (fbm(hash, side * 3 + 3.9, v * 3 + 77.1) - 0.5);
      const mirrored = fbm(hash, (side + wu) * f, (v + wv) * f),
        free = fbm(hash, (u + wu) * f + 17.3, (v + wv) * f + 5.1);
      const noise = settings.symmetry * mirrored + (1 - settings.symmetry) * free;
      const weight = bilinear(
        inside,
        VITILIGO.inside,
        ((x + 0.5) / size) * VITILIGO.inside - 0.5,
        ((y + 0.5) / size) * VITILIGO.inside - 0.5,
      );
      field[y * size + x] =
        (VITILIGO.noise * noise + (1 - VITILIGO.noise) * vitiligoFocus(u, v)) * weight - (1 - weight) * VITILIGO.edge;
    }
  return field;
}
/** Part de la peau maquillable dépigmentée pour une étendue donnée, de 2 % à 60 %. */
export const vitiligoShare = (coverage: number) => 0.02 + 0.58 * Math.pow(coverage, 1.3);
/**
 * Seuil du champ qui dépigmente cette part de la peau, lu sur l'histogramme du champ : l'étendue garde le même sens
 * quelle que soit la disposition. Il ne fait que descendre, donc les plages grandissent sans se déplacer.
 */
export function vitiligoThreshold(coverage: number, field: Float32Array) {
  const bins = new Uint32Array(512);
  let total = 0;
  for (const value of field)
    if (value > 0) {
      bins[Math.min(511, Math.floor(value * 512))]! += 1;
      total++;
    }
  let wanted = total * vitiligoShare(coverage);
  for (let bin = 511; bin >= 0; bin--) {
    wanted -= bins[bin]!;
    if (wanted <= 0) return bin / 512;
  }
  return 0;
}
const SKIN = (code: number | undefined) => code === 1 || code === 2 || code === 5 || code === 6 || code === 7;
/** Masque 0–255 des plages, à la résolution de la texture de peau. Le masque de peau coupe net les ouvertures trop fines pour le poids adouci (narines, fentes). */
export function vitiligoMask(settings: VitiligoSettings, field: Float32Array, skin: Uint8Array): Uint8Array {
  const n = VITILIGO.resolution,
    size = VITILIGO.field,
    out = new Uint8Array(n * n);
  if (field.length !== size * size || skin.length !== n * n) throw new Error('Champ de vitiligo incompatible.');
  const threshold = vitiligoThreshold(settings.coverage, field),
    width = 0.008 + settings.softness * 0.07,
    scale = size / n;
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      if (!SKIN(skin[y * n + x])) continue;
      const value = bilinear(field, size, (x + 0.5) * scale - 0.5, (y + 0.5) * scale - 0.5);
      out[y * n + x] = Math.round(255 * smoothstep(threshold - width, threshold + width, value));
    }
  return out;
}

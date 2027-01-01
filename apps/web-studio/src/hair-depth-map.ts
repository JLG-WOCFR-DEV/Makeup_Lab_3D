/**
 * hair-depth-v1 : profondeur fine entre les vraies mèches. La grille de lumière (hair-volume-v1) mélange tout sur 7 mm et
 * l'ombre directe ignore les cinq premiers : une mèche cachée sous sa voisine recevait autant de lumière qu'elle, et la
 * chevelure se lisait comme une nappe. Ici, chaque point compte les mèches croisées dans les derniers millimètres, tout
 * autour de lui. Calculé sur la géométrie, jamais peint, puis rangé dans un octet par sommet : rien à refaire par image.
 * Idée : « 100,000 Strands of Real-Time Hair », Jetha Chan (31 décembre 2026) ; aucun code repris.
 * Module pur (sans three.js), pour le worker et les tests. Changer une constante exige un nouveau modèle.
 */
export const HAIR_DEPTH = {
  model: 'hair-depth-v1',
  /** Côté d'une case et portée, en mètres ; au-delà, hair-volume-v1 prend le relais. */
  cell: 0.002,
  reach: 0.016,
  /** Directions sur toute la sphère. */
  rays: 48,
  /** Extinction par couche, comme la carte d'opacité profonde. */
  extinction: 0.8,
  /** Ouverture à partir de laquelle rien ne s'assombrit. À 0,35, la chevelure garde sa luminosité moyenne (mesuré). */
  open: 0.35,
  /** Lumière gardée au plus profond : il en arrive toujours par les côtés. */
  floor: 0.12,
  /** Plus grand nombre de cases ; une chevelure plus vaste prend des cases plus grandes. */
  cells: 12_000_000,
} as const;

export interface DepthStrands {
  count: number;
  starts: Uint32Array;
  points: Float32Array;
  width: number;
  widths?: Uint8Array;
  /** Mèches gardées par l'implantation (hairline-recession-v1) ; absent : toutes. */
  kept?: Uint8Array | null;
}

/** Directions régulières (spirale de Fibonacci), sans hasard : la même coupe donne toujours les mêmes octets. */
export function depthRays(count: number = HAIR_DEPTH.rays) {
  return Array.from({ length: count }, (_, i) => {
    const y = 1 - (2 * i + 1) / count,
      r = Math.sqrt(1 - y * y),
      a = i * Math.PI * (3 - Math.sqrt(5));
    return [Math.cos(a) * r, y, Math.sin(a) * r] as const;
  });
}

type DepthSettings = { [K in keyof typeof HAIR_DEPTH]: K extends 'model' ? string : number };
/**
 * Deux octets par point : part de lumière gardée (255 pour une mèche posée sur le dessus), puis surplus de lumière des
 * mèches qui dépassent (0 pour toutes les autres).
 */
export function computeHairDepth(
  { count, starts, points, width, widths, kept }: DepthStrands,
  settings: DepthSettings = HAIR_DEPTH,
) {
  const { reach, rays, extinction, open, floor, cells } = settings,
    total = starts[count]!,
    out = new Uint8Array(total * 2).fill(255),
    min = [Infinity, Infinity, Infinity],
    max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < total * 3; i++) {
    const v = points[i]!;
    if (v < min[i % 3]!) min[i % 3] = v;
    if (v > max[i % 3]!) max[i % 3] = v;
  }
  for (let i = 1; i < out.length; i += 2) out[i] = 0;
  if (!total || !min.every(Number.isFinite)) return out;
  const sides = (cell: number) => min.map((v, k) => Math.ceil((max[k]! - v) / cell) + 2 * margin(cell)),
    margin = (cell: number) => Math.ceil(reach / cell) + 2;
  let { cell } = settings;
  while (sides(cell).reduce((a, b) => a * b) > cells) cell *= 1.1;
  const [nx, ny, nz] = sides(cell) as [number, number, number],
    [ox, oy, oz] = min.map(v => v - margin(cell) * cell) as [number, number, number],
    layers = new Float32Array(nx * ny * nz);
  // Couches croisées par case : surface des rubans, vue sous tous les angles (π/4 en moyenne pour un cylindre).
  for (let s = 0; s < count; s++) {
    if (kept && !kept[s]) continue;
    const wide = width * ((widths?.[s] ?? 255) / 255) * (Math.PI / 4);
    for (let i = starts[s]! + 1; i < starts[s + 1]!; i++) {
      const a = i * 3 - 3,
        dx = points[a + 3]! - points[a]!,
        dy = points[a + 4]! - points[a + 1]!,
        dz = points[a + 5]! - points[a + 2]!,
        length = Math.sqrt(dx * dx + dy * dy + dz * dz),
        steps = Math.ceil(length / (cell * 0.5)) || 1,
        share = (wide * length) / steps / (cell * cell);
      for (let k = 0; k < steps; k++) {
        const t = (k + 0.5) / steps,
          x = ((points[a]! + dx * t - ox) / cell) | 0,
          y = ((points[a + 1]! + dy * t - oy) / cell) | 0,
          z = ((points[a + 2]! + dz * t - oz) / cell) | 0;
        layers[x + nx * (y + ny * z)]! += share;
      }
    }
  }
  // Un pas par case ; la case du point et ses voisines immédiates ne lui font pas d'ombre : c'est sa propre mèche.
  const steps = Math.round(reach / cell),
    first = 2,
    offsets = new Int32Array(rays * (steps - first + 1));
  depthRays(rays).forEach(([x, y, z], r) => {
    for (let k = first; k <= steps; k++)
      offsets[r * (steps - first + 1) + k - first] =
        Math.round(x * k) + nx * (Math.round(y * k) + ny * Math.round(z * k));
  });
  const known = new Float32Array(layers.length).fill(-1),
    run = steps - first + 1,
    opening = (at: number) => {
      const before = known[at]!;
      if (before >= 0) return before;
      let sum = 0;
      for (let r = 0, o = 0; r < rays; r++) {
        let crossed = 0;
        for (let k = 0; k < run; k++) crossed += layers[at + offsets[o++]!]!;
        sum += Math.exp(-extinction * crossed);
      }
      return (known[at] = sum / rays);
    };
  const light = new Float32Array(total);
  for (let i = 0; i < total; i++) {
    const u = (points[i * 3]! - ox) / cell - 0.5,
      v = (points[i * 3 + 1]! - oy) / cell - 0.5,
      w = (points[i * 3 + 2]! - oz) / cell - 0.5,
      x = Math.floor(u),
      y = Math.floor(v),
      z = Math.floor(w),
      fx = u - x,
      fy = v - y,
      fz = w - z,
      at = x + nx * (y + ny * z);
    let value = 0;
    for (let k = 0; k < 8; k++)
      value +=
        opening(at + (k & 1) + (k & 2 ? nx : 0) + (k & 4 ? nx * ny : 0)) *
        (k & 1 ? fx : 1 - fx) *
        (k & 2 ? fy : 1 - fy) *
        (k & 4 ? fz : 1 - fz);
    light[i] = value;
  }
  // La lumière rendue aux mèches dégagées ne dépasse jamais celle retirée aux creux : une coupe aérée ne s'éclaircit pas.
  const dimmed = (value: number) => Math.min(1, floor + (1 - floor) * (value / open)),
    above = (value: number) => Math.max(0, (value - open) / (1 - open));
  let taken = 0,
    given = 0;
  for (const value of light) {
    taken += 1 - dimmed(value);
    given += above(value);
  }
  const share = given > taken ? taken / given : 1;
  for (let i = 0; i < total; i++) {
    out[i * 2] = Math.round(255 * dimmed(light[i]!));
    out[i * 2 + 1] = Math.round(255 * share * above(light[i]!));
  }
  return out;
}

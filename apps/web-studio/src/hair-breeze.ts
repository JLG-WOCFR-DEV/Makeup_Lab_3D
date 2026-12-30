/**
 * hair-breeze-v1 : un vrai courant d'air pour les guides de hair-dynamics-v1. Réglage de rendu, hors look et hors
 * projet, éteint par défaut et chargé à la demande.
 * La brise d'origine est une seule onde régulière, sans mouvement vertical. Ici l'air est un champ de petits tourbillons
 * qui se déplace : deux mèches voisines bougent ensemble, deux mèches éloignées non, et une bouffée entre par un côté du
 * visage puis traverse la chevelure. Le champ est le rotationnel d'un bruit : l'air tourne et contourne, il ne sort de
 * nulle part (Bridson et al. 2007, « Curl-noise for procedural fluid flow »). Il est calculé une fois dans un cube
 * répété, puis lu à chaque image.
 * Idée du courant cohérent et mobile : « Ink Collision », Sabo Sugi (CodePen). Inspiration seulement, aucun code repris.
 */
import { HAIR_AIR, type HairAir } from './hair-dynamics';

export const HAIR_BREEZE = {
  model: 'hair-breeze-v1',
  /** Cube répété : points par côté, et tourbillons par côté. */
  size: 32,
  cells: 4,
  /** Taille d'un tourbillon, en mètres : une mèche entière, pas la tête. */
  eddy: 0.16,
  /** D'où vient l'air (de face, sur la droite de l'image) et sa vitesse, en m/s. */
  toward: [-0.78, 0.06, -0.62],
  speed: 0.2,
  /** Second étage, plus fin et plus rapide : taille, vitesse et part. */
  fine: { scale: 0.43, speed: 1.7, share: 0.45 },
  /** Bouffées : vitesse de traversée (m/s), force au plus calme et au plus fort, poussée dans le sens de l'air. */
  gust: { speed: 0.35, calm: 0.35, strong: 1.9, push: 0.7 },
  /** Accélération efficace, égale à celle de la brise d'origine : seule la forme du mouvement change. */
  level: 0.46,
} as const;

const { size: N, cells } = HAIR_BREEZE;

/** Bruit de gradient périodique (Perlin), une graine par composante. */
function noise(seed: number) {
  const hash = (x: number, y: number, z: number) => {
      let h = seed + (x % cells) * 374761393 + (y % cells) * 668265263 + (z % cells) * 1274126177;
      h = Math.imul(h ^ (h >>> 13), 1274126177);
      return ((h ^ (h >>> 16)) >>> 0) / 2 ** 32;
    },
    /** Gradient unitaire tiré sur la sphère. */
    gradient = (x: number, y: number, z: number) => {
      const up = hash(x, y, z) * 2 - 1,
        turn = hash(x + cells, y, z + 7 * cells + 1) * 2 * Math.PI,
        flat = Math.sqrt(1 - up * up);
      return [flat * Math.cos(turn), flat * Math.sin(turn), up] as const;
    },
    ease = (t: number) => t * t * t * (t * (t * 6 - 15) + 10),
    out = new Float64Array(N ** 3);
  for (let z = 0; z < N; z++)
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++) {
        const p = [x, y, z].map(v => (v / N) * cells),
          i = p.map(Math.floor) as [number, number, number],
          f = p.map((v, c) => v - i[c]!) as [number, number, number],
          e = f.map(ease) as [number, number, number];
        let sum = 0;
        for (let k = 0; k < 8; k++) {
          const o = [k & 1, (k >> 1) & 1, k >> 2] as const,
            g = gradient(i[0] + o[0], i[1] + o[1], i[2] + o[2]);
          let weight = 1,
            dot = 0;
          for (let c = 0; c < 3; c++) {
            weight *= o[c] ? e[c]! : 1 - e[c]!;
            dot += g[c]! * (f[c]! - o[c]!);
          }
          sum += weight * dot;
        }
        out[z * N * N + y * N + x] = sum;
      }
  return out;
}

/** Vitesse de l'air dans le cube répété, de norme efficace 1. Sa divergence discrète est nulle par construction. */
export function eddyTile() {
  const [a, b, c] = [noise(11), noise(5701), noise(90001)],
    at = (x: number, y: number, z: number) => ((z + N) % N) * N * N + ((y + N) % N) * N + ((x + N) % N),
    tile = new Float32Array(N ** 3 * 3);
  let energy = 0;
  for (let z = 0; z < N; z++)
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++) {
        const dx = (f: Float64Array) => f[at(x + 1, y, z)]! - f[at(x - 1, y, z)]!,
          dy = (f: Float64Array) => f[at(x, y + 1, z)]! - f[at(x, y - 1, z)]!,
          dz = (f: Float64Array) => f[at(x, y, z + 1)]! - f[at(x, y, z - 1)]!,
          v = [dy(c!) - dz(b!), dz(a!) - dx(c!), dx(b!) - dy(a!)];
        tile.set(v, at(x, y, z) * 3);
        energy += v[0]! ** 2 + v[1]! ** 2 + v[2]! ** 2;
      }
  const scale = 1 / Math.sqrt(energy / N ** 3);
  for (let i = 0; i < tile.length; i++) tile[i]! *= scale;
  return tile;
}

/** Bouffée en un lieu et un instant : une suite de vagues inégales, entre 0 et 1, qui avance avec l'air. */
export function gustAt(seconds: number) {
  const wave =
      0.5 * Math.sin(seconds * 0.71 + 0.4) + 0.3 * Math.sin(seconds * 1.23 + 2.1) + 0.2 * Math.sin(seconds * 2.03),
    t = Math.min(1, Math.max(0, (wave + 0.45) / 1.2));
  return t * t * (3 - 2 * t);
}

export class HairBreeze implements HairAir {
  private readonly tile = eddyTile();
  private readonly toward: readonly [number, number, number];
  /** Bouffée moyenne : la poussée s'annule en moyenne, la coupe garde sa forme. */
  private readonly mean: number;
  private readonly scale: number;
  constructor() {
    const [x, y, z] = HAIR_BREEZE.toward,
      length = Math.hypot(x, y, z),
      { calm, strong, push } = HAIR_BREEZE.gust,
      { share } = HAIR_BREEZE.fine;
    this.toward = [x / length, y / length, z / length];
    let sum = 0,
      energy = 0;
    const count = 6000,
      gusts = Array.from({ length: count }, (_, i) => gustAt(i * 0.1));
    for (const gust of gusts) sum += gust;
    this.mean = sum / count;
    for (const gust of gusts)
      energy += (calm + (strong - calm) * gust) ** 2 * (1 + share ** 2) + (push * strong * (gust - this.mean)) ** 2;
    this.scale = HAIR_BREEZE.level / Math.sqrt(energy / count);
  }
  /** Lecture lissée du cube, ajoutée à `out`. */
  private read(x: number, y: number, z: number, gain: number, out: Float32Array, o: number) {
    const { tile } = this,
      ix = Math.floor(x),
      iy = Math.floor(y),
      iz = Math.floor(z),
      fx = x - ix,
      fy = y - iy,
      fz = z - iz;
    for (let k = 0; k < 8; k++) {
      const a = k & 1,
        b = (k >> 1) & 1,
        c = k >> 2,
        w = gain * (a ? fx : 1 - fx) * (b ? fy : 1 - fy) * (c ? fz : 1 - fz),
        i = (((iz + c) & (N - 1)) * N * N + ((iy + b) & (N - 1)) * N + ((ix + a) & (N - 1))) * 3;
      out[o]! += w * tile[i]!;
      out[o + 1]! += w * tile[i + 1]!;
      out[o + 2]! += w * tile[i + 2]!;
    }
  }
  fill(rest: Float32Array, free: Float32Array, time: number, gain: number, out: Float32Array) {
    const { eddy, speed, fine, gust } = HAIR_BREEZE,
      [dx, dy, dz] = this.toward,
      step = N / cells / eddy,
      drift = speed * time,
      level = gain * this.scale;
    for (let n = 0; n < free.length; n++) {
      const o = n * 3;
      out[o] = out[o + 1] = out[o + 2] = 0;
      if (!free[n]) continue;
      const x = rest[o]!,
        y = rest[o + 1]!,
        z = rest[o + 2]!,
        wave = gustAt(time - (x * dx + y * dy + z * dz) / gust.speed),
        force = level * (gust.calm + (gust.strong - gust.calm) * wave),
        push = level * gust.push * gust.strong * (wave - this.mean),
        far = drift * fine.speed;
      this.read((x - dx * drift) * step, (y - dy * drift) * step, (z - dz * drift) * step, force, out, o);
      const small = step / fine.scale;
      // Décalé d'un demi-cube : les deux étages ne se superposent jamais.
      this.read(
        (x - dx * far) * small + N / 2,
        (y - dy * far) * small + N / 3,
        (z - dz * far) * small,
        force * fine.share,
        out,
        o,
      );
      out[o]! += push * dx;
      out[o + 1]! += push * dy;
      out[o + 2]! += push * dz;
    }
  }
}

let breeze: HairBreeze | null = null;
/** Pose le courant d'air sur toutes les chevelures, ou rend la brise d'origine. */
export function setHairBreeze(enabled: boolean) {
  HAIR_AIR.current = enabled ? (breeze ??= new HairBreeze()) : null;
}

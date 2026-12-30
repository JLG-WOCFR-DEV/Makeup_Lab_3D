/**
 * hair-dynamics-v1 : la chevelure suit quelques centaines de mèches guides simulées. Chaque guide pend sous le point où
 * il quitte le crâne (gravité, inertie, longueur constante), entraîne ses voisines et bute sur la peau du visage
 * ouvert : oreilles, joues, cou, épaules ou tissu. Toutes les mèches affichées suivent leurs deux guides les plus
 * proches (hair-strands.ts). Au repos, le déplacement est exactement nul : la coupe est celle qui a été dessinée ou
 * coiffée au salon. Mètres, repère des mèches ; hors look et hors projet. Ce module ne dépend pas de Three.
 */
import { SkinField } from './hair-salon-skin';

export const HAIR_DYNAMICS = {
  model: 'hair-dynamics-v1',
  guides: 240,
  nodes: 16,
  neighbours: 4,
  gravity: 9.81,
  /** Rappel d'un pendule de la longueur libre, plus une raideur de fibre, en s⁻². */
  pendulum: 1.15,
  stiffness: 14,
  damping: 0.26,
  /** Frottement de l'air, en s⁻¹. */
  drag: 1.2,
  /** Part du mouvement rendue aux voisines à chaque pas : les mèches restent groupées. */
  coupling: 0.22,
  /** Pas maximal et nombre de pas par image. */
  step: 1 / 90,
  steps: 4,
  /** Déplacement maximal d'un guide, en mètres, et par rapport à sa longueur libre. */
  reach: 0.09,
  slope: 0.45,
  /** Garde au-dessus de la peau que le mouvement ne franchit pas ; une mèche déjà plus basse garde sa place. */
  clearance: 0.0012,
  /** Appui : frottement d'une mèche posée sur la peau ou le tissu. */
  contact: 0.006,
  contactLoss: 9,
  friction: 0.35,
  /** Part de l'orbite de la caméra ressentie comme une rotation de la tête. */
  orbit: 0.3,
  /** Brise : accélération en m/s². */
  breeze: 0.6,
  /** Case de la grille de distance, en mètres : assez fine pour l'oreille. */
  cell: 0.005,
  /** Cases libres autour du buste : au-delà, la distance est constante et la grille se quitte sans marche. */
  margin: 13,
} as const;

export interface HairRigInput {
  points: Float32Array;
  starts: Uint32Array;
  count: number;
  /** Peau du visage ouvert, dans le repère des mèches. */
  skin: Float32Array;
  index: Uint32Array;
  /** Épaisseur du tissu sous l'encolure. */
  cloth: boolean;
  /** Cartes : longueur entre le crâne et le début de chaque mèche, en mètres. Un fragment suit le guide qu'il longe. */
  lead?: Float32Array;
}
/** Au-delà, une carte commence dans les longueurs et non au crâne, en mètres. */
const FRAGMENT = 0.015;
/** Guides d'une coupe et attache de chaque point ; calculé hors du fil de rendu. */
export interface HairRig {
  guides: number;
  /** Repos des guides : `guides × nodes × 3`. */
  rest: Float32Array;
  /** Longueur libre sous le dernier appui, en mètres ; 0 pour un nœud tenu par le crâne. */
  free: Float32Array;
  /** Distance du nœud à la peau au repos, et course vers elle avant que sa mèche la plus basse ne touche. */
  gap: Float32Array;
  slack: Float32Array;
  neighbours: Uint8Array;
  /** Sommet de peau le plus proche des nœuds en appui (−1 ailleurs) et sa direction : ils suivent la joue qui bouge. */
  skinVertex: Int32Array;
  outward: Float32Array;
  /** Par point : guides (8 + 8 bits), poids du premier, mobilité, position le long de la mèche. */
  bind: Uint16Array;
  field: SkinField['grid'];
}

const { nodes: P } = HAIR_DYNAMICS;
const smooth = (x: number, a: number, b: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Où une mèche est tenue : couchée sur le dessus de la tête, ou collée au crâne derrière les tempes. */
function held(field: SkinField, x: number, y: number, z: number, normal: number[]) {
  const gap = field.distance(x, y, z);
  if (gap > 0.036) return false;
  if (gap < 0.006 && y > 1.56 && z < 0.05) return true;
  if (y < 1.6) return false;
  return field.outward(x, y, z, normal)[1]! > 0.25;
}

export function buildHairRig({ points, starts, count, skin, lead }: HairRigInput, grid: SkinField['grid']): HairRig {
  const field = new SkinField(grid),
    total = starts[count]!,
    along = new Float32Array(total),
    free = new Float32Array(total),
    gaps = new Float32Array(total),
    normal = [0, 0, 0];
  const fragment = (s: number) => (lead?.[s] ?? 0) > FRAGMENT;
  // Longueur parcourue, distance à la peau et longueur libre de chaque point.
  for (let s = 0; s < count; s++) {
    let length = 0,
      last = fragment(s) ? -lead![s]! : 0;
    for (let i = starts[s]!; i < starts[s + 1]!; i++) {
      const o = i * 3;
      if (i > starts[s]!)
        length += Math.hypot(
          points[o]! - points[o - 3]!,
          points[o + 1]! - points[o - 2]!,
          points[o + 2]! - points[o - 1]!,
        );
      along[i] = length;
      gaps[i] = field.distance(points[o]!, points[o + 1]!, points[o + 2]!);
      if ((i === starts[s] && !fragment(s)) || held(field, points[o]!, points[o + 1]!, points[o + 2]!, normal))
        last = length;
      free[i] = length - last;
    }
    for (let i = starts[s]!; i < starts[s + 1]!; i++) along[i] = length > 0 ? along[i]! / length : 0;
  }
  const at = (s: number, u: number, out: Float32Array, o: number) => {
    let i = starts[s]! + 1;
    const end = starts[s + 1]! - 1;
    while (i < end && along[i]! < u) i++;
    const low = along[i - 1]!,
      span = along[i]! - low,
      t = span > 0 ? Math.min(1, Math.max(0, (u - low) / span)) : 0;
    for (let c = 0; c < 3; c++) out[o + c] = points[i * 3 - 3 + c]! * (1 - t) + points[i * 3 + c]! * t;
  };
  // Signature d'une mèche : trois points de sa longueur. Les mèches d'un même guide partent et tombent ensemble.
  const D = 9,
    signature = new Float32Array(count * D);
  for (let s = 0; s < count; s++) [0.3, 0.65, 1].forEach((u, k) => at(s, u, signature, s * D + k * 3));
  // Un guide part toujours du crâne.
  let whole = Uint32Array.from({ length: count }, (_, s) => s);
  if (lead) {
    const rooted = whole.filter(s => !fragment(s));
    if (rooted.length) whole = rooted;
  }
  const G = Math.min(HAIR_DYNAMICS.guides, whole.length),
    centres = new Float32Array(G * D),
    square = (s: number, g: number) => {
      let sum = 0;
      for (let k = 0; k < D; k++) sum += (signature[s * D + k]! - centres[g * D + k]!) ** 2;
      return sum;
    };
  // Échantillon éloigné, puis deux recentrages.
  const sample = Math.min(whole.length, 4000),
    pick = (n: number) => whole[Math.floor((n * whole.length) / sample)]!,
    nearest = new Float32Array(sample).fill(Infinity),
    owner = new Uint8Array(sample);
  let next = 0;
  for (let g = 0; g < G; g++) {
    centres.set(signature.subarray(pick(next) * D, pick(next) * D + D), g * D);
    let far = -1;
    for (let n = 0; n < sample; n++) {
      const d = square(pick(n), g);
      if (d < nearest[n]!) {
        nearest[n] = d;
        owner[n] = g;
      }
      if (nearest[n]! > far) {
        far = nearest[n]!;
        next = n;
      }
    }
  }
  for (let pass = 0; pass < 2; pass++) {
    const sums = new Float64Array(G * D),
      sizes = new Uint32Array(G);
    for (let n = 0; n < sample; n++) {
      const g = owner[n]!;
      sizes[g]!++;
      for (let k = 0; k < D; k++) sums[g * D + k]! += signature[pick(n) * D + k]!;
    }
    for (let g = 0; g < G; g++)
      if (sizes[g]) for (let k = 0; k < D; k++) centres[g * D + k] = sums[g * D + k]! / sizes[g]!;
    for (let n = 0; n < sample; n++) {
      let best = Infinity;
      for (let g = 0; g < G; g++) {
        const d = square(pick(n), g);
        if (d < best) {
          best = d;
          owner[n] = g;
        }
      }
      nearest[n] = best;
    }
  }
  // Le guide est une vraie mèche : la plus proche du centre de son groupe.
  const chosen = new Uint32Array(G);
  for (let g = 0; g < G; g++) {
    let best = Infinity;
    for (let n = 0; n < sample; n++) {
      const d = square(pick(n), g);
      if (d < best) {
        best = d;
        chosen[g] = pick(n);
      }
    }
  }
  const rest = new Float32Array(G * P * 3),
    guideFree = new Float32Array(G * P),
    gap = new Float32Array(G * P),
    slack = new Float32Array(G * P).fill(Infinity);
  for (let g = 0; g < G; g++) {
    centres.set(signature.subarray(chosen[g]! * D, chosen[g]! * D + D), g * D);
    let length = 0,
      last = 0;
    for (let i = 0; i < P; i++) {
      const n = g * P + i,
        o = n * 3;
      at(chosen[g]!, i / (P - 1), rest, o);
      if (i) length += Math.hypot(rest[o]! - rest[o - 3]!, rest[o + 1]! - rest[o - 2]!, rest[o + 2]! - rest[o - 1]!);
      if (!i || held(field, rest[o]!, rest[o + 1]!, rest[o + 2]!, normal)) last = length;
      guideFree[n] = length - last;
      gap[n] = field.distance(rest[o]!, rest[o + 1]!, rest[o + 2]!);
    }
  }
  // Attache de chaque mèche, et course laissée au guide par la plus basse de ses mèches (les 3 % les plus basses exclues).
  const bind = new Uint16Array(total * 4),
    low: number[][] = Array.from({ length: G * P }, () => []);
  /** Guide que longe un fragment : le plus proche de ses points, en moyenne. */
  const beside = (s: number) => {
    let best = 0,
      least = Infinity;
    for (let g = 0; g < G; g++) {
      let sum = 0;
      for (let i = starts[s]!; i < starts[s + 1]! && sum < least; i++) sum += Math.sqrt(nearestNode(g, i)[0]);
      if (sum < least) {
        least = sum;
        best = g;
      }
    }
    return best;
  };
  /** Carré de la distance au guide, et position le long de lui. */
  const nearestNode = (g: number, i: number): [number, number] => {
    let least = Infinity,
      u = 0;
    for (let k = 0; k < P - 1; k++) {
      const p = (g * P + k) * 3,
        e = [0, 1, 2].map(c => rest[p + 3 + c]! - rest[p + c]!),
        d = [0, 1, 2].map(c => points[i * 3 + c]! - rest[p + c]!),
        size = e[0]! ** 2 + e[1]! ** 2 + e[2]! ** 2,
        t = size > 0 ? Math.min(1, Math.max(0, (d[0]! * e[0]! + d[1]! * e[1]! + d[2]! * e[2]!) / size)) : 0,
        away = (d[0]! - t * e[0]!) ** 2 + (d[1]! - t * e[1]!) ** 2 + (d[2]! - t * e[2]!) ** 2;
      if (away < least) {
        least = away;
        u = (k + t) / (P - 1);
      }
    }
    return [least, u];
  };
  for (let s = 0; s < count; s++) {
    let a = 0,
      b = 0,
      da = Infinity,
      db = Infinity;
    const aside = fragment(s) && whole.length < count;
    if (aside) a = b = beside(s);
    for (let g = 0; g < G && !aside; g++) {
      const d = square(s, g);
      if (d < da) {
        b = a;
        db = da;
        a = g;
        da = d;
      } else if (d < db) {
        b = g;
        db = d;
      }
    }
    if (G < 2) db = Infinity;
    const weight = aside || db === Infinity ? 1 : db / (da + db || 1);
    for (let i = starts[s]!; i < starts[s + 1]!; i++) {
      const u = aside ? nearestNode(a, i)[1] : along[i]!,
        move = smooth(free[i]!, 0.002, 0.03);
      bind[i * 4] = a + b * 256;
      bind[i * 4 + 1] = Math.round(weight * 65535);
      bind[i * 4 + 2] = Math.round(move * 65535);
      bind[i * 4 + 3] = Math.round(u * 65535);
      if (move < 0.3) continue;
      const n = Math.round(u * (P - 1));
      low[a * P + n]!.push(gaps[i]!);
      if (1 - weight > 0.25) low[b * P + n]!.push(gaps[i]!);
    }
  }
  for (let n = 0; n < G * P; n++) {
    const list = low[n]!;
    if (!list.length) {
      slack[n] = Math.max(0, gap[n]! - HAIR_DYNAMICS.clearance);
      continue;
    }
    list.sort((x, y) => x - y);
    slack[n] = Math.max(0, Math.min(gap[n]!, list[Math.floor(list.length * 0.03)]!) - HAIR_DYNAMICS.clearance);
  }
  const neighbours = new Uint8Array(G * HAIR_DYNAMICS.neighbours);
  for (let g = 0; g < G; g++) {
    const order = Array.from({ length: G }, (_, n) => n)
      .filter(n => n !== g)
      .map(n => [square(chosen[n]!, g), n] as const)
      .sort((x, y) => x[0] - y[0]);
    for (let k = 0; k < HAIR_DYNAMICS.neighbours; k++)
      neighbours[g * HAIR_DYNAMICS.neighbours + k] = order[k]?.[1] ?? g;
  }
  // Nœuds libres posés près du visage : le sommet de peau qu'ils suivront.
  const skinVertex = new Int32Array(G * P).fill(-1),
    outward = new Float32Array(G * P * 3);
  for (let n = 0; n < G * P; n++) {
    const x = rest[n * 3]!,
      y = rest[n * 3 + 1]!,
      z = rest[n * 3 + 2]!;
    if (!guideFree[n] || slack[n]! > 0.008 || gap[n]! > 0.04 || z < -0.02 || y < 1.47) continue;
    let best = Infinity;
    for (let v = 0; v < skin.length; v += 3) {
      const d = (skin[v]! - x) ** 2 + (skin[v + 1]! - y) ** 2 + (skin[v + 2]! - z) ** 2;
      if (d < best) {
        best = d;
        skinVertex[n] = v / 3;
      }
    }
    field.outward(x, y, z, normal);
    outward.set(normal, n * 3);
  }
  return { guides: G, rest, free: guideFree, gap, slack, neighbours, skinVertex, outward, bind, field: grid };
}

/** Mouvement d'une image, dans le repère des mèches. */
export interface HairDrive {
  /** Vitesse angulaire de la tête, rad/s. */
  spin: readonly [number, number, number];
  /** Verticale du monde vue depuis la tête. */
  down: readonly [number, number, number];
  /** Pivot du cou, en mètres. */
  pivot: readonly [number, number, number];
  breeze: number;
}
/** Sphère de test, en mètres. */
export type HairBall = readonly [number, number, number, number];

/** Accélération de l'air en chaque nœud libre (m/s²), écrite dans `out`. */
export interface HairAir {
  fill(rest: Float32Array, free: Float32Array, time: number, gain: number, out: Float32Array): void;
}
/** hair-breeze-v1 : courant d'air commun à toutes les coupes ; `null` garde la brise d'origine au bit près. */
export const HAIR_AIR: { current: HairAir | null } = { current: null };

export class HairDynamics {
  readonly field: SkinField;
  /** Déplacement des guides par rapport au repos. */
  readonly shift: Float32Array;
  readonly speed: Float32Array;
  /** Soulèvement de chaque nœud par la peau qui bouge ; rempli par l'appelant. */
  readonly lift: Float32Array;
  readonly stats = { contacts: 0, maximum: 0, stepMs: 0 };
  ball: HairBall | null = null;
  time = 0;
  private air: Float32Array | null = null;
  private readonly before: Float32Array;
  private readonly lengths: Float32Array;
  private readonly rate: Float32Array;
  private readonly spin = [0, 0, 0];
  private readonly normal = [0, 0, 0];
  constructor(readonly rig: HairRig) {
    const { guides, rest, free } = rig,
      total = guides * P;
    this.field = new SkinField(rig.field);
    this.shift = new Float32Array(total * 3);
    this.speed = new Float32Array(total * 3);
    this.before = new Float32Array(total * 3);
    this.lift = new Float32Array(total);
    this.lengths = new Float32Array(total);
    this.rate = new Float32Array(total);
    for (let n = 0; n < total; n++) {
      if (n % P)
        this.lengths[n] = Math.hypot(
          rest[n * 3]! - rest[n * 3 - 3]!,
          rest[n * 3 + 1]! - rest[n * 3 - 2]!,
          rest[n * 3 + 2]! - rest[n * 3 - 1]!,
        );
      this.rate[n] =
        (HAIR_DYNAMICS.gravity * HAIR_DYNAMICS.pendulum) / Math.max(0.004, free[n]!) + HAIR_DYNAMICS.stiffness;
    }
  }
  /** Souplesse : une masse attachée (chignon, tresses) ou très bouclée suit la tête presque d'un bloc. */
  soften(loose: number) {
    const gain = Math.min(1.1, loose) ** 2;
    for (let n = 0; n < this.rate.length; n++) this.rate[n]! /= gain;
  }
  reset() {
    this.shift.fill(0);
    this.speed.fill(0);
    this.lift.fill(0);
    this.spin.fill(0);
    this.time = 0;
    this.stats.contacts = this.stats.maximum = 0;
  }
  step(delta: number, { spin, down, pivot, breeze }: HairDrive) {
    if (!(delta > 0)) return;
    const started = performance.now(),
      seconds = Math.min(delta, HAIR_DYNAMICS.step * HAIR_DYNAMICS.steps),
      steps = Math.max(1, Math.ceil(seconds / HAIR_DYNAMICS.step - 1e-6)),
      h = seconds / steps,
      turn = [0, 1, 2].map(c => {
        const now = Math.max(-8, Math.min(8, spin[c] || 0)),
          change = (now - this.spin[c]!) / steps;
        this.spin[c] = now;
        return change;
      }) as [number, number, number];
    this.stats.contacts = 0;
    const source = breeze ? HAIR_AIR.current : null;
    if (source) {
      // Une lecture par image : l'air change peu entre deux pas.
      this.air ??= new Float32Array(this.shift.length);
      source.fill(this.rig.rest, this.rig.free, this.time + seconds, breeze * smooth(this.time, 0, 1.5), this.air);
    } else this.air = null;
    for (let s = 0; s < steps; s++) this.advance(h, turn, down, pivot, breeze);
    this.stats.stepMs = performance.now() - started;
  }
  private advance(
    h: number,
    [tx, ty, tz]: [number, number, number],
    down: HairDrive['down'],
    [px, py, pz]: HairDrive['pivot'],
    breeze: number,
  ) {
    const { rig, shift, speed, before, lengths, rate, field, normal, lift, ball, air } = this,
      { guides, rest, free, slack, gap, neighbours } = rig,
      { gravity, damping, drag, coupling, reach, slope, contact, contactLoss, friction, breeze: wind } = HAIR_DYNAMICS,
      K = HAIR_DYNAMICS.neighbours,
      [sx, sy, sz] = this.spin as [number, number, number],
      // La coupe est au repos sous la verticale : seul l'écart de gravité agit.
      gx = down[0] * gravity,
      gy = (down[1] + 1) * gravity,
      gz = down[2] * gravity;
    this.time += h;
    const t = this.time,
      blow = breeze * wind * smooth(t, 0, 1.5);
    before.set(shift);
    for (let n = 0; n < guides * P; n++) {
      if (!free[n]) continue;
      const o = n * 3,
        x = rest[o]! - px,
        y = rest[o + 1]! - py,
        z = rest[o + 2]! - pz,
        // Une brise qui traverse la chevelure, avec des bouffées lentes.
        phase = rest[o]! * 9 + rest[o + 1]! * 5 + rest[o + 2]! * 7,
        gust = blow * (0.65 + 0.35 * Math.sin(t * 0.43 + 1.3)),
        ax = air
          ? gx + air[o]!
          : gx + gust * (0.6 * Math.sin(t * 1.13 + phase) + 0.4 * Math.sin(t * 2.37 + phase * 1.7)),
        ay = air ? gy + air[o + 1]! : gy,
        az = air
          ? gz + air[o + 2]!
          : gz + gust * (0.5 * Math.cos(t * 0.91 + phase * 0.8) + 0.35 * Math.sin(t * 1.93 + phase * 1.4)),
        resting = gap[n]! < contact ? contactLoss : 0,
        k = rate[n]!,
        loss = 1 / (1 + h * (2 * damping * Math.sqrt(k) + drag + resting) + h * h * k);
      // La tête accélère sous la mèche, qui reste en arrière ; l'air freine ce qu'elle emporte.
      speed[o] = (speed[o]! - (ty * z - tz * y) + h * (ax - drag * (sy * z - sz * y) - k * shift[o]!)) * loss;
      speed[o + 1] =
        (speed[o + 1]! - (tz * x - tx * z) + h * (ay - drag * (sz * x - sx * z) - k * shift[o + 1]!)) * loss;
      speed[o + 2] =
        (speed[o + 2]! - (tx * y - ty * x) + h * (az - drag * (sx * y - sy * x) - k * shift[o + 2]!)) * loss;
      for (let c = 0; c < 3; c++) shift[o + c]! += h * speed[o + c]!;
    }
    let contacts = 0,
      maximum = 0;
    for (let g = 0; g < guides; g++)
      for (let i = 1; i < P; i++) {
        const n = g * P + i,
          o = n * 3;
        if (!free[n]) continue;
        for (let c = 0; c < 3; c++) {
          let mean = 0;
          for (let k = 0; k < K; k++) mean += shift[(neighbours[g * K + k]! * P + i) * 3 + c]!;
          shift[o + c]! += coupling * (mean / K - shift[o + c]!);
        }
        // Longueur du segment, depuis le nœud du dessus déjà placé.
        let x = rest[o]! + shift[o]!,
          y = rest[o + 1]! + shift[o + 1]!,
          z = rest[o + 2]! + shift[o + 2]!;
        const ux = rest[o - 3]! + shift[o - 3]!,
          uy = rest[o - 2]! + shift[o - 2]!,
          uz = rest[o - 1]! + shift[o - 1]!,
          scale = lengths[n]! / (Math.hypot(x - ux, y - uy, z - uz) || 1);
        x = ux + (x - ux) * scale;
        y = uy + (y - uy) * scale;
        z = uz + (z - uz) * scale;
        let far = Math.hypot(x - rest[o]!, y - rest[o + 1]!, z - rest[o + 2]!);
        const most = Math.min(reach, free[n]! * slope);
        if (far > most) {
          const scale = most / far;
          x = rest[o]! + (x - rest[o]!) * scale;
          y = rest[o + 1]! + (y - rest[o + 1]!) * scale;
          z = rest[o + 2]! + (z - rest[o + 2]!) * scale;
          far = most;
        }
        if (ball) {
          const dx = x - ball[0],
            dy = y - ball[1],
            dz = z - ball[2],
            d = Math.hypot(dx, dy, dz);
          if (d < ball[3] && d > 1e-6) {
            const out = Math.min(ball[3] / d - 1, reach / d);
            x += dx * out;
            y += dy * out;
            z += dz * out;
            far = Infinity;
          }
        }
        // La distance varie au plus comme le déplacement : loin de la peau, rien à lire.
        if (far + lift[n]! > slack[n]!) {
          const floor = gap[n]! - slack[n]! + lift[n]!;
          for (let pass = 0; pass < 2; pass++) {
            const depth = floor - field.distance(x, y, z);
            if (depth <= 0) break;
            if (!pass) {
              contacts++;
              // Contre la peau, la mèche glisse avec retenue.
              x -= friction * (x - rest[o]! - before[o]!);
              y -= friction * (y - rest[o + 1]! - before[o + 1]!);
              z -= friction * (z - rest[o + 2]! - before[o + 2]!);
            }
            field.outward(x, y, z, normal);
            const push = Math.min(0.01, Math.max(0, floor - field.distance(x, y, z)));
            x += normal[0]! * push;
            y += normal[1]! * push;
            z += normal[2]! * push;
          }
        }
        shift[o] = x - rest[o]!;
        shift[o + 1] = y - rest[o + 1]!;
        shift[o + 2] = z - rest[o + 2]!;
        maximum = Math.max(maximum, shift[o]! ** 2 + shift[o + 1]! ** 2 + shift[o + 2]! ** 2);
        for (let c = 0; c < 3; c++) speed[o + c] = (shift[o + c]! - before[o + c]!) / h;
      }
    this.stats.contacts = contacts;
    this.stats.maximum = Math.sqrt(maximum);
  }
}

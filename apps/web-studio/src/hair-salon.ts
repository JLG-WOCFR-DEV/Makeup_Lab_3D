import { HEAD_CENTRE } from './hair-scalp-geometry';
import type { StrandSet } from './hair-strands';
import type { SkinField } from './hair-salon-skin';

/**
 * hair-salon-v1 : moteur du salon de coiffure. Il travaille sur les mèches d'une coupe (repère neutre des cartes, en
 * mètres), sans rendu : chaque outil déplace, coupe ou rallonge les points d'une mèche, racine fixe et longueur tenue.
 * Une mèche garde des points régulièrement espacés ; leur nombre ne change qu'entre deux gestes (`end`, `prepare`).
 */
export const HAIR_SALON = {
  model: 'hair-salon-v1',
  /** Points par mèche : assez pour une boucle, sans dépasser le budget de toute la tête. */
  leastPoints: 10,
  mostPoints: 40,
  spacing: 0.014,
  curlSpacing: 0.0085,
  budget: 620_000,
  /** Part de points inutiles, après des coupes, au-delà de laquelle les tampons sont refaits. */
  spare: 0.12,
  shortest: 0.003,
  longest: 0.75,
  /** Garde au-dessus de la peau, hors racine. */
  margin: 0.0015,
  /** Côté d'une mèche au sens du coiffeur : racines voisines qui bougent et bouclent ensemble. */
  lock: 0.016,
  /** Le pinceau est un ballon étiré dans l'axe du regard : il prend l'épaisseur de la mèche, pas l'autre côté de la tête. */
  depth: { brush: 1.6, cut: 3 },
  /** Mémoire des gestes annulables, en octets. */
  history: 96 * 1024 * 1024,
} as const;

export const SALON_TOOLS = [
  'comb',
  'cut',
  'clipper',
  'grow',
  'curl',
  'straighten',
  'volume',
  'flatten',
  'thin',
  'clump',
  'restore',
] as const;
export type SalonTool = (typeof SALON_TOOLS)[number];
export const SALON_ZONES = ['all', 'fringe', 'top', 'sides', 'nape'] as const;
export type SalonZone = (typeof SALON_ZONES)[number];
export const SALON_PRESETS = [
  'part-middle',
  'part-left',
  'part-right',
  'back',
  'fringe-blunt',
  'fringe-curtain',
  'layers',
  'even',
] as const;
export type SalonPreset = (typeof SALON_PRESETS)[number];

export interface SalonLengthParams {
  /** Longueur cible en millimètres (20 à 450). */
  lengthMm: number;
  /** Variation naturelle des pointes (0 = coupe nette, 0,40 = très effilé). */
  tipVariation: number;
}
export interface SalonCurlParams {
  /** Intensité de la boucle (0 à 1). */
  curl: number;
  /** Longueur d'un tour en millimètres (25 à 140). */
  turnMm: number;
  /** Distance depuis la racine avant le départ de la boucle, en millimètres (0 à 120). */
  startMm: number;
  /** 0 = ondulation plate en S, 1 = boucle 3D en spirale. */
  spiral: number;
  /** Regroupement par mèches (0 à 1). */
  gather: number;
}
export const SALON_CURL_DEFAULTS: SalonCurlParams = {
  curl: 0.35,
  turnMm: 72,
  startMm: 16,
  spiral: 0.65,
  gather: 0.35,
};
export const SALON_CURL_PRESETS = {
  waves: { curl: 0.35, turnMm: 88, startMm: 22, spiral: 0.25, gather: 0.4 },
  ringlets: { curl: 0.85, turnMm: 38, startMm: 10, spiral: 0.92, gather: 0.7 },
  reset: { curl: 0, turnMm: 72, startMm: 16, spiral: 0.65, gather: 0 },
} as const satisfies Record<string, SalonCurlParams>;
export interface SalonSettings {
  tool: SalonTool;
  /** 0 à 1. */
  strength: number;
  zone: SalonZone;
  /** Sabot de la tondeuse, en mètres. */
  guard: number;
  /** Rayon de la boucle, en mètres. */
  curl: number;
  mirror: boolean;
}
export const SALON_DEFAULTS: SalonSettings = {
  tool: 'comb',
  strength: 0.6,
  zone: 'all',
  guard: 0.009,
  curl: 0.014,
  mirror: true,
};
/** Un contact du pinceau, dans le repère des mèches. `view` va de la caméra vers la tête, unitaire. */
export interface SalonTouch {
  at: readonly [number, number, number];
  radius: number;
  view: readonly [number, number, number];
  move: readonly [number, number, number];
  /** Durée du contact, en secondes : un fer ou une brosse agit tant qu'on appuie. */
  seconds: number;
}
interface Snapshot {
  strands: Int32Array;
  sizes: Uint8Array;
  lengths: Float32Array;
  curled: Uint8Array;
  points: Float32Array;
}

const unit = (x: number) => {
  x = Math.imul(x ^ (x >>> 16), 0x45d9f3b);
  x = Math.imul(x ^ (x >>> 16), 0x45d9f3b);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
};
const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));
const smooth = (x: number, a: number, b: number) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const CX = HEAD_CENTRE.x,
  CY = HEAD_CENTRE.y,
  CZ = HEAD_CENTRE.z,
  MOST = HAIR_SALON.mostPoints;

/** Zone d'une racine : frange, dessus, côtés ou nuque. */
export function salonZone(x: number, y: number, z: number): Exclude<SalonZone, 'all'> {
  const dx = x - CX,
    dy = y - CY,
    dz = z - CZ,
    polar = Math.acos(clamp(dy / (Math.hypot(dx, dy, dz) || 1), -1, 1)),
    azimuth = (Math.abs(Math.atan2(dx, dz)) * 180) / Math.PI;
  if (azimuth < 48 && polar > 0.42) return 'fringe';
  if (polar < 0.78) return 'top';
  return azimuth > 125 ? 'nape' : 'sides';
}

export class SalonGroom {
  readonly count: number;
  readonly width: number;
  readonly widths: Uint8Array | undefined;
  starts: Uint32Array;
  points: Float32Array;
  readonly lengths: Float32Array;
  /** Vrai quand un geste a changé le nombre de points : les tampons d'affichage sont à refaire. */
  rebuilt = false;
  private readonly curled: Uint8Array;
  private readonly zones: Uint8Array;
  private readonly locks: Int32Array;
  private readonly lockSeed: Float32Array;
  private readonly origin: {
    starts: Uint32Array;
    points: Float32Array;
    lengths: Float32Array;
  };
  private past: Snapshot[] = [];
  private future: Snapshot[] = [];
  private pastBytes = 0;
  /** État d'avant le geste en cours, par mèche touchée. */
  private saved = new Map<number, { points: Float32Array; length: number; curled: number }>();
  private open = false;
  private gesture = 0;
  /** Mèches déjà traitées par un outil qui n'agit qu'une fois par geste. */
  private once = new Set<number>();
  // Tampons d'une mèche.
  private readonly X = new Float64Array(MOST * 3);
  private readonly Y = new Float64Array(256 * 3);
  private readonly W = new Float64Array(MOST);
  private readonly F = new Float64Array(MOST);
  private readonly normal = [0, 0, 0];

  constructor(
    set: StrandSet,
    private readonly skin: SkinField,
  ) {
    const { count } = set;
    this.count = count;
    this.width = set.width;
    this.widths = set.widths;
    this.lengths = new Float32Array(count);
    this.curled = new Uint8Array(count);
    this.zones = new Uint8Array(count);
    this.locks = new Int32Array(count);
    this.lockSeed = new Float32Array(count);
    const sizes = new Uint8Array(count),
      cells = new Map<string, number>();
    for (let s = 0; s < count; s++) {
      const from = set.starts[s]!,
        size = set.starts[s + 1]! - from,
        p = set.points;
      let length = 0,
        turn = 0;
      for (let i = from + 1; i < from + size; i++) {
        const a = (i - 1) * 3,
          b = i * 3,
          d = Math.hypot(p[b]! - p[a]!, p[b + 1]! - p[a + 1]!, p[b + 2]! - p[a + 2]!);
        length += d;
        if (i + 1 < from + size) {
          const c = b + 3,
            e = Math.hypot(p[c]! - p[b]!, p[c + 1]! - p[b + 1]!, p[c + 2]! - p[b + 2]!),
            dot =
              (p[b]! - p[a]!) * (p[c]! - p[b]!) +
              (p[b + 1]! - p[a + 1]!) * (p[c + 1]! - p[b + 1]!) +
              (p[b + 2]! - p[a + 2]!) * (p[c + 2]! - p[b + 2]!);
          if (d > 1e-6 && e > 1e-6) turn += Math.acos(clamp(dot / (d * e), -1, 1));
        }
      }
      this.lengths[s] = length;
      // Une mèche qui tourne beaucoup pour sa longueur est ondulée : elle garde plus de points.
      this.curled[s] = turn > 3 && turn / Math.max(length, 0.02) > 14 ? 1 : 0;
      const x = p[from * 3]!,
        y = p[from * 3 + 1]!,
        z = p[from * 3 + 2]!,
        key = [x, y, z].map(v => Math.round(v / HAIR_SALON.lock)).join();
      this.zones[s] = SALON_ZONES.indexOf(salonZone(x, y, z));
      this.locks[s] = cells.get(key) ?? cells.set(key, cells.size).size - 1;
      this.lockSeed[s] = unit(this.locks[s]! * 31 + 7);
      sizes[s] = this.wanted(s);
    }
    this.fitBudget(sizes);
    this.starts = new Uint32Array(count + 1);
    for (let s = 0; s < count; s++) this.starts[s + 1] = this.starts[s]! + sizes[s]!;
    this.points = new Float32Array(this.starts[count]! * 3);
    for (let s = 0; s < count; s++)
      this.resample(
        set.points,
        set.starts[s]!,
        set.starts[s + 1]! - set.starts[s]!,
        this.points,
        this.starts[s]!,
        sizes[s]!,
      );
    this.origin = {
      starts: this.starts.slice(),
      points: this.points.slice(),
      lengths: this.lengths.slice(),
    };
  }

  get set(): StrandSet {
    return {
      count: this.count,
      starts: this.starts,
      points: this.points,
      width: this.width,
      ...(this.widths ? { widths: this.widths } : {}),
    };
  }
  get canUndo() {
    return this.past.length > 0;
  }
  get canRedo() {
    return this.future.length > 0;
  }
  /** Longueur médiane d'une zone, en mètres. */
  medianLength(zone: SalonZone = 'all') {
    const values: number[] = [];
    for (let s = 0; s < this.count; s++) if (this.inZone(s, zone)) values.push(this.lengths[s]!);
    return values.sort((a, b) => a - b)[values.length >> 1] ?? 0;
  }
  private inZone(s: number, zone: SalonZone) {
    return zone === 'all' || SALON_ZONES[this.zones[s]!] === zone;
  }
  private wanted(s: number, curled = this.curled[s]!) {
    const { spacing, curlSpacing, leastPoints } = HAIR_SALON;
    return clamp(Math.ceil(this.lengths[s]! / (curled ? curlSpacing : spacing)) + 1, leastPoints, MOST);
  }
  /** Ramène les tailles demandées sous le budget de points de la tête. */
  private fitBudget(sizes: Uint8Array) {
    const total = sizes.reduce((sum, n) => sum + n, 0),
      least = HAIR_SALON.leastPoints;
    if (total <= HAIR_SALON.budget) return;
    const share = (HAIR_SALON.budget - this.count * least) / (total - this.count * least);
    for (let s = 0; s < sizes.length; s++) sizes[s] = least + Math.floor((sizes[s]! - least) * Math.max(0, share));
  }
  /** `size` points également espacés le long d'un chemin, bouts compris ; `share` n'en garde que le début. */
  private resample(
    path: ArrayLike<number>,
    from: number,
    count: number,
    out: Float32Array | Float64Array,
    to: number,
    size: number,
    share = 1,
  ) {
    let total = 0;
    for (let i = from + 1; i < from + count; i++)
      total += Math.hypot(
        path[i * 3]! - path[i * 3 - 3]!,
        path[i * 3 + 1]! - path[i * 3 - 2]!,
        path[i * 3 + 2]! - path[i * 3 - 1]!,
      );
    const step = (total * share) / (size - 1);
    let i = from,
      before = 0,
      segment = 0;
    for (let k = 0; k < size; k++) {
      const target = Math.min(step * k, total);
      while (i < from + count - 1 && (segment === 0 || before + segment < target - 1e-12)) {
        if (segment > 0 || i > from) before += segment;
        i++;
        segment = Math.hypot(
          path[i * 3]! - path[i * 3 - 3]!,
          path[i * 3 + 1]! - path[i * 3 - 2]!,
          path[i * 3 + 2]! - path[i * 3 - 1]!,
        );
        if (before + segment >= target - 1e-12 && segment > 0) break;
      }
      const t = segment > 0 ? clamp((target - before) / segment, 0, 1) : 0,
        b = Math.max(i, from + 1) * 3,
        a = b - 3;
      for (let c = 0; c < 3; c++) out[(to + k) * 3 + c] = path[a + c]! + (path[b + c]! - path[a + c]!) * t;
    }
    return total * share;
  }

  // Gestes -------------------------------------------------------------------------------------------------------------

  /** Plus de points là où l'outil va boucler ; vrai quand les tampons d'affichage sont à refaire. */
  prepare(settings: Pick<SalonSettings, 'tool' | 'zone'>) {
    if (settings.tool !== 'curl' || this.open) return false;
    const ids: number[] = [];
    for (let s = 0; s < this.count; s++)
      if (this.inZone(s, settings.zone) && this.lengths[s]! > 0.03 && this.size(s) < this.wanted(s, 1) * 0.8)
        ids.push(s);
    if (!ids.length) return false;
    const sizes = Uint8Array.from({ length: this.count }, (_, s) => this.size(s));
    for (const s of ids) sizes[s] = this.wanted(s, 1);
    this.fitBudget(sizes);
    this.regrid(sizes);
    return true;
  }
  private size(s: number) {
    return this.starts[s + 1]! - this.starts[s]!;
  }
  private regrid(sizes: Uint8Array) {
    const starts = new Uint32Array(this.count + 1);
    for (let s = 0; s < this.count; s++) starts[s + 1] = starts[s]! + sizes[s]!;
    const points = new Float32Array(starts[this.count]! * 3);
    for (let s = 0; s < this.count; s++) {
      const from = this.starts[s]!,
        size = this.size(s);
      if (size === sizes[s]) points.set(this.points.subarray(from * 3, (from + size) * 3), starts[s]! * 3);
      else this.resample(this.points, from, size, points, starts[s]!, sizes[s]!);
    }
    this.starts = starts;
    this.points = points;
    this.rebuilt = true;
  }

  begin() {
    this.end();
    this.open = true;
    this.gesture++;
    this.once.clear();
  }
  /**
   * Clôt le geste : une seule annulation, et des points en plus ou en moins là où la longueur a changé. Une mèche rallongée
   * prend ses points tout de suite. Une mèche coupée peut garder les siens : refaire tous les tampons à chaque coup de
   * ciseaux coûterait une pause, alors on attend qu'il y ait assez à rendre.
   */
  end() {
    if (!this.open) return false;
    if (!this.saved.size) {
      this.open = false;
      return false;
    }
    const sizes = Uint8Array.from({ length: this.count }, (_, s) => this.size(s));
    let changed = false,
      spare = 0;
    for (const s of this.saved.keys())
      if (sizes[s]! < this.wanted(s) * 0.8) {
        sizes[s] = this.wanted(s);
        changed = true;
      }
    for (let s = 0; s < this.count; s++) spare += Math.max(0, sizes[s]! - this.wanted(s));
    if (changed || spare * 3 > this.points.length * HAIR_SALON.spare)
      for (let s = 0; s < this.count; s++)
        if (sizes[s]! > this.wanted(s) * 1.4) {
          // Coupée par un geste précédent : l'annulation doit aussi rendre ses points exacts.
          this.keep(s);
          sizes[s] = this.wanted(s);
          changed = true;
        }
    this.open = false;
    this.past.push(this.snapshot(this.saved));
    this.saved.clear();
    this.future = [];
    let bytes = this.past.reduce((sum, entry) => sum + entry.points.byteLength, 0);
    while (bytes > HAIR_SALON.history && this.past.length > 1) bytes -= this.past.shift()!.points.byteLength;
    this.pastBytes = bytes;
    if (changed) {
      this.fitBudget(sizes);
      this.regrid(sizes);
    }
    return true;
  }
  get historyBytes() {
    return this.pastBytes;
  }
  private snapshot(from: Map<number, { points: Float32Array; length: number; curled: number }>): Snapshot {
    const entries = [...from],
      points = new Float32Array(entries.reduce((sum, [, e]) => sum + e.points.length, 0));
    let at = 0;
    for (const [, e] of entries) {
      points.set(e.points, at);
      at += e.points.length;
    }
    return {
      strands: Int32Array.from(entries, ([s]) => s),
      sizes: Uint8Array.from(entries, ([, e]) => e.points.length / 3),
      lengths: Float32Array.from(entries, ([, e]) => e.length),
      curled: Uint8Array.from(entries, ([, e]) => e.curled),
      points,
    };
  }
  private state(s: number) {
    return {
      points: this.points.slice(this.starts[s]! * 3, this.starts[s + 1]! * 3),
      length: this.lengths[s]!,
      curled: this.curled[s]!,
    };
  }
  private restoreSnapshot(entry: Snapshot): Snapshot {
    const current = this.snapshot(new Map(Array.from(entry.strands, s => [s, this.state(s)] as const))),
      sizes = Uint8Array.from({ length: this.count }, (_, s) => this.size(s));
    let changed = false;
    entry.strands.forEach((s, k) => {
      changed ||= sizes[s] !== entry.sizes[k];
      sizes[s] = entry.sizes[k]!;
    });
    if (changed) this.regrid(sizes);
    let at = 0;
    entry.strands.forEach((s, k) => {
      const size = entry.sizes[k]! * 3;
      this.points.set(entry.points.subarray(at, at + size), this.starts[s]! * 3);
      this.lengths[s] = entry.lengths[k]!;
      this.curled[s] = entry.curled[k]!;
      at += size;
    });
    return current;
  }
  /** Mèches changées, ou null quand il n'y a rien à annuler. */
  undo() {
    this.end();
    const entry = this.past.pop();
    if (!entry) return null;
    this.future.push(this.restoreSnapshot(entry));
    return entry.strands;
  }
  redo() {
    this.end();
    const entry = this.future.pop();
    if (!entry) return null;
    this.past.push(this.restoreSnapshot(entry));
    return entry.strands;
  }

  // Lecture sous le pointeur -------------------------------------------------------------------------------------------

  /** Premier point de la chevelure ou de la peau le long d'un rayon ; null dans le vide. */
  pick(
    origin: readonly [number, number, number],
    direction: readonly [number, number, number],
    /** Points affichés (adaptés au visage), dans le même ordre que ceux du salon. */
    points: ArrayLike<number> = this.points,
    reach = 0.006,
  ) {
    const [ox, oy, oz] = origin,
      [dx, dy, dz] = direction,
      skin = this.skin.hit(origin, direction),
      square = reach * reach,
      hits: [number, number][] = [];
    for (let i = 0; i < points.length; i += 3) {
      const x = points[i]! - ox,
        y = points[i + 1]! - oy,
        z = points[i + 2]! - oz,
        t = x * dx + y * dy + z * dz;
      if (t > 0 && t < skin && x * x + y * y + z * z - t * t < square) hits.push([t, i]);
    }
    // Quelques mèches folles ne font pas une surface : la dixième la plus proche.
    hits.sort((a, b) => a[0] - b[0]);
    const [hair, index] = hits.length > 3 ? hits[Math.min(9, hits.length - 1)]! : [Infinity, -1],
      t = Math.min(hair, skin);
    if (!(t < Infinity)) return null;
    return {
      at: [ox + dx * t, oy + dy * t, oz + dz * t] as [number, number, number],
      /** Rang du point de cheveu touché dans le tableau, ou -1 sur la peau. */
      index,
      distance: t,
    };
  }

  // Outils -------------------------------------------------------------------------------------------------------------

  /** Applique un contact du pinceau ; rend les mèches changées. */
  dab(touch: SalonTouch, settings: SalonSettings): number[] {
    const changed = this.stroke(touch, settings);
    if (!settings.mirror) return changed;
    const flip = (v: readonly [number, number, number], about = 0) => [2 * about - v[0], v[1], v[2]] as const,
      all = new Set(changed);
    for (const s of this.stroke(
      {
        ...touch,
        at: flip(touch.at, CX),
        view: flip(touch.view),
        move: flip(touch.move),
      },
      settings,
    ))
      all.add(s);
    return [...all];
  }
  /** Le même outil, d'un coup sur toute la zone. */
  whole(settings: SalonSettings): number[] {
    const changed: number[] = [];
    this.W.fill(1);
    for (let s = 0; s < this.count; s++)
      if (this.inZone(s, settings.zone) && this.act(s, 1, settings, null)) changed.push(s);
    // Une boucle se lit parce que ses cheveux tournent ensemble.
    if (settings.tool === 'curl') for (const s of changed) this.clump(s, 0.75);
    return changed;
  }
  /**
   * hair-salon-parametric-v1 : règle la longueur cible d'une zone (coupe ou repousse) avec variation de pointes.
   * À appeler entre `begin()` et `end()` pour rester annulable en un seul geste.
   */
  setZoneLength(zone: SalonZone, params: SalonLengthParams): number[] {
    const targetBase = clamp(params.lengthMm / 1000, HAIR_SALON.shortest, HAIR_SALON.longest),
      variation = clamp(params.tipVariation, 0, 0.4),
      changed: number[] = [];
    this.W.fill(1);
    for (let s = 0; s < this.count; s++) {
      if (!this.inZone(s, zone)) continue;
      const jitter = 1 - variation * unit(s * 17 + 3),
        goal = clamp(targetBase * jitter, HAIR_SALON.shortest, HAIR_SALON.longest),
        current = this.lengths[s]!;
      let touched = false;
      if (goal < current - 0.001) touched = this.shorten(s, goal);
      else if (goal > current + 0.001) touched = this.grow(s, goal - current);
      if (touched) changed.push(s);
    }
    return changed;
  }
  /**
   * hair-salon-parametric-v1 : met en forme les ondulations ou boucles d'une zone selon pas, départ, spirale et
   * regroupement. À appeler entre `begin()` et `end()` pour rester annulable en un seul geste.
   */
  shapeZoneCurls(zone: SalonZone, params: SalonCurlParams): number[] {
    const amount = clamp(params.curl, 0, 1),
      pitch = clamp(params.turnMm / 1000, 0.025, 0.14),
      startM = clamp(params.startMm / 1000, 0, 0.12),
      spiral = clamp(params.spiral, 0, 1),
      gather = clamp(params.gather, 0, 1),
      changed: number[] = [];
    this.W.fill(1);
    if (amount <= 0.01) {
      for (let s = 0; s < this.count; s++) {
        if (this.inZone(s, zone) && this.straighten(s, 1)) changed.push(s);
      }
      return changed;
    }
    for (let s = 0; s < this.count; s++) {
      if (!this.inZone(s, zone)) continue;
      if (this.parametricCurl(s, amount, pitch, startM, spiral)) changed.push(s);
    }
    if (gather > 0.05) {
      for (const s of changed) this.clump(s, gather * 0.85);
    }
    return changed;
  }
  private parametricCurl(s: number, amount: number, pitch: number, startM: number, spiral: number) {
    const length = this.lengths[s]!;
    if (length < 0.03) return false;
    const { X, Y } = this,
      size = this.load(s),
      seg = length / (size - 1),
      seed = this.lockSeed[s]!,
      r = Math.min(pitch * 0.22 * amount * (0.88 + 0.24 * seed) * (0.94 + 0.12 * unit(s * 5 + 9)), length * 0.14),
      lateralScale = 0.18 + 0.82 * spiral,
      ratio = pitch / Math.hypot(pitch, 2 * Math.PI * r * (0.5 + 0.5 * lateralScale)),
      way = seed > 0.5 ? 1 : -1,
      half = Math.max(1, Math.round((pitch / ratio / seg) * 0.5));
    this.floors(size);
    for (let i = 0; i < size; i++) {
      const n = Math.min(half, i, size - 1 - i);
      let x = 0,
        y = 0,
        z = 0;
      for (let k = i - n; k <= i + n; k++) {
        x += X[k * 3]!;
        y += X[k * 3 + 1]!;
        z += X[k * 3 + 2]!;
      }
      Y[i * 3] = x / (2 * n + 1);
      Y[i * 3 + 1] = y / (2 * n + 1);
      Y[i * 3 + 2] = z / (2 * n + 1);
    }
    let along = 0,
      i0 = 0,
      before = 0,
      piece = 0;
    const rampEnd = Math.min(length, startM + Math.min(0.05, length * 0.35));
    for (let i = 1; i < size; i++) {
      const open = smooth(i * seg, startM, Math.max(startM + 0.005, rampEnd));
      along += seg * (1 - open * (1 - ratio));
      while (i0 < size - 1 && (piece === 0 || before + piece < along)) {
        before += piece;
        i0++;
        piece = Math.hypot(
          Y[i0 * 3]! - Y[i0 * 3 - 3]!,
          Y[i0 * 3 + 1]! - Y[i0 * 3 - 2]!,
          Y[i0 * 3 + 2]! - Y[i0 * 3 - 1]!,
        );
      }
      const a = (i0 - 1) * 3,
        k = 1 / (piece || 1),
        tx = (Y[a + 3]! - Y[a]!) * k,
        ty = (Y[a + 4]! - Y[a + 1]!) * k,
        tz = (Y[a + 5]! - Y[a + 2]!) * k,
        t = along - before;
      let nx = Y[a]! - CX,
        ny = 0.02,
        nz = Y[a + 2]! - CZ;
      const dot = nx * tx + ny * ty + nz * tz;
      nx -= dot * tx;
      ny -= dot * ty;
      nz -= dot * tz;
      const l = Math.hypot(nx, ny, nz) || 1;
      nx /= l;
      ny /= l;
      nz /= l;
      const phase = way * ((along * 2 * Math.PI) / pitch) + seed * 6.283,
        c = Math.cos(phase) * r * open,
        q = Math.sin(phase) * r * open * lateralScale;
      X[i * 3] = Y[a]! + tx * t + nx * c + (ty * nz - tz * ny) * q;
      X[i * 3 + 1] = Y[a + 1]! + ty * t + ny * c + (tz * nx - tx * nz) * q;
      X[i * 3 + 2] = Y[a + 2]! + tz * t + nz * c + (tx * ny - ty * nx) * q;
    }
    this.keep(s);
    this.settle(size, seg);
    this.store(s, size);
    this.curled[s] = 1;
    return true;
  }
  private stroke(touch: SalonTouch, settings: SalonSettings) {
    const { tool, zone } = settings,
      { points, starts, W } = this,
      [cx, cy, cz] = touch.at,
      [vx, vy, vz] = touch.view,
      changed: number[] = [],
      cut = tool === 'cut',
      depth = cut ? HAIR_SALON.depth.cut : HAIR_SALON.depth.brush,
      // La tondeuse et la repousse agissent sur les racines sous le pinceau, même cachées par la longueur.
      byRoot = tool === 'clipper' || tool === 'grow',
      reach = byRoot ? touch.radius + Math.max(0, this.skin.distance(cx, cy, cz)) : touch.radius,
      scale = 1 / (reach * reach),
      thin = 1 / (depth * depth);
    for (let s = 0; s < this.count; s++) {
      if (!this.inZone(s, zone)) continue;
      const from = starts[s]!,
        to = byRoot ? from + 1 : starts[s + 1]!;
      let peak = 0;
      for (let i = from; i < to; i++) {
        const x = points[i * 3]! - cx,
          y = points[i * 3 + 1]! - cy,
          z = points[i * 3 + 2]! - cz,
          t = x * vx + y * vy + z * vz,
          e = (x * x + y * y + z * z - t * t * (1 - thin)) * scale,
          w = e < 1 ? (1 - e) * (1 - e) : 0;
        W[i - from] = w;
        if (w > peak) peak = w;
      }
      // Entre deux points, un trait de coupe peut passer sans les toucher.
      if (!peak && !(cut && this.crosses(s, touch, reach * 1.5, thin))) continue;
      if (this.act(s, peak, settings, touch)) changed.push(s);
    }
    return changed;
  }
  private crosses(s: number, touch: SalonTouch, near: number, thin: number) {
    const seg = this.lengths[s]! / (this.size(s) - 1),
      limit = (near + seg) ** 2,
      p = this.points,
      [cx, cy, cz] = touch.at,
      [vx, vy, vz] = touch.view;
    for (let i = this.starts[s]! * 3; i < this.starts[s + 1]! * 3; i += 3) {
      const x = p[i]! - cx,
        y = p[i + 1]! - cy,
        z = p[i + 2]! - cz,
        t = x * vx + y * vy + z * vz;
      if (x * x + y * y + z * z - t * t * (1 - thin) < limit) return true;
    }
    return false;
  }
  private keep(s: number) {
    if (this.open && !this.saved.has(s)) this.saved.set(s, this.state(s));
  }
  private load(s: number) {
    const from = this.starts[s]! * 3,
      size = this.size(s);
    for (let i = 0; i < size * 3; i++) this.X[i] = this.points[from + i]!;
    return size;
  }
  private store(s: number, size: number) {
    this.keep(s);
    this.points.set(this.X.subarray(0, size * 3), this.starts[s]! * 3);
  }
  /** Profondeur tolérée à chaque point : jamais plus près de la peau qu'avant, au-delà de la garde. */
  private floors(size: number) {
    for (let i = 0; i < size; i++)
      this.F[i] = Math.min(
        HAIR_SALON.margin,
        this.skin.distance(this.X[i * 3]!, this.X[i * 3 + 1]!, this.X[i * 3 + 2]!),
      );
  }
  /** Racine fixe, segments égaux, hors de la peau. */
  private settle(size: number, seg: number) {
    const { X, F, skin, normal } = this;
    for (let i = 1; i < size; i++) {
      const o = i * 3;
      let dx = X[o]! - X[o - 3]!,
        dy = X[o + 1]! - X[o - 2]!,
        dz = X[o + 2]! - X[o - 1]!;
      for (let pass = 0; pass < 2; pass++) {
        const k = seg / (Math.hypot(dx, dy, dz) || 1);
        X[o] = X[o - 3]! + dx * k;
        X[o + 1] = X[o - 2]! + dy * k;
        X[o + 2] = X[o - 1]! + dz * k;
        const gap = F[i]! - skin.distance(X[o]!, X[o + 1]!, X[o + 2]!);
        if (gap <= 0) break;
        skin.outward(X[o]!, X[o + 1]!, X[o + 2]!, normal);
        dx = X[o]! + normal[0]! * gap * 1.05 - X[o - 3]!;
        dy = X[o + 1]! + normal[1]! * gap * 1.05 - X[o - 2]!;
        dz = X[o + 2]! + normal[2]! * gap * 1.05 - X[o - 1]!;
        if (pass) {
          X[o] = X[o - 3]! + dx;
          X[o + 1] = X[o - 2]! + dy;
          X[o + 2] = X[o - 1]! + dz;
        }
      }
    }
  }

  private act(s: number, peak: number, settings: SalonSettings, touch: SalonTouch | null): boolean {
    const { tool, strength } = settings;
    switch (tool) {
      case 'comb':
        return !!touch && this.comb(s, touch, strength);
      case 'cut':
        return this.cut(s, touch, strength);
      case 'clipper':
        return this.shorten(s, settings.guard * (0.92 + 0.16 * unit(s * 11 + 5)));
      case 'grow':
        return this.grow(s, (touch ? 0.09 * touch.seconds : 0.03) * peak * (0.3 + strength));
      case 'curl':
        return this.curl(s, settings.curl, touch ? Math.min(1, strength * 15 * touch.seconds) : 0.35 + strength * 0.65);
      case 'straighten':
        return this.straighten(s, touch ? Math.min(1, strength * 30 * touch.seconds) : 1);
      case 'volume':
      case 'flatten':
        return this.lift(s, (tool === 'volume' ? 1 : -1) * (touch ? 9 * touch.seconds : 2.4) * (0.25 + strength));
      case 'thin':
        return this.thin(s, strength);
      case 'clump':
        return this.clump(s, touch ? Math.min(1, strength * 10 * touch.seconds) : strength);
      case 'restore':
        return this.restore(s, touch ? Math.min(1, peak * strength * 15 * touch.seconds) : 1);
    }
  }
  private comb(s: number, touch: SalonTouch, strength: number) {
    const { X, W } = this,
      size = this.load(s),
      [mx, my, mz] = touch.move,
      gain = 0.35 + 0.65 * strength;
    this.floors(size);
    for (let i = 1; i < size; i++) {
      const w = W[i]! * gain;
      X[i * 3] = X[i * 3]! + mx * w;
      X[i * 3 + 1] = X[i * 3 + 1]! + my * w;
      X[i * 3 + 2] = X[i * 3 + 2]! + mz * w;
    }
    // Une mèche ne se plie pas à angle vif sous le peigne.
    for (let i = 1; i < size - 1; i++) {
      const w = Math.min(0.5, W[i]!) * 0.5;
      for (let c = 0; c < 3; c++)
        X[i * 3 + c] = X[i * 3 + c]! * (1 - w) + (X[i * 3 + c - 3]! + X[i * 3 + c + 3]!) * 0.5 * w;
    }
    this.settle(size, this.lengths[s]! / (size - 1));
    this.store(s, size);
    return true;
  }
  /** Coupe où la mèche entre dans le pinceau. */
  private cut(s: number, touch: SalonTouch | null, strength: number) {
    if (!touch) return false;
    const from = this.starts[s]! * 3,
      size = this.size(s),
      p = this.points,
      [cx, cy, cz] = touch.at,
      [vx, vy, vz] = touch.view,
      thin = 1 / HAIR_SALON.depth.cut ** 2,
      inside = (i: number, t: number) => {
        const a = from + i * 3,
          x = p[a]! + (p[a + 3]! - p[a]!) * t - cx,
          y = p[a + 1]! + (p[a + 4]! - p[a + 1]!) * t - cy,
          z = p[a + 2]! + (p[a + 5]! - p[a + 2]!) * t - cz,
          u = x * vx + y * vy + z * vz;
        return x * x + y * y + z * z - u * u * (1 - thin) < touch.radius * touch.radius;
      },
      seg = this.lengths[s]! / (size - 1),
      steps = Math.max(1, Math.ceil(seg / 0.004));
    for (let i = 0; i < size - 1; i++)
      for (let k = 1; k <= steps; k++)
        if (inside(i, k / steps)) {
          let low = (k - 1) / steps,
            high = k / steps;
          for (let n = 0; n < 5; n++) {
            const middle = (low + high) / 2;
            if (inside(i, middle)) high = middle;
            else low = middle;
          }
          // Force basse : pointes piquées ; force haute : trait net.
          const ragged = (1 - strength) * 0.018 * unit(s * 17 + 3);
          return this.shorten(s, Math.max(HAIR_SALON.shortest, (i + high) * seg - ragged));
        }
    return false;
  }
  private shorten(s: number, length: number) {
    const before = this.lengths[s]!;
    if (!(length < before - 1e-5)) return false;
    this.keep(s);
    const size = this.load(s);
    this.resample(this.X, 0, size, this.points, this.starts[s]!, size, length / before);
    this.lengths[s] = length;
    return true;
  }
  /** Rallonge : la pointe continue dans son sens, puis tombe. */
  private grow(s: number, amount: number) {
    const before = this.lengths[s]!,
      length = Math.min(HAIR_SALON.longest, before + amount * (0.85 + 0.3 * unit(s * 23 + 1)));
    if (!(length > before + 1e-5)) return false;
    this.keep(s);
    const { Y, skin, normal } = this,
      size = this.size(s),
      from = this.starts[s]! * 3,
      extra = Math.min(60, Math.ceil((length - before) / 0.006)),
      step = (length - before) / extra;
    for (let i = 0; i < size * 3; i++) Y[i] = this.points[from + i]!;
    let o = (size - 1) * 3;
    const d = [0, 1, 2].map(c => Y[o + c]! - Y[o + c - 3]!),
      flat = Math.hypot(d[0]!, d[1]!, d[2]!) || 1;
    for (let c = 0; c < 3; c++) d[c] = d[c]! / flat;
    for (let k = 0; k < extra; k++) {
      d[1] = d[1]! - 0.1 * (step / 0.006);
      const l = Math.hypot(d[0]!, d[1]!, d[2]!) || 1;
      let x = Y[o]! + (d[0]! / l) * step,
        y = Y[o + 1]! + (d[1]! / l) * step,
        z = Y[o + 2]! + (d[2]! / l) * step;
      const gap = HAIR_SALON.margin * 2 - skin.distance(x, y, z);
      if (gap > 0) {
        skin.outward(x, y, z, normal);
        x += normal[0]! * gap;
        y += normal[1]! * gap;
        z += normal[2]! * gap;
      }
      d[0] = (x - Y[o]!) / step;
      d[1] = (y - Y[o + 1]!) / step;
      d[2] = (z - Y[o + 2]!) / step;
      o += 3;
      Y[o] = x;
      Y[o + 1] = y;
      Y[o + 2] = z;
    }
    this.lengths[s] = this.resample(Y, 0, size + extra, this.points, this.starts[s]!, size);
    return true;
  }
  /** Fer : enroule la mèche autour de son propre axe ; les cheveux d'une même mèche tournent ensemble. */
  private curl(s: number, radius: number, strength: number) {
    const length = this.lengths[s]!;
    if (length < 0.035) return false;
    const { X, Y, W } = this,
      size = this.load(s),
      seg = length / (size - 1),
      seed = this.lockSeed[s]!,
      r = Math.min(radius * (0.85 + 0.3 * seed) * (0.93 + 0.14 * unit(s * 5 + 9)), length * 0.12),
      pitch = r * 5.2,
      ratio = pitch / Math.hypot(pitch, 2 * Math.PI * r),
      way = seed > 0.5 ? 1 : -1,
      // Axe : le chemin lissé sur un tour, pour qu'un second passage ne boucle pas la boucle.
      half = Math.max(1, Math.round((pitch / ratio / seg) * 0.5));
    this.floors(size);
    for (let i = 0; i < size; i++) {
      const n = Math.min(half, i, size - 1 - i);
      let x = 0,
        y = 0,
        z = 0;
      for (let k = i - n; k <= i + n; k++) {
        x += X[k * 3]!;
        y += X[k * 3 + 1]!;
        z += X[k * 3 + 2]!;
      }
      Y[i * 3] = x / (2 * n + 1);
      Y[i * 3 + 1] = y / (2 * n + 1);
      Y[i * 3 + 2] = z / (2 * n + 1);
    }
    let along = 0,
      i0 = 0,
      before = 0,
      piece = 0,
      moved = false,
      carried = 0;
    for (let i = 1; i < size; i++) {
      // Le fer ne prend pas la racine : la boucle s'ouvre après quelques centimètres.
      const open = smooth(i * seg, 0.012, Math.min(0.06, length * 0.45));
      along += seg * (1 - open * (1 - ratio));
      while (i0 < size - 1 && (piece === 0 || before + piece < along)) {
        before += piece;
        i0++;
        piece = Math.hypot(
          Y[i0 * 3]! - Y[i0 * 3 - 3]!,
          Y[i0 * 3 + 1]! - Y[i0 * 3 - 2]!,
          Y[i0 * 3 + 2]! - Y[i0 * 3 - 1]!,
        );
      }
      const a = (i0 - 1) * 3,
        k = 1 / (piece || 1),
        tx = (Y[a + 3]! - Y[a]!) * k,
        ty = (Y[a + 4]! - Y[a + 1]!) * k,
        tz = (Y[a + 5]! - Y[a + 2]!) * k,
        t = along - before;
      // Repère autour de l'axe, pris vers l'extérieur de la tête.
      let nx = Y[a]! - CX,
        ny = 0.02,
        nz = Y[a + 2]! - CZ;
      const dot = nx * tx + ny * ty + nz * tz;
      nx -= dot * tx;
      ny -= dot * ty;
      nz -= dot * tz;
      const l = Math.hypot(nx, ny, nz) || 1;
      nx /= l;
      ny /= l;
      nz /= l;
      const phase = way * ((along * 2 * Math.PI) / pitch) + seed * 6.283,
        c = Math.cos(phase) * r * open,
        q = Math.sin(phase) * r * open,
        w = Math.max(W[i]! * strength, carried * 0.97);
      carried = w;
      if (w > 1e-3) moved = true;
      const blend = Math.min(1, w),
        put = (index: number, value: number) => {
          X[index] = X[index]! + (value - X[index]!) * blend;
        };
      put(i * 3, Y[a]! + tx * t + nx * c + (ty * nz - tz * ny) * q);
      put(i * 3 + 1, Y[a + 1]! + ty * t + ny * c + (tz * nx - tx * nz) * q);
      put(i * 3 + 2, Y[a + 2]! + tz * t + nz * c + (tx * ny - ty * nx) * q);
    }
    if (!moved) return false;
    this.keep(s);
    this.settle(size, seg);
    this.store(s, size);
    this.curled[s] = 1;
    return true;
  }
  /** Lisseur : les directions des segments se lissent entre elles, puis tombent un peu. */
  private straighten(s: number, strength: number) {
    const { X, Y, W } = this,
      size = this.load(s),
      seg = this.lengths[s]! / (size - 1);
    this.floors(size);
    for (let i = 1; i < size; i++) for (let c = 0; c < 3; c++) Y[i * 3 + c] = X[i * 3 + c]! - X[i * 3 + c - 3]!;
    for (let pass = 0; pass < 10; pass++)
      for (let i = 2; i < size; i++) {
        const w = 0.5 * Math.min(1, W[i]! * 1.4) * strength,
          next = i < size - 1 ? i + 1 : i;
        for (let c = 0; c < 3; c++)
          Y[i * 3 + c] = Y[i * 3 + c]! * (1 - w) + (Y[i * 3 + c - 3]! + Y[next * 3 + c]!) * 0.5 * w;
      }
    for (let i = 1; i < size; i++) {
      const fall = 0.05 * W[i]! * strength * smooth(i * seg, 0.03, 0.09),
        l = Math.hypot(Y[i * 3]!, Y[i * 3 + 1]!, Y[i * 3 + 2]!) || 1;
      X[i * 3] = X[i * 3 - 3]! + (Y[i * 3]! / l) * seg;
      X[i * 3 + 1] = X[i * 3 - 2]! + (Y[i * 3 + 1]! / l - fall) * seg;
      X[i * 3 + 2] = X[i * 3 - 1]! + (Y[i * 3 + 2]! / l) * seg;
    }
    this.settle(size, seg);
    this.store(s, size);
    if (strength * W[size - 1]! > 0.9) this.curled[s] = 0;
    return true;
  }
  /** Volume (positif) ou plaqué (négatif) : en proportion de la distance à la peau, pour garder l'ordre des couches. */
  private lift(s: number, amount: number) {
    const { X, W, skin, normal } = this,
      size = this.load(s),
      seg = this.lengths[s]! / (size - 1);
    this.floors(size);
    for (let i = 1; i < size; i++) {
      const o = i * 3,
        gap = clamp(skin.distance(X[o]!, X[o + 1]!, X[o + 2]!), 0, 0.03),
        push = W[i]! * amount * (0.1 * gap + 0.0004) * smooth(i * seg, 0, 0.02);
      if (!push) continue;
      skin.outward(X[o]!, X[o + 1]!, X[o + 2]!, normal);
      for (let c = 0; c < 3; c++) X[o + c] = X[o + c]! + normal[c]! * push;
    }
    this.settle(size, seg);
    this.store(s, size);
    return true;
  }
  /** Ciseaux sculpteurs : une part des cheveux raccourcit, une seule fois par geste. */
  private thin(s: number, strength: number) {
    if (this.once.has(s)) return false;
    this.once.add(s);
    if (unit(s * 13 + this.gesture * 977) > 0.2 + strength * 0.4) return false;
    return this.shorten(s, this.lengths[s]! * (0.55 + 0.35 * unit(s * 29 + this.gesture)));
  }
  private guides: Int32Array | null = null;
  /** Regroupe : chaque cheveu rejoint, vers la pointe, le premier cheveu de sa mèche. */
  private clump(s: number, strength: number) {
    if (!this.guides) {
      this.guides = new Int32Array(this.locks.reduce((n, l) => Math.max(n, l), 0) + 1).fill(-1);
      for (let k = 0; k < this.count; k++) if (this.guides[this.locks[k]!]! < 0) this.guides[this.locks[k]!] = k;
    }
    const guide = this.guides[this.locks[s]!]!;
    if (guide === s) return false;
    const { X, W, points } = this,
      size = this.load(s),
      seg = this.lengths[s]! / (size - 1),
      g = this.starts[guide]!,
      most = this.size(guide) - 1,
      step = this.lengths[guide]! / most;
    this.floors(size);
    for (let i = 1; i < size; i++) {
      const u = Math.min(most - 1e-6, (i * seg) / step),
        k = Math.floor(u),
        f = u - k,
        // Reste d'épaisseur : une mèche regroupée n'est pas un fil.
        w = 0.8 * W[i]! * strength * smooth(i / (size - 1), 0.1, 0.8);
      if (i * seg > step * most + 0.01) continue;
      // De l'autre côté de la raie, ce n'est plus la même mèche.
      const o = i * 3,
        h = (g + k) * 3;
      if (Math.hypot(points[h]! - X[o]!, points[h + 1]! - X[o + 1]!, points[h + 2]! - X[o + 2]!) > 0.035) continue;
      for (let c = 0; c < 3; c++) {
        const at = points[(g + k) * 3 + c]! * (1 - f) + points[(g + k + 1) * 3 + c]! * f;
        X[i * 3 + c] = X[i * 3 + c]! + (at - X[i * 3 + c]!) * w;
      }
    }
    this.settle(size, seg);
    this.store(s, size);
    return true;
  }
  /** Rend peu à peu la coupe ouverte dans le salon, longueur comprise. */
  private restore(s: number, share: number) {
    const { origin, X, Y } = this,
      from = origin.starts[s]!,
      count = origin.starts[s + 1]! - from,
      size = this.load(s);
    this.resample(origin.points, from, count, Y, 0, size);
    let far = 0;
    for (let i = 0; i < size * 3; i++) far = Math.max(far, Math.abs(Y[i]! - X[i]!));
    if (far < 1e-6) return false;
    const w = far < 5e-4 ? 1 : Math.min(1, share);
    this.keep(s);
    for (let i = 0; i < size * 3; i++) X[i] = X[i]! + (Y[i]! - X[i]!) * w;
    const length = this.resample(X, 0, size, this.points, this.starts[s]!, size);
    this.lengths[s] = w === 1 ? origin.lengths[s]! : length;
    return true;
  }

  // Coupes d'ensemble --------------------------------------------------------------------------------------------------

  /** Coupe au-dessous d'un plan : `height` au milieu de la tête, `slope` positif quand l'avant descend (plongeant). */
  cutLine(height: number, slope: number, zone: SalonZone) {
    const changed: number[] = [],
      side = (o: number) => this.points[o + 1]! - height + slope * (this.points[o + 2]! - CZ);
    for (let s = 0; s < this.count; s++) {
      if (!this.inZone(s, zone)) continue;
      const from = this.starts[s]! * 3,
        size = this.size(s),
        seg = this.lengths[s]! / (size - 1);
      if (side(from) < 0) {
        // Racine sous le trait : la nuque reste courte.
        if (this.shorten(s, 0.012 * (0.9 + 0.2 * unit(s * 7)))) changed.push(s);
        continue;
      }
      for (let i = 1; i < size; i++) {
        const now = side(from + i * 3);
        if (now >= 0) continue;
        const last = side(from + i * 3 - 3);
        if (this.shorten(s, Math.max(HAIR_SALON.shortest, (i - 1 + last / (last - now)) * seg - 0.0015 * unit(s * 19))))
          changed.push(s);
        break;
      }
    }
    return changed;
  }
  /** Gestes tout prêts. Chacun s'applique dans un seul geste ouvert par `begin`. */
  preset(id: SalonPreset): number[] {
    const changed: number[] = [];
    if (id === 'layers') {
      // Les pointes s'étagent sur la moitié basse ; plus la racine est haute, plus la mèche finit haut.
      const bottom = this.tipHeight(0.1),
        span = Math.min(0.17, Math.max(0, 1.62 - bottom) * 0.8);
      for (let s = 0; s < this.count; s++) {
        const high = smooth(this.points[this.starts[s]! * 3 + 1]!, 1.6, 1.715),
          share = high * (0.25 + 0.75 * unit(this.locks[s]! * 3 + 1)) + 0.12 * (unit(s * 37) - 0.5);
        if (share <= 0) continue;
        // Une mèche déjà plus courte est piquée : sinon toutes finissent sur la même marche.
        if (
          this.cutBelow(s, bottom + span * share) ||
          (high > 0.3 && this.shorten(s, this.lengths[s]! * (1 - 0.22 * unit(this.locks[s]! * 5 + 2) * high)))
        )
          changed.push(s);
      }
      return changed;
    }
    if (id === 'even') {
      for (const zone of ['top', 'sides', 'nape'] as const) changed.push(...this.cutLine(this.tipHeight(0.3), 0, zone));
      return changed;
    }
    const fringe = id.startsWith('fringe'),
      curtain = id === 'fringe-curtain',
      at = id === 'part-left' ? 0.032 : id === 'part-right' ? -0.032 : 0;
    for (let s = 0; s < this.count; s++) {
      const o = this.starts[s]! * 3,
        x = this.points[o]! - CX,
        y = this.points[o + 1]! - CY,
        z = this.points[o + 2]! - CZ,
        azimuth = Math.atan2(x, z);
      if (fringe) {
        // Un triangle au-dessus du front : pointe vers le sommet, base à la lisière.
        const polar = Math.acos(clamp(y / Math.hypot(x, y, z), -1, 1));
        if (z < 0.02 || Math.abs(x) > (curtain ? 0.05 : 0.056) * smooth(polar, 0.12, 0.7)) continue;
        const sway = curtain ? (x < 0 ? -1 : 1) : 0;
        this.lengths[s] = Math.max(this.keepLength(s), curtain ? 0.17 : 0.15);
        this.lay(s, curtain ? sway * 0.75 : azimuth * 0.35, 1, 0.01, curtain ? sway : 0, true);
        // Trait : droit aux sourcils, ou qui descend vers les pommettes.
        this.trimFringe(s, u =>
          curtain ? 1.652 - 0.05 * smooth(u, 0.012, 0.062) : 1.647 - 0.012 * smooth(u, 0.03, 0.06),
        );
      } else if (id === 'back') {
        this.keep(s);
        this.lay(s, x * 6, -1, 0.012, 0, false);
      } else {
        this.keep(s);
        const way = x < at ? -1 : 1;
        // Devant, la mèche part sur le côté et un peu vers l'arrière ; derrière la raie, elle tombe.
        const behind = smooth(-z, -0.01, 0.06);
        const fall = () =>
            this.lay(s, way * (1 - 0.75 * behind) + x * 8 * behind, -0.4 - 0.7 * behind, 0.011, way, false),
          tip = this.starts[s + 1]! * 3 - 2,
          hem = this.points[tip]!;
        fall();
        // La raie déplacée allonge le chemin des mèches du dessus : sans ce rattrapage, elles finiraient sur une marche.
        const lost = this.points[tip]! - hem;
        if (lost > 0.004) {
          this.lengths[s] = Math.min(HAIR_SALON.longest, this.lengths[s]! + Math.min(lost, 0.6 * this.lengths[s]!));
          fall();
        }
      }
      changed.push(s);
    }
    return changed;
  }
  /** Hauteur sous laquelle finit cette part des mèches, hors frange. */
  private tipHeight(share: number) {
    const tips: number[] = [];
    for (let s = 0; s < this.count; s++)
      if (SALON_ZONES[this.zones[s]!] !== 'fringe') tips.push(this.points[this.starts[s + 1]! * 3 - 2]!);
    return tips.sort((a, b) => a - b)[Math.floor((tips.length - 1) * share)] ?? 1.5;
  }
  private cutBelow(s: number, height: number) {
    const from = this.starts[s]! * 3,
      size = this.size(s),
      p = this.points;
    if (p[from + 1]! < height + 0.02) return false;
    for (let i = 1; i < size; i++) {
      const now = p[from + i * 3 + 1]! - height;
      if (now >= 0) continue;
      const last = p[from + i * 3 - 2]! - height;
      return this.shorten(s, ((i - 1 + last / (last - now)) * this.lengths[s]!) / (size - 1));
    }
    return false;
  }
  private keepLength(s: number) {
    this.keep(s);
    return this.lengths[s]!;
  }
  /** Recouche une mèche : part de la racine dans un sens, glisse sur la tête puis tombe. */
  private lay(s: number, fx: number, fz: number, shell: number, away: number, fringe: boolean) {
    const { X, skin, normal, points } = this,
      from = this.starts[s]! * 3,
      size = this.size(s),
      seg = this.lengths[s]! / (size - 1),
      lock = this.lockSeed[s]!,
      own = unit(s * 41 + 11),
      // Les racines hautes passent par-dessus les basses.
      layer = smooth(points[from + 1]!, 1.57, 1.72),
      height = shell * (0.25 + 0.55 * layer + 0.35 * own),
      flat = Math.hypot(fx, fz) || 1;
    for (let c = 0; c < 3; c++) X[c] = points[from + c]!;
    skin.outward(X[0]!, X[1]!, X[2]!, normal);
    // Le sens de coiffage ne vaut que sur le dessus : aux tempes et à la nuque, la mèche descend dès la racine.
    const top = fringe ? 1 : smooth(normal[1]!, 0.08, 0.55);
    let dx = (fx / flat) * top + (lock - 0.5) * 0.2,
      dy = top - 1,
      dz = (fz / flat) * top + (unit(this.locks[s]! * 7 + 2) - 0.5) * 0.2;
    const lean = dx * normal[0]! + dy * normal[1]! + dz * normal[2]!,
      rise = 0.12 + 0.23 * top;
    dx += normal[0]! * (rise - lean);
    dy += normal[1]! * (rise - lean);
    dz += normal[2]! * (rise - lean);
    // Pas fins près de la tête, quel que soit l'espacement des points.
    const steps = Math.max(1, Math.ceil(seg / 0.006)),
      step = seg / steps;
    let x = X[0]!,
      y = X[1]!,
      z = X[2]!,
      along = 0;
    for (let i = 1; i < size; i++) {
      for (let k = 0; k < steps; k++) {
        along += step;
        dy -= 0.2 * (step / 0.006) * smooth(along, 0.004, 0.03);
        let l = Math.hypot(dx, dy, dz) || 1,
          nx = x + (dx / l) * step,
          ny = y + (dy / l) * step,
          nz = z + (dz / l) * step;
        // La frange part au niveau des mèches voisines et s'affine sur le front.
        const rest = fringe ? 1.35 - 0.75 * smooth(along, 0.03, 0.11) : 1,
          gap = height * rest * smooth(along, 0, 0.03) + 0.0012 - skin.distance(nx, ny, nz);
        skin.outward(nx, ny, nz, normal);
        // L'oreille se recouvre : la mèche passe dessus, sans s'ouvrir devant et derrière.
        const ear = !fringe && Math.abs(nx - CX) > 0.062 && ny > 1.56 && ny < 1.665;
        if (ear) {
          normal[0] = nx < CX ? -1 : 1;
          normal[1] = normal[2] = 0;
        }
        // Sur le dessus, la mèche reste couchée à sa hauteur ; là où la tête rentre, et sur les épaules, elle pend.
        const hold =
          gap > 0
            ? ear
              ? Math.min(gap, step * 0.6)
              : gap
            : gap * smooth(normal[1]!, -0.05, 0.3) * smooth(ny, 1.58, 1.64) * 0.5;
        nx += normal[0]! * hold;
        ny += normal[1]! * hold;
        nz += normal[2]! * hold;
        // Posée sur l'épaule, une mèche glisse devant ou derrière au lieu de filer vers le bras.
        if (gap > 0 && ny < 1.55 && normal[1]! > 0.2) {
          const slide = step * smooth(normal[1]!, 0.2, 0.5);
          nx -= Math.sign(nx - CX) * 0.75 * slide;
          nz += (z > CZ - 0.02 ? 0.9 : -0.9) * slide;
        }
        // Hors frange, rien ne tombe devant les yeux ni la bouche.
        if (!fringe && nz > CZ + 0.045 && ny < 1.678) {
          const side = away || (nx < CX ? -1 : 1),
            clear = 0.058 + 0.01 * own - (nx - CX) * side;
          if (clear > 0) nx += side * Math.min(clear, step * 1.5);
        }
        l = Math.hypot(nx - x, ny - y, nz - z) || 1;
        // … et retombe sans garder l'élan pris vers le dehors.
        dx = ((nx - x) / l) * (ear ? 0.5 : 1);
        dy = (ny - y) / l;
        dz = (nz - z) / l;
        x += ((nx - x) / l) * step;
        y += dy * step;
        z += dz * step;
      }
      X[i * 3] = x;
      X[i * 3 + 1] = y;
      X[i * 3 + 2] = z;
    }
    this.store(s, size);
    this.curled[s] = 0;
  }
  private trimFringe(s: number, hem: (away: number) => number) {
    const from = this.starts[s]! * 3,
      size = this.size(s),
      seg = this.lengths[s]! / (size - 1),
      p = this.points;
    for (let i = 1; i < size; i++) {
      const o = from + i * 3,
        now = p[o + 1]! - hem(Math.abs(p[o]! - CX));
      if (now >= 0 || p[o + 2]! < CZ) continue;
      const last = Math.max(1e-6, p[o - 2]! - hem(Math.abs(p[o - 3]! - CX)));
      this.shorten(s, (i - 1 + last / (last - now)) * seg - 0.004 * unit(s * 19) ** 2);
      return;
    }
  }
}

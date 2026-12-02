import { REGION_IDS } from '../../face-canonical/src/model';

/**
 * challenge-score-v1 (lot 29) : notation sur 100 d'une étude contre une cible, en quatre axes, sans GPU ni rendu.
 *
 * Les deux looks sont comparés dans l'espace UV canonique, à partir de la composition CPU de l'atlas en calque
 * (`PaintAtlas.compose(look, …, overlay = true, 'pigment-km-v1')`) : réflectance du film, transmittance et couverture
 * par texel. La couleur vue est recomposée sur la peau de référence de l'atlas (même formule Kubelka-Munk que la
 * composition directe), donc la pose, la caméra, l'éclairage et le visage sont identiques par construction : le score ne
 * dépend que des champs. Chaque échantillon est réduit à une grille de `grid`² cellules, ce qui tolère un léger décalage.
 *
 * Axes (points) :
 * - couleurs (30) : ΔE2000 entre la couleur moyenne du maquillage de l'étude et celle de la cible, par région ;
 * - placement et couverture (30) : IoU souple des couvertures par région, pondéré par la racine de la surface ;
 * - symétrie (20) : écart gauche ↔ droite (u ↔ 1 − u) de l'étude, rapporté à celui de la cible ;
 * - fondu (20) : dureté des bords (moyenne des gradients pondérée par le gradient), rapportée à celle de la cible.
 *
 * Toute modification des constantes ou des formules exige un nouveau modèle versionné.
 */
export const CHALLENGE_SCORE = {
  model: 'challenge-score-v1',
  /** Cellules par côté de la grille de comparaison (atlas 1024² → cellules de 8 texels). */
  grid: 128,
  /** Masse minimale (somme des couvertures, en cellules) pour qu'une région compte comme maquillée. */
  present: 2,
  /** ΔE2000 qui annule le score de couleur d'une région. */
  colorScale: 20,
  /** Écart de dureté (en octaves) qui annule le score de fondu d'une région. */
  blendOctaves: 2,
  points: { color: 30, placement: 30, symmetry: 20, blend: 20 },
  /** Carte thermique : écart de couverture toléré, écart de couleur toléré (ΔE2000), excès de gradient toléré. */
  heat: { coverage: 0.12, deltaE: 8, edge: 0.18, visible: 0.04 },
} as const;

/** Peau de référence de la composition directe de l'atlas (`PaintAtlas.compose`), linéaire. */
export const CHALLENGE_SKIN = { base: [0.52, 0.4, 0.32], lip: [0.43, 0.25, 0.23] } as const;

export type ChallengeGroup = 'teint' | 'joues' | 'paupieres' | 'levres' | 'sourcils';
export const CHALLENGE_GROUPS: readonly ChallengeGroup[] = ['teint', 'joues', 'paupieres', 'levres', 'sourcils'];
/** Régions comparées gauche ↔ droite (le teint couvre tout le visage, il n'entre pas dans la symétrie). */
const SYMMETRY_GROUPS: readonly ChallengeGroup[] = ['joues', 'paupieres', 'levres', 'sourcils'];
export const CHALLENGE_GROUP_LABELS: Record<ChallengeGroup, string> = {
  teint: 'le teint',
  joues: 'les joues',
  paupieres: 'les paupières',
  levres: 'les lèvres',
  sourcils: 'les sourcils',
};
const REGION_GROUP: Record<string, ChallengeGroup> = {
  rightCheek: 'joues',
  leftCheek: 'joues',
  upperLip: 'levres',
  lowerLip: 'levres',
  rightEyelid: 'paupieres',
  leftEyelid: 'paupieres',
  faceSkin: 'teint',
  outerSkin: 'teint',
  neck: 'teint',
  rightEyebrow: 'sourcils',
  leftEyebrow: 'sourcils',
};
/** Index de groupe par code de région du masque (−1 : hors comparaison, dont les cils). */
const GROUP_OF_CODE = (() => {
  const table = new Int8Array(256).fill(-1);
  REGION_IDS.forEach((region, index) => {
    const group = REGION_GROUP[region];
    if (group) table[index + 1] = CHALLENGE_GROUPS.indexOf(group);
  });
  return table;
})();
const LIP_CODES = new Set([REGION_IDS.indexOf('upperLip') + 1, REGION_IDS.indexOf('lowerLip') + 1]);

/** Sorties de `PaintAtlas.compose(look, undefined, undefined, true, 'pigment-km-v1')`, plus le masque de l'étude. */
export interface ChallengeComposite {
  size: number;
  /** Code de région par texel, ligne 0 en haut (v = 1). */
  mask: Uint8Array;
  /** RGBA : réflectance linéaire du film (RGB) et couverture des pigments (A). */
  color: Uint8Array;
  /** RGBA : transmittance au carré du film (RGB). */
  transmit: Uint8Array;
  /** RGBA : brillance du gloss (R). */
  surface: Uint8Array;
}

/** Échantillon réduit : groupe, couverture et couleur par cellule. Lignes rangées comme le masque. */
export interface ChallengeGrid {
  model: typeof CHALLENGE_SCORE.model;
  size: number;
  /** Index dans `CHALLENGE_GROUPS`, −1 hors comparaison. */
  group: Int8Array;
  /** Couverture moyenne 0…1 (pigments ou gloss). */
  coverage: Float32Array;
  /** Couleur linéaire moyenne vue (peau de référence + maquillage), 3 par cellule. */
  linear: Float32Array;
  /** Couleur linéaire pondérée par la couverture (somme) et somme des couvertures, pour les moyennes de région. */
  weighted: Float32Array;
  weight: Float32Array;
}

/** Couleur vue d'un texel : film Kubelka-Munk sur la peau de référence, R + T·b / (1 − R·b). */
function seenColor(composite: ChallengeComposite, texel: number, out: number[]) {
  const skin = LIP_CODES.has(composite.mask[texel]!) ? CHALLENGE_SKIN.lip : CHALLENGE_SKIN.base,
    offset = texel * 4;
  for (let c = 0; c < 3; c++) {
    const r = composite.color[offset + c]! / 255,
      t = composite.transmit[offset + c]! / 255,
      b = skin[c]!;
    out[c] = r + (t * b) / Math.max(1e-6, 1 - r * b);
  }
}

/** Réduit une composition d'atlas à la grille de comparaison (groupe majoritaire de chaque cellule). */
export function challengeGrid(composite: ChallengeComposite, size: number = CHALLENGE_SCORE.grid): ChallengeGrid {
  const n = composite.size,
    groups = CHALLENGE_GROUPS.length,
    cells = size * size;
  if (composite.mask.length !== n * n || composite.color.length !== n * n * 4)
    throw new Error('Composition incompatible avec son masque.');
  const count = new Uint32Array(cells * groups),
    cover = new Float64Array(cells * groups),
    colour = new Float64Array(cells * groups * 3),
    tinted = new Float64Array(cells * groups * 3);
  const seen = [0, 0, 0];
  for (let y = 0; y < n; y++) {
    const cy = Math.min(size - 1, Math.floor((y * size) / n));
    for (let x = 0; x < n; x++) {
      const i = y * n + x,
        g = GROUP_OF_CODE[composite.mask[i]!]!;
      if (g < 0) continue;
      const cell = cy * size + Math.min(size - 1, Math.floor((x * size) / n)),
        slot = cell * groups + g;
      const coverage = Math.max(composite.color[i * 4 + 3]!, composite.surface[i * 4]!) / 255;
      seenColor(composite, i, seen);
      count[slot]!++;
      cover[slot] = cover[slot]! + coverage;
      for (let c = 0; c < 3; c++) {
        colour[slot * 3 + c] = colour[slot * 3 + c]! + seen[c]!;
        tinted[slot * 3 + c] = tinted[slot * 3 + c]! + seen[c]! * coverage;
      }
    }
  }
  const grid: ChallengeGrid = {
    model: CHALLENGE_SCORE.model,
    size,
    group: new Int8Array(cells).fill(-1),
    coverage: new Float32Array(cells),
    linear: new Float32Array(cells * 3),
    weighted: new Float32Array(cells * 3),
    weight: new Float32Array(cells),
  };
  for (let cell = 0; cell < cells; cell++) {
    let best = -1,
      most = 0;
    for (let g = 0; g < groups; g++)
      if (count[cell * groups + g]! > most) {
        most = count[cell * groups + g]!;
        best = g;
      }
    if (best < 0) continue;
    const slot = cell * groups + best;
    grid.group[cell] = best;
    grid.coverage[cell] = cover[slot]! / most;
    grid.weight[cell] = cover[slot]! / most;
    for (let c = 0; c < 3; c++) {
      grid.linear[cell * 3 + c] = colour[slot * 3 + c]! / most;
      grid.weighted[cell * 3 + c] = tinted[slot * 3 + c]! / most;
    }
  }
  return grid;
}

type Lab = [number, number, number];
/** Linéaire (sRGB primaires, D65) → CIELAB. */
export function linearToLab(r: number, g: number, b: number): Lab {
  const f = (v: number) => (v > 216 / 24389 ? Math.cbrt(v) : ((24389 / 27) * v + 16) / 116);
  const x = f((0.4124564 * r + 0.3575761 * g + 0.1804375 * b) / 0.95047);
  const y = f(0.2126729 * r + 0.7151522 * g + 0.072175 * b);
  const z = f((0.0193339 * r + 0.119192 * g + 0.9503041 * b) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}
/** CIEDE2000 (Sharma, Wu et Dalal 2005), kL = kC = kH = 1. */
export function deltaE2000([l1, a1, b1]: Lab, [l2, a2, b2]: Lab) {
  const rad = Math.PI / 180,
    c1 = Math.hypot(a1, b1),
    c2 = Math.hypot(a2, b2),
    cMean = (c1 + c2) / 2,
    c7 = cMean ** 7,
    g = 0.5 * (1 - Math.sqrt(c7 / (c7 + 25 ** 7)));
  const ap1 = (1 + g) * a1,
    ap2 = (1 + g) * a2,
    cp1 = Math.hypot(ap1, b1),
    cp2 = Math.hypot(ap2, b2);
  const hue = (b: number, a: number) => {
    if (a === 0 && b === 0) return 0;
    const h = Math.atan2(b, a) / rad;
    return h < 0 ? h + 360 : h;
  };
  const hp1 = hue(b1, ap1),
    hp2 = hue(b2, ap2);
  const dL = l2 - l1,
    dC = cp2 - cp1;
  let dh = 0;
  if (cp1 * cp2 !== 0) {
    dh = hp2 - hp1;
    if (dh > 180) dh -= 360;
    else if (dh < -180) dh += 360;
  }
  const dH = 2 * Math.sqrt(cp1 * cp2) * Math.sin((dh * rad) / 2);
  const lMean = (l1 + l2) / 2,
    cpMean = (cp1 + cp2) / 2;
  let hMean = hp1 + hp2;
  if (cp1 * cp2 !== 0) {
    if (Math.abs(hp1 - hp2) <= 180) hMean /= 2;
    else hMean = hMean < 360 ? (hMean + 360) / 2 : (hMean - 360) / 2;
  }
  const t =
    1 -
    0.17 * Math.cos((hMean - 30) * rad) +
    0.24 * Math.cos(2 * hMean * rad) +
    0.32 * Math.cos((3 * hMean + 6) * rad) -
    0.2 * Math.cos((4 * hMean - 63) * rad);
  const dTheta = 30 * Math.exp(-(((hMean - 275) / 25) ** 2)),
    cp7 = cpMean ** 7,
    rc = 2 * Math.sqrt(cp7 / (cp7 + 25 ** 7)),
    sl = 1 + (0.015 * (lMean - 50) ** 2) / Math.sqrt(20 + (lMean - 50) ** 2),
    sc = 1 + 0.045 * cpMean,
    sh = 1 + 0.015 * cpMean * t,
    rt = -Math.sin(2 * dTheta * rad) * rc;
  return Math.sqrt((dL / sl) ** 2 + (dC / sc) ** 2 + (dH / sh) ** 2 + rt * (dC / sc) * (dH / sh));
}

export type ChallengeAxis = 'color' | 'placement' | 'symmetry' | 'blend';
export const CHALLENGE_AXES: readonly ChallengeAxis[] = ['color', 'placement', 'symmetry', 'blend'];
export const CHALLENGE_AXIS_LABELS: Record<ChallengeAxis, string> = {
  color: 'Couleurs et carnation',
  placement: 'Placement et couverture',
  symmetry: 'Symétrie gauche ↔ droite',
  blend: 'Fondu et propreté des bords',
};
export interface ChallengeGroupScore {
  group: ChallengeGroup;
  /** 0…1. */
  ratio: number;
  /** Détail propre à l'axe : ΔE2000 (couleur), matière manquante/en trop (placement), côté moins chargé (symétrie)… */
  deltaE?: number;
  lightness?: number;
  warmth?: number;
  missing?: number;
  extra?: number;
  weakerSide?: 'droit' | 'gauche';
  /** Dureté de l'étude / dureté de la cible (fondu). */
  hardness?: number;
  absent?: boolean;
}
export interface ChallengeAxisScore {
  axis: ChallengeAxis;
  /** 0…1. */
  ratio: number;
  points: number;
  max: number;
  groups: ChallengeGroupScore[];
}
/** Grille d'écarts : 0 réussi, < 0 trop léger ou décalé (ambre), > 0 trop chargé ou bord dur (rouge), −1…1. */
export interface ChallengeHeatmapGrid {
  size: number;
  values: Float32Array;
  /** 1 là où la cellule porte un verdict (maquillage attendu ou posé). */
  active: Uint8Array;
}
export interface ChallengeScore {
  model: typeof CHALLENGE_SCORE.model;
  /** Score total sur 100, arrondi au dixième. */
  total: number;
  axes: Record<ChallengeAxis, ChallengeAxisScore>;
  heatmap: ChallengeHeatmapGrid;
}

const clamp01 = (value: number) => Math.max(0, Math.min(1, value));

function masses(grid: ChallengeGrid) {
  const mass = new Float64Array(CHALLENGE_GROUPS.length);
  for (let i = 0; i < grid.group.length; i++) if (grid.group[i]! >= 0) mass[grid.group[i]!]! += grid.coverage[i]!;
  return mass;
}
function groupLab(grid: ChallengeGrid, g: number): Lab | null {
  let r = 0,
    gg = 0,
    b = 0,
    w = 0;
  for (let i = 0; i < grid.group.length; i++)
    if (grid.group[i] === g) {
      r += grid.weighted[i * 3]!;
      gg += grid.weighted[i * 3 + 1]!;
      b += grid.weighted[i * 3 + 2]!;
      w += grid.weight[i]!;
    }
  return w > 1e-9 ? linearToLab(r / w, gg / w, b / w) : null;
}
function gradients(grid: ChallengeGrid) {
  const { size, coverage } = grid,
    out = new Float32Array(size * size);
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= size || y >= size ? 0 : coverage[y * size + x]!);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      // Différences entre cellules adjacentes : repère aussi les rayures alternées 0/1 qu'une différence centrée annule.
      const c = coverage[y * size + x]!;
      const dx = Math.max(Math.abs(at(x + 1, y) - c), Math.abs(c - at(x - 1, y))),
        dy = Math.max(Math.abs(at(x, y + 1) - c), Math.abs(c - at(x, y - 1)));
      out[y * size + x] = Math.hypot(dx, dy);
    }
  return out;
}
/** Dureté des bords d'un groupe : Σ|∇c|² / Σ|∇c|, rapportée à la couverture maximale du groupe. */
function hardness(grid: ChallengeGrid, gradient: Float32Array, groupOf: (i: number) => number, g: number) {
  let squares = 0,
    sum = 0,
    peak = 0;
  for (let i = 0; i < gradient.length; i++) {
    if (groupOf(i) !== g) continue;
    squares += gradient[i]! ** 2;
    sum += gradient[i]!;
    peak = Math.max(peak, grid.coverage[i]!);
  }
  return sum > 1e-9 && peak > 1e-6 ? squares / sum / peak : 0;
}
/** Écart gauche ↔ droite d'un groupe : Σ|a − b| / Σ(a + b) sur les paires de cellules miroir, et côté le moins chargé. */
function asymmetry(grid: ChallengeGrid, g: number) {
  const { size } = grid;
  let diff = 0,
    total = 0,
    right = 0,
    left = 0;
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size / 2; x++) {
      const i = y * size + x,
        j = y * size + (size - 1 - x);
      if (grid.group[i] !== g && grid.group[j] !== g) continue;
      const a = grid.group[i] === g ? grid.coverage[i]! : 0,
        b = grid.group[j] === g ? grid.coverage[j]! : 0;
      diff += Math.abs(a - b);
      total += a + b;
      // u < 0,5 : côté droit du visage (repère de `cheek-color`).
      right += a;
      left += b;
    }
  const imbalance = total > 1e-9 ? Math.abs(right - left) / total : 0;
  return {
    value: total > 1e-9 ? diff / total : 0,
    mass: total,
    weakerSide: imbalance > 0.15 ? (right < left ? 'droit' : 'gauche') : undefined,
  } as const;
}

function axis(name: ChallengeAxis, groups: ChallengeGroupScore[], weights?: number[]): ChallengeAxisScore {
  const max = CHALLENGE_SCORE.points[name];
  let ratio: number;
  if (!groups.length) ratio = 1;
  else {
    const w = weights ?? groups.map(() => 1),
      sum = w.reduce((a, b) => a + b, 0);
    ratio = groups.reduce((acc, entry, k) => acc + entry.ratio * w[k]!, 0) / Math.max(sum, 1e-12);
  }
  ratio = clamp01(ratio);
  return { axis: name, ratio, points: Math.round(ratio * max * 10) / 10, max, groups };
}

/** Score de l'étude `current` contre la cible `target` (mêmes dimensions de grille). Déterministe. */
export function scoreChallenge(current: ChallengeGrid, target: ChallengeGrid): ChallengeScore {
  if (current.size !== target.size) throw new Error('Grilles de défi incompatibles.');
  const { present, colorScale, blendOctaves, heat } = CHALLENGE_SCORE;
  const EPS_MASS = 1e-6;
  const size = current.size,
    cells = size * size;
  const massC = masses(current),
    massT = masses(target);
  const indices = CHALLENGE_GROUPS.map((_, g) => g);
  // Sépare l'absence réelle de matière (`<= 1e-6`) du seuil nominal `present` : une cible très légère reste notée.
  const hasAnyC = massC.some(m => m > EPS_MASS),
    hasAnyT = massT.some(m => m > EPS_MASS);
  const targetMin = hasAnyT && !massT.some(m => m >= present) ? EPS_MASS : present;
  const currentMin = hasAnyC && !massC.some(m => m >= present) ? EPS_MASS : present;

  // 1. Couleurs : régions maquillées dans la cible.
  const color = indices
    .filter(g => massT[g]! >= targetMin)
    .map((g): ChallengeGroupScore => {
      const group = CHALLENGE_GROUPS[g]!;
      const labT = groupLab(target, g)!,
        labC = massC[g]! >= currentMin ? groupLab(current, g) : null;
      if (!labC) return { group, ratio: 0, absent: true };
      const deltaE = deltaE2000(labC, labT);
      return {
        group,
        ratio: clamp01(1 - deltaE / colorScale),
        deltaE,
        lightness: labC[0] - labT[0],
        warmth: labC[2] - labT[2],
      };
    });

  // 2. Placement : IoU souple par région maquillée dans l'une ou l'autre (chaque cellule comptée dans sa propre région).
  const placementGroups = indices.filter(g => massT[g]! >= targetMin || massC[g]! >= currentMin);
  const placement = placementGroups.map((g): ChallengeGroupScore => {
    let inter = 0,
      union = 0,
      missing = 0,
      extra = 0;
    for (let i = 0; i < cells; i++) {
      if (current.group[i] !== g && target.group[i] !== g) continue;
      const c = current.group[i] === g ? current.coverage[i]! : 0,
        t = target.group[i] === g ? target.coverage[i]! : 0;
      inter += Math.min(c, t);
      union += Math.max(c, t);
      missing += Math.max(0, t - c);
      extra += Math.max(0, c - t);
    }
    return { group: CHALLENGE_GROUPS[g]!, ratio: union > 1e-9 ? inter / union : 1, missing, extra };
  });
  const placementWeights = placementGroups.map(g => Math.sqrt(Math.max(massT[g]!, massC[g]!)));

  // 3. Symétrie : régions latérales maquillées dans l'étude ou la cible.
  const symmetry = SYMMETRY_GROUPS.map(name => CHALLENGE_GROUPS.indexOf(name))
    .filter(g => massT[g]! >= targetMin || massC[g]! >= currentMin)
    .map((g): ChallengeGroupScore => {
      const group = CHALLENGE_GROUPS[g]!;
      if (massC[g]! < currentMin) return { group, ratio: 0, absent: true };
      const c = asymmetry(current, g),
        t = asymmetry(target, g);
      const reference = massT[g]! >= targetMin ? t.value : 0;
      return {
        group,
        ratio: clamp01(1 - Math.max(0, c.value - reference) / Math.max(1e-6, 1 - reference)),
        weakerSide: c.weakerSide,
      };
    });

  // 4. Fondu : régions maquillées dans la cible.
  const gradC = gradients(current),
    gradT = gradients(target);
  const blend = indices
    .filter(g => massT[g]! >= targetMin)
    .map((g): ChallengeGroupScore => {
      const group = CHALLENGE_GROUPS[g]!;
      if (massC[g]! < currentMin) return { group, ratio: 0, absent: true };
      const hc = hardness(current, gradC, i => current.group[i]!, g),
        ht = hardness(target, gradT, i => target.group[i]!, g);
      if (ht <= 1e-9) return { group, ratio: hc <= 1e-9 ? 1 : 0.5, hardness: hc <= 1e-9 ? 1 : 2 };
      if (hc <= 1e-9) return { group, ratio: 0, hardness: 0 };
      const ratio = hc / ht;
      return { group, ratio: clamp01(1 - Math.abs(Math.log2(ratio)) / blendOctaves), hardness: ratio };
    });

  const axes = {
    color: axis('color', color),
    placement: axis('placement', placement, placementWeights),
    symmetry: axis('symmetry', symmetry),
    blend: axis('blend', blend),
  };
  // Une étude vide n'obtient aucun point face à une cible maquillée, même très légère ou sans région symétrique.
  const empty = !hasAnyC || (massT.some(m => m >= present) && massC.every(m => m < present));
  if (empty && hasAnyT) for (const name of CHALLENGE_AXES) Object.assign(axes[name], { ratio: 0, points: 0 });
  const total = Math.round(CHALLENGE_AXES.reduce((sum, name) => sum + axes[name].ratio * axes[name].max, 0) * 10) / 10;

  // Carte thermique : verdict par cellule.
  const values = new Float32Array(cells),
    active = new Uint8Array(cells);
  for (let i = 0; i < cells; i++) {
    const cg = current.group[i]!,
      tg = target.group[i]!;
    if (cg < 0 && tg < 0) continue;
    const c = cg >= 0 ? current.coverage[i]! : 0,
      t = tg >= 0 ? target.coverage[i]! : 0;
    if (Math.max(c, t) < heat.visible) continue;
    active[i] = 1;
    // Deux régions distinctes à la même cellule (masques différents) : jamais vert.
    if (cg >= 0 && tg >= 0 && cg !== tg) {
      values[i] = c >= t ? Math.max(0.3, Math.min(1, c / 0.5)) : -Math.max(0.3, Math.min(1, t / 0.5));
      continue;
    }
    const d = c - t,
      edge = gradC[i]! - gradT[i]!;
    // Maquillage posé là où la cible n'en a pas : toujours rouge, même en voile léger.
    if (d > heat.coverage || edge > heat.edge || t < heat.visible) {
      values[i] = Math.max(0.3, Math.min(1, Math.max(d, edge) / 0.5));
      continue;
    }
    // Rien de posé là où la cible attend du maquillage : jamais vert, même pour un voile léger.
    if (d < -heat.coverage || c < heat.visible) {
      values[i] = -Math.max(0.3, Math.min(1, -d / 0.5));
      continue;
    }
    const dE = deltaE2000(
      linearToLab(current.linear[i * 3]!, current.linear[i * 3 + 1]!, current.linear[i * 3 + 2]!),
      linearToLab(target.linear[i * 3]!, target.linear[i * 3 + 1]!, target.linear[i * 3 + 2]!),
    );
    if (dE > heat.deltaE) values[i] = -Math.min(1, 0.3 + (dE - heat.deltaE) / 20);
  }
  return { model: CHALLENGE_SCORE.model, total, axes, heatmap: { size, values, active } };
}

/** Répartition des cellules de la carte thermique : réussies, trop légères ou décalées, trop chargées ou dures. */
export function heatmapCounts({ values, active }: ChallengeHeatmapGrid) {
  let good = 0,
    light = 0,
    heavy = 0;
  for (let i = 0; i < values.length; i++) {
    if (!active[i]) continue;
    if (values[i]! > 0) heavy++;
    else if (values[i]! < 0) light++;
    else good++;
  }
  return { good, light, heavy };
}

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const SIDE_LABELS: Record<ChallengeGroup, [string, string]> = {
  teint: ['le côté droit', 'le côté gauche'],
  joues: ['la joue droite', 'la joue gauche'],
  paupieres: ['la paupière droite', 'la paupière gauche'],
  levres: ['le côté droit de la bouche', 'le côté gauche de la bouche'],
  sourcils: ['le sourcil droit', 'le sourcil gauche'],
};
/** Un conseil concret par axe, pour la région la plus faible. */
export function challengeAdvice(score: ChallengeScore): Record<ChallengeAxis, string> {
  // Une région absente est signalée par les couleurs et le placement ; symétrie et fondu parlent des régions posées.
  const worst = (name: ChallengeAxis) => {
    const sorted = [...score.axes[name].groups].sort((a, b) => a.ratio - b.ratio || a.group.localeCompare(b.group));
    return name === 'symmetry' || name === 'blend' ? (sorted.find(entry => !entry.absent) ?? sorted[0]) : sorted[0];
  };
  const advice = {} as Record<ChallengeAxis, string>;
  for (const name of CHALLENGE_AXES) {
    const entry = worst(name);
    if (!entry || score.axes[name].ratio >= 0.9 || (!entry.absent && entry.ratio >= 0.9)) {
      advice[name] = {
        color: 'Très proche de la cible : les teintes sont justes.',
        placement: 'Les zones maquillées correspondent à la cible.',
        symmetry: 'Les deux côtés du visage sont équilibrés.',
        blend: 'Les transitions ressemblent à celles de la cible.',
      }[name];
      continue;
    }
    const where = CHALLENGE_GROUP_LABELS[entry.group];
    if (entry.absent) {
      advice[name] = `${capital(where)} : pas encore de maquillage ; commencez par cette zone.`;
      continue;
    }
    if (name === 'color') {
      const { lightness = 0, warmth = 0, deltaE = 0 } = entry;
      const gap = `écart ΔE ${deltaE.toLocaleString('fr-FR', { maximumFractionDigits: 1 })}`;
      advice[name] =
        lightness > 3
          ? `${capital(where)} : couleur trop claire ou trop légère (${gap}) ; ajoutez une couche ou une teinte plus soutenue.`
          : lightness < -3
            ? `${capital(where)} : couleur trop foncée ou trop chargée (${gap}) ; allégez ou prenez une teinte plus claire.`
            : `${capital(where)} : nuance différente (${gap}) ; choisissez une teinte plus ${warmth < 0 ? 'chaude' : 'froide'}.`;
    } else if (name === 'placement') {
      advice[name] =
        (entry.missing ?? 0) >= (entry.extra ?? 0)
          ? `${capital(where)} : il manque de la matière (zones ambre) ; couvrez toute la zone de la cible.`
          : `${capital(where)} : la matière déborde (zones rouges) ; effacez ou estompez hors de la zone.`;
    } else if (name === 'symmetry') {
      if (entry.weakerSide) {
        const [right, left] = SIDE_LABELS[entry.group];
        advice[name] =
          `${capital(entry.weakerSide === 'droit' ? right : left)} est moins chargé${entry.group === 'joues' || entry.group === 'paupieres' ? 'e' : ''} que l’autre côté ; ` +
          'reprenez ce côté ou activez la symétrie miroir (M).';
      } else {
        advice[name] =
          `${capital(where)} : les deux côtés ont une charge proche mais un placement décalé ; ` +
          'alignez-les ou activez la symétrie miroir (M).';
      }
    } else {
      advice[name] =
        (entry.hardness ?? 1) > 1
          ? `${capital(where)} : bords trop nets ou plaques (zones rouges) ; estompez en petits cercles.`
          : `${capital(where)} : contour trop flou ; tracez un bord plus net (crayon, liner).`;
    }
  }
  return advice;
}

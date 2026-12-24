// Coupes courtes en mèches étagées (pixie, bixie, crop) : aucune donnée de coiffure Epic. Chaque cheveu suit le crâne dans
// le sens de pousse, monte dans l'épaisseur à mesure qu'il s'éloigne de sa racine — il passe donc au-dessus de ceux qui
// naissent plus bas —, rejoint sa mèche vers la pointe et s'arrête au trait de coupe.
import { outer } from './head.mjs';
import {
  CENTRE,
  above,
  add,
  angles,
  clamp,
  cross,
  dot,
  length,
  lerp,
  mix,
  noise,
  scale,
  scalp,
  smooth,
  unit,
} from './kit.mjs';

export const rad = degrees => (degrees * Math.PI) / 180;
export const tangent = (d, towards) => unit(add(towards, d, -dot(towards, d)));

/** Contour signé : angle polaire selon l'azimut en degrés, de −180 à 180, sans dépassement entre les repères. */
export function contour(points) {
  const list = [...points.map(([x, y]) => [x - 360, y]), ...points, ...points.map(([x, y]) => [x + 360, y])].filter(
    ([x], i, all) => !i || x > all[i - 1][0],
  );
  return azimuth => {
    const a = (azimuth * 180) / Math.PI;
    let i = 0;
    while (i < list.length - 2 && a > list[i + 1][0]) i++;
    const [x0, y0] = list[i],
      [x1, y1] = list[i + 1];
    return mix(y0, y1, smooth(x0, x1, a));
  };
}

/** Peau à recouvrir : oreille arrondie et bord de la mâchoire adouci, pour que la mèche passe dessus sans marche. */
export const cover = (() => {
  const W = 180,
    H = 100,
    TOP = 2.8,
    grid = read =>
      Float64Array.from({ length: W * (H + 1) }, (_, i) => {
        const a = ((i % W) / W) * 2 * Math.PI - Math.PI,
          p = (Math.floor(i / W) / H) * TOP,
          d = [Math.sin(p) * Math.sin(a), Math.cos(p), Math.sin(p) * Math.cos(a)],
          r = scalp(d);
        return read(d, Number.isFinite(r) ? Math.min(r, 0.14) : 0.14);
      });
  const pass = (map, size, reduce) =>
    map.map((_, i) => {
      const x = i % W,
        y = Math.floor(i / W),
        near = [];
      for (let j = -size; j <= size; j++)
        for (let k = -size; k <= size; k++) near.push(map[clamp(y + j, 0, H) * W + ((x + k + W) % W)]);
      return reduce(near);
    });
  const mean = v => v.reduce((sum, x) => sum + x, 0) / v.length,
    ear = pass(
      grid((d, r) => (d[1] > -0.75 ? clamp(outer(d) - r, 0, 0.03) : 0)),
      3,
      v => Math.max(...v),
    ),
    skin = grid((_, r) => r),
    map = pass(
      pass(
        ear.map((v, i) => v + skin[i]),
        3,
        mean,
      ),
      2,
      mean,
    );
  return d => {
    const [a, p] = angles(d),
      u = ((a + Math.PI) / (2 * Math.PI)) * W,
      v = Math.min((p / TOP) * H, H - 1e-6),
      x = Math.floor(u),
      y = Math.floor(v),
      g = (i, j) => map[j * W + (i % W)];
    return mix(mix(g(x, y), g(x + 1, y), u - x), mix(g(x, y + 1), g(x + 1, y + 1), u - x), v - y);
  };
})();

/** Directions réparties en spirale de Fibonacci, tremblées. */
export const spiral = (total, jitter, rand) =>
  Array.from({ length: total }, (_, n) => {
    const y = 1 - (2 * (n + 0.5)) / total,
      a = n * 2.39996323,
      r = Math.sqrt(1 - y * y);
    return unit([
      r * Math.sin(a) + (rand() - 0.5) * jitter,
      y + (rand() - 0.5) * jitter,
      r * Math.cos(a) + (rand() - 0.5) * jitter,
    ]);
  });
export const pick = (list, count, rand) =>
  Array.from({ length: count }, (_, i) => list[Math.floor(((i + rand()) / count) * list.length)]);

/** Cheveu court couché : longueur, relief et frisure selon la zone. */
export const layer =
  ({ rand, flow, strands }) =>
  (root, size, { rise, kink, veer, width, steps }) => {
    const path = [above(root, -0.0004)],
      waves = rand() * 6.283;
    let d = root,
      dir = flow(root);
    dir = unit(add(dir, cross(root, dir), veer));
    for (let k = 1; k <= steps; k++) {
      const t = k / steps,
        aside = cross(d, dir);
      d = unit(add(d, add(dir, aside, kink * Math.cos(waves + t * 7)), size / steps / scalp(d)));
      dir = unit(add(dir, d, -dot(dir, d)));
      path.push(above(d, 0.0004 + rise * Math.sin(t * 1.9) + 0.25 * kink * size * 0.1 * Math.sin(waves + t * 7)));
    }
    strands.push({ path, width, fine: size > 0.01 });
  };

/**
 * Chevelure étagée. `roots` : directions des racines. Toutes les fonctions reçoivent une direction unitaire :
 * `size` longueur en mètres, `flow` sens de pousse, `shell` épaisseur de la coiffure à cet endroit, `cut` angle polaire du
 * trait de coupe selon l'azimut, `fall` part de pesanteur ajoutée le long du cheveu, `flick` relevé de la pointe en mètres,
 * `tousle` écart de sens d'une mèche à l'autre en radians, `apart` (facultatif) sépare deux racines de part et d'autre d'une raie, `follow` rappel vers le sens de pousse en chemin,
 * `rooted` (facultatif) part de la distance qu'il faut pour monter dans l'épaisseur : moins à l'épi, que rien ne recouvre.
 */
export function layered({
  rand,
  roots,
  count,
  locks,
  size,
  flow,
  shell,
  cut,
  fall,
  flick,
  rooted,
  tousle,
  follow,
  apart,
  style,
}) {
  const { group, split, ragged, wave, loose, layerAt, drop } = style,
    strands = [];
  // Racine la plus proche parmi les centres de mèche : grille grossière par direction.
  const nearest = centres => {
    const cells = new Map(),
      N = 9,
      key = (x, y, z) => x * 10_000 + y * 100 + z,
      cell = v => Math.floor((v + 1) * N);
    centres.forEach((c, i) => {
      const k = key(...c.map(cell));
      cells.set(k, [...(cells.get(k) ?? []), i]);
    });
    return d => {
      const [x, y, z] = d.map(cell);
      let best = -1,
        near = -2;
      for (let i = -1; i <= 1; i++)
        for (let j = -1; j <= 1; j++)
          for (let k = -1; k <= 1; k++)
            for (const c of cells.get(key(x + i, y + j, z + k)) ?? []) {
              const v = dot(centres[c], d);
              if (v > near) [near, best] = [v, c];
            }
      return best;
    };
  };
  const spaced = (total, tries) => {
    const out = [];
    for (let i = 0; i < total; i++) {
      let best = null,
        gap = -1;
      for (let k = 0; k < tries; k++) {
        const d = roots[Math.floor(rand() * roots.length)];
        let near = 9;
        for (const c of out) near = Math.min(near, 1 - dot(c, d));
        if (near > gap) [best, gap] = [d, near];
      }
      out.push(best);
    }
    return out;
  };
  /** Trajet d'un cheveu : pas réguliers, `lock` porte ce que partage la mèche. */
  const STEPS = 20;
  const walk = (root, long, lock, own) => {
    const path = [above(root, -0.0004)],
      step = long / STEPS;
    let d = root,
      dir = flow(root),
      r = scalp(root),
      near = rooted?.(root) ?? 1,
      // Chaque mèche dévie un peu, chaque cheveu très peu.
      side = lock.veer + own.veer;
    const spin = lock.spin;
    dir = unit(add(scale(dir, Math.cos(spin)), cross(root, dir), Math.sin(spin) + side));
    for (let k = 1; k <= STEPS; k++) {
      const t = k / STEPS,
        s = t * long;
      // Suit le sens de pousse, avec l'écart de sa mèche, puis cède à la pesanteur.
      const field = flow(d);
      dir = add(dir, unit(add(field, cross(d, field), side)), follow(d) / STEPS);
      dir = add(dir, tangent(d, [0, -1, 0]), (fall(d) * 1.6) / STEPS);
      dir = add(
        dir,
        cross(d, dir),
        (lock.bend * Math.cos(lock.phase + s * lock.turns) * wave * 3 * smooth(0, 0.3, t)) / STEPS,
      );
      dir = unit(add(dir, d, -dot(dir, d)));
      d = unit(add(d, dir, step / r));
      dir = unit(add(dir, d, -dot(dir, d)));
      const rank = 1 - Math.exp(-s / (layerAt * near)),
        height =
          0.0006 +
          shell(d) * lock.lift * mix(1, own.grain, 0.35) * rank * (1 - 0.18 * smooth(0.7, 1, t)) +
          (flick(d) * lock.flick + own.fly) * smooth(0.45, 1, t) ** 2;
      const skin = mix(scalp(d), cover(d), smooth(0.05, 0.35, t)),
        // Sous le bord du buste, il n'y a plus de peau : le guide continue tout droit, la coupe l'a déjà arrêté.
        want = Number.isFinite(skin) ? skin + height : r;
      // La mèche se tient : elle ne plonge pas d'un coup quand la tête se dérobe.
      r = Math.max(want, r - drop * step);
      path.push(add(CENTRE, d, r));
    }
    return path;
  };
  const centres = spaced(locks, 10),
    owner = nearest(centres);
  const info = centres.map((root, i) => {
    const long = size(root) * (1 + ragged * 0.55 * (rand() * 2 - 1));
    const lock = {
      root,
      long,
      veer: 0.3 * split * (rand() * 2 - 1) + 0.35 * split * noise(root[0] * 5 + 7, root[1] * 5, root[2] * 5),
      // Sens propre à la mèche là où la coupe est ébouriffée.
      spin: tousle(root) * (rand() * 2 - 1),
      bend: rand() * 2 - 1,
      phase: rand() * 6.283,
      turns: 70 + 60 * rand(),
      lift: 1 + 0.34 * split * (rand() * 2 - 1),
      flick: rand() ** 1.3 * (0.6 + 0.8 * rand()),
      trim: ragged * 0.12 * (rand() * 2 - 1),
      hold: group * (0.72 + 0.4 * rand()),
      // Trois ou quatre brins dans la mèche : elle se fend vers la pointe.
      parts: Array.from({ length: 4 }, () => [rand() * 6.283, rand()]),
      id: i,
    };
    lock.guide = walk(root, long * 1.12, lock, { veer: 0, grain: 1, fly: 0 });
    return lock;
  });
  for (const [n, root] of pick(roots, count, rand).entries()) {
    const at = owner(root);
    if (at < 0) continue;
    const lock = info[at],
      stray = rand() < loose,
      own = {
        veer: (rand() - 0.5) * (stray ? 1.1 : 0.16),
        grain: 0.35 + 0.75 * rand(),
        fly: stray ? 0.002 + 0.006 * rand() : 0,
      },
      // La longueur suit la mèche ; quelques cheveux restent courts, l'effilé.
      long = mix(size(root), lock.long, 0.7) * (1 - 0.3 * rand() ** 2.2) * (stray ? 0.75 + 0.35 * rand() : 1),
      self = walk(root, long, lock, own),
      part = lock.parts[Math.floor(rand() * 4)],
      a = rand() * 6.283,
      spread = 0.0011 * Math.sqrt(rand()),
      hold = stray || apart?.(root, lock.root) ? 0.1 : clamp(lock.hold),
      path = [self[0]];
    const jitter = lock.trim + ragged * 0.05 * (rand() - 0.5);
    let last = STEPS;
    for (let k = 1; k <= STEPS; k++) {
      const t = k / STEPS,
        // Même distance à la racine sur le guide.
        g = Math.min(STEPS - 1e-6, (t * long * STEPS) / (lock.long * 1.12)),
        j = Math.floor(g),
        centre = lerp(lock.guide[j], lock.guide[j + 1], g - j),
        along = unit(add(lock.guide[j + 1], lock.guide[j], -1)),
        n = unit(add(centre, CENTRE, -1)),
        across = unit(cross(n, along)),
        body = 0.0026 * (0.5 + part[1]) * smooth(0.1, 0.6, t) * (1 - 0.55 * smooth(0.7, 1, t));
      let goal = add(centre, across, body * Math.cos(part[0]) + spread * Math.cos(a));
      goal = add(goal, n, 0.5 * body * Math.sin(part[0]) + spread * Math.sin(a));
      let q = lerp(self[k], goal, hold * smooth(0.12, 0.85, t) * (0.78 + 0.22 * t));
      const v = add(q, CENTRE, -1),
        m = unit(v),
        [azimuth, polar] = angles(m);
      const skin = scalp(m) + 0.0007;
      if (polar > cut(azimuth) + jitter || !Number.isFinite(skin)) {
        last = k;
        break;
      }
      if (length(v) < skin) q = add(CENTRE, m, skin);
      path.push(q);
    }
    // Trop court pour se coucher : un cheveu de deux points se verrait comme un bâton.
    if (path.length < 5) continue;
    strands.push({ path, card: n % 6 === 0 && last > 9, fine: true, tolerance: 0.00025, width: stray ? 0.55 : 0.9 });
  }
  return strands;
}

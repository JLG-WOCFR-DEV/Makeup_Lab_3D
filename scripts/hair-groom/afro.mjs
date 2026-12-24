// Afro ronde, dessinée ici : aucune donnée de coiffure Epic. Une boule régulière autour du crâne, faite de petites
// boucles en ressort serré ; chaque touffe sort droit de la peau, atteint la boule et s'y couche. Le visage et les
// lobes restent dégagés. Zones : touffes de surface ; touffes plus courtes dessous ; bouclettes de lisière.
import {
  CENTRE,
  above,
  add,
  angles,
  cross,
  direction,
  dot,
  hairline,
  length,
  mix,
  noise,
  random,
  scale,
  scalp,
  smooth,
  unit,
} from './kit.mjs';

export const AFRO = {
  model: 'atelier-afro-v1',
  seed: 20261241,
  /** Lisière : azimut en degrés, angle polaire en radians. */
  line: [
    [0, 1.0],
    [14, 0.975],
    [28, 0.95],
    [40, 1.0],
    [50, 1.14],
    [59, 1.27],
    [66, 1.38],
    [73, 1.6],
    [80, 1.72],
    [88, 1.62],
    [96, 1.58],
    [103, 1.7],
    [110, 1.9],
    [118, 2.08],
    [130, 2.22],
    [155, 2.32],
    [180, 2.32],
  ],
  /** Bord de la boule : là où finissent les touffes de la lisière. */
  edge: [
    [0, 0.96],
    [28, 0.95],
    [42, 1.08],
    [55, 1.32],
    [68, 1.56],
    [80, 1.72],
    [92, 1.73],
    [103, 1.88],
    [115, 2.1],
    [135, 2.24],
    [180, 2.28],
  ],
  /** Boule : centre et rayon, en mètres. */
  ball: { centre: [0, 1.656, -0.012], radius: 0.148 },
  /** Part de l'épaisseur gardée à la lisière : le bord est arrondi. */
  rim: 0.42,
  tufts: { count: 1_750, strands: 9, radius: 0.003, turns: 3.6, lie: 0.02 },
  under: { count: 380, strands: 6, depth: 0.62 },
  baby: 900,
};

export function build(P = AFRO) {
  const rand = random(P.seed),
    line = hairline(P.line),
    edge = hairline(P.edge),
    strands = [];
  /** Distance du centre du crâne à la boule, dans une direction. */
  const ball = d => {
    const o = add(CENTRE, P.ball.centre, -1),
      b = dot(o, d);
    return -b + Math.sqrt(b * b - dot(o, o) + P.ball.radius ** 2);
  };
  /** Direction d'arrivée sur la boule → racine : même azimut, angle polaire ramené à la lisière. */
  const rootOf = way => {
    const [azimuth, polar] = angles(way);
    return direction(azimuth, (polar * line(azimuth)) / edge(azimuth));
  };
  const lowness = way => {
    const [azimuth, polar] = angles(way);
    return polar / edge(azimuth);
  };
  const tangent = (d, towards) => unit(add(towards, d, -dot(towards, d)));
  const candidates = Array.from({ length: 60_000 }, (_, n) => {
    const y = 1 - (2 * (n + 0.5)) / 60_000,
      a = n * 2.39996323,
      r = Math.sqrt(1 - y * y);
    return [r * Math.sin(a), y, r * Math.cos(a)];
  }).filter(d => lowness(d) < 1);
  /** Centres bien répartis sur la boule : tirage au plus loin parmi quelques candidats. */
  const scatter = count => {
    const out = [];
    for (let i = 0; i < count; i++) {
      let best = null,
        gap = -1;
      for (let k = 0; k < 10; k++) {
        const d = candidates[Math.floor(rand() * candidates.length)];
        let near = 9;
        for (const c of out) near = Math.min(near, 1 - dot(c, d));
        if (near > gap) [best, gap] = [d, near];
      }
      out.push(best);
    }
    return out;
  };

  /** Une touffe : une ligne moyenne qui sort de la peau et se couche sur la boule, des cheveux presque en phase autour. */
  const tuft = (way, { strands: total, depth, radius, turns, lie, card }) => {
    const root = rootOf(way),
      low = lowness(way),
      full = ball(way),
      skin = scalp(way),
      rim = mix(1, P.rim, smooth(0.72, 1, low) ** 1.5),
      reach = skin + (full - skin) * rim * depth * (1 + 0.035 * noise(way[0] * 9, way[1] * 9, way[2] * 9)),
      from = above(root, -0.0004),
      // La pointe se couche dans un sens tiré au hasard ; au bord, vers l'intérieur de la boule, sauf sur la tempe et
      // le haut de l'oreille, qu'elle recouvre.
      beside = Math.abs(angles(way)[0]),
      lean = mix(0.9, -1.1, smooth(0.75, 1.05, beside) * smooth(2.0, 1.75, beside)) * smooth(0.8, 1, low),
      spin = rand() * 6.283,
      side = tangent(way, Math.abs(way[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]),
      other = cross(way, side),
      aside = unit(add(add(scale(side, Math.cos(spin)), other, Math.sin(spin)), side, lean)),
      top = add(CENTRE, way, reach - radius),
      tall = length(add(top, from, -1)),
      bend = Math.min(lie, tall * 0.45),
      start = add(top, aside, -bend * 0.5),
      hand = rand() < 0.5 ? -1 : 1,
      phase = rand() * 6.283,
      steps = 48,
      middle = [];
    for (let k = 0; k <= steps; k++) {
      const t = k / steps,
        u = 1 - t,
        // Trois points de contrôle : droit au-dessus de la racine, sous la surface, puis couché dessus.
        a = add(from, root, tall * 0.4),
        b = add(start, way, bend * 0.25),
        c = add(add(top, aside, bend * 0.6), way, -bend * 0.18);
      middle.push([0, 1, 2].map(i => u ** 3 * from[i] + 3 * u * u * t * a[i] + 3 * u * t * t * b[i] + t ** 3 * c[i]));
    }
    for (let s = 0; s < total; s++) {
      const loose = rand() < 0.16,
        angle = rand() * 6.283,
        off = Math.sqrt(rand()),
        wide = radius * (loose ? 0.7 + 0.8 * rand() : 0.88 + 0.24 * rand()),
        body = loose ? 0.0026 : 0.0009,
        lag = (rand() - 0.5) * (loose ? 2.4 : 0.6),
        end = 0.86 + 0.14 * rand(),
        // Racine à quelques millimètres de celle de la touffe.
        foot = unit(
          add(
            add(root, tangent(root, side), 0.05 * off * Math.cos(angle)),
            cross(root, tangent(root, side)),
            0.05 * off * Math.sin(angle),
          ),
        ),
        [footAzimuth, footPolar] = angles(foot),
        seat = footPolar < line(footAzimuth) ? foot : root,
        shift = add(above(seat, -0.0004), from, -1),
        path = [];
      for (let k = 0; k <= steps; k++) {
        const t = (k / steps) * end,
          at = Math.min(steps - 0.001, t * steps),
          j = Math.floor(at),
          centre = add(middle[j], add(middle[j + 1], middle[j], -1), at - j),
          along = unit(add(middle[Math.min(steps, j + 2)], middle[Math.max(0, j - 1)], -1)),
          across = unit(cross(aside, Math.abs(dot(along, aside)) > 0.97 ? way : along)),
          up = cross(along, across),
          // Peu de tours à l'intérieur, qu'on ne voit pas ; l'essentiel près de la surface.
          turn = phase + hand * 6.283 * turns * t ** 1.7 + lag * (0.3 + t),
          open = smooth(0.08, 0.5, t);
        let q = add(centre, shift, 1 - smooth(0, 0.45, t));
        q = add(q, across, open * (wide * Math.cos(turn) + body * off * Math.cos(angle)));
        q = add(q, up, open * (wide * Math.sin(turn) + body * off * Math.sin(angle)));
        // Jamais sous la peau.
        const r = add(q, CENTRE, -1),
          n = unit(r),
          floor = scalp(n) + 0.0008 * smooth(0, 0.06, t);
        if (k && length(r) < floor) q = add(CENTRE, n, floor);
        path.push(k ? q : above(seat, -0.0004));
      }
      strands.push({ path, card: card && s === 0, fine: true, tolerance: 0.00035, most: 26, width: loose ? 0.7 : 1 });
    }
  };
  const T = P.tufts;
  for (const way of scatter(T.count))
    tuft(way, {
      strands: T.strands,
      depth: 0.93 + 0.08 * rand(),
      radius: T.radius * (0.8 + 0.4 * rand()),
      turns: T.turns * (0.85 + 0.3 * rand()),
      lie: T.lie * (0.8 + 0.4 * rand()),
      card: true,
    });
  for (const way of scatter(P.under.count))
    tuft(way, {
      strands: P.under.strands,
      depth: P.under.depth * (0.7 + 0.5 * rand()),
      radius: T.radius,
      turns: T.turns * 0.6,
      lie: T.lie,
    });
  // Lisière : bouclettes courtes, sinon le bord du crâne se voit entre deux touffes.
  for (let i = 0; i < P.baby; i++) {
    const a = (rand() * 2 - 1) * Math.PI,
      root = direction(a, line(a) + 0.012 * rand() - 0.12 * rand() ** 1.4),
      inward = tangent(root, [0, 1, 0]),
      cant = unit(add(add(root, inward, 0.5 * rand()), cross(root, inward), (rand() - 0.5) * 1.4)),
      size = 0.006 + 0.016 * rand(),
      one = tangent(cant, inward),
      two = cross(cant, one),
      spin = rand() * 6.283,
      path = [above(root, -0.0004)];
    for (let k = 1; k <= 18; k++) {
      const t = k / 18,
        r = 0.0021 * smooth(0, 0.3, t);
      let q = add(above(root, 0), cant, size * t);
      q = add(add(q, one, r * Math.cos(spin + t * 11)), two, r * Math.sin(spin + t * 11));
      const out = add(q, CENTRE, -1),
        n = unit(out);
      path.push(length(out) < scalp(n) + 0.0006 ? above(n, 0.0006) : q);
    }
    strands.push({ path, fine: true, width: 0.6 });
  }
  return strands;
}

// Queue de cheval haute ondulée, dessinée ici : aucune donnée de coiffure Epic. Zones : longueurs tirées vers l'attache,
// queue en grosses mèches ondulées, cheveux courts de lisière, mèches de tempe et de nuque, mèche enroulée sur l'attache.
import { back, outer } from './head.mjs';
import {
  CENTRE,
  above,
  add,
  angles,
  clamp,
  cross,
  direction,
  dot,
  hairline,
  hermite,
  length,
  lerp,
  mix,
  noise,
  random,
  scale,
  scalp,
  slerp,
  smooth,
  unit,
} from './kit.mjs';

export const PONYTAIL = {
  model: 'atelier-ponytail-v1',
  seed: 20261223,
  main: 10_800,
  /** Longueurs moyennes qui garnissent la lisière sous les grandes. */
  fill: 5_200,
  /** Lisière : azimut en degrés depuis le visage, angle polaire en radians depuis le sommet. */
  line: [
    [0, 1.0],
    [14, 0.975],
    [28, 0.94],
    [40, 1.0],
    [50, 1.15],
    [59, 1.27],
    [66, 1.38],
    [73, 1.6],
    [79, 1.83],
    [86, 1.86],
    [91, 1.78],
    [97, 1.76],
    [106, 1.8],
    [114, 1.95],
    [122, 2.16],
    [135, 2.27],
    [155, 2.33],
    [180, 2.3],
  ],
  /** Attache : angle polaire à l'arrière, hauteur au-dessus de la peau, rayon du faisceau serré. */
  tie: { polar: 0.8, height: 0.016, radius: 0.0125 },
  /** Épaisseur des cheveux tirés, en mètres ; elle grandit vers l'attache où tout converge. */
  pile: 0.00125,
  tail: { length: 0.47, locks: 54, wave: 0.0155, wavelength: 0.125 },
  baby: 950,
  /** Mèches de nuque : azimut, longueur, sens de la virgule, nombre de cheveux. */
  nape: [
    [131, 0.03, 0.7, 22],
    [144, 0.046, -0.9, 30],
    [158, 0.034, 0.8, 24],
    [171, 0.05, 1, 30],
    [186, 0.036, -0.7, 24],
    [199, 0.048, 0.9, 30],
    [214, 0.034, -1, 24],
    [228, 0.028, -0.6, 20],
  ],
  /** Mèches devant l'oreille : azimut, longueur, nombre de cheveux, phase de l'ondulation. */
  temple: [
    [78, 0.13, 70, 0.9],
    [70, 0.075, 26, 1.3],
    [-78, 0.115, 64, 1.1],
    [-69, 0.085, 28, 0.8],
  ],
  wrap: 360,
};

export function build(P = PONYTAIL) {
  const rand = random(P.seed),
    line = hairline(P.line),
    tie = direction(Math.PI, P.tie.polar),
    knot = above(tie, P.tie.height),
    strands = [];
  const side = [1, 0, 0],
    // Repère autour de l'attache : cap 0 vers le front, π/2 vers +X.
    down = unit(cross(side, tie)),
    bearing = d => Math.atan2(dot(d, side), dot(d, down)),
    fromTie = (cap, angle) =>
      add(scale(tie, Math.cos(angle)), add(scale(side, Math.sin(cap)), down, Math.cos(cap)), Math.sin(angle));
  /** Marge à l'intérieur de la lisière, en radians. */
  const inside = d => {
    const [azimuth, polar] = angles(d);
    return line(azimuth) - polar;
  };
  // Distance de l'attache à la lisière dans chaque cap : les racines les plus lointaines passent au-dessus.
  const reach = Array.from({ length: 361 }, (_, i) => {
    const cap = (i / 180 - 1) * Math.PI;
    let a = 0.4;
    while (a < 2.6 && inside(fromTie(cap, a)) > 0) a += 0.01;
    return a;
  });
  const reachAt = cap => {
    const u = ((((cap / Math.PI + 1) * 180) % 360) + 360) % 360,
      i = Math.min(359, Math.floor(u));
    return mix(reach[i], reach[i + 1], u - i);
  };

  // --- Queue : axe, puis mèches.
  const T = P.tail,
    SAMPLES = 96,
    axis = [];
  {
    let p = knot;
    const gravity = [0, -1, 0];
    for (let i = 0; i <= SAMPLES; i++) {
      const s = (i / SAMPLES) * 1.15 * T.length,
        // Sort dans l'axe de l'attache, monte un peu puis retombe derrière la tête.
        turn = smooth(-0.02, 0.085, s) * 0.97 + smooth(0.08, 0.3, s) * 0.03,
        dir = unit(
          add(
            slerp(unit(add(tie, [0, 0.3, 0])), gravity, turn),
            side,
            0.1 * smooth(0.12, 0.3, s) - 0.1 * smooth(0.3, 0.5, s),
          ),
        );
      axis.push({ p, dir });
      p = add(p, dir, (1.15 * T.length) / SAMPLES);
    }
  }
  const axisAt = s => {
    const u = clamp(s / (1.15 * T.length)) * SAMPLES,
      i = Math.min(SAMPLES - 1, Math.floor(u));
    return { p: lerp(axis[i].p, axis[i + 1].p, u - i), dir: unit(lerp(axis[i].dir, axis[i + 1].dir, u - i)) };
  };
  const body = s =>
    mix(P.tie.radius, 0.03, smooth(0.0, 0.12, s)) *
    mix(1, 1.12, smooth(0.1, 0.24, s)) *
    mix(1, 0.66, smooth(0.28, 0.47, s));
  // Une mèche par cellule d'un disque de Fibonacci.
  const locks = Array.from({ length: T.locks }, (_, i) => {
    const r = Math.sqrt((i + 0.5) / T.locks),
      a = i * 2.39996;
    return {
      at: [r * Math.cos(a), r * Math.sin(a)],
      // Phases voisines pour des mèches voisines : la queue ondule en nappes, pas en corde.
      phase:
        1.5 * noise(r * Math.cos(a) * 1.3 + 9, r * Math.sin(a) * 1.3) * Math.PI + 0.35 * noise(i * 3.7, 5) * Math.PI,
      wavelength: T.wavelength * (1 + 0.1 * noise(i * 1.9, 9)),
      wave: T.wave * (1 + 0.3 * noise(i * 2.3, 17)),
      // Plan de l'onde, tourné d'une mèche à l'autre.
      plane: a * 0.25 + 1.2 * noise(i * 5.1, 23),
      round: 0.35 + 0.3 * noise(i * 7.3, 29),
      length: T.length * (1 - 0.18 * rand() ** 1.8 - 0.05 * (1 - r)),
      drift: [noise(i * 4.3, 31) * 0.009, noise(i * 4.3, 37) * 0.007],
    };
  });
  /** Écarte de la tête et du cou, puis du dos (vêtement compris). Raccord doux : pas de pli au contact. */
  const free = (p, margin) => {
    const soft = gap => 0.002 * Math.log1p(Math.exp(clamp(gap / 0.002, -30, 30)));
    const d = add(p, CENTRE, -1),
      r = length(d),
      n = scale(d, 1 / r);
    if (n[1] > -0.72) {
      const floor = outer(n) + margin;
      if (r < floor + 0.01) p = add(CENTRE, n, floor + soft(r - floor));
    }
    const wall = back(p[0], p[1]) - margin - 0.007;
    return p[2] > wall - 0.01 ? [p[0], p[1], wall - soft(wall - p[2])] : p;
  };
  function tail(disc, loose, own) {
    let best = 0,
      near = Infinity;
    for (let i = 0; i < locks.length; i++) {
      const d = Math.hypot(locks[i].at[0] - disc[0], locks[i].at[1] - disc[1]);
      if (d < near) [near, best] = [d, i];
    }
    const lock = locks[best],
      out = [],
      total = lock.length * (1 - 0.2 * own() ** 2) * (loose ? 0.6 + 0.35 * own() : 1),
      // Petites mèches dans la grande : elles se séparent un peu vers la pointe.
      sub = Math.floor(own() * 7),
      subPhase = (noise(best * 7 + sub, 41) * 0.3 + (own() - 0.5) * 0.12) * (loose ? 3 : 1),
      swell = 1 + 0.22 * noise(best * 7 + sub, 47) + (own() - 0.5) * 0.1,
      spin = own() * 6.283,
      stray = loose ? 0.004 + 0.007 * own() : 0.0009 * own();
    const steps = 44;
    for (let i = 1; i <= steps; i++) {
      const s = (i / steps) * total,
        { p, dir } = axisAt(s),
        lateral = unit(add(side, dir, -dot(side, dir))),
        depth = cross(dir, lateral),
        gather = 0.46 * smooth(0.05, 0.2, s) + 0.1 * smooth(0.2, 0.42, s),
        width = body(s),
        taper = 1 - 0.42 * smooth(total * 0.72, total, s),
        x = lerp([...disc, 0], [...lock.at, 0], 1 - (1 - gather) * taper);
      const angle = (s / lock.wavelength) * 6.283 + lock.phase + subPhase,
        rise = smooth(0.05, 0.2, s) * (0.7 + 0.75 * smooth(0.2, 0.45, s)),
        amp = lock.wave * swell * rise,
        fly = stray * smooth(0.02, 0.2, s),
        w1 = amp * Math.cos(angle),
        w2 = amp * lock.round * Math.sin(angle);
      const a =
          x[0] * width +
          w1 * Math.cos(lock.plane) -
          w2 * Math.sin(lock.plane) +
          lock.drift[0] * rise +
          fly * Math.cos(spin + s * 21),
        b =
          x[1] * width +
          w1 * Math.sin(lock.plane) +
          w2 * Math.cos(lock.plane) +
          lock.drift[1] * rise +
          fly * Math.sin(spin + s * 17);
      out.push(free(add(add(p, lateral, a), depth, b), 0.0015));
    }
    return out;
  }

  // --- Longueurs tirées : racines réparties en spirale de Fibonacci, tremblées.
  const candidates = [];
  for (let n = 0, total = 90_000; n < total; n++) {
    const y = 1 - (2 * (n + 0.5)) / total,
      a = n * 2.39996323,
      r = Math.sqrt(1 - y * y),
      d = unit([
        r * Math.sin(a) + (rand() - 0.5) * 0.012,
        y + (rand() - 0.5) * 0.012,
        r * Math.cos(a) + (rand() - 0.5) * 0.012,
      ]),
      margin =
        inside(d) + 0.016 * noise(d[0] * 38, d[1] * 38, d[2] * 38) + 0.014 * noise(d[0] * 110, d[1] * 110, d[2] * 110);
    if (margin > 0 && rand() < (0.45 + 0.55 * smooth(0, 0.03, margin)) * (1 - 0.5 * smooth(0.12, 0.4, margin)))
      candidates.push(d);
  }
  const main = [];
  for (let i = 0; i < P.main; i++) main.push(candidates[Math.floor(((i + rand()) / P.main) * candidates.length)]);
  const ringDepth = cross(tie, side),
    edgeRoots = candidates.filter(d => inside(d) < 0.2);
  for (let i = 0; i < P.fill; i++) main.push(edgeRoots[Math.floor(((i + rand()) / P.fill) * edgeRoots.length)]);
  for (const [order, root] of main.entries()) {
    const short = order >= P.main ? 0.35 + 0.75 * rand() : 0;
    const cap = bearing(root) + (short ? 0.05 * (rand() - 0.5) : 0),
      far = Math.acos(clamp(dot(root, tie), -1, 1)),
      edge = Math.max(far + 1e-3, reachAt(cap) + 0.03),
      loose = rand() < 0.035,
      grain = rand(),
      path = [];
    // Hauteur : épaisseur empilée à cette distance de l'attache × rang de la mèche dans la pile, plus un relief peigné.
    const height = angle => {
        const pile = (P.pile * (edge * edge - angle * angle)) / (angle + 0.12),
          rank = clamp((far - angle) / (edge - angle)),
          comb = 1 + 0.22 * noise(cap * 13, angle * 1.6) + 0.14 * noise(cap * 41, angle * 2.4, 7);
        return (
          0.0007 +
          pile * comb * mix(rank, grain, 0.18) * smooth(0, 0.09, far - angle) +
          (loose ? 0.0022 * smooth(0.05, 0.5, far - angle) * grain : 0)
        );
      },
      drift = angle =>
        (0.014 * noise(cap * 7, angle * 2.2, 3) + 0.006 * noise(cap * 60, angle * 5, 11)) *
        smooth(0, 0.3, far - angle) *
        smooth(0.15, 0.6, angle);
    const start = short ? Math.max(0.36, far - short) : Math.min(far * 0.75, 0.33),
      steps = Math.max(3, Math.round((far - start) * 11));
    for (let i = 0; i <= steps; i++) {
      const angle = mix(far, start, i / steps),
        d = fromTie(cap + drift(angle) / Math.max(0.25, Math.sin(angle)), angle);
      path.push(i ? above(d, height(angle)) : above(d, -0.0004));
    }
    if (short) {
      strands.push({ path, width: 0.7 });
      continue;
    }
    // Entrée dans l'attache : le cap donne la place autour du faisceau, le rang son éloignement du centre.
    const rank = clamp(mix((far - start) / (edge - start), grain, 0.25)),
      disc = [Math.sqrt(rank) * Math.sin(cap), Math.sqrt(rank) * -Math.cos(cap)].map(v => v * 0.98),
      ring = add(add(knot, side, disc[0] * P.tie.radius), ringDepth, disc[1] * P.tie.radius),
      p = path.at(-1),
      gap = length(add(ring, p, -1)),
      m = scale(unit(add(p, path.at(-2), -1)), gap * 1.05),
      n = scale(tie, gap * 0.75);
    for (let i = 1; i <= 6; i++) path.push(hermite(p, m, ring, n, i / 6));
    path.push(...tail(disc, loose, rand));
    strands.push({ path, card: true, fine: loose });
  }

  // --- Mèches courtes : partent de la peau, suivent une direction qui tourne, sans jamais y entrer.
  const curve = (root, heading, { size, curl, lift, fall = 0, steps = 9 }) => {
    let p = above(root, -0.0004),
      dir = unit(add(heading, root, 0.12));
    const path = [p],
      step = size / steps;
    for (let i = 1; i <= steps; i++) {
      const d = add(p, CENTRE, -1),
        n = unit(d),
        t = i / steps;
      // Tourne dans le plan de la peau, reste à `lift` d'elle, puis cède à la pesanteur.
      dir = add(add(dir, cross(n, dir), curl(t) * step), [0, -1, 0], fall * t);
      dir = unit(add(dir, n, -dot(dir, n) * 0.6));
      p = add(p, dir, step);
      const q = add(p, CENTRE, -1),
        m = unit(q),
        skin = (outer(m) - scalp(m) < 0.02 && m[1] > -0.75 ? outer(m) : scalp(m)) + 0.0006 + lift * smooth(0, 0.5, t);
      if (Number.isFinite(skin) && length(q) < skin) p = add(CENTRE, m, skin);
      path.push(p);
    }
    return path;
  };
  const wisp = (root, heading, options) =>
    strands.push({ path: curve(root, heading, options), width: options.width, fine: true });
  /** Mèche de plusieurs cheveux autour d'une courbe : racines dispersées, corps groupé, pointe effilée. */
  const tuft = (roots, heading, options, radius, longest = 1) => {
    const guide = curve(roots[0], heading, options),
      last = guide.length - 1;
    for (const root of roots) {
      const start = add(above(root, -0.0004), guide[0], -1),
        a = rand() * 6.283,
        r = radius * Math.sqrt(rand()),
        end = longest * (0.62 + 0.38 * rand() ** 0.6),
        path = [];
      for (let i = 0; i <= last; i++) {
        const t = (i / last) * end,
          at = Math.min(last - 1e-6, t * last),
          k = Math.floor(at),
          p = lerp(guide[k], guide[k + 1], at - k),
          along = unit(add(guide[k + 1], guide[k], -1)),
          n = unit(add(p, CENTRE, -1)),
          across = unit(cross(n, along)),
          body = r * smooth(0, 0.35, t) * (1 - 0.72 * t * t);
        let q = add(p, start, 1 - smooth(0, 0.4, t));
        // Mèche plate : trois fois plus large qu'épaisse, posée au-dessus de la courbe.
        q = add(add(q, across, body * Math.cos(a + 1.5 * t)), n, 0.33 * body * (1 + Math.sin(a + 1.5 * t)));
        path.push(q);
      }
      strands.push({ path, width: options.width, fine: true });
    }
  };
  const tangent = (d, towards) => unit(add(towards, d, -dot(towards, d)));
  const rim = (degrees, margin) => {
    const a = (degrees * Math.PI) / 180;
    return direction(a, line(a) - margin);
  };
  // Lisière du front et des tempes : courts, fins, couchés vers l'arrière ou en virgule.
  for (let i = 0; i < P.baby; i++) {
    const degrees = (rand() * 2 - 1) * 84,
      d = rim(degrees, -0.03 * rand() ** 2 + 0.045 * rand()),
      cluster = noise(degrees * 0.21, 3),
      heading = tangent(d, tie),
      aside = scale(cross(d, heading), 0.3 * cluster + (rand() - 0.5) * 0.7),
      turn = 16 * cluster + (rand() - 0.5) * 50;
    wisp(d, unit(add(heading, aside)), {
      size: 0.007 + 0.021 * rand() ** 1.5,
      curl: () => turn,
      lift: 0.0008 + 0.0016 * rand(),
      steps: 7,
      width: 0.35 + 0.2 * rand(),
    });
  }
  // Nuque : petites mèches échappées, qui retombent en virgule.
  for (let i = 0; i < P.nape.length; i++) {
    const [degrees, size, bend, count] = P.nape[i],
      a = degrees > 180 ? degrees - 360 : degrees,
      roots = Array.from({ length: count }, () => rim(a + (rand() - 0.5) * 9, 0.05 + 0.07 * rand()));
    tuft(
      roots,
      tangent(roots[0], [-bend * 0.5 * Math.cos((a * Math.PI) / 180), -1, 0]),
      { size: size * 1.35, curl: t => bend * (120 * t - 34), lift: 0.0012, steps: 14, width: 0.45 },
      0.006,
    );
  }
  // Mèches libres devant les oreilles, en S.
  for (const [degrees, size, count, phase] of P.temple) {
    const sign = Math.sign(degrees),
      roots = Array.from({ length: count }, () => rim(degrees + (rand() - 0.5) * 6, 0.015 + 0.05 * rand()));
    tuft(
      roots,
      tangent(roots[0], [0, -1, 0.16]),
      { size, curl: t => sign * 24 * Math.cos(phase + 0.25 + t * 6.2), lift: 0.003, fall: 0.14, steps: 26, width: 0.6 },
      0.0055,
    );
  }
  // Mèche enroulée autour de l'attache.
  for (let i = 0; i < P.wrap; i++) {
    const across = rand(),
      start = rand() * 6.283,
      turns = 2.4 + rand(),
      path = [];
    for (let k = 0; k <= 16; k++) {
      const t = k / 16,
        a = start + t * turns,
        r = P.tie.radius + 0.0012 + 0.0022 * Math.sin(Math.PI * across) + 0.0006 * noise(i, k * 0.4),
        w = (across - 0.5) * 0.011 + 0.0035 * (t - 0.5);
      path.push(add(add(add(knot, tie, w - 0.001), side, r * Math.cos(a)), ringDepth, r * Math.sin(a)));
    }
    strands.push({ path, card: true });
  }
  return strands;
}

// Queue de cheval haute ondulée, dessinée ici : aucune donnée de coiffure Epic. Zones : longueurs tirées vers l'attache,
// queue en grosses mèches ondulées, cheveux courts de lisière, mèches de tempe et de nuque, mèche enroulée sur l'attache.
import { back, outer } from './head.mjs';
import { pull, pulledRoots, shortHairs, tieFrame } from './tied.mjs';
import {
  CENTRE,
  add,
  clamp,
  cross,
  dot,
  length,
  lerp,
  mix,
  noise,
  random,
  scale,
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
    frame = tieFrame(P),
    { tie, knot, side, ringDepth } = frame,
    strands = [];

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

  // --- Longueurs tirées, puis queue.
  for (const [order, root] of pulledRoots(P, frame, rand).entries()) {
    const { path, short, loose, enter } = pull(P, frame, rand, order, root);
    if (short) strands.push({ path, width: 0.7 });
    else {
      path.push(...tail(enter(), loose, rand));
      strands.push({ path, card: true, fine: loose });
    }
  }

  const { tuft, tangent, rim, baby } = shortHairs(P, frame, rand, strands);
  baby();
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

// Coupe courte bouclée, nuque et côtés dégradés, dessinée ici : aucune donnée de coiffure Epic. Zones : boucles en
// ressort sur le dessus, qui tombent en frange ; sous-couche courte ; dégradé jusqu'à la lisière ; cheveux de lisière.
import { outer } from './head.mjs';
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
  length,
  mix,
  noise,
  random,
  scale,
  scalp,
  smooth,
  unit,
} from './kit.mjs';

export const CURLY_CROP = {
  model: 'atelier-curly-crop-v1',
  seed: 20261224,
  /** Lisière et bord bas des boucles : azimut en degrés, angle polaire en radians. */
  line: [
    [0, 1.0],
    [14, 0.975],
    [28, 0.95],
    [40, 1.0],
    [50, 1.14],
    [59, 1.27],
    [66, 1.38],
    [73, 1.62],
    [79, 1.86],
    [86, 1.87],
    [91, 1.78],
    [97, 1.76],
    [106, 1.8],
    [114, 1.95],
    [122, 2.16],
    [135, 2.29],
    [155, 2.37],
    [180, 2.35],
  ],
  top: [
    [0, 1.02],
    [40, 1.0],
    [60, 1.06],
    [90, 1.08],
    [130, 1.2],
    [180, 1.3],
  ],
  /** Épi : d'où partent toutes les boucles. */
  whorl: { azimuth: 3.0, polar: 0.5 },
  curls: { count: 400, strands: 24, reach: 0.046, radius: 0.0058, pitch: 0.021, lift: 0.017 },
  under: 2_100,
  fade: { strands: 7_700, long: 0.021, short: 0.003 },
  baby: 480,
};

export function build(P = CURLY_CROP) {
  const rand = random(P.seed),
    line = hairline(P.line),
    top = hairline(P.top),
    whorl = direction(P.whorl.azimuth, P.whorl.polar),
    strands = [];
  /** 0 au bord des boucles, 1 à la lisière ; négatif dans les boucles. */
  const drop = d => {
    const [azimuth, polar] = angles(d),
      from = top(azimuth);
    return (polar - from) / Math.max(0.05, line(azimuth) - from);
  };
  const inside = d => {
    const [azimuth, polar] = angles(d);
    return line(azimuth) - polar;
  };
  const tangent = (d, towards) => unit(add(towards, d, -dot(towards, d)));
  /** Sens de pousse : s'éloigne de l'épi, puis tombe sur les côtés et la nuque. */
  const flow = d => {
    const [, polar] = angles(d),
      away = tangent(d, scale(whorl, -1)),
      fall = tangent(d, [0, -1, 0]);
    return unit(add(scale(away, 1 - smooth(0.7, 1.5, polar)), fall, 0.15 + smooth(0.7, 1.5, polar)));
  };
  const spiral = (total, jitter) =>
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
  const pick = (list, count) =>
    Array.from({ length: count }, (_, i) => list[Math.floor(((i + rand()) / count) * list.length)]);
  const floorOf = d => (d[1] > -0.75 && outer(d) - scalp(d) < 0.03 ? outer(d) : scalp(d));

  // --- Boucles : une ligne moyenne par boucle, un ressort autour, une trentaine de cheveux presque en phase.
  const C = P.curls,
    grid = spiral(60_000, 0.01),
    crown = grid.filter(d => inside(d) > 0.02 && drop(d) < 0.12);
  // Centres bien répartis : tirage au plus loin parmi quelques candidats.
  const centres = [];
  for (let i = 0; i < C.count; i++) {
    let best = null,
      gap = -1;
    for (let k = 0; k < 14; k++) {
      const d = crown[Math.floor(rand() * crown.length)],
        [azimuth, polar] = angles(d),
        // Boucles plus serrées sur la frange, qui n'a rien derrière elle.
        fringe = 1 + 1.2 * smooth(1, 0.4, Math.abs(azimuth)) * smooth(0.6, 0.9, polar),
        near = fringe * centres.reduce((least, c) => Math.min(least, 1 - dot(c.root, d)), 9);
      if (near > gap) [best, gap] = [d, near];
    }
    centres.push({ root: best });
  }
  for (const [i, curl] of centres.entries()) {
    const { root } = curl,
      [azimuth, polar] = angles(root),
      front = smooth(1.1, 0.3, Math.abs(azimuth)) * smooth(0.5, 0.95, polar),
      low = smooth(-0.35, 0.12, drop(root)) * (1 - front),
      size = (0.78 + 0.44 * rand()) * (1 - 0.42 * low),
      reach = C.reach * size * (1 + 0.1 * front),
      lift = C.lift * (0.55 + 0.75 * rand()) * (1 - 0.5 * low),
      heading = flow(root),
      aside = cross(root, heading),
      // Autour de l'épi, les boucles partent dans tous les sens : aucun trou.
      swirl = smooth(0.5, 0.1, Math.acos(clamp(dot(root, whorl), -1, 1))) * (rand() * 6.283 - 3.1416),
      veer = (noise(i * 3.1, 3) * 0.9 + 0.35 * noise(root[0] * 6, root[1] * 6, root[2] * 6)) * (1 - 0.4 * front);
    Object.assign(curl, {
      reach,
      radius: C.radius * (0.75 + 0.5 * rand()) * (1 - 0.3 * low),
      pitch: C.pitch * (0.85 + 0.35 * rand()),
      phase: rand() * 6.283,
      hand: rand() < 0.5 ? -1 : 1,
    });
    const steps = 30,
      out = [];
    let d = root,
      dir = unit(add(scale(heading, Math.cos(swirl)), aside, veer + Math.sin(swirl)));
    for (let k = 0; k <= steps; k++) {
      const t = k / steps,
        // Se lève à la racine, reste au-dessus des voisines, puis retombe vers la pointe.
        height = lift * smooth(0, 0.35, t) * (1 - 0.55 * smooth(0.45, 1, t)) + curl.radius * smooth(0, 0.3, t);
      out.push(add(CENTRE, d, mix(scalp(d), floorOf(d), smooth(0.1, 0.5, t)) + height));
      const pull = tangent(d, [0, -1, 0]);
      dir = unit(add(add(dir, pull, 0.045), d, -dot(dir, d)));
      d = unit(add(d, dir, reach / steps / scalp(d)));
      dir = unit(add(dir, d, -dot(dir, d)));
    }
    curl.path = out;
  }
  const owned = centres.map(() => []);
  for (const d of crown) {
    let best = 0,
      near = -2;
    for (let i = 0; i < centres.length; i++) {
      const c = dot(centres[i].root, d);
      if (c > near) [near, best] = [c, i];
    }
    owned[best].push(d);
  }
  for (const [i, curl] of centres.entries()) {
    const roots = owned[i];
    if (!roots.length) continue;
    for (let s = 0; s < C.strands; s++) {
      const root = roots[Math.floor(rand() * roots.length)],
        start = add(above(root, -0.0004), curl.path[0], -1),
        loose = rand() < 0.07,
        spread = loose ? 0.0028 : 0.0011,
        a = rand() * 6.283,
        own = [Math.cos(a) * Math.sqrt(rand()), Math.sin(a) * Math.sqrt(rand())],
        lag = (rand() - 0.5) * (loose ? 1.6 : 0.55),
        wide = 1 + (rand() - 0.5) * (loose ? 0.5 : 0.18),
        end = 0.8 + 0.2 * rand() ** 0.7,
        steps = 50,
        path = [];
      for (let k = 0; k <= steps; k++) {
        const t = (k / steps) * end,
          at = Math.min(29.999, t * 30),
          j = Math.floor(at),
          centre = add(curl.path[j], add(curl.path[j + 1], curl.path[j], -1), at - j),
          along = unit(add(curl.path[Math.min(30, j + 2)], curl.path[Math.max(0, j - 1)], -1)),
          normal = unit(add(centre, CENTRE, -1)),
          across = unit(cross(normal, along)),
          up = cross(along, across),
          // Le ressort s'ouvre à la racine et se resserre à la pointe.
          turn = curl.phase + curl.hand * ((t * curl.reach * 1.25 * 6.283) / curl.pitch) + lag * (0.4 + t),
          radius = curl.radius * wide * smooth(0, 0.28, t) * (1 - 0.3 * smooth(0.7, 1, t)),
          body = spread * smooth(0, 0.3, t);
        let q = add(centre, start, 1 - smooth(0, 0.3, t));
        q = add(q, across, radius * Math.cos(turn) + body * own[0]);
        q = add(q, up, radius * 0.9 * Math.sin(turn) + body * own[1]);
        // Jamais sous la peau.
        const r = add(q, CENTRE, -1),
          n = unit(r),
          skin = scalp(n) + 0.0008 * smooth(0, 0.1, t);
        if (k && length(r) < skin) q = add(CENTRE, n, skin);
        path.push(k ? q : above(root, -0.0004));
      }
      strands.push({ path, card: s % 5 === 0, fine: true, tolerance: 0.0002, width: loose ? 0.6 : 0.85 });
    }
  }

  // --- Cheveux courts couchés : longueur, relief et frisure selon la zone.
  const lay = (root, size, { rise, kink, veer, width, steps }) => {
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
  for (const root of pick(crown, P.under))
    lay(root, 0.012 + 0.014 * rand(), {
      rise: 0.002 + 0.005 * rand(),
      kink: 1.1,
      veer: (rand() - 0.5) * 1.6,
      width: 0.7,
      steps: 9,
    });
  const sides = grid.filter(d => {
    const margin = inside(d) + 0.018 * noise(d[0] * 40, d[1] * 40, d[2] * 40);
    return margin > 0 && drop(d) > -0.1 && drop(d) < 1.05 && rand() < 0.35 + 0.65 * smooth(0, 0.09, margin);
  });
  for (const root of pick(sides, P.fade.strands)) {
    const u = clamp(drop(root) + 0.05 * noise(root[0] * 9, root[1] * 9, root[2] * 9)),
      size = mix(P.fade.short, P.fade.long, (1 - u) ** 1.7) * (0.75 + 0.5 * rand());
    lay(root, size, {
      rise: 0.0005 + size * 0.16 * (0.6 + 0.8 * rand()),
      kink: 0.75 * smooth(0.004, 0.012, size),
      veer: (rand() - 0.5) * 0.9 + 0.25 * noise(root[0] * 14, root[1] * 14, root[2] * 14),
      width: 0.8 + 0.2 * (1 - u),
      steps: size > 0.008 ? 7 : 4,
    });
  }
  // Lisière du front et des tempes : courts, fins, irréguliers.
  for (let i = 0; i < P.baby; i++) {
    const a = (rand() * 2 - 1) * 1.45,
      root = direction(a, line(a) + 0.03 * rand() ** 2 - 0.045 * rand());
    lay(root, 0.005 + 0.012 * rand() ** 1.6, {
      rise: 0.0008 + 0.0012 * rand(),
      kink: 1.2,
      veer: (rand() - 0.5) * 1.8 + 0.8 * noise(a * 12, 3),
      width: 0.4 + 0.2 * rand(),
      steps: 7,
    });
  }
  return strands;
}

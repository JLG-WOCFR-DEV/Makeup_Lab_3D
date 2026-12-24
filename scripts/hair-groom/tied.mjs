// Cheveux tirés vers une attache : lisière, racines, longueurs couchées sur le crâne et cheveux courts échappés.
// Queue de cheval (ponytail.mjs) et chignon bas (low-bun.mjs) : seule la suite, après l'attache, leur est propre. Le chignon
// banane (french-twist.mjs) partage racines, passage au-dessus de l'oreille et duvet ; ses longueurs vont vers une ligne.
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
  hermite,
  length,
  lerp,
  mix,
  noise,
  scale,
  scalp,
  smooth,
  unit,
} from './kit.mjs';

/** Repère de l'attache et lisière. `P.far` : angle maximal entre l'attache et une racine, pour une attache basse. */
export function tieFrame(P) {
  const line = hairline(P.line),
    tie = direction(Math.PI, P.tie.polar),
    knot = above(tie, P.tie.height);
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
    if (!P.far) {
      while (a < 2.6 && inside(fromTie(cap, a)) > 0) a += 0.01;
      return a;
    }
    // Attache basse : l'oreille coupe le chemin, la lisière la plus lointaine compte.
    for (let b = a; b < P.far; b += 0.01) if (inside(fromTie(cap, b)) > 0) a = b;
    return a;
  });
  const reachAt = cap => {
    const u = ((((cap / Math.PI + 1) * 180) % 360) + 360) % 360,
      i = Math.min(359, Math.floor(u));
    return mix(reach[i], reach[i + 1], u - i);
  };
  return { line, tie, knot, side, ringDepth: cross(tie, side), bearing, fromTie, inside, reachAt };
}

/** Racines des grandes longueurs (`P.main`), puis des moyennes de la lisière (`P.fill`). */
export function pulledRoots(P, { inside }, rand) {
  // Racines réparties en spirale de Fibonacci, tremblées.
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
  const edgeRoots = candidates.filter(d => inside(d) < 0.2);
  for (let i = 0; i < P.fill; i++) main.push(edgeRoots[Math.floor(((i + rand()) / P.fill) * edgeRoots.length)]);
  return main;
}

/** Ce qui croiserait l'oreille passe au-dessus, au plus près de la lisière ; `free` : 0 laisse la direction en place. */
export function overEar(P, line, d, free) {
  if (!free) return d;
  const [azimuth, polar] = angles(d),
    gap = line(azimuth) - P.ear - polar,
    soft = 0.045 * Math.log1p(Math.exp(clamp(gap / 0.045, -30, 90)));
  return direction(azimuth, mix(polar, line(azimuth) - P.ear - soft, free));
}

/** Longueur tirée d'une racine jusqu'au bord de l'attache ; `enter` la fait entrer dans le faisceau, à sa place. */
export function pull(P, frame, rand, order, root) {
  const { line, tie, knot, side, ringDepth, bearing, fromTie, reachAt } = frame,
    // Coiffure lissée : relief du peigne et cheveux libres plus discrets.
    relief = P.relief ?? 1,
    short = order >= P.main ? 0.35 + 0.75 * rand() : 0;
  const cap = bearing(root) + (short ? 0.05 * (rand() - 0.5) : 0),
    far = Math.acos(clamp(dot(root, tie), -1, 1)),
    edge = Math.max(far + 1e-3, reachAt(cap) + 0.03),
    loose = rand() < 0.035,
    grain = rand(),
    path = [];
  // Hauteur : épaisseur empilée à cette distance de l'attache × rang de la mèche dans la pile, plus un relief peigné.
  const height = angle => {
      const pile = P.far
          ? (P.pile * Math.max(0, Math.cos(angle) - Math.cos(edge))) / Math.sin(angle)
          : (P.pile * (edge * edge - angle * angle)) / (angle + 0.12),
        rank = clamp((far - angle) / (edge - angle)),
        comb = 1 + relief * (0.22 * noise(cap * 13, angle * 1.6) + 0.14 * noise(cap * 41, angle * 2.4, 7));
      return (
        0.0007 +
        pile * comb * mix(rank, grain, 0.18) * smooth(0, 0.09, far - angle) +
        (loose ? 0.0022 * relief * smooth(0.05, 0.5, far - angle) * grain : 0)
      );
    },
    drift = angle =>
      (0.014 * noise(cap * 7, angle * 2.2, 3) + 0.006 * noise(cap * 60, angle * 5, 11)) *
      smooth(0, 0.3, far - angle) *
      smooth(0.15, 0.6, angle);
  const clear = (d, angle) => (P.far ? overEar(P, line, d, smooth(0, 0.3, far - angle) * smooth(0.35, 0.8, angle)) : d);
  const start = short ? Math.max(0.36, far - short) : Math.min(far * 0.75, 0.33),
    steps = Math.max(3, Math.round((far - start) * 11));
  for (let i = 0; i <= steps; i++) {
    const angle = mix(far, start, i / steps),
      d = clear(fromTie(cap + drift(angle) / Math.max(0.25, Math.sin(angle)), angle), angle);
    path.push(i ? above(d, height(angle)) : above(d, -0.0004));
  }
  if (short) return { path, short };
  const enter = () => {
    // Entrée dans l'attache : le cap donne la place autour du faisceau, le rang son éloignement du centre.
    const rank = clamp(mix((far - start) / (edge - start), grain, 0.25)),
      disc = [Math.sqrt(rank) * Math.sin(cap), Math.sqrt(rank) * -Math.cos(cap)].map(v => v * 0.98),
      ring = add(add(knot, side, disc[0] * P.tie.radius), ringDepth, disc[1] * P.tie.radius),
      p = path.at(-1),
      gap = length(add(ring, p, -1)),
      m = scale(unit(add(p, path.at(-2), -1)), gap * 1.05),
      n = scale(tie, gap * 0.75);
    for (let i = 1; i <= 6; i++) path.push(hermite(p, m, ring, n, i / 6));
    return disc;
  };
  return { path, loose, enter };
}

/** Cheveux courts échappés : fins isolés (`wisp`), petites mèches (`tuft`) et duvet de lisière (`baby`), ajoutés à `strands`. */
export function shortHairs(P, { line, tie }, rand, strands) {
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
  const baby = () => {
    // Lisière du front et des tempes : courts, fins, couchés vers l'arrière ou en virgule.
    for (let i = 0; i < P.baby; i++) {
      const degrees = (rand() * 2 - 1) * (P.babySpan ?? 84),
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
  };
  return { wisp, tuft, tangent, rim, baby };
}

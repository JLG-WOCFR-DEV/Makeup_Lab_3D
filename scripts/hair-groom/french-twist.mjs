// Chignon banane, dessiné ici : cheveux tirés vers une ligne verticale à l'arrière, puis roulés le long de cette ligne. Un côté
// (+X) monte sur le rouleau, en fait le tour et rentre dans le pli ; l'autre file droit dans le pli, sous le rouleau.
// Zones : longueurs tirées, rouleau, cheveux échappés du rouleau, duvet de lisière et de nuque.
import {
  CENTRE,
  above,
  add,
  clamp,
  cross,
  direction,
  dot,
  hermite,
  length,
  mix,
  noise,
  random,
  scale,
  scalp,
  slerp,
  smooth,
  unit,
} from './kit.mjs';
import { LOW_BUN } from './low-bun.mjs';
import { PONYTAIL } from './ponytail.mjs';
import { overEar, pulledRoots, shortHairs, tieFrame } from './tied.mjs';

export const FRENCH_TWIST = {
  model: 'atelier-french-twist-v1',
  seed: 20261261,
  main: 13_000,
  fill: 4_800,
  line: PONYTAIL.line,
  /** Milieu du rouleau, vu comme une attache : les racines se rangent autour de lui. */
  tie: { polar: 1.36, height: 0.012, radius: 0.0125 },
  far: 3.05,
  /** Marge gardée sous la lisière quand les cheveux passent au-dessus de l'oreille, en radians. */
  ear: 0.03,
  /** Épaisseur des cheveux tirés, puis volume en plus derrière le sommet, en mètres. */
  pile: 0.0021,
  crown: 0.0105,
  relief: 0.6,
  roll: {
    /** Angles polaires du bas (nuque) et du haut (derrière le sommet), et inclinaison de bas en haut, en radians. */
    polar: [2.02, 0.74],
    lean: 0.1,
    /** Demi-largeur et demi-épaisseur au plus gros, et leur part restante aux deux bouts. */
    wide: 0.022,
    deep: 0.0215,
    ends: [0.34, 0.42],
    /** Distance où les cheveux quittent le crâne pour monter sur le rouleau, en demi-largeurs. */
    sweep: 2.05,
    /** Hauteur du plus gros du rouleau, de 0 (nuque) à 1 (sommet). */
    belly: 0.66,
    /** Part de la hauteur gagnée en tournant : les cheveux montent en biais sur le rouleau, sauf à ses deux bouts. */
    climb: 0.32,
    /** Angles où un cheveu se pose sur le rouleau, passe dans le pli et s'arrête dedans, en degrés depuis l'arrière. */
    angles: [-34, 142, 250],
  },
  loose: 0.012,
  baby: 800,
  babySpan: 70,
  nape: LOW_BUN.nape,
};

export function build(P = FRENCH_TWIST) {
  const rand = random(P.seed),
    frame = tieFrame(P),
    { line, tie, bearing, fromTie, inside } = frame,
    R = P.roll,
    strands = [];
  /** Hauteur sur le rouleau, 0 en bas, où arrivent les cheveux d'un cap. */
  const heightOf = cap => (0.5 + 0.5 * Math.cos(cap)) ** 0.85,
    along = v => direction(Math.PI + R.lean * (v - 0.5), mix(R.polar[0], R.polar[1], v)),
    swell = v =>
      v < R.belly
        ? mix(R.ends[0], 1, smooth(0, 1, (v / R.belly) ** 0.85))
        : Math.sqrt(1 - (1 - R.ends[1] ** 2) * Math.min(1.3, (v - R.belly) / (1 - R.belly)) ** 2);
  // Le rouleau suit la courbe du crâne, sans son creux de nuque : parabole posée sur la peau.
  const bed = (() => {
    const at = [0, 0.55, 1].map(v => scalp(along(v)));
    const c = at[0],
      a = (at[2] - c - (at[1] - c) / 0.55) / (1 - 0.55),
      b = at[2] - c - a;
    return v => a * v * v + b * v + c;
  })();
  const axis = v => {
    const n = along(v),
      size = Math.max(0.05, swell(clamp(v, 0, 1.05))),
      up = unit(add(along(v + 0.01), along(v - 0.01), -1)),
      side = unit(cross(n, up));
    return { p: add(CENTRE, n, Math.max(bed(v), scalp(n)) + 0.0025 + 0.78 * R.deep * size), n, side, size };
  };
  /** Point du rouleau : hauteur, angle depuis l'arrière (positif vers le pli) et part du rayon. */
  const onRoll = (v, angle, k) => {
    const { p, n, side, size } = axis(v);
    return add(add(p, n, R.deep * size * k * Math.cos(angle)), side, -R.wide * size * k * Math.sin(angle));
  };
  /** 1 aux deux bouts du rouleau, 0 au milieu : là, les deux côtés vont droit dans le pli, sans encoche entre eux. */
  const end = v => Math.max(smooth(0.74, 1, v), smooth(0.16, 0, v));
  /** Où va un cap sur le crâne : la ligne du rouleau, ou son pli pour l'autre côté. */
  const goal = cap => {
    const v = heightOf(cap),
      { side, size } = axis(v),
      d = along(v);
    return unit(add(d, side, (-0.8 * R.wide * size * (Math.sin(cap) >= 0 ? end(v) : 1)) / scalp(d)));
  };
  // Distance de la ligne à la lisière la plus lointaine, par cap.
  const edges = Array.from({ length: 361 }, (_, i) => {
    const cap = (i / 180 - 1) * Math.PI;
    let last = 0.4;
    for (let b = last; b < P.far; b += 0.01) if (inside(fromTie(cap, b)) > 0) last = b;
    return Math.acos(clamp(dot(fromTie(cap, last), goal(cap)), -1, 1));
  });
  const edgeAt = cap => {
    const u = clamp((cap / Math.PI + 1) * 180, 0, 359.999),
      i = Math.floor(u);
    return mix(edges[i], edges[i + 1], u - i);
  };
  const keepOut = (p, margin) => {
    const d = add(p, CENTRE, -1),
      r = length(d),
      n = scale(d, 1 / r);
    return n[1] > -0.75 && r < scalp(n) + margin ? above(n, margin) : p;
  };
  const [ON, FOLD, END] = R.angles.map(a => (a * Math.PI) / 180);

  for (const [order, root] of pulledRoots(P, frame, rand).entries()) {
    const short = order >= P.main ? 0.35 + 0.75 * rand() : 0,
      cap = clamp(bearing(root) + (short ? 0.05 * (rand() - 0.5) : 0), -Math.PI, Math.PI),
      over = cap >= 0,
      v = heightOf(cap),
      to = goal(cap),
      far = Math.max(1e-3, Math.acos(clamp(dot(root, to), -1, 1))),
      edge = Math.max(far + 1e-3, edgeAt(cap) + 0.03),
      loose = !short && rand() < P.loose,
      grain = rand(),
      layer = angle => mix(clamp((far - angle) / (edge - angle)), grain, 0.18),
      path = [];
    const height = (d, angle) => {
        const pile = (P.pile * (edge * edge - angle * angle)) / (angle + 0.45),
          comb = 1 + P.relief * (0.22 * noise(cap * 13, angle * 1.6) + 0.14 * noise(cap * 41, angle * 2.4, 7)),
          // Volume derrière le sommet : fort en haut, nul sur les côtés.
          puff = P.crown * smooth(0.45, 0.95, d[1]) * smooth(0.55, -0.1, d[2]);
        return (
          0.0007 +
          (pile * comb + puff) * layer(angle) * smooth(0, 0.12, far - angle) +
          (loose ? 0.0014 * smooth(0.05, 0.5, far - angle) * grain : 0)
        );
      },
      drift = angle =>
        (0.012 * noise(cap * 7, angle * 2.2, 3) + 0.005 * noise(cap * 60, angle * 5, 11)) *
        smooth(0, 0.3, far - angle) *
        smooth(0.1, 0.5, angle),
      at = angle => {
        const d = slerp(root, to, 1 - angle / far),
          aside = unit(cross(d, to));
        return overEar(
          P,
          line,
          unit(add(d, aside, drift(angle))),
          smooth(0, 0.3, far - angle) * smooth(0.35, 0.8, angle),
        );
      };
    // Le côté qui passe dessus quitte le crâne avant la ligne, d'autant plus tôt que le rouleau est gros.
    const { size } = axis(v),
      leave = over ? 0.08 + (R.wide * size * R.sweep * (1 - 0.6 * end(v))) / scalp(to) : 0.03,
      stop = short ? Math.max(leave, far - short) : Math.min(far * 0.7, leave),
      steps = Math.max(3, Math.round((far - stop) * 11));
    for (let i = 0; i <= steps; i++) {
      const angle = mix(far, stop, i / steps),
        d = at(angle);
      path.push(i ? above(d, height(d, angle)) : above(root, -0.0004));
    }
    if (short) {
      strands.push({ path, width: 0.7 });
      continue;
    }
    const last = path.at(-1),
      heading = unit(add(last, path.at(-2), -1)),
      rank = layer(stop);
    if (!over) {
      // Dans le pli : sous le bord du rouleau, puis arrêt au chaud.
      const inner = onRoll(v, 2.6, 0.55),
        gap = length(add(inner, last, -1));
      for (let i = 1; i <= 4; i++)
        path.push(keepOut(hermite(last, scale(heading, gap), inner, scale(heading, gap * 0.4), i / 4), 0.0012));
      strands.push({ path, card: true, fine: loose });
      continue;
    }
    const land = mix(ON, 1.75, end(v)),
      lock = noise(cap * 17, 4.2),
      stray = loose ? 0.04 + 0.07 * rand() : 0,
      reach = loose ? mix(0.75, 1, rand()) : 1,
      wrap = t => {
        const angle = mix(land, mix(land, END, reach), t),
          turn = clamp((angle - land) / (FOLD - land)),
          into = smooth(FOLD - 0.35, END, angle),
          vv = v + R.climb * smooth(0, 0.35, v) * (1 - v) * turn ** 1.3,
          k =
            (0.76 + 0.24 * rank + stray * smooth(0, 0.5, t)) *
            (1 + P.relief * (0.05 * lock + 0.035 * noise(cap * 43, angle * 0.8, 9))) *
            (1 - 0.42 * into);
        return onRoll(vv, angle, k);
      };
    const from = wrap(0),
      gap = length(add(from, last, -1)),
      n = unit(add(wrap(0.03), from, -1));
    for (let i = 1; i < 6; i++)
      path.push(keepOut(hermite(last, scale(heading, gap), from, scale(n, gap), i / 6), 0.001));
    for (let i = 0; i <= 26; i++) path.push(keepOut(wrap(i / 26), 0.0015));
    strands.push({ path, card: true, fine: loose, tolerance: 0.00035, most: 40 });
  }

  const { tuft, tangent, rim, baby } = shortHairs(P, { line, tie }, rand, strands);
  baby();
  for (const [degrees, size, bend, count] of P.nape) {
    const a = degrees > 180 ? degrees - 360 : degrees,
      roots = Array.from({ length: count }, () => rim(a + (rand() - 0.5) * 8, 0.03 + 0.05 * rand()));
    tuft(
      roots,
      tangent(roots[0], [-bend * 0.5 * Math.cos((a * Math.PI) / 180), -1, 0]),
      { size: size * 1.35, curl: t => bend * (120 * t - 34), lift: 0.0012, steps: 12, width: 0.4 },
      0.004,
    );
  }
  return strands;
}

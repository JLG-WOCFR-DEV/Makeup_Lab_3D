// Chignon bas serré, dessiné ici : cheveux tirés vers la nuque, puis une torsade enroulée sur elle-même dont le bout est
// rentré dessous. Zones : longueurs tirées (tied.mjs), torsade, cheveux échappés du chignon, duvet de lisière et de nuque.
import { back, outer } from './head.mjs';
import { CENTRE, add, clamp, cross, dot, length, lerp, mix, noise, random, scale, smooth, unit } from './kit.mjs';
import { PONYTAIL } from './ponytail.mjs';
import { pull, pulledRoots, shortHairs, tieFrame } from './tied.mjs';

export const LOW_BUN = {
  model: 'atelier-low-bun-v1',
  seed: 20261224,
  main: 12_000,
  fill: 5_600,
  line: PONYTAIL.line,
  /** Attache : juste au-dessus de la nuque. `far` : une racine du front en est à presque un demi-tour. */
  tie: { polar: 1.93, height: 0.012, radius: 0.0125 },
  far: 3.05,
  /** Marge gardée sous la lisière quand les cheveux passent au-dessus de l'oreille, en radians. */
  ear: 0.03,
  pile: 0.0013,
  relief: 0.5,
  /** Part des longueurs qui font la torsade ; les autres s'arrêtent dans l'attache, sous le chignon. */
  coiled: 0.62,
  bun: {
    /** Tours autour du centre, puis rayon et hauteur de l'axe de la torsade : au centre, au dernier tour. */
    turns: 1.72,
    radius: [0.0125, 0.031],
    height: [0.029, 0.016],
    /** Grosseur de la torsade, au début et au dernier tour. */
    rope: [0.0128, 0.0132],
    /** Milieu du dernier tour : la spirale est ramenée dessus, sinon le chignon penche d'un côté. */
    centre: [0.0028, -0.004],
    /** Longueur d'un tour de torsion, en mètres, et mèches visibles dans la torsade. */
    twist: 0.15,
    locks: 13,
    groove: 0.16,
  },
  baby: 800,
  babySpan: 70,
  /** Mèches de nuque : azimut, longueur, sens de la virgule, nombre de cheveux. */
  nape: [
    [128, 0.022, 0.6, 14],
    [143, 0.03, -0.8, 18],
    [161, 0.022, 0.8, 14],
    [196, 0.024, 0.9, 14],
    [214, 0.03, -0.9, 18],
    [231, 0.02, -0.6, 12],
  ],
};

export function build(P = LOW_BUN) {
  const rand = random(P.seed),
    frame = tieFrame(P),
    { tie, knot, side } = frame,
    B = P.bun,
    strands = [];
  // Plan du chignon : presque celui de la peau, un peu redressé.
  const out = unit(add(tie, [0, 1, 0], 0.16)),
    up = unit(add([0, 1, 0], out, -out[1])),
    base = add(knot, tie, -P.tie.height);

  /** Écarte de la peau du crâne, du cou et du dos (vêtement compris), sans pli au contact. */
  const free = (p, margin) => {
    const soft = gap => 0.002 * Math.log1p(Math.exp(clamp(gap / 0.002, -30, 30))),
      d = add(p, CENTRE, -1),
      r = length(d),
      n = scale(d, 1 / r);
    if (n[1] > -0.72) {
      const floor = outer(n) + margin;
      if (r < floor + 0.01) p = add(CENTRE, n, floor + soft(r - floor));
    }
    const wall = back(p[0], p[1]) - margin - 0.004;
    return p[2] > wall - 0.01 ? [p[0], p[1], wall - soft(wall - p[2])] : p;
  };

  // --- Axe de la torsade : sort de l'attache, s'enroule en descendant vers la peau, puis rentre dessous.
  const SAMPLES = 240,
    END = B.turns * 2 * Math.PI,
    axis = [];
  for (let i = 0; i <= SAMPLES; i++) {
    const t = i / SAMPLES,
      a = t * END,
      lay = smooth(0, 1, clamp(a / END) ** 0.85),
      tuck = smooth(0.86, 1, t),
      rise = smooth(0, 0.9, a),
      settle = smooth(0, 2.2, a),
      radius = mix(B.radius[0], B.radius[1], lay) * smooth(-0.35, 1.5, a) * (1 - 0.3 * tuck),
      height = mix(P.tie.height, mix(B.height[0], B.height[1], lay), rise) - 0.012 * tuck - radius * radius * 4.6,
      phase = 0.5 * Math.PI - a;
    axis.push({
      p: add(
        add(add(base, out, height), side, radius * Math.cos(phase) - settle * B.centre[0]),
        up,
        radius * Math.sin(phase) - settle * B.centre[1],
      ),
      rope: mix(P.tie.radius, mix(B.rope[0], B.rope[1], lay), rise) * mix(1, 0.45, tuck),
      s: 0,
    });
    if (i) axis[i].s = axis[i - 1].s + length(add(axis[i].p, axis[i - 1].p, -1));
  }
  const total = axis[SAMPLES].s;
  let across = side;
  for (let i = 0; i <= SAMPLES; i++) {
    const dir = unit(add(axis[Math.min(SAMPLES, i + 1)].p, axis[Math.max(0, i - 1)].p, -1));
    // Repère transporté le long de l'axe : la torsion ne dépend que de `twist`.
    across = unit(add(across, dir, -dot(across, dir)));
    Object.assign(axis[i], { dir, a: across, b: cross(dir, across) });
  }
  let cursor = 0;
  const axisAt = s => {
    if (axis[cursor].s > s) cursor = 0;
    while (cursor < SAMPLES - 1 && axis[cursor + 1].s < s) cursor++;
    const [i, j] = [axis[cursor], axis[cursor + 1]],
      t = clamp((s - i.s) / (j.s - i.s));
    return { p: lerp(i.p, j.p, t), a: lerp(i.a, j.a, t), b: lerp(i.b, j.b, t), rope: mix(i.rope, j.rope, t) };
  };

  /** Un cheveu dans la torsade : place dans la section, serrée par mèches, qui tourne autour de l'axe. */
  const coil = (disc, loose) => {
    const start = Math.atan2(disc[1], disc[0]),
      r0 = Math.min(1, Math.hypot(...disc)),
      // Presque tout près de la surface : l'intérieur ne se voit pas.
      r1 = Math.sqrt(mix(0.42, 1, r0 * r0)),
      lock = Math.floor(((start / (2 * Math.PI) + 1) % 1) * B.locks),
      inLock = (((start / (2 * Math.PI) + 1) % 1) * B.locks - lock - 0.5) * 2,
      size = 1 + 0.08 * noise(lock * 3.1, 2),
      groove = 1 - B.groove * Math.abs(inLock) ** 3,
      stop = total * (loose ? 0.3 + 0.65 * rand() : 1 - 0.05 * rand()),
      stray = loose ? 0.0008 + 0.0013 * rand() : 0,
      spin = rand() * 6.283,
      steps = loose ? 80 : 52,
      path = [];
    for (let i = 1; i <= steps; i++) {
      const s = (i / steps) * stop,
        { p, a, b, rope } = axisAt(s),
        settled = smooth(0, 0.02, s),
        angle =
          start +
          (6.283 * s) / B.twist +
          settled * (0.09 * noise(lock * 5 + 0.5, s * 28) + 0.05 * noise(start * 9, s * 40, 5)),
        r =
          rope * mix(r0, r1 * groove * size * (1 + 0.03 * noise(start * 14, s * 34, 9)), settled) +
          stray * smooth(0.01, 0.08, s) * (1 + 0.45 * Math.sin(spin + s * 38));
      path.push(free(add(add(p, a, r * Math.cos(angle)), b, r * Math.sin(angle)), 0.002));
    }
    return path;
  };

  for (const [order, root] of pulledRoots(P, frame, rand).entries()) {
    const { path, short, loose, enter } = pull(P, frame, rand, order, root);
    if (short) {
      strands.push({ path, width: 0.7 });
      continue;
    }
    const disc = enter();
    if (rand() < P.coiled) {
      path.push(...coil(disc, loose));
      strands.push({ path, card: true, fine: loose, most: loose ? 56 : 40 });
    } else strands.push({ path });
  }

  const { tuft, tangent, rim, baby } = shortHairs(P, frame, rand, strands);
  baby();
  // Nuque : quelques mèches fines échappées, courtes.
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

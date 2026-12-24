// Crop texturé, mixte : dessus haché ramené vers l'avant, petite frange irrégulière, côtés et nuque en dégradé.
import {
  add,
  angles,
  clamp,
  cross,
  direction,
  dot,
  hairline,
  mix,
  noise,
  random,
  scale,
  smooth,
  unit,
} from './kit.mjs';
import { contour, layer, layered, pick, spiral, tangent } from './layers.mjs';

export const TEXTURED_CROP = {
  model: 'atelier-textured-crop-v1',
  seed: 20261227,
  line: [
    [0, 0.97],
    [14, 0.95],
    [28, 0.965],
    [40, 1.05],
    [50, 1.18],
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
  /** Bas du dessus long : au-delà commence le dégradé. */
  top: [
    [0, 1.02],
    [40, 1.0],
    [60, 1.02],
    [90, 1.04],
    [130, 1.16],
    [180, 1.3],
  ],
  cut: [
    [-180, 1.72],
    [-130, 1.56],
    [-90, 1.42],
    [-60, 1.36],
    [-35, 1.24],
    [0, 1.2],
    [35, 1.24],
    [60, 1.36],
    [90, 1.42],
    [130, 1.56],
  ],
  whorl: { azimuth: 2.95, polar: 0.52 },
  shell: { front: 0.021, back: 0.015, edge: 0.007 },
  size: { front: 0.05, back: 0.034, edge: 0.02 },
  style: { group: 1.05, split: 1.5, ragged: 1.15, wave: 0.4, loose: 0.03, layerAt: 0.014, drop: 1.2 },
  count: 10_600,
  locks: 420,
  under: 1_600,
  fade: { strands: 6_900, long: 0.019, short: 0.003 },
  baby: 380,
};

export function build(P = TEXTURED_CROP) {
  const rand = random(P.seed),
    line = hairline(P.line),
    top = hairline(P.top),
    whorl = direction(P.whorl.azimuth, P.whorl.polar),
    round = d => Math.acos(clamp(dot(d, whorl), -1, 1)),
    inside = d => {
      const [azimuth, polar] = angles(d);
      return line(azimuth) - polar;
    },
    /** 0 au bas du dessus long, 1 à la lisière. */
    drop = d => {
      const [azimuth, polar] = angles(d),
        from = top(azimuth);
      return (polar - from) / Math.max(0.05, line(azimuth) - from);
    };
  const flow = d => {
    const [azimuth, polar] = angles(d),
      away = tangent(d, scale(whorl, -1)),
      forward = tangent(d, [0.12, 0, 1]),
      fall = tangent(d, [0, -1, 0]),
      ahead = smooth(-0.35, 0.25, d[2]) * smooth(0.25, 0.6, d[1]),
      low = smooth(0.95, 1.45, polar) * smooth(0.6, 1.2, Math.abs(azimuth));
    return unit(add(scale(unit(add(away, forward, 1.4 * ahead)), 1 - low), fall, 0.1 + low));
  };
  const ahead = d => smooth(-0.5, 0.6, d[2]),
    above = d => smooth(0.05, -0.55, drop(d));
  const shell = d => {
      const front = smooth(0.9, 0.5, Math.abs(angles(d)[0]));
      return mix(P.shell.edge, mix(P.shell.back, P.shell.front, ahead(d)), Math.max(above(d), front));
    },
    size = d => {
      const front = smooth(0.9, 0.5, Math.abs(angles(d)[0]));
      return mix(P.size.edge, mix(P.size.back, P.size.front, ahead(d)), Math.max(above(d), 0.72 * front));
    };
  const grid = spiral(60_000, 0.012, rand),
    crown = grid.filter(
      d =>
        inside(d) + 0.02 * noise(d[0] * 34, d[1] * 34, d[2] * 34) > 0 &&
        drop(d) < 0.14 + 0.1 * noise(d[0] * 20, d[2] * 20, 5),
    );
  const strands = layered({
    rand,
    roots: crown,
    count: P.count,
    locks: P.locks,
    size,
    flow,
    shell,
    cut: contour(P.cut),
    fall: () => 0.12,
    flick: d => 0.0055 * smooth(1.25, 0.7, angles(d)[1]),
    rooted: d => mix(0.5, 1, smooth(0.1, 0.5, round(d))),
    tousle: d => 0.35 + 1.4 * smooth(0.45, 0.12, round(d)),
    follow: d => 1.1 * smooth(0.12, 0.5, round(d)),
    style: P.style,
  });
  const lay = layer({ rand, flow, strands });
  for (const root of pick(crown, P.under, rand))
    lay(root, 0.01 + 0.012 * rand(), {
      rise: 0.001 + 0.003 * rand(),
      kink: 0.4,
      veer: (rand() - 0.5) * 1.2,
      width: 0.75,
      steps: 7,
    });
  const sides = grid.filter(d => {
    const margin = inside(d) + 0.018 * noise(d[0] * 40, d[1] * 40, d[2] * 40);
    return margin > 0 && drop(d) > -0.12 && drop(d) < 1.05 && rand() < 0.35 + 0.65 * smooth(0, 0.09, margin);
  });
  for (const root of pick(sides, P.fade.strands, rand)) {
    const u = clamp(drop(root) + 0.05 * noise(root[0] * 9, root[1] * 9, root[2] * 9)),
      long = mix(P.fade.short, P.fade.long, (1 - u) ** 1.7) * (0.75 + 0.5 * rand());
    lay(root, long, {
      rise: 0.0005 + long * 0.13 * (0.6 + 0.8 * rand()),
      kink: 0.12,
      veer: (rand() - 0.5) * 0.5 + 0.2 * noise(root[0] * 14, root[1] * 14, root[2] * 14),
      width: 0.8 + 0.2 * (1 - u),
      steps: long > 0.008 ? 6 : 4,
    });
  }
  for (let i = 0; i < P.baby; i++) {
    const a = (rand() * 2 - 1) * 1.45,
      root = direction(a, line(a) + 0.03 * rand() ** 2 - 0.045 * rand());
    lay(root, 0.004 + 0.008 * rand() ** 1.6, {
      rise: 0.0008 + 0.001 * rand(),
      kink: 0.4,
      veer: (rand() - 0.5) * 1.1 + 0.6 * noise(a * 12, 3),
      width: 0.4 + 0.2 * rand(),
      steps: 6,
    });
  }
  return strands;
}

// Coupes courtes balayées depuis une raie de côté (pixie, bixie) : un épi, une raie, un trait de coupe, une épaisseur.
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
import { contour, layer, layered, pick, rad, spiral, tangent } from './layers.mjs';

export function swept(P) {
  const rand = random(P.seed),
    line = hairline(P.line),
    cut = contour(P.cut),
    whorl = direction(P.whorl.azimuth, P.whorl.polar),
    parting = unit(cross(whorl, direction(rad(P.part), 0.95))),
    sign = Math.sign(dot(parting, [-1, 0, 0])),
    /** Positif du côté où la raie envoie le dessus (azimuts négatifs). */
    over = d => sign * dot(parting, d),
    inside = d => {
      const [azimuth, polar] = angles(d);
      return line(azimuth) - polar;
    },
    front = d => smooth(-0.2, 0.4, d[2]) * smooth(0.0, 0.4, d[1]),
    round = d => Math.acos(clamp(dot(d, whorl), -1, 1));
  /** 0 au trait de coupe, 1 bien au-dessus ; la frange, elle, garde son épaisseur jusqu'au bout. */
  const body = d => {
    const [azimuth, polar] = angles(d),
      a = Math.abs(azimuth);
    return Math.max(
      smooth(0, mix(P.taper.side, P.taper.nape, smooth(1.5, 2.2, a)), cut(azimuth) - polar),
      smooth(1.05, 0.75, a),
    );
  };
  const flow = d => {
    const [azimuth, polar] = angles(d),
      a = Math.abs(azimuth),
      away = tangent(d, scale(whorl, -1)),
      o = over(d),
      // La raie ouvre d'un côté et de l'autre ; le balayage reste diagonal sur tout le front.
      lateral = tangent(d, scale(parting, sign * mix(-1, 1, smooth(-0.014, 0.01, o)))),
      combed = unit(add(away, lateral, front(d) * (o > 0 ? P.sweep.over : P.sweep.under))),
      whirl = add(combed, cross(d, away), 0.7 * smooth(0.5, 0.15, round(d))),
      low = smooth(1.0, 1.5, polar) * smooth(0.55, 1.15, a),
      // Tempes vers l'avant, puis tout file vers l'arrière et le bas derrière l'oreille.
      side = tangent(d, [0, -1, a < 1.4 ? P.temple : a < 2.5 ? P.behind : 0]);
    return unit(add(scale(unit(whirl), 1 - 0.9 * low), side, 0.08 + 0.95 * low));
  };
  const shell = d => {
    const [azimuth, polar] = angles(d);
    return (
      mix(P.shell.top, P.shell.side, smooth(0.8, 1.5, polar)) *
      mix(P.shell.edge, 1, body(d)) *
      (1 + 0.2 * smooth(2.0, 3, Math.abs(azimuth)) * smooth(1.6, 0.9, polar)) *
      (over(d) > 0 ? 1.08 : 0.86)
    );
  };
  const size = d =>
    mix(P.size.edge, P.size.top, body(d)) +
    P.size.fringe * front(d) * smooth(-0.04, 0.12, P.curtain ? Math.abs(over(d)) : over(d));
  const roots = spiral(60_000, 0.012, rand).filter(d => {
    const margin = inside(d) + 0.022 * noise(d[0] * 34, d[1] * 34, d[2] * 34);
    return margin > 0 && rand() < 0.4 + 0.6 * smooth(0, 0.07, margin);
  });
  const strands = layered({
    rand,
    roots,
    count: P.count,
    locks: P.locks,
    size,
    flow,
    shell,
    cut,
    fall: d => P.fall[0] + P.fall[1] * smooth(0.9, 1.5, angles(d)[1]),
    flick: d => P.flick * smooth(1.2, 0.6, angles(d)[1]),
    rooted: d => mix(0.6, 1, smooth(0.1, 0.5, round(d))),
    // Autour de l'épi, les mèches se croisent : aucun creux d'où tout partirait.
    tousle: d => 1.5 * smooth(0.42, 0.12, round(d)),
    follow: d => 2.4 * smooth(0.12, 0.5, round(d)),
    apart: (a, b) => front(a) > 0.3 && over(a) * over(b) < 0,
    style: P.style,
  });

  // Sous-couche qui remplit les racines, et cheveux fins de lisière.
  const lay = layer({ rand, flow, strands });
  for (const root of pick(roots, P.under, rand)) {
    const edge = smooth(0, 0.35, inside(root));
    lay(root, Math.min(size(root), mix(0.011, 0.024, edge)) * (0.7 + 0.5 * rand()), {
      rise: 0.0006 + 0.002 * edge * rand(),
      kink: 0.25,
      veer: (rand() - 0.5) * 0.7,
      width: 0.75,
      steps: 7,
    });
  }
  // Épi : des cheveux de toutes directions, au ras, bouchent le creux.
  const eye = roots.filter(d => round(d) < 0.42);
  for (const root of pick(eye, P.crown, rand))
    lay(root, P.size.top * (0.45 + 0.35 * rand()), {
      rise: P.shell.top * (0.12 + 0.28 * rand()),
      kink: 0.18,
      veer: (rand() - 0.5) * 5,
      width: 0.8,
      steps: 10,
    });
  for (let i = 0; i < P.baby; i++) {
    const a = (rand() * 2 - 1) * 1.45,
      root = direction(a, line(a) + 0.03 * rand() ** 2 - 0.045 * rand());
    lay(root, 0.005 + 0.012 * rand() ** 1.6, {
      rise: 0.0008 + 0.001 * rand(),
      kink: 0.6,
      veer: (rand() - 0.5) * 1.1 + 0.6 * noise(a * 12, 3),
      width: 0.4 + 0.2 * rand(),
      steps: 7,
    });
  }
  return strands;
}
/** Lisière commune : azimut absolu en degrés, angle polaire en radians. */
export const HAIRLINE = [
  [0, 0.98],
  [14, 0.955],
  [28, 0.94],
  [40, 1.0],
  [50, 1.13],
  [59, 1.26],
  [66, 1.38],
  [73, 1.6],
  [79, 1.8],
  [86, 1.8],
  [91, 1.74],
  [97, 1.74],
  [106, 1.79],
  [114, 1.94],
  [122, 2.14],
  [135, 2.27],
  [155, 2.35],
  [180, 2.33],
];

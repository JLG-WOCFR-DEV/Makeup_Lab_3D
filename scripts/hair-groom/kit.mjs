// Outils communs aux coiffures dessinées dans le dépôt : hasard reproductible, bruit lisse, courbes, champ du crâne.
import { cross, direction, dot, scalp, CENTRE } from './head.mjs';

export function random(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
export const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const mix = (a, b, t) => a + (b - a) * t;
export const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const scale = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
export const lerp = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
export const length = a => Math.hypot(a[0], a[1], a[2]);
export const unit = a => scale(a, 1 / (length(a) || 1e-12));
const hash = (x, y, z) => {
  let h = Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791);
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b);
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b);
  return (((h ^ (h >>> 16)) >>> 0) / 4294967296) * 2 - 1;
};
/** Bruit de valeur lisse, −1 à 1. */
export function noise(x, y = 0, z = 0) {
  const i = Math.floor(x),
    j = Math.floor(y),
    k = Math.floor(z),
    s = t => t * t * (3 - 2 * t),
    u = s(x - i),
    v = s(y - j),
    w = s(z - k),
    edge = (b, c) => mix(hash(i, j + b, k + c), hash(i + 1, j + b, k + c), u);
  return mix(mix(edge(0, 0), edge(1, 0), v), mix(edge(0, 1), edge(1, 1), v), w);
}
/** Point du grand cercle de `a` à `b` (directions unitaires), t = 0 en a. */
export function slerp(a, b, t) {
  const angle = Math.acos(clamp(dot(a, b), -1, 1));
  if (angle < 1e-6) return a;
  return add(scale(a, Math.sin((1 - t) * angle) / Math.sin(angle)), b, Math.sin(t * angle) / Math.sin(angle));
}
export const hermite = (p, m, q, n, t) => {
  const a = t * t,
    b = a * t;
  return [0, 1, 2].map(
    c => (2 * b - 3 * a + 1) * p[c] + (b - 2 * a + t) * m[c] + (3 * a - 2 * b) * q[c] + (b - a) * n[c],
  );
};
/** Point à `height` mètres au-dessus de la peau du crâne. */
export const above = (d, height) => add(CENTRE, d, scalp(d) + height);
/** Direction → azimut et angle polaire. */
export const angles = d => [Math.atan2(d[0], d[2]), Math.acos(clamp(d[1], -1, 1))];
export { cross, direction, dot, scalp, CENTRE };

/** Lisière : angle polaire en fonction de l'azimut absolu, interpolé sans dépassement entre les repères. */
export function hairline(points) {
  const slopes = points.map(([x, y], i) => {
    const before = i ? (y - points[i - 1][1]) / (x - points[i - 1][0]) : 0,
      after = i < points.length - 1 ? (points[i + 1][1] - y) / (points[i + 1][0] - x) : 0;
    return before * after <= 0 ? 0 : (2 * before * after) / (before + after);
  });
  return azimuth => {
    const a = (Math.abs(azimuth) * 180) / Math.PI;
    let i = 0;
    while (i < points.length - 2 && a > points[i + 1][0]) i++;
    const [x0, y0] = points[i],
      [x1, y1] = points[i + 1],
      h = x1 - x0,
      t = clamp((a - x0) / h),
      u = t * t,
      v = u * t;
    return (
      (2 * v - 3 * u + 1) * y0 + (v - 2 * u + t) * h * slopes[i] + (3 * u - 2 * v) * y1 + (v - u) * h * slopes[i + 1]
    );
  };
}

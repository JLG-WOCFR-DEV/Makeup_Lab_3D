/**
 * brush-stencil-v1 (lot 30, MakeupLook v0.25 avec brush-contact-v3) : six pochoirs graphiques posés sur l'empreinte
 * du pinceau. Les coordonnées sont celles de `profileWeight` : disque unité de rayon `radiusUV`, x vers la droite du
 * plan UV, y vers le haut (v croissant), sans rotation : un pochoir reste droit sur le visage quel que soit le sens du
 * tracé. `flip` retourne la forme gauche ↔ droite (geste miroir). Chaque forme tient dans le disque de rayon 0,95 : son
 * bord doux (`soft`) reste à l'intérieur de l'empreinte historique.
 *
 * Le poids d'une cellule devient `masque × (base + (1 − base) × profil)` : un pochoir remplit sa forme presque
 * uniformément, le profil du pinceau ne garde qu'un léger renfort au centre. Les distances signées sont exactes
 * (formes d'Inigo Quilez) et calculées identiquement par le CPU (`stencilMask`) et le GPU (`gpu-contact.ts`).
 * Sans pochoir, aucun calcul ne change : les gestes v1/v2 gardent leurs bits. Modifier une valeur exige un nouveau
 * modèle versionné.
 */
export const BRUSH_STENCIL = {
  model: 'brush-stencil-v1',
  /** Largeur du bord adouci, en rayons d'empreinte. */
  soft: 0.06,
  /** Part du remplissage indépendante du profil du pinceau. */
  base: 0.55,
  shapes: ['star', 'heart', 'crescent', 'constellation', 'wing', 'drop'],
} as const;
export type StencilShape = (typeof BRUSH_STENCIL.shapes)[number];
export interface BrushStencil {
  model: 'brush-stencil-v1';
  shape: StencilShape;
  flip: boolean;
}
export const isStencilShape = (value: unknown): value is StencilShape =>
  typeof value === 'string' && (BRUSH_STENCIL.shapes as readonly string[]).includes(value);
/** Code partagé avec le noyau GPU (0 = aucun pochoir). */
export const stencilCode = (stencil?: BrushStencil | null) =>
  stencil ? BRUSH_STENCIL.shapes.indexOf(stencil.shape) + 1 : 0;

/** Points des taches de la constellation : centre (x, y) et rayon. */
export const CONSTELLATION_DOTS: readonly (readonly [number, number, number])[] = [
  [-0.55, 0.35, 0.13],
  [-0.12, 0.62, 0.09],
  [0.3, 0.42, 0.12],
  [0.62, 0.05, 0.1],
  [0.18, -0.12, 0.08],
  [-0.32, -0.3, 0.11],
  [0.32, -0.58, 0.09],
  [-0.7, -0.18, 0.07],
];
/** Triangle de l'aile d'eyeliner : base sur le ras de cils, pointe relevée vers l'extérieur (droite). */
export const WING_TRIANGLE = [
  [-0.9, -0.25],
  [0.05, -0.4],
  [0.84, 0.42],
] as const;
export const HEART_SCALE = 1.38;
export const STAR = { radius: 0.92, inner: 0.42 } as const;
export const CRESCENT = { outer: 0.85, cut: 0.72, offset: [0.38, 0.22] } as const;
export const DROP = { r1: 0.5, r2: 0.05, h: 1.3, y: 0.42 } as const;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const sign = (value: number) => (value > 0 ? 1 : value < 0 ? -1 : 0);

export function starDistance(x: number, y: number) {
  const k1x = 0.809016994375,
    k1y = -0.587785252292,
    k2x = -k1x,
    k2y = k1y;
  let px = Math.abs(x),
    py = y;
  let d = 2 * Math.max(k1x * px + k1y * py, 0);
  px -= d * k1x;
  py -= d * k1y;
  d = 2 * Math.max(k2x * px + k2y * py, 0);
  px -= d * k2x;
  py -= d * k2y;
  px = Math.abs(px);
  py -= STAR.radius;
  const bax = STAR.inner * -k1y,
    bay = STAR.inner * k1x - 1;
  const h = clamp((px * bax + py * bay) / (bax * bax + bay * bay), 0, STAR.radius);
  return Math.hypot(px - bax * h, py - bay * h) * sign(py * bax - px * bay);
}
export function heartDistance(x: number, y: number) {
  const px = Math.abs(x) / HEART_SCALE,
    py = y / HEART_SCALE + 0.552;
  if (py + px > 1) return (Math.hypot(px - 0.25, py - 0.75) - Math.SQRT2 / 4) * HEART_SCALE;
  const m = 0.5 * Math.max(px + py, 0);
  return (
    Math.sqrt(Math.min(px * px + (py - 1) * (py - 1), (px - m) * (px - m) + (py - m) * (py - m))) *
    sign(px - py) *
    HEART_SCALE
  );
}
export function crescentDistance(x: number, y: number) {
  return Math.max(
    Math.hypot(x, y) - CRESCENT.outer,
    CRESCENT.cut - Math.hypot(x - CRESCENT.offset[0], y - CRESCENT.offset[1]),
  );
}
export function constellationDistance(x: number, y: number) {
  let d = Infinity;
  for (const [cx, cy, r] of CONSTELLATION_DOTS) d = Math.min(d, Math.hypot(x - cx, y - cy) - r);
  return d;
}
export function wingDistance(x: number, y: number) {
  const [[ax, ay], [bx, by], [cx, cy]] = WING_TRIANGLE;
  const edges = [
    [ax, ay, bx - ax, by - ay],
    [bx, by, cx - bx, cy - by],
    [cx, cy, ax - cx, ay - cy],
  ] as const;
  const s = sign((bx - ax) * (ay - cy) - (by - ay) * (ax - cx));
  let distance = Infinity,
    side = Infinity;
  for (const [ox, oy, ex, ey] of edges) {
    const vx = x - ox,
      vy = y - oy;
    const t = clamp((vx * ex + vy * ey) / (ex * ex + ey * ey), 0, 1);
    const qx = vx - ex * t,
      qy = vy - ey * t;
    distance = Math.min(distance, qx * qx + qy * qy);
    side = Math.min(side, s * (vx * ey - vy * ex));
  }
  return -Math.sqrt(distance) * sign(side);
}
export function dropDistance(x: number, y: number) {
  const px = Math.abs(x),
    py = y + DROP.y;
  const b = (DROP.r1 - DROP.r2) / DROP.h,
    a = Math.sqrt(1 - b * b);
  const k = -b * px + a * py;
  if (k < 0) return Math.hypot(px, py) - DROP.r1;
  if (k > a * DROP.h) return Math.hypot(px, py - DROP.h) - DROP.r2;
  return a * px + b * py - DROP.r1;
}

export function stencilDistance(shape: StencilShape, x: number, y: number) {
  switch (shape) {
    case 'star':
      return starDistance(x, y);
    case 'heart':
      return heartDistance(x, y);
    case 'crescent':
      return crescentDistance(x, y);
    case 'constellation':
      return constellationDistance(x, y);
    case 'wing':
      return wingDistance(x, y);
    case 'drop':
      return dropDistance(x, y);
  }
}
/** Couverture du pochoir en (dx, dy) d'empreinte : 1 dedans, 0 dehors, rampe linéaire de largeur `soft`. */
export function stencilMask(stencil: BrushStencil, dx: number, dy: number) {
  const d = stencilDistance(stencil.shape, stencil.flip ? -dx : dx, dy);
  return clamp(0.5 - d / BRUSH_STENCIL.soft, 0, 1);
}
/** Poids d'une cellule sous pochoir, à partir du poids `profile` du contact v2. */
export function stencilWeight(stencil: BrushStencil, dx: number, dy: number, profile: number) {
  const mask = stencilMask(stencil, dx, dy);
  return mask ? mask * (BRUSH_STENCIL.base + (1 - BRUSH_STENCIL.base) * profile) : 0;
}

import type { BrushStencil } from './brush-stencil';
/** brush-contact-v1 : empreintes normalisées, indépendantes du produit et de l’avatar. */
export const BRUSH_CONTACTS = {
  powder: { shape: 0, aspect: 0.29 / 0.32, hardness: 2.8, spacing: 0.16 },
  kabuki: { shape: 0, aspect: 0.29 / 0.3, hardness: 0.6, spacing: 0.16 },
  angled: { shape: 1, aspect: 0.17 / 0.28, hardness: 1, spacing: 0.12 },
  fan: { shape: 2, aspect: 0.045 / (0.18 * 3.25), hardness: 1.5, spacing: 0.035 },
  concealer: { shape: 0, aspect: 0.055 / 0.14, hardness: 0.9, spacing: 0.08 },
  shader: { shape: 0, aspect: 0.055 / 0.15, hardness: 0.6, spacing: 0.07 },
  blending: { shape: 0, aspect: 0.12 / 0.125, hardness: 3.6, spacing: 0.12 },
  liner: { shape: 3, aspect: 0.26, hardness: 0.5, spacing: 0.045 },
  lip: { shape: 3, aspect: 0.5, hardness: 0.65, spacing: 0.07 },
  sponge: { shape: 4, aspect: 0.64, hardness: 0.7, spacing: 1.2 },
  // Extensions v0.9 ; les dix contacts historiques gardent leurs coefficients.
  'brow-pencil': { shape: 3, aspect: 0.4, hardness: 0.65, spacing: 0.04 },
  spoolie: { shape: 0, aspect: 0.35, hardness: 1.4, spacing: 0.08 },
} as const;
export type ContactBrush = keyof typeof BRUSH_CONTACTS;
export interface BrushContact {
  model: 'brush-contact-v1' | 'brush-contact-v2' | 'brush-contact-v3' | 'brush-contact-v4';
  brush: ContactBrush;
  target: string;
  /** brush-contact-v3 (MakeupLook v0.25) et v4 (v0.26, skin-width.ts) : profil v2 multiplié par un pochoir graphique (brush-stencil-v1). */
  stencil?: BrushStencil;
}
export const isContactBrush = (id: string): id is ContactBrush => Object.hasOwn(BRUSH_CONTACTS, id);

/** x/y in the canonical UV plane, radius = 1. All contacts fit inside that disk. */
export function contactWeight(
  brush: ContactBrush,
  dx: number,
  dy: number,
  angle = 0,
  model: BrushContact['model'] = 'brush-contact-v1',
): number {
  if (dx * dx + dy * dy >= 1) return 0;
  return profileWeight(contactProfile({ brush, model }), dx, dy, Math.cos(angle), Math.sin(angle));
}
/** Même poids, profil et angle résolus une fois par empreinte. */
export function profileWeight(
  p: ReturnType<typeof contactProfile>,
  dx: number,
  dy: number,
  c: number,
  s: number,
): number {
  if (dx * dx + dy * dy >= 1) return 0;
  const x = c * dx + s * dy,
    y = -s * dx + c * dy;
  let q: number;
  if (p.shape === 1) q = (x / 0.9) ** 2 + (y / p.aspect - 0.35 * x) ** 2;
  else if (p.shape === 2) q = (x / 0.95) ** 2 + ((y - 0.18 * (1 - x * x)) / p.aspect) ** 2;
  else if (p.shape === 3) q = (Math.abs(x) + Math.abs(y / p.aspect)) ** 2;
  else if (p.shape === 4) q = (y / 0.95) ** 2 + (x / (p.aspect * (1 - 0.42 * y))) ** 2;
  else q = x * x + (y / p.aspect) ** 2;
  return Math.pow(Math.max(0, 1 - q), p.hardness);
}

/** v2 softens only broad cosmetic tools; precision contours retain their v1 shape. */
export function contactProfile(contact: Pick<BrushContact, 'model' | 'brush'>) {
  const p = BRUSH_CONTACTS[contact.brush];
  return contact.model !== 'brush-contact-v1' && !['liner', 'lip', 'brow-pencil', 'spoolie'].includes(contact.brush)
    ? { ...p, hardness: Math.max(2.2, p.hardness) }
    : p;
}

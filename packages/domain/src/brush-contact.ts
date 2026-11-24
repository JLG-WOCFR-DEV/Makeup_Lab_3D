/** brush-contact-v1 : empreintes normalisées, indépendantes du produit et de l’avatar. */
export const BRUSH_CONTACTS = {
  powder: { shape: 0, aspect: .29 / .32, hardness: 2.8, spacing: .16 },
  kabuki: { shape: 0, aspect: .29 / .3, hardness: .6, spacing: .16 },
  angled: { shape: 1, aspect: .17 / .28, hardness: 1, spacing: .12 },
  fan: { shape: 2, aspect: .045 / (.18 * 3.25), hardness: 1.5, spacing: .035 },
  concealer: { shape: 0, aspect: .055 / .14, hardness: .9, spacing: .08 },
  shader: { shape: 0, aspect: .055 / .15, hardness: .6, spacing: .07 },
  blending: { shape: 0, aspect: .12 / .125, hardness: 3.6, spacing: .12 },
  liner: { shape: 3, aspect: .26, hardness: .5, spacing: .045 },
  lip: { shape: 3, aspect: .5, hardness: .65, spacing: .07 },
  sponge: { shape: 4, aspect: .64, hardness: .7, spacing: 1.2 },
  // Extensions v0.9 ; les dix contacts historiques gardent leurs coefficients.
  'brow-pencil': { shape: 3, aspect: .4, hardness: .65, spacing: .04 },
  spoolie: { shape: 0, aspect: .35, hardness: 1.4, spacing: .08 },
} as const;
export type ContactBrush = keyof typeof BRUSH_CONTACTS;
export interface BrushContact { model: 'brush-contact-v1' | 'brush-contact-v2'; brush: ContactBrush; target: string }
export const isContactBrush = (id: string): id is ContactBrush => Object.hasOwn(BRUSH_CONTACTS, id);

/** x/y in the canonical UV plane, radius = 1. All contacts fit inside that disk. */
export function contactWeight(brush: ContactBrush, dx: number, dy: number, angle = 0, model: BrushContact['model'] = 'brush-contact-v1'): number {
  if (dx * dx + dy * dy >= 1) return 0;
  return profileWeight(contactProfile({ brush, model }), dx, dy, Math.cos(angle), Math.sin(angle));
}
/** Même poids, profil et angle résolus une fois par empreinte. */
export function profileWeight(p: ReturnType<typeof contactProfile>, dx: number, dy: number, c: number, s: number): number {
  if (dx * dx + dy * dy >= 1) return 0;
  const x = c * dx + s * dy, y = -s * dx + c * dy;
  let q: number;
  if (p.shape === 1) q = (x / .9) ** 2 + (y / p.aspect - .35 * x) ** 2;
  else if (p.shape === 2) q = (x / .95) ** 2 + ((y - .18 * (1 - x * x)) / p.aspect) ** 2;
  else if (p.shape === 3) q = (Math.abs(x) + Math.abs(y / p.aspect)) ** 2;
  else if (p.shape === 4) q = (y / .95) ** 2 + (x / (p.aspect * (1 - .42 * y))) ** 2;
  else q = x * x + (y / p.aspect) ** 2;
  return Math.pow(Math.max(0, 1 - q), p.hardness);
}

/** v2 softens only broad cosmetic tools; precision contours retain their v1 shape. */
export function contactProfile(contact: Pick<BrushContact, 'model' | 'brush'>) {
  const p = BRUSH_CONTACTS[contact.brush];
  return contact.model === 'brush-contact-v2' && !['liner', 'lip', 'brow-pencil', 'spoolie'].includes(contact.brush)
    ? { ...p, hardness: Math.max(2.2, p.hardness) } : p;
}

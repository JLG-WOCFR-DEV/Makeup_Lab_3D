import type { BrushSample, BrushStroke, MakeupLook } from './types';

/**
 * brush-contact-v4 (MakeupLook v0.26, OP-26) : largeur constante sur la peau.
 *
 * L'atlas s'étire d'une zone à l'autre : un rayon constant y laissait de 0,6 à 4 fois la largeur annoncée. Chaque
 * échantillon enregistre l'ovale de l'atlas qui donne un rond sur la peau du visage peint, lu une fois au moment du geste
 * (`skin-width.ts` du studio). Le rejeu ne relit jamais le visage : même look, mêmes champs, au bit près.
 *
 * Empreinte, espacement des touches et réserve se comptent dans ce repère de peau. v4 = v3 (profils doux, pochoirs) +
 * `footprint` par échantillon ; un échantillon sans ovale (cou, oreilles) garde le rond de l'atlas. Seule une étude vide
 * v0.24 passe en v0.26 : les gestes déjà peints gardent leur contact. Modifier ces règles exige un nouveau modèle.
 */
export type SkinFootprint = readonly [uu: number, uv: number, vv: number];
/** Demi-axes admis, en part du rayon annoncé. */
export const SKIN_WIDTH = { model: 'brush-contact-v4', min: 0.2, max: 1.8 } as const;

export type SkinWidthLook = Extract<MakeupLook, { schemaVersion: '0.26.0' }>;
export const hasSkinWidth = (look: Pick<MakeupLook, 'schemaVersion'>): look is SkinWidthLook =>
  look.schemaVersion === '0.26.0';

/** Étude vide v0.24 seulement ; elle porte dès lors le journal des strass, vide, comme une v0.25. */
export function skinWidthLook(look: MakeupLook): MakeupLook {
  if (look.schemaVersion !== '0.24.0' || look.strokes.length || look.toolCleanEvents.length) return look;
  return { ...look, schemaVersion: '0.26.0', faceGems: [] } as MakeupLook;
}

type Shaped = Pick<BrushSample, 'footprint'>;
/** Aire de l'ovale, en part du rond annoncé. */
export const footprintArea = ({ footprint: m }: Shaped) => (m ? m[0] * m[2] - m[1] * m[1] : 1);
/** Matrice qui ramène un écart de l'atlas au repère de peau. */
export function footprintInverse(m: SkinFootprint): SkinFootprint {
  const area = m[0] * m[2] - m[1] * m[1];
  return [m[2] / area, -m[1] / area, m[0] / area];
}
/** Écart (du, dv) de l'atlas à un échantillon, en rayons de pinceau : dans le repère de la peau s'il a un ovale. */
export function brushOffset({ footprint }: Shaped, radius: number, du: number, dv: number): [number, number] {
  const x = du / radius,
    y = dv / radius;
  if (!footprint) return [x, y];
  const m = footprintInverse(footprint);
  return [m[0] * x + m[1] * y, m[1] * x + m[2] * y];
}
/** Demi-largeur et demi-hauteur de l'empreinte dans l'atlas. */
export const footprintReach = ({ footprint: m }: Shaped, radius: number): [number, number] =>
  m ? [radius * Math.hypot(m[0], m[1]), radius * Math.hypot(m[1], m[2])] : [radius, radius];
/** Ovale miroir : l'atlas est symétrique autour de u = 0,5. */
export const mirrorFootprint = (m: SkinFootprint): SkinFootprint => [m[0], -m[1] || 0, m[2]];

export function validateSkinWidth(look: MakeupLook, stroke: BrushStroke) {
  const v4 = stroke.contact?.model === 'brush-contact-v4';
  if (v4 && (!hasSkinWidth(look) || !stroke.surface))
    throw new Error('Contact en millimètres incompatible avec le geste ou le format.');
  for (const { footprint: m } of stroke.samples) {
    if (!m) continue;
    if (!v4) throw new Error('Ovale de peau sans contact en millimètres.');
    const mean = (m[0] + m[2]) / 2,
      gap = Math.hypot((m[0] - m[2]) / 2, m[1]);
    // Arrondi à quatre décimales : tolérer la dernière.
    if (!(mean - gap >= SKIN_WIDTH.min - 1e-3 && mean + gap <= SKIN_WIDTH.max + 1e-3))
      throw new Error('Ovale de peau hors limites.');
  }
}

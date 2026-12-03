import type { LightingPreset } from './lighting';

/** Captures locales du vrai Studio ; dérivés MetaHuman exclus de git comme les avatars. */
export function lightingPortraitURL(preset: LightingPreset) {
  return `/assets/avatars/makeup-neutral/lighting-guide-v1/${preset}.webp`;
}

export type LightSymbol =
  | 'softbox'
  | 'reflector'
  | 'strip'
  | 'ceiling'
  | 'window'
  | 'bulbs'
  | 'ring'
  | 'lamp'
  | 'dish'
  | 'sky'
  | 'sun';
interface SourceGuide {
  label: string;
  symbol: LightSymbol;
  color?: string;
}
interface LightingGuideEntry {
  sources: readonly SourceGuide[];
  effect: string;
}

/** Educational labels, in the same order as the environment panels. No rendering parameters. */
export const LIGHTING_GUIDE: Record<LightingPreset, LightingGuideEntry> = {
  softbox: {
    sources: [
      { label: 'Grande softbox, en hauteur à gauche', symbol: 'softbox' },
      { label: 'Réflecteur à droite', symbol: 'reflector' },
      { label: 'Lumière arrière sur les contours', symbol: 'softbox' },
    ],
    effect: 'Des ombres douces et du volume. Un bon point de départ pour observer le maquillage.',
  },
  raking: {
    sources: [{ label: 'Bande lumineuse presque de côté', symbol: 'strip' }],
    effect: 'La lumière frôle la peau : les reliefs, les textures et les démarcations ressortent.',
  },
  neutral: {
    sources: [
      { label: 'Grande source au-dessus', symbol: 'ceiling' },
      { label: 'Large lumière de face', symbol: 'softbox' },
    ],
    effect: 'La pièce claire renvoie beaucoup de lumière. Peu de contraste pour comparer les teintes.',
  },
  daylight: {
    sources: [{ label: 'Grande fenêtre à droite', symbol: 'window', color: '#b6dce9' }],
    effect: 'Une lumière de jour latérale et diffuse, adoucie par les rebonds chauds de la pièce.',
  },
  office: {
    sources: [
      { label: 'Plafonnier devant le visage', symbol: 'ceiling' },
      { label: 'Plafonnier derrière le visage', symbol: 'ceiling' },
    ],
    effect: 'La lumière tombe du plafond. Les arcades, le nez et le menton créent des ombres vers le bas.',
  },
  vanity: {
    sources: [{ label: 'Miroir entouré d’ampoules chaudes', symbol: 'bulbs', color: '#f2c478' }],
    effect: 'Les ampoules encadrent le visage et multiplient les petits reflets dans une ambiance chaude.',
  },
  ringlight: {
    sources: [{ label: 'Anneau lumineux devant le visage', symbol: 'ring' }],
    effect: 'Une lumière dans l’axe de la caméra : peu d’ombres latérales et un reflet en anneau.',
  },
  evening: {
    sources: [
      { label: 'Lampe chaude, basse à droite', symbol: 'lamp', color: '#f0bd75' },
      { label: 'Lumière froide derrière à gauche', symbol: 'strip', color: '#93bee6' },
    ],
    effect: 'Un côté du visage reçoit la lampe chaude ; le contre-jour froid détache l’autre contour.',
  },
  butterfly: {
    sources: [{ label: 'Beauty dish haut, devant le visage', symbol: 'dish' }],
    effect: 'La source frontale haute sculpte les pommettes et forme une petite ombre sous le nez.',
  },
  clamshell: {
    sources: [
      { label: 'Beauty dish au-dessus du regard', symbol: 'dish' },
      { label: 'Réflecteur sous le menton', symbol: 'reflector' },
    ],
    effect: 'Le réflecteur renvoie la lumière vers le haut : les ombres sous les yeux et le nez s’adoucissent.',
  },
  rembrandt: {
    sources: [{ label: 'Softbox haute, décalée à gauche', symbol: 'softbox' }],
    effect: 'Une joue reste dans l’ombre, avec un triangle éclairé sous l’œil opposé. Un portrait très contrasté.',
  },
  overcast: {
    sources: [
      { label: 'Grande voûte de ciel couvert', symbol: 'sky', color: '#c6dbe6' },
      { label: 'Lumière diffuse de l’horizon', symbol: 'sky', color: '#c6dbe6' },
    ],
    effect: 'Le ciel éclaire largement le visage. Des ombres discrètes et une ambiance légèrement froide.',
  },
  sun: {
    sources: [
      { label: 'Ciel bleu au-dessus', symbol: 'sky', color: '#a4c9e5' },
      { label: 'Petit soleil haut à droite', symbol: 'sun' },
    ],
    effect: 'Le soleil crée des ombres nettes et de fortes brillances. Le ciel apporte un léger éclairage diffus.',
  },
  golden: {
    sources: [
      { label: 'Ciel bleu en lumière d’appoint', symbol: 'sky', color: '#a4c9e5' },
      { label: 'Soleil bas à droite', symbol: 'sun', color: '#f1bc70' },
    ],
    effect: 'La lumière chaude arrive de côté, presque à l’horizontale. Les ombres s’allongent.',
  },
  stage: {
    sources: [
      { label: 'Gélatine magenta devant à gauche', symbol: 'strip', color: '#e999c7' },
      { label: 'Gélatine cyan derrière à droite', symbol: 'strip', color: '#8cd5e5' },
    ],
    effect:
      'Le magenta colore le visage, le cyan souligne son contour arrière. Les teintes du maquillage changent fortement.',
  },
  backlight: {
    sources: [
      { label: 'Bande lumineuse derrière à gauche', symbol: 'strip' },
      { label: 'Bande lumineuse derrière à droite', symbol: 'strip' },
      { label: 'Faible débouchage de face', symbol: 'softbox' },
    ],
    effect:
      'Les contours et les mèches fines s’illuminent, la lumière traverse les cheveux. Sert à juger la coiffure ; le visage reste sombre pour le maquillage.',
  },
  clubuv: {
    sources: [
      { label: 'Tube de lumière noire devant à gauche', symbol: 'strip', color: '#8c5cf0' },
      { label: 'Tube de lumière noire devant à droite', symbol: 'strip', color: '#8c5cf0' },
    ],
    effect:
      'La salle est presque noire. Les pigments fluo de l’Atelier FX s’allument ; les autres teintes s’éteignent presque.',
  },
};

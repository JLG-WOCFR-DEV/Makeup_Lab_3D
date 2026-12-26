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
  /** Quoi regarder quand on la voit seule, ou qu'on la retire. */
  watch: string;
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
      {
        label: 'Grande softbox, en hauteur à gauche',
        watch: 'le dégradé doux d’une joue à l’autre',
        symbol: 'softbox',
      },
      { label: 'Réflecteur à droite', watch: 'le creux de la joue droite, qui se remplit', symbol: 'reflector' },
      { label: 'Lumière arrière sur les contours', watch: 'le liseré sur le haut des cheveux', symbol: 'softbox' },
    ],
    effect: 'Des ombres douces et du volume. Un bon point de départ pour observer le maquillage.',
  },
  raking: {
    sources: [
      {
        label: 'Bande lumineuse presque de côté',
        watch: 'le grain de la peau et les bords du fond de teint',
        symbol: 'strip',
      },
    ],
    effect: 'La lumière frôle la peau : les reliefs, les textures et les démarcations ressortent.',
  },
  neutral: {
    sources: [
      { label: 'Grande source au-dessus', watch: 'le dessus du front et des pommettes', symbol: 'ceiling' },
      { label: 'Large lumière de face', watch: 'les ombres sous les yeux, qui disparaissent', symbol: 'softbox' },
    ],
    effect: 'La pièce claire renvoie beaucoup de lumière. Peu de contraste pour comparer les teintes.',
  },
  daylight: {
    sources: [
      { label: 'Grande fenêtre à droite', watch: 'le côté gauche, plus sombre', symbol: 'window', color: '#b6dce9' },
    ],
    effect: 'Une lumière de jour latérale et diffuse, adoucie par les rebonds chauds de la pièce.',
  },
  office: {
    sources: [
      { label: 'Plafonnier devant le visage', watch: 'les ombres sous les sourcils et le menton', symbol: 'ceiling' },
      { label: 'Plafonnier derrière le visage', watch: 'le dessus de la tête et les épaules', symbol: 'ceiling' },
    ],
    effect: 'La lumière tombe du plafond. Les arcades, le nez et le menton créent des ombres vers le bas.',
  },
  vanity: {
    sources: [
      {
        label: 'Miroir entouré d’ampoules chaudes',
        watch: 'les points de lumière dans les yeux et sur les lèvres',
        symbol: 'bulbs',
        color: '#f2c478',
      },
    ],
    effect: 'Les ampoules encadrent le visage et multiplient les petits reflets dans une ambiance chaude.',
  },
  ringlight: {
    sources: [
      {
        label: 'Anneau lumineux devant le visage',
        watch: 'le cercle dans les yeux et l’éclat au centre du front',
        symbol: 'ring',
      },
    ],
    effect: 'Une lumière dans l’axe de la caméra : peu d’ombres latérales et un reflet en anneau.',
  },
  evening: {
    sources: [
      {
        label: 'Lampe chaude, basse à droite',
        watch: 'les fards qui dorent du côté éclairé',
        symbol: 'lamp',
        color: '#f0bd75',
      },
      {
        label: 'Lumière froide derrière à gauche',
        watch: 'le contour bleu de la joue',
        symbol: 'strip',
        color: '#93bee6',
      },
    ],
    effect: 'Un côté du visage reçoit la lampe chaude ; le contre-jour froid détache l’autre contour.',
  },
  butterfly: {
    sources: [
      {
        label: 'Beauty dish haut, devant le visage',
        watch: 'la petite ombre sous le nez et sous les pommettes',
        symbol: 'dish',
      },
    ],
    effect: 'La source frontale haute sculpte les pommettes et forme une petite ombre sous le nez.',
  },
  clamshell: {
    sources: [
      { label: 'Beauty dish au-dessus du regard', watch: 'l’éclat du front et des pommettes', symbol: 'dish' },
      { label: 'Réflecteur sous le menton', watch: 'les cernes et le dessous du nez, adoucis', symbol: 'reflector' },
    ],
    effect: 'Le réflecteur renvoie la lumière vers le haut : les ombres sous les yeux et le nez s’adoucissent.',
  },
  rembrandt: {
    sources: [
      {
        label: 'Softbox haute, décalée à gauche',
        watch: 'le triangle de lumière sous l’œil opposé',
        symbol: 'softbox',
      },
    ],
    effect: 'Une joue reste dans l’ombre, avec un triangle éclairé sous l’œil opposé. Un portrait très contrasté.',
  },
  overcast: {
    sources: [
      {
        label: 'Grande voûte de ciel couvert',
        watch: 'le front et le nez, sans ombre nette',
        symbol: 'sky',
        color: '#c6dbe6',
      },
      {
        label: 'Lumière diffuse de l’horizon',
        watch: 'les creux du visage, éclaircis de face',
        symbol: 'sky',
        color: '#c6dbe6',
      },
    ],
    effect: 'Le ciel éclaire largement le visage. Des ombres discrètes et une ambiance légèrement froide.',
  },
  sun: {
    sources: [
      {
        label: 'Ciel bleu au-dessus',
        watch: 'les zones à l’ombre, légèrement bleutées',
        symbol: 'sky',
        color: '#a4c9e5',
      },
      { label: 'Petit soleil haut à droite', watch: 'les brillances et les démarcations', symbol: 'sun' },
    ],
    effect: 'Le soleil crée des ombres nettes et de fortes brillances. Le ciel apporte un léger éclairage diffus.',
  },
  golden: {
    sources: [
      {
        label: 'Ciel bleu en lumière d’appoint',
        watch: 'le côté à l’ombre, qui reste lisible',
        symbol: 'sky',
        color: '#a4c9e5',
      },
      { label: 'Soleil bas à droite', watch: 'la joue chaude et le relief du nez', symbol: 'sun', color: '#f1bc70' },
    ],
    effect: 'La lumière chaude arrive de côté, presque à l’horizontale. Les ombres s’allongent.',
  },
  stage: {
    sources: [
      {
        label: 'Gélatine magenta devant à gauche',
        watch: 'les teintes froides, qui virent au violet',
        symbol: 'strip',
        color: '#e999c7',
      },
      {
        label: 'Gélatine cyan derrière à droite',
        watch: 'le contour de la mâchoire',
        symbol: 'strip',
        color: '#8cd5e5',
      },
    ],
    effect:
      'Le magenta colore le visage, le cyan souligne son contour arrière. Les teintes du maquillage changent fortement.',
  },
  backlight: {
    sources: [
      { label: 'Bande lumineuse derrière à gauche', watch: 'les mèches fines qui s’allument', symbol: 'strip' },
      { label: 'Bande lumineuse derrière à droite', watch: 'le contour de l’autre côté', symbol: 'strip' },
      { label: 'Faible débouchage de face', watch: 'le visage, qui sort du noir', symbol: 'softbox' },
    ],
    effect:
      'Les contours et les mèches fines s’illuminent, la lumière traverse les cheveux. Sert à juger la coiffure ; le visage reste sombre pour le maquillage.',
  },
  clubuv: {
    sources: [
      {
        label: 'Tube de lumière noire devant à gauche',
        watch: 'les pigments fluo de ce côté',
        symbol: 'strip',
        color: '#8c5cf0',
      },
      {
        label: 'Tube de lumière noire devant à droite',
        watch: 'les pigments fluo de l’autre côté',
        symbol: 'strip',
        color: '#8c5cf0',
      },
    ],
    effect:
      'La salle est presque noire. Les pigments fluo de l’Atelier FX s’allument ; les autres teintes s’éteignent presque.',
  },
  highkey: {
    sources: [
      {
        label: 'Grand panneau devant à gauche',
        watch: 'la joue gauche, à peine plus claire',
        symbol: 'softbox',
      },
      {
        label: 'Grand panneau devant à droite',
        watch: 'les dernières ombres, effacées',
        symbol: 'softbox',
      },
    ],
    effect: 'Tout est clair autour du visage. La peau paraît lisse et les ombres disparaissent, le contouring aussi.',
  },
  sidelight: {
    sources: [
      {
        label: 'Panneau vertical à gauche, à hauteur du visage',
        watch: 'la limite entre lumière et ombre, au milieu du nez',
        symbol: 'strip',
      },
    ],
    effect:
      'Une moitié du visage reste dans l’ombre. Le relief et la symétrie du maquillage se jugent d’un coup d’œil.',
  },
  phoneflash: {
    sources: [
      {
        label: 'Flash collé à l’objectif',
        watch: 'les brillances du front et du nez, et la différence de teinte avec le cou',
        symbol: 'sun',
      },
    ],
    effect:
      'La lumière part de la caméra : le visage s’aplatit, la brillance ressort. Le test d’une photo prise en soirée.',
  },
  twoneon: {
    sources: [
      {
        label: 'Tube rouge devant à gauche',
        watch: 'le rouge à lèvres et le blush, qui s’effacent',
        symbol: 'strip',
        color: '#ef7f7b',
      },
      {
        label: 'Tube bleu devant à droite',
        watch: 'les bruns et les rouges, qui noircissent',
        symbol: 'strip',
        color: '#7fa0f2',
      },
    ],
    effect:
      'Chaque côté du visage prend une couleur. Les fards ne se voient plus que par leur valeur claire ou foncée.',
  },
};

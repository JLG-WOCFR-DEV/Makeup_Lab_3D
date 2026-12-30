import { applyFacePreset } from '../../../packages/domain/src/face-presets';
import { withFaceParameter, type AnyFaceControl, type FaceProfile } from '../../../packages/domain/src/face-profile';
import type { FoldPoint } from './crease-guide';
import { readJSONPreference, writeJSONPreference } from './preference-store';
import type { ViewAngle } from './shortcuts';

/**
 * beauty-profile-v1, « Mon profil beauté » : les traits que la personne reconnaît chez elle, et les conseils de pose
 * qui en découlent. Préférence locale, hors look et hors projet ; aucune mesure, aucune photo, aucun dépôt automatique.
 * Chaque conseil vient d'une source de métier (`knowledge/maquillage/`). Un trait sans règle sourcée n'en reçoit pas.
 */
export const BEAUTY_PROFILE = 'beauty-profile-v1' as const;
const KEY = 'makeup-lab.beauty-profile.v1';

export const BEAUTY_QUESTIONS = [
  {
    id: 'face',
    label: 'Forme du visage',
    tell: 'Cheveux tirés, regardez le contour, de face.',
    choices: [
      { id: 'oval', label: 'Ovale', tell: 'un peu plus long que large, contours doux' },
      { id: 'round', label: 'Rond', tell: 'aussi large que long, mâchoire douce' },
      { id: 'square', label: 'Carré', tell: 'front et mâchoire larges, angles marqués' },
      { id: 'long', label: 'Allongé', tell: 'nettement plus long que large' },
      { id: 'heart', label: 'En cœur', tell: 'front large, menton fin' },
      { id: 'diamond', label: 'En diamant', tell: 'pommettes larges, front et menton étroits' },
    ],
  },
  {
    id: 'lid',
    label: 'Paupière, œil ouvert',
    tell: 'Regardez droit devant, sans lever les sourcils.',
    choices: [
      { id: 'open', label: 'Dégagée', tell: 'la paupière mobile se voit' },
      { id: 'hooded', label: 'Tombante', tell: 'la peau du dessus recouvre le pli' },
      { id: 'mono', label: 'Sans pli', tell: 'aucun pli visible' },
    ],
  },
  {
    id: 'spacing',
    label: 'Écart entre les yeux',
    tell: 'Comparez-le à la largeur d’un œil.',
    choices: [
      { id: 'close', label: 'Rapprochés', tell: 'moins d’un œil entre les deux' },
      { id: 'even', label: 'Équilibrés', tell: 'environ un œil' },
      { id: 'wide', label: 'Écartés', tell: 'plus d’un œil' },
    ],
  },
  {
    id: 'eye',
    label: 'Forme des yeux',
    tell: 'Choisissez ce qui marque le plus votre regard.',
    choices: [
      { id: 'almond', label: 'En amande', tell: 'coins étirés, à la même hauteur' },
      { id: 'round', label: 'Ronds', tell: 'du blanc visible sous l’iris' },
      { id: 'down', label: 'Tombants', tell: 'coin externe plus bas que le coin interne' },
      { id: 'deep', label: 'Enfoncés', tell: 'arcade en avant de l’œil' },
    ],
  },
  {
    id: 'lips',
    label: 'Lèvres',
    tell: 'Bouche au repos.',
    choices: [
      { id: 'even', label: 'Équilibrées', tell: 'ni fines ni pleines' },
      { id: 'thin', label: 'Fines', tell: 'peu de surface de couleur' },
      { id: 'full', label: 'Pleines', tell: 'volume marqué en haut et en bas' },
      { id: 'down', label: 'Coins tombants', tell: 'commissures plus basses que le centre' },
    ],
  },
] as const;
export type BeautyQuestion = (typeof BEAUTY_QUESTIONS)[number]['id'];
export type BeautyAnswers = Partial<Record<BeautyQuestion, string>>;

export function normalizeBeautyProfile(value: unknown): BeautyAnswers {
  const source = value as { model?: unknown; answers?: Record<string, unknown> } | null,
    answers: BeautyAnswers = {};
  if (source?.model !== BEAUTY_PROFILE || !source.answers || typeof source.answers !== 'object') return answers;
  for (const { id, choices } of BEAUTY_QUESTIONS) {
    const choice = source.answers[id];
    if (choices.some(entry => entry.id === choice)) answers[id] = choice as string;
  }
  return answers;
}
export const preferredBeautyProfile = (): BeautyAnswers => readJSONPreference(KEY, normalizeBeautyProfile, () => ({}));
export const rememberBeautyProfile = (answers: BeautyAnswers) =>
  writeJSONPreference(KEY, { model: BEAUTY_PROFILE, answers });

export const choiceLabel = (question: BeautyQuestion, choice: string) =>
  BEAUTY_QUESTIONS.find(entry => entry.id === question)?.choices.find(entry => entry.id === choice)?.label ?? '';

/** Point de l'atlas, côté droit du modèle ; ou, pour un conseil `fold`, place dans le repère du repli de l'œil. */
type Place = FoldPoint;
/** Bande de pose autour d'un tracé. `radius` suit l'unité du tracé : atlas, ou mm sur la peau pour un conseil `fold`. */
export interface PlacementBand {
  path: readonly Place[];
  radius: number;
}
export interface BeautyAdvice {
  id: string;
  question: BeautyQuestion;
  choice: string;
  step: 'sculpt' | 'eyes' | 'lips';
  title: string;
  where: string;
  how: string;
  why: string;
  source: { label: string; url: string };
  view: ViewAngle;
  /** Tout est reflété sur l'autre côté. */
  bands: readonly PlacementBand[];
  /** Sens de l'estompe, du point posé vers l'extérieur. */
  blend?: readonly Place[];
  /**
   * Places comptées depuis le vrai repli de chaque visage : part de l'œil, mm au-dessus, mm vers la tempe. La ligne du
   * creux de l'atlas passe 7 à 10 mm plus haut.
   */
  fold?: true;
}
const TILBURY = 'https://www.charlottetilbury.com/us/secrets/',
  CONTOUR = { label: 'Charlotte Tilbury', url: `${TILBURY}how-to-contour-every-face-shape` },
  BLUSH = { label: 'Charlotte Tilbury', url: `${TILBURY}how-to-apply-blush-to-suit-your-face-shape` },
  SHADOW = { label: 'Charlotte Tilbury', url: `${TILBURY}eyeshadow-for-different-eye-shapes` },
  LIPS = { label: 'Charlotte Tilbury', url: `${TILBURY}different-types-of-lip-shape` },
  LOREAL = 'https://www.lorealparisusa.com/beauty-magazine/makeup/';

const HOLLOW: PlacementBand = {
    path: [
      [0.185, 0.505],
      [0.24, 0.472],
      [0.295, 0.445],
    ],
    radius: 0.017,
  },
  TEMPLE: PlacementBand = {
    path: [
      [0.195, 0.735],
      [0.205, 0.775],
      [0.235, 0.815],
    ],
    radius: 0.018,
  },
  JAW: PlacementBand = {
    path: [
      [0.165, 0.27],
      [0.2, 0.225],
      [0.255, 0.19],
    ],
    radius: 0.016,
  };
export const BEAUTY_ADVICE: readonly BeautyAdvice[] = [
  {
    id: 'contour-oval',
    question: 'face',
    choice: 'oval',
    step: 'sculpt',
    title: 'Contour',
    where: 'Tempes, creux des joues et extérieur de la mâchoire.',
    how: 'Couches fines. Fondez les tempes vers les cheveux et la mâchoire vers le bas.',
    why: 'Il raccourcit un peu le visage et dessine les joues.',
    source: CONTOUR,
    view: 'front',
    bands: [TEMPLE, HOLLOW, JAW],
  },
  {
    id: 'blush-oval',
    question: 'face',
    choice: 'oval',
    step: 'sculpt',
    title: 'Blush',
    where: 'Sur la pomme des joues, puis le long de la pommette.',
    how: 'Petits cercles légers, vers le haut et l’extérieur.',
    why: 'La couleur sur la pomme élargit et arrondit doucement.',
    source: BLUSH,
    view: 'front',
    bands: [
      {
        path: [
          [0.335, 0.475],
          [0.29, 0.5],
          [0.245, 0.535],
        ],
        radius: 0.026,
      },
    ],
    blend: [
      [0.25, 0.53],
      [0.2, 0.585],
    ],
  },
  {
    id: 'contour-round',
    question: 'face',
    choice: 'round',
    step: 'sculpt',
    title: 'Contour',
    where: 'De l’oreille vers la pomme de la joue, puis l’extérieur de la mâchoire.',
    how: 'Des traits droits, en diagonale, estompés vers le haut. Arrêtez-vous avant la bouche.',
    why: 'Les lignes droites donnent des angles à un visage doux.',
    source: CONTOUR,
    view: 'front',
    bands: [HOLLOW, JAW],
    blend: [
      [0.24, 0.49],
      [0.225, 0.54],
    ],
  },
  {
    id: 'blush-round',
    question: 'face',
    choice: 'round',
    step: 'sculpt',
    title: 'Blush',
    where: 'Un peu plus haut que la pomme, à l’aplomb du coin externe de l’œil.',
    how: 'Balayez le haut de la pomme, puis remontez vers la tempe.',
    why: 'Plus haut, il soulève au lieu d’arrondir.',
    source: BLUSH,
    view: 'front',
    bands: [
      {
        path: [
          [0.315, 0.52],
          [0.27, 0.545],
          [0.225, 0.58],
        ],
        radius: 0.022,
      },
    ],
    blend: [
      [0.235, 0.575],
      [0.195, 0.64],
    ],
  },
  {
    id: 'contour-square',
    question: 'face',
    choice: 'square',
    step: 'sculpt',
    title: 'Contour',
    where: 'Les quatre coins : tempes et angles de la mâchoire.',
    how: 'Traits en diagonale, estompés en cercles.',
    why: 'Il arrondit les angles.',
    source: CONTOUR,
    view: 'front',
    bands: [
      TEMPLE,
      {
        path: [
          [0.15, 0.285],
          [0.185, 0.235],
          [0.235, 0.2],
        ],
        radius: 0.022,
      },
    ],
  },
  {
    id: 'blush-square',
    question: 'face',
    choice: 'square',
    step: 'sculpt',
    title: 'Blush',
    where: 'En rond, sur la pomme des joues.',
    how: 'Petits cercles, puis un léger balayage vers l’oreille.',
    why: 'Une forme ronde adoucit les traits.',
    source: BLUSH,
    view: 'front',
    bands: [
      {
        path: [
          [0.325, 0.48],
          [0.3, 0.488],
        ],
        radius: 0.036,
      },
    ],
    blend: [
      [0.27, 0.5],
      [0.2, 0.52],
    ],
  },
  {
    id: 'contour-long',
    question: 'face',
    choice: 'long',
    step: 'sculpt',
    title: 'Contour',
    where: 'Le haut du front, au ras des cheveux, et le bas du menton.',
    how: 'Une ombre légère en haut et en bas, bien fondue.',
    why: 'Elle raccourcit visuellement le visage.',
    source: { label: 'L’Oréal Paris', url: `${LOREAL}face-makeup/how-to-contour-your-face-shape` },
    view: 'front',
    bands: [
      {
        path: [
          [0.345, 0.852],
          [0.42, 0.864],
          [0.49, 0.867],
        ],
        radius: 0.014,
      },
      {
        path: [
          [0.42, 0.125],
          [0.46, 0.115],
          [0.492, 0.112],
        ],
        radius: 0.013,
      },
    ],
  },
  {
    id: 'blush-long',
    question: 'face',
    choice: 'long',
    step: 'sculpt',
    title: 'Blush',
    where: 'Une ligne presque droite sur la joue.',
    how: 'Restez à l’horizontale et n’estompez pas trop loin.',
    why: 'Une ligne horizontale équilibre la longueur.',
    source: { label: 'L’Oréal Paris', url: `${LOREAL}face-makeup/blush-by-face-shape` },
    view: 'front',
    bands: [
      {
        path: [
          [0.35, 0.492],
          [0.29, 0.495],
          [0.23, 0.503],
        ],
        radius: 0.022,
      },
    ],
  },
  {
    id: 'contour-heart',
    question: 'face',
    choice: 'heart',
    step: 'sculpt',
    title: 'Contour',
    where: 'Creux des joues, tempes, et une touche de chaque côté du menton.',
    how: 'Couches fines, bien fondues sur les tempes.',
    why: 'Il équilibre un front large et un menton fin.',
    source: CONTOUR,
    view: 'front',
    bands: [
      TEMPLE,
      HOLLOW,
      {
        path: [
          [0.4, 0.13],
          [0.415, 0.165],
        ],
        radius: 0.013,
      },
    ],
  },
  {
    id: 'blush-heart',
    question: 'face',
    choice: 'heart',
    step: 'sculpt',
    title: 'Blush',
    where: 'Un peu plus bas que la pomme, puis en courbe vers l’oreille.',
    how: 'Suivez la forme d’un U. Autre avis, chez L’Oréal : en C, de la pommette à la queue du sourcil.',
    why: 'La courbe basse arrondit les joues.',
    source: BLUSH,
    view: 'front',
    bands: [
      {
        path: [
          [0.35, 0.475],
          [0.305, 0.468],
          [0.255, 0.488],
          [0.215, 0.53],
        ],
        radius: 0.021,
      },
    ],
  },
  {
    id: 'contour-diamond',
    question: 'face',
    choice: 'diamond',
    step: 'sculpt',
    title: 'Contour',
    where: 'Tempes et mâchoire.',
    how: 'Laissez les pommettes nues : elles ressortent déjà.',
    why: 'Il adoucit les pointes du visage.',
    source: CONTOUR,
    view: 'front',
    bands: [TEMPLE, JAW],
  },
  {
    id: 'blush-diamond',
    question: 'face',
    choice: 'diamond',
    step: 'sculpt',
    title: 'Blush',
    where: 'Sur le haut de la pomme des joues.',
    how: 'Tapotez, puis fondez les bords.',
    why: 'La couleur au centre adoucit les pommettes.',
    source: BLUSH,
    view: 'front',
    bands: [
      {
        path: [
          [0.335, 0.505],
          [0.29, 0.52],
        ],
        radius: 0.024,
      },
    ],
  },
  {
    id: 'shadow-hooded',
    question: 'lid',
    choice: 'hooded',
    step: 'eyes',
    title: 'Fard mat',
    where: 'Un peu au-dessus du pli naturel, sur le repli.',
    how: 'Posez œil ouvert, regard droit. Gardez la nacre sur la partie visible de la paupière.',
    why: 'Dans le pli, la couleur disparaîtrait dès que l’œil s’ouvre.',
    source: SHADOW,
    view: 'eyes',
    fold: true,
    bands: [
      {
        path: [
          [0.25, 5.5],
          [0.6, 5.5],
          [1, 5],
        ],
        radius: 3,
      },
    ],
  },
  {
    id: 'shadow-mono',
    question: 'lid',
    choice: 'mono',
    step: 'eyes',
    title: 'Dégradé',
    where: 'Au-dessus de la ligne visible œil ouvert.',
    how: 'Superposez les teintes de bas en haut, plutôt que du coin interne au coin externe. Vérifiez œil ouvert.',
    why: 'Sans pli, c’est la hauteur du dégradé qui donne du relief.',
    source: { label: 'L’Oréal Paris', url: `${LOREAL}eye-makeup/monolid-eyes` },
    view: 'eyes',
    fold: true,
    bands: [
      {
        path: [
          [0.25, 5],
          [0.6, 5],
          [1, 5],
        ],
        radius: 4,
      },
    ],
  },
  {
    id: 'shadow-close',
    question: 'spacing',
    choice: 'close',
    step: 'eyes',
    title: 'Fard foncé',
    where: 'Sur les deux tiers externes de l’œil.',
    how: 'Fondez vers l’extérieur. Gardez le coin interne clair, et commencez le liner au milieu de l’œil.',
    why: 'La lumière au coin interne écarte le regard.',
    source: SHADOW,
    view: 'eyes',
    fold: true,
    bands: [
      {
        path: [
          [0.35, 4],
          [0.7, 4],
          [1, 4],
        ],
        radius: 3,
      },
    ],
    blend: [
      [1, 4, 3],
      [1, 7, 11],
    ],
  },
  {
    id: 'shadow-wide',
    question: 'spacing',
    choice: 'wide',
    step: 'eyes',
    title: 'Fard mat',
    where: 'Du coin interne vers le pli.',
    how: 'Restez léger près du nez, puis suivez le pli.',
    why: 'L’ombre au coin interne rapproche le regard.',
    source: SHADOW,
    view: 'eyes',
    fold: true,
    bands: [
      {
        path: [
          [0.1, 3.5],
          [0.3, 3.5],
          [0.55, 3.5],
        ],
        radius: 2.5,
      },
    ],
  },
  {
    id: 'shadow-round',
    question: 'eye',
    choice: 'round',
    step: 'eyes',
    title: 'Fondu externe',
    where: 'Au coin externe, vers la tempe.',
    how: 'Étirez le fard vers le haut et l’extérieur, au lieu de suivre l’arrondi du pli.',
    why: 'L’œil paraît plus étiré.',
    source: SHADOW,
    view: 'eyes',
    fold: true,
    bands: [
      {
        path: [
          [0.75, 4],
          [1, 4],
          [1, 4, 5],
        ],
        radius: 3,
      },
    ],
    blend: [
      [1, 4, 5],
      [1, 7, 14],
    ],
  },
  {
    id: 'shadow-down',
    question: 'eye',
    choice: 'down',
    step: 'eyes',
    title: 'Fard',
    where: 'Juste au-dessus du coin externe, pas dessus.',
    how: 'Petits cercles vers le haut. Ne suivez pas la chute de l’œil ; relevez aussi le liner.',
    why: 'L’ombre qui monte relève le regard.',
    source: SHADOW,
    view: 'eyes',
    fold: true,
    bands: [
      {
        path: [
          [0.85, 4.5],
          [1, 5],
          [1, 6, 4],
        ],
        radius: 3,
      },
    ],
    blend: [
      [1, 6.5, 4],
      [1, 11, 12],
    ],
  },
  {
    id: 'shadow-deep',
    question: 'eye',
    choice: 'deep',
    step: 'eyes',
    title: 'Voile clair',
    where: 'Un simple voile dans le pli.',
    how: 'Préférez des teintes lumineuses et évitez de foncer le creux.',
    why: 'Le creux est déjà dans l’ombre : la lumière le fait avancer.',
    source: SHADOW,
    view: 'eyes',
    fold: true,
    bands: [
      {
        path: [
          [0.2, 3.25],
          [0.6, 3.25],
          [0.95, 3.25],
        ],
        radius: 2,
      },
    ],
  },
  {
    id: 'lips-thin',
    question: 'lips',
    choice: 'thin',
    step: 'lips',
    title: 'Crayon',
    where: 'Juste au-dessus du bord naturel, au centre des deux lèvres.',
    how: 'Débordez d’un millimètre au plus et revenez sur le bord vers les coins.',
    why: 'Le centre donne le volume ; les coins gardent une forme naturelle.',
    source: LIPS,
    view: 'mouth-front',
    bands: [
      {
        path: [
          [0.446, 0.341],
          [0.472, 0.3465],
          [0.497, 0.3437],
        ],
        radius: 0.0018,
      },
      {
        path: [
          [0.45, 0.272],
          [0.475, 0.2673],
          [0.497, 0.2663],
        ],
        radius: 0.0015,
      },
    ],
  },
  {
    id: 'lips-full',
    question: 'lips',
    choice: 'full',
    step: 'lips',
    title: 'Crayon',
    where: 'Sur le bord naturel, sans déborder.',
    how: 'L’arc d’abord, puis des coins vers le centre. Fondez vers l’intérieur de la lèvre.',
    why: 'La forme est déjà là : le trait la précise.',
    source: {
      label: 'MAC',
      url: 'https://www.maccosmetics.co.uk/ask-makeup-artist/lips/how-to-define-your-lip-line-naturally',
    },
    view: 'mouth-front',
    bands: [
      {
        path: [
          [0.394, 0.313],
          [0.406, 0.325],
          [0.44, 0.338],
          [0.472, 0.345],
          [0.497, 0.342],
        ],
        radius: 0.002,
      },
      {
        path: [
          [0.394, 0.299],
          [0.409, 0.289],
          [0.44, 0.276],
          [0.472, 0.269],
          [0.497, 0.268],
        ],
        radius: 0.002,
      },
    ],
  },
  {
    id: 'lips-down',
    question: 'lips',
    choice: 'down',
    step: 'lips',
    title: 'Crayon',
    where: 'Sur la lèvre du haut, juste avant le coin.',
    how: 'Arrêtez le trait un peu au-dessus de la commissure. Laissez nu le coin de la lèvre du bas.',
    why: 'Le trait qui remonte relève la bouche.',
    source: LIPS,
    view: 'mouth-front',
    bands: [
      {
        path: [
          [0.394, 0.3145],
          [0.406, 0.326],
          [0.425, 0.3325],
          [0.445, 0.339],
        ],
        radius: 0.0022,
      },
    ],
    blend: [
      [0.4, 0.322],
      [0.38, 0.336],
    ],
  },
];
/** Conseils d'une étape, dans l'ordre des questions. */
export const adviceFor = (answers: BeautyAnswers, step?: string) =>
  BEAUTY_ADVICE.filter(advice => answers[advice.question] === advice.choice && (!step || advice.step === step));

/** Contour fermé d'une bande : ses deux bords et deux bouts ronds, dans l'atlas. */
export function bandOutline({ path, radius }: PlacementBand, mirror: boolean): { u: number; v: number }[] {
  // Points intermédiaires : le contour suit la peau entre deux repères éloignés.
  const dense: Place[] = [];
  path.forEach((point, i) => {
    const next = path[i + 1];
    if (!next) return void dense.push(point);
    const parts = Math.max(1, Math.ceil(Math.hypot(next[0] - point[0], next[1] - point[1]) / 0.008));
    for (let k = 0; k < parts; k++)
      dense.push([point[0] + ((next[0] - point[0]) * k) / parts, point[1] + ((next[1] - point[1]) * k) / parts]);
  });
  const angle = (i: number) => {
      const a = dense[Math.max(0, i - 1)]!,
        b = dense[Math.min(dense.length - 1, i + 1)]!;
      return Math.atan2(b[1] - a[1], b[0] - a[0]);
    },
    around = ([u, v]: Place, turn: number) => ({
      u: mirror ? 1 - (u + radius * Math.cos(turn)) : u + radius * Math.cos(turn),
      v: v + radius * Math.sin(turn),
    }),
    last = dense.length - 1,
    cap = (i: number, from: number) =>
      Array.from({ length: 7 }, (_, k) => around(dense[i]!, from - ((k + 1) * Math.PI) / 8));
  return [
    ...dense.map((point, i) => around(point, angle(i) + Math.PI / 2)),
    ...cap(last, angle(last) + Math.PI / 2),
    ...dense.map((_, k) => around(dense[last - k]!, angle(last - k) - Math.PI / 2)),
    ...cap(0, angle(0) - Math.PI / 2),
  ];
}

const PRESETS: Partial<Record<string, readonly [string, string]>> = {
  'face.oval': ['face-outline', 'oval'],
  'face.round': ['face-outline', 'round'],
  'face.square': ['face-outline', 'square'],
  'face.long': ['face-outline', 'long'],
  'face.heart': ['face-outline', 'heart'],
  'lid.open': ['eyelids', 'neutral'],
  'lid.hooded': ['eyelids', 'small'],
  'eye.almond': ['eye-shape', 'almond'],
  'eye.round': ['eye-shape', 'round'],
  'eye.deep': ['eye-depth', 'deep'],
  'lips.even': ['lip-volume', 'neutral'],
  'lips.thin': ['lip-volume', 'thin'],
  'lips.full': ['lip-volume', 'full'],
};
const SLIDERS: Partial<Record<string, Partial<Record<AnyFaceControl, number>>>> = {
  'face.diamond': { templeWidth: -0.6, cheekboneHeight: 0.35, cheekVolume: 0.35, jawWidth: -0.45, chinWidth: -0.55 },
  'spacing.close': { eyeSpacing: -0.8 },
  'spacing.even': { eyeSpacing: 0 },
  'spacing.wide': { eyeSpacing: 0.8 },
  'eye.down': { eyeTilt: -0.8 },
};
/** Traits que nos curseurs savent imiter ; « Sans pli » et « Coins tombants » n'en ont pas. */
export const canPractise = (answers: BeautyAnswers) =>
  Object.entries(answers).some(([question, choice]) => {
    const key = `${question}.${choice}`;
    return key in PRESETS || key in SLIDERS;
  });
/** Visage d'exercice : les traits choisis posés sur la forme ouverte, le reste inchangé. Approché, jamais un portrait. */
export function practiceFace(source: FaceProfile, answers: BeautyAnswers): FaceProfile {
  let profile = source;
  for (const { id } of BEAUTY_QUESTIONS) {
    const key = `${id}.${answers[id]}`,
      preset = PRESETS[key];
    if (preset) profile = applyFacePreset(profile, ...preset);
    for (const [control, value] of Object.entries(SLIDERS[key] ?? {}))
      profile = withFaceParameter(profile, control as AnyFaceControl, value);
  }
  return profile;
}

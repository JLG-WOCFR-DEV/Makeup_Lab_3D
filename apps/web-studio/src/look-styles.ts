import type { EyelashSettings } from './eyelash-styles';
import { catalogEntry } from '../../../packages/domain/src/catalog';
import { CARNATION_NAMES, CARNATION_SUBSTITUTES, faceCarnation, type Carnation } from './carnation-advice';

/**
 * Styles de maquillage connus : explication, et produits du catalogue dans l'ordre de la recette.
 * Copie légère des métadonnées utiles de `data/look-templates.json` (71 Ko réservés aux scripts de génération),
 * vérifiée bit à bit contre `look-templates.json` par `tests/lot32-shooting-inspire.test.ts`.
 */
export interface LookStyle {
  eyelashes?: EyelashSettings;
  id: string;
  label: string;
  tag?: string;
  summary: string;
  points: readonly { title: string; text: string }[];
  products: readonly string[];
  /** Produit de chaque étape et, s'il y a lieu, sa teinte propre par carnation. */
  steps: readonly { product: string; shades?: Readonly<Record<string, string>> }[];
}
const TEXTS: Record<string, Pick<LookStyle, 'summary' | 'points'>> = {
  'clean-girl': {
    summary: 'Ce style minimaliste mise sur l’effet « peau nue » et une allure soignée, inspirée des routines de soin.',
    points: [
      {
        title: 'Teint et sourcils',
        text: 'Une base ultra-lumineuse avec peu de couvrance, du blush crème appliqué haut sur les pommettes et des sourcils brossés vers le haut.',
      },
      {
        title: 'Yeux et lèvres',
        text: 'Un simple recourbement des cils avec une touche de mascara brun et une huile à lèvres brillante ou un baume teinté.',
      },
    ],
  },
  smoky: {
    summary: 'Le maquillage charbonneux reste un classique intense qui concentre toute l’attention sur le regard.',
    points: [
      {
        title: 'Dégradé fumé',
        text: 'Des fards sombres (noir, gris anthracite, brun profond ou prune) estompés de la racine des cils vers le creux de paupière sans démarcation nette.',
      },
      {
        title: 'Équilibre du visage',
        text: 'Un crayon khôl appliqué en muqueuse et des lèvres généralement neutres ou mates pour éviter de surcharger l’ensemble.',
      },
    ],
  },
  'old-hollywood': {
    summary: 'Inspiré des icônes du cinéma des années 1940 et 1950, ce look incarne l’élégance rétro et sophistiquée.',
    points: [
      {
        title: 'Contraste graphique',
        text: 'Un teint velouté et uniforme accompagné d’un trait d’eye-liner noir parfaitement étiré en virgule.',
      },
      {
        title: 'Bouche signature',
        text: 'Des lèvres rouges au fini mat ou satiné, dessinées avec précision au crayon à lèvres.',
      },
    ],
  },
  latte: {
    summary: 'Cette tendance monochrome décline toutes les nuances chaudes d’un café au lait pour un rendu ensoleillé.',
    points: [
      {
        title: 'Palette chaude',
        text: 'Des teintes caramel, ambre, bronze et brun doré appliquées simultanément sur les paupières, les joues et la bouche.',
      },
      {
        title: 'Fini bronzé',
        text: 'Une peau réchauffée par un bronzer crémeux, rehaussée d’un fard nacré sur le centre de la paupière et d’un gloss brun-nude.',
      },
    ],
  },
  'soft-glam': {
    summary: 'Le soft glam offre un compromis raffiné entre le maquillage naturel de jour et le maquillage de soirée.',
    points: [
      {
        title: 'Estompage sans lignes dures',
        text: 'Des ombres à paupières neutres ou rosées parfaitement fondues, accompagnées d’un trait de liner flouté au fard.',
      },
      {
        title: 'Sculpture douce',
        text: 'Un teint unifié et lumineux, subtilement structuré par du contouring léger et des lèvres nude dessinées.',
      },
    ],
  },
  douyin: {
    summary: 'Populaire sur la version chinoise de TikTok, ce style crée un effet poupée éthéré et très photogénique.',
    points: [
      {
        title: 'Regard agrandi',
        text: 'Des paillettes fines déposées au centre de la paupière et sous l’œil (aegyo-sal), associées à des faux cils en touffes espacées façon manga.',
      },
      {
        title: 'Teint poupée et bouche floutée',
        text: 'Un blush rosé diffusé sur les joues, le bout du nez et le menton, complété par des lèvres dégradées (gradient lips) brillantes au centre.',
      },
    ],
  },
  'euphoria-glitter-tears': {
    summary:
      'Inspiré de Rue dans Euphoria, ce look culte associe une peau presque nue à des larmes dorées et pailletées qui coulent sous les yeux.',
    points: [
      {
        title: 'Larmes scintillantes',
        text: 'Un voile or-rose sous le ras inférieur prolongé de coulées dorées, paillettes festival et cristaux en cascade sur le haut des joues.',
      },
      {
        title: 'Peau fraîche et bouche miroir',
        text: 'Un anticernes ciblé, un blush crème rosé très fondu, des cils naturels au mascara brun et un baume rosé rehaussé de gloss clair.',
      },
    ],
  },
  'euphoria-neon-liner': {
    summary:
      'Inspiré de Jules dans Euphoria, ce maquillage graphique marie un fard pastel lumineux à des traits de liner néon étirés et flottants.',
    points: [
      {
        title: 'Tracé graphique et néon',
        text: 'Une pointe fine au coin interne, une aile étirée œil ouvert et une ligne flottante dans le creux, illuminées d’accents néon UV et d’étoiles.',
      },
      {
        title: 'Teint frais et bouche glossy',
        text: 'Un teint lumineux rehaussé d’un blush pêche et d’un enlumineur champagne, équilibré par des cils allongés et des lèvres rosées brillantes.',
      },
    ],
  },
  'euphoria-rhinestone-cat': {
    summary:
      'Inspiré de Maddy dans Euphoria, cet œil de chat dramatique mêle prune fumé, liner noir affûté et constellation de strass sous l’arcade.',
    points: [
      {
        title: 'Cat-eye prune & strass',
        text: 'Un dégradé prune et noir étiré vers la tempe, souligné d’un liner noir intense, de paillettes argent-violet et de strass cristal le long du creux.',
      },
      {
        title: 'Sculpture et bouche dessinée',
        text: 'Un teint velouté structuré au contour et au blush prune, des sourcils nets, des cils œil de biche et des lèvres dessinées au crayon brun.',
      },
    ],
  },
  'euphoria-chrome-pearls': {
    summary:
      'Inspiré de Cassie dans Euphoria, cette nuit nacrée combine un teint poupée lumineux, un halo or-rose chromé et des perles autour du regard.',
    points: [
      {
        title: 'Halo nacré et perles',
        text: 'Des fards or-rose et ivoire lumineux doublés d’un reflet multichrome aurore et d’un collier de perles posées au ras des cils et sous l’arcade.',
      },
      {
        title: 'Fraîcheur poupée',
        text: 'Un blush crème rosé haut sur les pommettes, un liner brun délicat, des cils courbés wispy et des lèvres rosées très brillantes.',
      },
    ],
  },
  'eclats-de-verre': {
    summary:
      'Inspiré des paillettes rendues en temps réel, ce look fait briller la peau comme du verre : éclats fins, reflet irisé mouillé et strass.',
    points: [
      {
        title: 'Éclats et reflet de verre',
        text: 'Des paillettes argent-violet sur la paupière, un glass irisé sous l’œil et sur la pommette, un arc de strass cristal vers la tempe.',
      },
      {
        title: 'Motif et fraîcheur',
        text: 'Une constellation dorée au pochoir au-dessus du sourcil, une peau à peine retouchée, des cils noirs et une bouche baume + gloss.',
      },
    ],
  },
  'larmes-de-verre': {
    summary:
      'Un gros plan de paillettes de studio : un semis holographique argent qui s’allume sous les yeux, des reflets mouillés irisés et des perles en piercing.',
    points: [
      {
        title: 'Semis de paillettes',
        text: 'Un gel de verre à grosses paillettes holographiques sous les yeux, qui renvoie les lumières en traînées mouillées, et des paillettes fines sur la paupière : elles scintillent quand la tête ou la lumière bouge.',
      },
      {
        title: 'Verre et perles',
        text: 'Des traînées de glass irisé sur les pommettes, des perles au sourcil, au coin de l’œil et sur l’arête du nez. Essayez-le avec une ambiance de soirée.',
      },
    ],
  },
};

const RECIPES: readonly {
  id: string;
  label: string;
  tag?: string;
  eyelashes?: EyelashSettings;
  products: readonly string[];
}[] = [
  {
    id: 'clean-girl',
    label: 'Clean girl',
    products: [
      'anticernes-moyen',
      'bronzer-creme-chaud',
      'blush-creme-rose',
      'highlighter-champagne',
      'mascara-brun',
      'baume-teinte-rose',
      'gloss-clear',
    ],
  },
  {
    id: 'smoky',
    label: 'Smoky classique',
    products: ['fard-chocolat', 'fard-noir', 'fard-beige-rose', 'khol-noir', 'mascara-noir', 'rouge-nude'],
  },
  {
    id: 'old-hollywood',
    label: 'Old Hollywood',
    products: [
      'fond-teint-dore',
      'poudre-libre-transparente',
      'contour-creme-froid',
      'blush-rose',
      'fard-beige-rose',
      'fard-taupe',
      'crayon-sourcils-brun-fonce',
      'eyeliner-creme-noir',
      'fard-noir',
      'mascara-noir',
      'crayon-levres-rouge',
      'lipstick-carmin',
    ],
  },
  {
    id: 'latte',
    label: 'Latte',
    products: [
      'bronzer-creme-chaud',
      'fard-caramel',
      'fard-chocolat',
      'fard-bronze',
      'bronzer-poudre-terre',
      'highlighter-dore',
      'mascara-brun',
      'crayon-levres-brun',
      'rouge-brun-cacao',
      'gloss-clear',
    ],
  },
  {
    id: 'soft-glam',
    label: 'Soft glam',
    products: [
      'fond-teint-dore',
      'anticernes-moyen',
      'contour-creme-froid',
      'blush-creme-baie',
      'highlighter-champagne',
      'fard-chocolat',
      'fard-or-rose',
      'eyeliner-creme-noir',
      'mascara-noir',
      'crayon-levres-nude',
      'rouge-nude',
      'gloss-clear',
    ],
  },
  {
    id: 'douyin',
    label: 'Douyin',
    eyelashes: { upper: { style: 'wispy', density: 0.7, length: 1.05, curl: 1.15 } },
    products: [
      'fond-teint-clair',
      'blush-rose',
      'fard-beige-rose',
      'fard-prune',
      'anticernes-clair',
      'fard-or-rose',
      'eyeliner-creme-brun',
      'rouge-nude',
      'encre-levres-baie',
      'gloss-clear',
    ],
  },
  {
    id: 'euphoria-glitter-tears',
    label: 'Euphoria · Larmes pailletées',
    tag: 'Série Euphoria · inspiration Rue',
    products: [
      'anticernes-moyen',
      'blush-creme-rose',
      'highlighter-champagne',
      'fard-or-rose',
      'highlighter-dore',
      'mascara-brun',
      'baume-teinte-rose',
      'gloss-clear',
    ],
  },
  {
    id: 'euphoria-neon-liner',
    label: 'Euphoria · Liner graphique',
    tag: 'Série Euphoria · inspiration Jules',
    eyelashes: { upper: { style: 'full', density: 1.05, length: 1.15, curl: 1.1 } },
    products: [
      'anticernes-clair',
      'blush-peche',
      'highlighter-champagne',
      'fard-or-rose',
      'fard-ivoire',
      'eyeliner-creme-noir',
      'mascara-noir',
      'baume-teinte-rose',
      'gloss-clear',
    ],
  },
  {
    id: 'euphoria-rhinestone-cat',
    label: 'Euphoria · Cat-eye & éclats',
    tag: 'Série Euphoria · inspiration Maddy',
    eyelashes: { upper: { style: 'cat-eye', density: 1.15, length: 1.2, curl: 1.15 } },
    products: [
      'fond-teint-dore',
      'contour-creme-froid',
      'blush-prune',
      'highlighter-champagne',
      'fard-prune',
      'fard-noir',
      'fard-ivoire',
      'crayon-sourcils-brun-fonce',
      'eyeliner-creme-noir',
      'mascara-noir',
      'crayon-levres-brun',
      'rouge-nude',
      'gloss-clear',
    ],
  },
  {
    id: 'euphoria-chrome-pearls',
    label: 'Euphoria · Nuit nacrée',
    tag: 'Série Euphoria · inspiration Cassie',
    eyelashes: { upper: { style: 'wispy', density: 0.9, length: 1.15, curl: 1.25 } },
    products: [
      'fond-teint-clair',
      'blush-creme-rose',
      'highlighter-champagne',
      'fard-beige-rose',
      'fard-or-rose',
      'fard-ivoire',
      'eyeliner-creme-brun',
      'mascara-noir',
      'baume-teinte-rose',
      'gloss-clear',
    ],
  },
  {
    id: 'eclats-de-verre',
    label: 'Éclats de verre',
    tag: 'Atelier FX · paillettes et glass irisé',
    products: [
      'anticernes-clair',
      'blush-creme-rose',
      'highlighter-champagne',
      'fard-beige-rose',
      'mascara-noir',
      'baume-teinte-rose',
      'gloss-clear',
    ],
  },
  {
    id: 'larmes-de-verre',
    label: 'Larmes de verre',
    tag: 'Atelier FX · semis de paillettes',
    products: [
      'anticernes-clair',
      'blush-creme-rose',
      'highlighter-champagne',
      'fard-beige-rose',
      'mascara-noir',
      'baume-teinte-rose',
      'gloss-clear',
    ],
  },
];

export const LOOK_STYLES: readonly LookStyle[] = RECIPES.map(recipe => ({
  ...(recipe.eyelashes && { eyelashes: recipe.eyelashes }),
  ...(recipe.tag && { tag: recipe.tag }),
  id: recipe.id,
  label: recipe.label,
  ...TEXTS[recipe.id]!,
  products: recipe.products.filter(id => !!catalogEntry(id)),
  steps: recipe.products.map(product => ({ product })),
}));
export const styleProductLabel = (id: string) => catalogEntry(id)!.product.label;

export type { Carnation };
export const CARNATION_LABELS: Record<Carnation, string> = CARNATION_NAMES;
export const carnationOf = faceCarnation;
/** Produit de la recette remplacé par sa teinte pour la carnation (fond de teint, fards, contour, blush, nude…). */
export const carnationProduct = (id: string, carnation: Carnation) => CARNATION_SUBSTITUTES[carnation]?.[id] ?? id;
/** Produits d'un style pour un visage, sans doublon, dans l'ordre de la recette ; la teinte propre d'une étape passe avant la table. */
export const styleProducts = (style: LookStyle, face: string | undefined) => {
  const carnation = carnationOf(face);
  return [
    ...new Set(style.steps.map(step => step.shades?.[carnation] ?? carnationProduct(step.product, carnation))),
  ].filter(id => !!catalogEntry(id));
};

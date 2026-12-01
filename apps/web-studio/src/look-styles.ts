import recipes from './data/look-templates.json';
import { isEyelashStyle, type EyelashSettings } from './eyelash-styles';
import { catalogEntry } from '../../../packages/domain/src/catalog';

/** Styles de maquillage connus : explication, et produits du catalogue dans l'ordre de la recette. Guide d'interface, hors look et hors projet. */
export interface LookStyle {
  eyelashes?: EyelashSettings;
  id: string;
  label: string;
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
};
export const LOOK_STYLES: readonly LookStyle[] = recipes.templates.map(template => {
  const upper = template.eyelashes?.upper;
  return {
    ...(upper && isEyelashStyle(upper.style) && { eyelashes: { upper: { ...upper, style: upper.style } } }),
    id: template.id,
    label: template.label,
    ...TEXTS[template.id]!,
    // Un produit sert parfois à plusieurs gestes : il n'apparaît qu'une fois, à sa première étape.
    products: [...new Set(template.steps.map(step => step.product))].filter(id => !!catalogEntry(id)),
    steps: template.steps.map(step => ({
      product: step.product,
      ...('shades' in step && { shades: step.shades as Record<string, string> }),
    })),
  };
});
export const styleProductLabel = (id: string) => catalogEntry(id)!.product.label;

/** Carnation d'un visage, mesurée au rendu (clarté de la pommette nue) ; table dans look-templates.json. */
export type Carnation = 'claire' | 'moyenne' | 'foncee' | 'tres-foncee';
const CARNATIONS = recipes.carnations as {
  faces: Record<string, Carnation>;
  substitutes: Partial<Record<Carnation, Record<string, string>>>;
};
export const CARNATION_LABELS: Record<Carnation, string> = {
  claire: 'peau claire',
  moyenne: 'peau moyenne',
  foncee: 'peau foncée',
  'tres-foncee': 'peau très foncée',
};
export const carnationOf = (face: string | undefined): Carnation => CARNATIONS.faces[face ?? ''] ?? 'moyenne';
/** Produit de la recette remplacé par sa teinte pour la carnation (fond de teint, fards, contour, blush, nude…). */
export const carnationProduct = (id: string, carnation: Carnation) => CARNATIONS.substitutes[carnation]?.[id] ?? id;
/** Produits d'un style pour un visage, sans doublon, dans l'ordre de la recette ; la teinte propre d'une étape passe avant la table. */
export const styleProducts = (style: LookStyle, face: string | undefined) => {
  const carnation = carnationOf(face);
  return [
    ...new Set(style.steps.map(step => step.shades?.[carnation] ?? carnationProduct(step.product, carnation))),
  ].filter(id => !!catalogEntry(id));
};

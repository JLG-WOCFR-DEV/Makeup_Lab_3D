import { catalogEntry } from '../../../packages/domain/src';
import type { WorkflowStepId } from './workflow-steps';

export const STEP_HELP: Record<WorkflowStepId, string> = {
  face: 'Choisissez le visage qui servira de modèle, puis ajustez ses traits et sa peau. Ces réglages préparent le personnage avant de le maquiller.',
  hair: 'La coupe et la couleur encadrent le visage et changent son allure. Choisissez-les ici pour voir comment elles accompagnent votre maquillage.',
  lashes:
    'Réglez la forme, la longueur et la couleur des cils du personnage, en haut et en bas. Pour les maquiller au goupillon, passez ensuite à Mascara.',
  brows:
    'Choisissez la forme et la couleur naturelle des sourcils, qui encadrent le regard. L’étape Crayon & gel permet ensuite de les maquiller.',
  jewelry:
    'Essayez des boucles d’oreilles et des piercings pour compléter le visage. Choisissez d’abord leur emplacement, puis le modèle.',
  styles:
    'Explorez six façons de maquiller le visage, illustrées par des images de référence. Ouvrez le visage déjà maquillé pour le retoucher, ou préparez les produits dans votre étude.',
  complexion:
    'Le teint sert à unifier la peau et à atténuer les différences de couleur. Posez le fond de teint sur le visage et les correcteurs seulement aux endroits à corriger.',
  sculpt:
    'Jouez avec la couleur, l’ombre et la lumière pour souligner les reliefs. Blush sur les joues, contour dans les creux et highlighter sur les points saillants.',
  'brow-makeup':
    'Le crayon comble les espaces et dessine les sourcils. Le gel appliqué au goupillon aide à les coiffer et à accentuer leur couleur.',
  eyes: 'Les fards colorent les paupières ; le liner et le khôl soulignent le contour des yeux. Commencez léger, puis estompez les limites pour un dégradé doux.',
  mascara:
    'Le mascara colore les cils pour rendre le regard plus marqué. Passez le goupillon près de leur racine vers les pointes ; les faux cils donnent une autre forme au regard.',
  lips: 'Le crayon précise le contour, le rouge ou l’encre apporte la couleur, et le gloss ajoute de la brillance. Ces produits se posent sur les lèvres.',
  makeup:
    'Retrouvez tous les produits de l’étude et leurs outils. Choisissez un produit, puis posez-le sur la zone du visage indiquée dans son aide.',
  lighting:
    'Choisissez l’ambiance lumineuse, orientez la lumière principale en direct et ajustez la température (Kelvin) et l’exposition. Ces réglages changent la présentation sans modifier le maquillage.',
  render:
    'Réglez la qualité de l’image, les contours des zones, les pigments et les vues techniques. Ces choix changent l’affichage sans ajouter de produit sur le visage.',
};
export const COLLECTION_HELP: Record<string, string> = {
  complexion: STEP_HELP.complexion,
  powders:
    'Les poudres peuvent matifier, réchauffer ou sculpter le visage. Le bronzer apporte une chaleur dorée, le contour crée des ombres et l’highlighter attire la lumière.',
  blush:
    'Le blush donne une touche de couleur et de fraîcheur aux joues. Posez-le sur les pommettes, puis estompez vers les tempes.',
  eyes: STEP_HELP.eyes,
  brows: STEP_HELP['brow-makeup'],
  mascara: STEP_HELP.mascara,
  lashes:
    'Les faux cils changent la densité et la silhouette du regard. Choisissez un modèle, puis ajustez les cils du haut et du bas dans l’étape Cils.',
  lipstick:
    'Le rouge à lèvres colore la bouche ; l’encre donne un effet de couleur plus léger. Suivez le contour naturel et répartissez la couleur sur les deux lèvres.',
  gloss:
    'Le gloss apporte un reflet brillant et le baume un fini doux sur les lèvres. Le crayon aide à définir leur bord avant la couleur.',
  brushes:
    'Choisissez un outil adapté au produit : large pour le teint, petit pour les détails, goupillon pour les cils. Sa taille règle la largeur de la trace.',
  kit: 'La trousse rassemble les produits déjà disponibles dans votre étude. Sélectionnez-en un pour reprendre sa pose ou ajoutez une teinte depuis les collections.',
};
const PRODUCT_HELP: readonly [RegExp, string][] = [
  [
    /^fond de teint/i,
    'Il unifie la couleur de la peau. Étalez une couche légère sur le visage, puis ajoutez-en localement si nécessaire.',
  ],
  [
    /^anticernes/i,
    'Il atténue la couleur des cernes et éclaire le dessous des yeux. Posez-en peu sous l’œil, puis fondez les bords avec le teint.',
  ],
  [
    /^correcteur/i,
    'Il neutralise une différence de couleur avant le fond de teint : par exemple, le vert atténue visuellement les rougeurs. Appliquez-le seulement sur la petite zone à corriger.',
  ],
  [
    /^base paupières/i,
    'Elle prépare une couleur de fond uniforme avant les fards. Appliquez une fine couche sur la paupière mobile.',
  ],
  [
    /^base enlumineur/i,
    'Elle apporte un fond lumineux sous le maquillage. Déposez-la légèrement sur les pommettes et les autres reliefs que vous souhaitez éclairer.',
  ],
  [
    /^base de teint/i,
    'Elle prépare un fond léger avant le fond de teint. Répartissez-la sur la peau du visage en couche fine.',
  ],
  [/^blush/i, COLLECTION_HELP.blush!],
  [
    /^bronzer|^poudre bronzante/i,
    'Le bronzer donne une impression de teint réchauffé par le soleil. Balayez légèrement le haut des joues, les tempes et le bord du front.',
  ],
  [
    /^contouring/i,
    'Le contour crée une ombre douce pour souligner les reliefs. Posez-le dans le creux sous les pommettes ou le long de la mâchoire, puis estompez.',
  ],
  [
    /^highlighter/i,
    'Cet enlumineur attire la lumière sur les reliefs. Déposez-en peu sur le haut des pommettes, le coin interne des yeux ou l’arc au-dessus des lèvres.',
  ],
  [
    /^poudre/i,
    'La poudre atténue la brillance pour un fini plus mat. Appliquez-en légèrement sur le front, le nez et le menton, ou les zones trop brillantes.',
  ],
  [
    /^fard/i,
    'Le fard apporte couleur et profondeur aux paupières. Une teinte claire éclaire le centre ou le coin interne ; une teinte foncée souligne le creux et le coin externe.',
  ],
  [
    /^eyeliner/i,
    'Le liner dessine une ligne précise qui souligne le regard. Tracez-le au ras des cils supérieurs, avec une petite virgule au coin externe si vous le souhaitez.',
  ],
  [
    /^crayon khôl/i,
    'Le khôl souligne le contour de l’œil avec un trait plus doux que le liner. Dans le studio, posez-le sur la peau au ras des cils puis estompez si souhaité.',
  ],
  [/^mascara/i, STEP_HELP.mascara],
  [
    /^crayon sourcils/i,
    'Le crayon aide à remplir les espaces et à définir la forme des sourcils. Dessinez de petits traits dans le sens des poils.',
  ],
  [
    /^gel sourcils/i,
    'Le gel coiffe et colore les sourcils. Passez le goupillon dans le sens des poils, légèrement vers le haut pour les relever.',
  ],
  [
    /^crayon.*lèvres/i,
    'Le crayon précise le bord de la bouche et guide la pose du rouge. Suivez le contour naturel des lèvres avec un trait fin.',
  ],
  [
    /^rouge/i,
    'Le rouge à lèvres apporte la couleur principale de la bouche. Remplissez les deux lèvres en suivant leur contour, du centre vers les coins.',
  ],
  [
    /^encre/i,
    'L’encre colore les lèvres avec un effet plus diffus. Posez-la au centre puis étirez vers les bords pour un dégradé.',
  ],
  [
    /^gloss/i,
    'Le gloss donne un reflet brillant aux lèvres. Posez-le seul ou par-dessus la couleur, en insistant au centre pour accentuer le relief.',
  ],
  [
    /^baume/i,
    'Le baume donne aux lèvres un fini doux, parfois légèrement teinté. Répartissez-le sur les deux lèvres pour un effet discret.',
  ],
];
export function productHelp(id: string): { label: string; text: string } | undefined {
  const entry = catalogEntry(id);
  if (!entry) return undefined;
  const text = PRODUCT_HELP.find(([pattern]) => pattern.test(entry.kind))?.[1];
  return text ? { label: entry.kind, text } : undefined;
}

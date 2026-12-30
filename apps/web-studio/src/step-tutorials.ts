import type { Tool } from './studio-types';
import type { ViewAngle } from './shortcuts';
import { neighbourStep, type WorkflowStepId } from './workflow-steps';

/**
 * Tutoriels pas à pas des étapes du parcours, pour qui ne connaît ni le maquillage ni le studio.
 * Guide d'interface : hors MakeupLook, hors projet. Les conseils de maquillage viennent de
 * `knowledge/maquillage/` (teint, yeux, lèvres et sourcils, leçons) ; le rendu du studio n'est pas une mesure.
 * Une action de pas ne fait que préparer l'interface (cadrage de caméra, outil Rotation) : jamais de dépôt,
 * jamais de modification de l'étude.
 */
export type TutorialAction =
  | { kind: 'view'; view: ViewAngle; label: string }
  | { kind: 'tool'; tool: Extract<Tool, 'orbit'>; label: string };
export interface TutorialPage {
  title: string;
  /** Paragraphes courts, au vouvoiement comme les aides existantes. */
  text: readonly string[];
  /** Outils nommés dans ce pas (vérifiés par les tests). */
  tools?: readonly Tool[];
  /** Produits du catalogue cités par leur type (vérifiés par les tests). */
  products?: readonly string[];
  action?: TutorialAction;
}
export interface StepTutorial {
  pages: readonly TutorialPage[];
}

const turn: TutorialPage = {
  title: 'Tourner et cadrer le visage',
  text: [
    'Clic droit maintenu, ou Espace maintenu avec le clic gauche, fait tourner le visage. Sur un écran tactile, glissez avec deux doigts. La molette ou le pincement rapproche la caméra.',
    'Les boutons de vue sous le visage (Face, ¾ droit, ¾ gauche, Lèvres, Bouche, Yeux, Cou) cadrent directement une zone. L’outil Rotation fait tourner le visage au clic gauche, sans rien déposer.',
  ],
  tools: ['orbit'],
  action: { kind: 'tool', tool: 'orbit', label: 'Choisir l’outil Rotation' },
};
const undo = (mistakes: string): TutorialPage => ({
  title: 'Erreurs fréquentes',
  text: [
    mistakes,
    'Un geste raté s’annule avec la flèche Annuler, en bas à droite de la scène, ou Cmd/Ctrl + Z. L’outil Effacer retire la matière là où vous passez. Changer d’étape n’efface rien.',
  ],
  tools: ['erase'],
});

const TUTORIALS: Record<WorkflowStepId, StepTutorial> = {
  face: {
    pages: [
      {
        title: 'À quoi sert cette étape',
        text: [
          'Vous choisissez ici la personne à maquiller. Rien n’est encore maquillé : cette étape prépare le modèle, comme un portrait avant le pinceau.',
        ],
      },
      {
        title: 'Choisir un personnage',
        text: [
          'Dans le panneau de droite, cliquez sur un des visages proposés. Le studio le charge en quelques secondes ; votre maquillage déjà posé est conservé.',
        ],
      },
      {
        title: 'Ajuster les traits',
        text: [
          '« Modifier le visage » propose des formes toutes prêtes pour les yeux, la bouche, le nez ou le contour, et « Ajuster finement » des curseurs. « Forme d’origine » remet tout à zéro.',
          'Les réglages Yeux, Peau, Taches de rousseur et Vitiligo changent l’apparence de la peau et des iris, sans toucher au maquillage.',
        ],
      },
      { ...turn, action: { kind: 'view', view: 'right', label: 'Voir de ¾ droit' } },
      {
        title: 'Et si je me trompe ?',
        text: [
          'Les flèches propres à l’éditeur du visage annulent ou rétablissent une modification de forme. Vous pouvez revenir à cette étape à tout moment depuis le rail de gauche.',
        ],
      },
    ],
  },
  hair: {
    pages: [
      {
        title: 'À quoi sert cette étape',
        text: [
          'La coupe encadre le visage et change l’effet du maquillage. Elle ne fait pas partie du maquillage : vous pouvez la changer à tout moment.',
        ],
      },
      {
        title: 'Choisir une coupe',
        text: [
          'Dans le panneau de droite, cliquez sur une vignette : courts, mi-longs, longs ou attachés. « Sans cheveux » dégage le front et les oreilles pour maquiller plus facilement.',
        ],
      },
      {
        title: 'Choisir la couleur',
        text: [
          'Dans le groupe Cheveux, choisissez une teinte. Les autres curseurs règlent la densité et les reflets ; « Valeurs des cheveux » revient aux réglages d’origine.',
        ],
      },
      { ...turn, action: { kind: 'view', view: 'left', label: 'Voir de ¾ gauche' } },
    ],
  },
  lashes: {
    pages: [
      {
        title: 'À quoi sert cette étape',
        text: [
          'Vous réglez ici les cils naturels du personnage : leur forme, leur longueur et leur couleur. Le maquillage des cils se fait ensuite à l’étape Mascara.',
        ],
      },
      {
        title: 'Cils du haut et du bas',
        text: [
          'Les groupes « Cils du haut » et « Cils du bas » se règlent séparément : style, longueur, épaisseur, densité, courbure et couleur.',
          'Commencez par le style, puis ajustez la longueur. « Proportions du haut » et « Proportions du bas » remettent chaque rangée à 100 %.',
        ],
      },
      { ...turn, action: { kind: 'view', view: 'eyes', label: 'Cadrer les yeux' } },
    ],
  },
  brows: {
    pages: [
      {
        title: 'À quoi sert cette étape',
        text: [
          'Les sourcils encadrent le regard. Ici, vous choisissez leur forme et leur couleur naturelles ; le crayon et le gel viennent plus tard, à l’étape Crayon & gel.',
        ],
      },
      {
        title: 'Choisir la forme et la couleur',
        text: [
          'Dans le groupe Sourcils, choisissez un style, puis une couleur. « Comme les cheveux » suit la teinte de la coupe choisie.',
          'Un sourcil qui finit plus bas que son départ fatigue le visage : préférez une queue au niveau du départ, ou plus haut.',
        ],
      },
      { ...turn, action: { kind: 'view', view: 'eyes', label: 'Cadrer les yeux' } },
    ],
  },
  jewelry: {
    pages: [
      {
        title: 'À quoi sert cette étape',
        text: ['Essayez des boucles d’oreilles et des piercings. Ils accompagnent le maquillage sans le modifier.'],
      },
      {
        title: 'Poser un bijou',
        text: [
          'Dans le groupe Bijoux, ouvrez un emplacement (un lobe, la narine, une arcade…), puis choisissez un modèle, son métal et sa taille. Choisir « Aucun » retire le bijou.',
        ],
      },
      { ...turn, action: { kind: 'view', view: 'right-ear', label: 'Cadrer l’oreille droite' } },
    ],
  },
  styles: {
    pages: [
      {
        title: 'À quoi sert cette étape',
        text: [
          'Vous découvrez ici six maquillages connus (clean girl, smoky, Old Hollywood…), chacun avec une image de référence et son explication derrière le bouton « ? ».',
        ],
      },
      {
        title: 'Ouvrir ou préparer un style',
        text: [
          '« Ouvrir le visage maquillé » montre un exemple déjà posé, que vous pouvez retoucher. « Préparer … produits » ajoute seulement les produits du style à votre trousse : c’est vous qui maquillez ensuite, étape par étape.',
          'L’image de référence est une illustration, pas une capture du studio.',
        ],
      },
      {
        title: 'Ensuite',
        text: [
          'Suivez les étapes du rail dans l’ordre : Teint, Sculpter, Crayon & gel, Yeux, Mascara, puis Lèvres. Chaque étape ne montre que ses produits.',
        ],
      },
    ],
  },
  complexion: {
    pages: [
      {
        title: 'À quoi sert cette étape',
        text: [
          'Le teint unifie la couleur de la peau. C’est la première couche du maquillage : les couleurs viennent ensuite par-dessus.',
        ],
      },
      {
        title: 'Choisir le produit',
        text: [
          'Dans « Les collections », choisissez une teinte de Fond de teint proche de la peau du cou, puis cliquez dessus : elle rejoint votre trousse et passe au pinceau.',
          'Le Correcteur couleur se pose avant, seulement sur une petite zone à neutraliser. L’Anticernes se pose après, en petite quantité sous l’œil.',
        ],
        products: ['fond-teint-clair', 'correcteur-vert', 'anticernes-clair'],
      },
      {
        title: 'Poser le geste',
        text: [
          'L’outil Déposer s’active quand vous choisissez une teinte. Glissez le clic gauche (ou un doigt) sur le visage, du centre (nez, joues) vers les bords.',
          'Une couche fine suffit : le fond de teint couvre dès le premier passage. N’ajoutez de matière que là où il faut couvrir.',
        ],
        tools: ['deposit'],
        action: { kind: 'view', view: 'front', label: 'Voir de face' },
      },
      {
        title: 'Fondre les bords',
        text: [
          'L’outil Estomper étire la matière déjà posée et adoucit les limites, par exemple vers la mâchoire et le cou. Passez-le sur le bord, sans insister au centre.',
        ],
        tools: ['smudge'],
      },
      turn,
      undo(
        'Une couche épaisse partout donne un effet plâtré ; une ligne nette à la mâchoire montre la limite du produit.',
      ),
    ],
  },
  sculpt: {
    pages: [
      {
        title: 'À quoi sert cette étape',
        text: [
          'On joue ici avec l’ombre, la lumière et la couleur pour souligner les reliefs du visage, sur un teint déjà posé.',
        ],
      },
      {
        title: 'Les produits',
        text: [
          'Le Contouring crème crée une ombre douce dans le creux sous la pommette. Le Bronzer poudre réchauffe le front, les tempes et le haut des joues. Le Blush poudre colore la pommette. Le Highlighter attire la lumière sur le haut de la pommette, en dernier.',
        ],
        products: ['contour-creme-froid', 'bronzer-poudre-terre', 'blush-rose', 'highlighter-champagne'],
      },
      {
        title: 'Poser le geste',
        text: [
          'Avec l’outil Déposer, commencez par très peu : un blush trop chargé fait un effet « clown ». Posez le contour large, sous l’os de la pommette, sans le descendre vers la bouche.',
          'Puis passez l’outil Estomper sur les bords : un produit de sculpture ne doit jamais garder un bord dur.',
          'Le bouton Guide du blush dessine le voile en pointillés sur les deux joues : réglez-le, puis « Tracer » le pose en une fois.',
        ],
        tools: ['deposit', 'smudge'],
        action: { kind: 'view', view: 'right', label: 'Voir de ¾ droit' },
      },
      {
        ...turn,
        text: [
          ...turn.text,
          'De trois quarts, on voit mieux le creux de la joue et la tempe. Faites les deux côtés du visage pour garder la symétrie.',
        ],
      },
      undo(
        'Un dépôt s’arrête net à la limite de sa zone (joue, teint) : posez de chaque côté de la limite, puis estompez avec le même produit.',
      ),
    ],
  },
  'brow-makeup': {
    pages: [
      {
        title: 'À quoi sert cette étape',
        text: [
          'Le crayon comble les espaces et dessine la forme des sourcils ; le gel les coiffe. Si les sourcils naturels vous conviennent, cette étape est facultative.',
        ],
      },
      {
        title: 'Le crayon',
        text: [
          'Choisissez un Crayon sourcils proche de la couleur des poils. Avec l’outil Déposer et un petit diamètre, faites de petits traits dans le sens des poils, sans tracer un bloc plein.',
        ],
        products: ['crayon-sourcils-brun'],
        tools: ['deposit'],
        action: { kind: 'view', view: 'eyes', label: 'Cadrer les yeux' },
      },
      {
        title: 'Le gel',
        text: [
          'Le Gel sourcils se pose au goupillon : glissez dans le sens des poils, légèrement vers le haut, pour les relever et les coiffer.',
        ],
        products: ['gel-sourcils-transparent'],
      },
      undo(
        'Un sourcil trop foncé ou trop épais durcit le regard ; une queue qui descend plus bas que le départ fatigue le visage.',
      ),
    ],
  },
  eyes: {
    pages: [
      {
        title: 'À quoi sert cette étape',
        text: ['Les fards colorent les paupières ; l’eyeliner et le khôl soulignent le contour de l’œil.'],
      },
      {
        title: 'Choisir et ordonner les produits',
        text: [
          'Commencez par une Base paupières, puis un Fard à paupières de transition, mat et proche de la peau mais un peu plus foncé, dans le pli. Une teinte plus foncée va ensuite au tiers externe ; une teinte claire éclaire le coin interne.',
          'L’Eyeliner crème et le Crayon khôl se posent en dernier, au ras des cils.',
        ],
        products: ['base-paupieres-beige', 'fard-taupe', 'eyeliner-creme-noir', 'khol-noir'],
      },
      {
        title: 'Poser le geste',
        text: [
          'Avec l’outil Déposer, petit diamètre, posez par couches fines : « un voile, pas une bande ». Foncé près des cils et au coin externe, plus clair vers le sourcil.',
          'Le bouton Guide du creux dessine le fondu en pointillés, du repli vers le sourcil : réglez-le, puis « Tracer » le pose en une fois.',
          'Tracez le liner œil ouvert : une aile tracée paupière fermée se déforme quand l’œil s’ouvre. Le bouton en forme d’œil, à côté d’Annuler, ouvre ou ferme les yeux.',
        ],
        tools: ['deposit'],
        action: { kind: 'view', view: 'eyes', label: 'Cadrer les yeux' },
      },
      {
        title: 'Fondre le dégradé',
        text: [
          'L’outil Estomper adoucit la limite entre deux couleurs et le bord supérieur du fard. N’estompez que le contour : l’estompeur emporte de la matière, et un cœur sombre trop estompé disparaît.',
        ],
        tools: ['smudge'],
      },
      turn,
      undo('Un fard trop haut ou sans transition fait une bande dure. Jugez toujours le résultat œil ouvert.'),
    ],
  },
  mascara: {
    pages: [
      {
        title: 'À quoi sert cette étape',
        text: [
          'Le mascara colore et épaissit les cils pour marquer le regard. Les faux cils, eux, changent leur forme.',
        ],
      },
      {
        title: 'Le geste du mascara',
        text: [
          'Choisissez un Mascara. Avec l’outil Déposer, visez les cils eux-mêmes : partez de leur racine, faites un petit zigzag, puis tirez vers les pointes. Plusieurs couches fines valent mieux qu’une seule épaisse.',
          'Le studio ne dépose le mascara que sur les cils : si rien ne se passe, rapprochez la caméra et visez un cil.',
        ],
        products: ['mascara-noir'],
        tools: ['deposit'],
        action: { kind: 'view', view: 'eyes', label: 'Cadrer les yeux' },
      },
      {
        title: 'Les cils du bas',
        text: [
          'Pour les cils du bas, une seule couche légère, un peu plus au coin externe qu’au coin interne. Trop charger les coins donne des « pattes d’araignée ».',
        ],
      },
      undo('Trop de couches agglomèrent les cils en paquets.'),
    ],
  },
  lips: {
    pages: [
      {
        title: 'À quoi sert cette étape',
        text: [
          'La bouche reçoit la couleur en dernier : crayon pour le contour, rouge pour la couleur, gloss pour la brillance.',
        ],
      },
      {
        title: 'Choisir les produits',
        text: [
          'Le Crayon contour lèvres précise le bord. Le Rouge crème apporte la couleur ; l’Encre à lèvres donne un effet plus léger. Le Gloss transparent ajoute un reflet, toujours en dernier.',
        ],
        products: ['crayon-levres-nude', 'lipstick-carmin', 'encre-levres-baie', 'gloss-clear'],
      },
      {
        title: 'Poser le geste',
        text: [
          'Avec l’outil Déposer, suivez d’abord le contour naturel. Puis remplissez les deux lèvres avec le rouge, du centre vers les coins, jusqu’aux commissures : aucune bande de peau nue ne doit rester.',
          'Le bouton Guide des lèvres dessine le contour en pointillés : réglez-le, puis « Tracer » le pose en une fois.',
          'Le gloss se pose seulement au centre de la lèvre inférieure : un autre produit posé par-dessus l’atténuerait.',
        ],
        tools: ['deposit'],
        action: { kind: 'view', view: 'mouth-front', label: 'Cadrer la bouche' },
      },
      {
        ...turn,
        text: [
          ...turn.text,
          'Le bouton Bouche passe de face à ¾ gauche puis ¾ droit : utile pour atteindre chaque commissure.',
        ],
        action: { kind: 'view', view: 'mouth-left', label: 'Bouche · ¾ gauche' },
      },
      undo(
        'Un trait qui déborde nettement du bord naturel fait tomber la bouche ; un rouge qui s’arrête au milieu laisse l’arc nu.',
      ),
    ],
  },
  makeup: {
    pages: [
      {
        title: 'À quoi sert cet écran',
        text: [
          'Tous les produits de l’étude sont réunis ici. Pour débuter, préférez le parcours étape par étape du rail de gauche.',
        ],
      },
      {
        title: 'Poser un produit',
        text: [
          'Choisissez un produit, puis glissez sur le visage avec l’outil Déposer. L’outil Estomper fond les bords.',
        ],
        tools: ['deposit', 'smudge'],
        action: { kind: 'view', view: 'front', label: 'Voir de face' },
      },
      turn,
      undo('Un produit trop chargé se corrige plus facilement en annulant qu’en ajoutant du teint par-dessus.'),
    ],
  },
  lighting: {
    pages: [
      {
        title: 'À quoi sert cette étape',
        text: [
          'L’éclairage change l’ambiance et la direction de la lumière sur le visage pour vérifier vos couleurs sous différents jours, sans modifier le maquillage.',
        ],
      },
      {
        title: 'Orienter la lumière en direct',
        text: [
          'Glissez le point lumineux sur le dôme de direction pour déplacer la source principale : ses ombres, sa lumière douce et ses reflets la suivent. Le raccourci L ouvre aussi ce contrôle à tout moment.',
          'Le bouton Rétablir revient à la direction, à la douceur et au débouchage d’origine de l’ambiance choisie.',
          'Ombres du visage ajoute l’ombre du nez, de la lèvre et du menton. Douceur agrandit ou réduit la source ; Débouchage place un réflecteur ou un panneau noir en face d’elle.',
          'Voir en noir et blanc aide à juger les ombres et les contrastes. Les couleurs reviennent en quittant l’étape.',
        ],
      },
      {
        title: 'Ambiance, température et exposition',
        text: [
          'Choisissez une ambiance (Ring light, plein soleil, flash de téléphone ou soirée), puis ajustez la température en Kelvin et l’exposition si besoin.',
          'Le rendu reste une approximation visuelle : il ne remplace pas une mesure colorimétrique réelle.',
        ],
        action: { kind: 'view', view: 'front', label: 'Voir de face' },
      },
    ],
  },
  render: {
    pages: [
      {
        title: 'À quoi sert cette étape',
        text: [
          'Le rendu règle la qualité d’affichage, les zones et les vues techniques, sans jamais modifier le maquillage.',
        ],
      },
      {
        title: 'Graphismes et pigments',
        text: [
          'Graphismes règle la qualité de l’image : baissez-la si le studio est lent. Pigments change la façon dont les couleurs se mélangent à l’écran. Pour la lumière, utilisez l’étape dédiée Éclairage.',
        ],
      },
      {
        title: 'Revenir au maquillage',
        text: ['Quand l’image vous convient, revenez à une étape du rail pour continuer.'],
        action: { kind: 'view', view: 'front', label: 'Voir de face' },
      },
    ],
  },
};

export const stepTutorial = (id: WorkflowStepId): StepTutorial => TUTORIALS[id];
/** Étape conseillée après celle-ci : la suivante du parcours, puis le rendu à la fin, sauf pour le rendu lui-même. */
export function nextTutorialStep(id: WorkflowStepId): WorkflowStepId | null {
  if (id === 'render') return null;
  if (id === 'makeup') return 'complexion';
  return neighbourStep(id, 1) ?? 'render';
}

export { rememberTutorial, seenTutorials } from './tutorial-preferences';

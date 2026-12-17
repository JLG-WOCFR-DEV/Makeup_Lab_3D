# Humanoit — cinq pistes pour Makeup Lab 3D

Étude du [code de Humanoit au 17 décembre](https://github.com/azakhary/humanoit/tree/145c1e0557a92fff7ed58e0eb40dbeb64a8419ed). Aucun code, fichier de personnage, modèle ou média intégré. Les gains proposés restent à mesurer.

## 1. Guider la pointe du liner · essai OP-15

[Le tracé des yeux](https://github.com/azakhary/humanoit/blob/145c1e0557a92fff7ed58e0eb40dbeb64a8419ed/src/portrait/paint-eyes.js) construit séparément la poudre et le trait, atténue le pigment avant la muqueuse et affine la pointe vers la tempe. Ses coordonnées dépendent de son atlas. Les reporter directement sur nos avatars décalerait le trait.

Partir des repères canoniques de la paupière et du conseil existant dans [eye-shape-advice.ts](../apps/web-studio/src/eye-shape-advice.ts). Proposer trois poignées, départ, hauteur du trait et pointe. Afficher le guide sans déposer de matière, puis passer par le pinceau habituel à la validation. Le mélange, les limites de région et l’historique gardent ainsi leur rôle.

**Critère de choix.** Comparer main levée avec loupe et guide sur les mêmes yeux, ouverts puis fermés, y compris un pli couvert. Relever le temps, les reprises et les dépôts interdits. Exiger zéro dépôt interdit et une seule annulation. Comparer aussi les tâches mélange et recette prévues par OP-15 avant de choisir l’extension.

## 2. Brosser les seuls poils visibles · essai isolé

[La sélection de mèches](https://github.com/azakhary/humanoit/blob/145c1e0557a92fff7ed58e0eb40dbeb64a8419ed/src/hair-studio/lock-picker.js) conserve la profondeur du premier plan par cellule de deux pixels pendant un geste. Les mèches exclues de l’édition occultent quand même celles du dessous. [Les ciseaux](https://github.com/azakhary/humanoit/blob/145c1e0557a92fff7ed58e0eb40dbeb64a8419ed/src/hair-studio/brush.js) traitent la bande parcourue entre deux positions du pointeur.

Tester cette sélection sur un goupillon de sourcils, devant deux rangées superposées, avant toute extension aux cheveux. Comparer à [GroomSystem](../apps/web-studio/src/groom-system.ts) à 30 et 120 échantillons par seconde. Mesurer les poils cachés touchés, les manques sur le trajet et le coût au premier appui. Un filtre dépendant de la caméra ne doit jamais changer le rejeu d’un ancien geste. Garder la première étude en aperçu jusqu’à disposer d’une sélection reproductible.

## 3. Suggérer des sourcils depuis une photo · après OP-12

[Le calage des sourcils](https://github.com/azakhary/humanoit/blob/145c1e0557a92fff7ed58e0eb40dbeb64a8419ed/src/app/auto-align/fit-brows.js) vérifie la vue de face, le cadrage et la visibilité des bords avant de chercher un ajustement. Sur une photo choisie pour cet usage, classer localement les [15 styles disponibles](../apps/web-studio/src/brows.ts) par largeur, hauteur de l’arc et pente. Proposer deux choix à confirmer. Si une frange masque les repères ou si le visage est de profil, conserver la sélection manuelle. Ne stocker ni photo ni repères dans le projet. Vérifier le gel sur les styles larges avec le rattachement actuel des poils.

## 4. Déplacer un trait du visage au doigt

[Le solveur de sculpture](https://github.com/azakhary/humanoit/blob/145c1e0557a92fff7ed58e0eb40dbeb64a8419ed/src/head/sculpt.js) pondère les points fixes et réutilise la même factorisation pendant un glisser. Essayer une poignée sur la commissure des lèvres dans [FaceEditor](../apps/web-studio/src/FaceEditor.tsx), avec les paramètres locaux de [face-shape.ts](../apps/web-studio/src/face-shape.ts). Mesurer les mouvements involontaires du nez et des paupières. Conserver les curseurs accessibles, les UV et le retour exact à la valeur de départ. Le modèle local reste distinct du DNA d’Epic.

## 5. Varier les iris et les franges de cils

[Les fibres d’iris](https://github.com/azakhary/humanoit/blob/145c1e0557a92fff7ed58e0eb40dbeb64a8419ed/src/portrait/iris-fibres.js) utilisent des motifs déterministes en 512². [Les cils](https://github.com/azakhary/humanoit/blob/145c1e0557a92fff7ed58e0eb40dbeb64a8419ed/src/portrait/lash-coverage.js) séparent les profils supérieur et inférieur. Tester d’abord un unique motif chargé à la demande dans le matériau de l’œil, avec nos couleurs, la cornée et l’hétérochromie. Mesurer la mémoire et le scintillement en mouvement avant de multiplier les variantes.

## Périmètre de réutilisation

Le [parcours de démarrage](https://github.com/azakhary/humanoit/tree/145c1e0557a92fff7ed58e0eb40dbeb64a8419ed#run-locally) demande un Companion local sur ordinateur. Cette dépendance compliquerait notre usage mobile. Garder le studio WebGPU autonome et le modèle de film existant. D’après [les licences du dépôt](https://github.com/azakhary/humanoit/blob/145c1e0557a92fff7ed58e0eb40dbeb64a8419ed/LICENSES.md), la licence MIT couvre le code original, la documentation et trois textures Soft Porcelain v1. Les autres ressources et composants tiers ont leurs propres conditions. Conserver les notices en cas de reprise de code.

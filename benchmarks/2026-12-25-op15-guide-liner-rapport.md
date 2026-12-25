# OP-15 — guide de liner (`liner-guide-v1`)

25 décembre 2026. Une seule extension choisie, comme le demande la feuille de route : le **guide de liner**.

## Décision

| Tâche | Constat | Suite |
|---|---|---|
| Réussir un liner | À main levée, écart moyen de 0,2 à 0,4 mm, mais le stabilisateur « Précis » coupe la pointe de l'aile de plus de 3 mm (souris 3,26 mm, doigt 3,34 mm). Refaire la même aile sur l'autre œil n'est pas guidé. | **Retenu** |
| Refaire un mélange | Le mélange devient un produit normal ; ses proportions ne sont plus consultables ensuite (lecture du code). | Reporté |
| Transmettre une recette | Possible par `.makeup` et par le rejeu, sans fiche lisible (lecture du code). | Reporté |

La main de l'essai est synthétique (`scripts/op15-liner-trial.mjs`). **Aucun essai avec une personne n'a été fait.**

## Ce qui est livré

- Étape Yeux, bouton « Guide de liner » (aussi dans ⌘K). Trois points par œil : début, épaisseur, pointe. Aperçu en pointillés qui suit la paupière ; rien n'est posé avant « Tracer ».
- Trois formes : Naturel, Classique, Félin. Quatre réglages en millimètres et en degrés, les deux yeux ensemble ou un seul, copie d'un œil sur l'autre.
- Contrôle œil fermé, puis « Retracer » remplace le trait précédent.
- Un tracé = un seul appui dans l'historique : un seul Annuler le retire.
- Gestes ordinaires dans l'étude : aucun changement de format, ni de solveur. Préférence `makeup-lab.liner-guide.v1`, hors look et projet.

Les longueurs sont lues sur la peau au repos, pas dans l'atlas : celui-ci étire la paupière de 400 à 3 000 mm par unité, contre 210 ailleurs. Une épaisseur constante dans l'atlas donnait 1 à 14 mm sur la peau.

## Contrôles

Seuils proposés dans ce lot. Moteur : `scripts/op15-guide-drive.mjs`. Interface : `scripts/op15-guide-ui-drive.mjs`.

| Contrôle | Résultat |
|---|---|
| Écart médian entre forme et dépôt, neuf visages × trois formes (≤ 0,6 mm) | validé, 0,2 à 0,5 mm |
| Épaisseur demandée sur la paupière (± 0,6 mm) | validé, 27/27 |
| Pointe posée (± 1,5 mm) | validé, 27/27 |
| Trait continu, aile non fendue, yeux ouverts et fermés | validé, 27/27 |
| Aile à la longueur demandée (± 0,5 mm) | **en échec sur Lani, Naturel, œil droit** : 2,9 mm au lieu de 4 ; 26/27 |
| GPU WebGPU, Neutre | validé, mêmes écarts que le CPU |
| Annulation unique, rétablissement identique, côtés indépendants, reprise, verrou de calque | validé |
| Interface bureau GPU 1440 × 900 et mobile CPU 390 × 844 | validé, 19/19 chacun |
| Mise en page, visage masqué | vue ; encoche au coin comblée, pointes ramenées dans l'écran mobile, « Tracer » toujours visible |
| Tests rapides | validé, 1 957 passés, 1 ignoré |
| Tests lents `avatar-surface` et `anatomy` | validé, 131 |
| Autres tests lents (cheveux, bijoux, sourcils) | non exécuté, code non touché |
| Budget | validé : 668 373 o au démarrage, 1 769 641 o au total, 42 pipelines |
| Rendu du trait sur le visage | non regardé (consigne), mesuré seulement |
| Téléphone physique, essai avec des personnes | non exécuté |

Durée d'un tracé des deux yeux sur GPU : 0,3 s (Naturel), 1,0 s (Classique), 2,0 s (Félin), charge du Mac autour de 6. Jusqu'à 3,8 s quand trois studios se partagent la carte.

## Limites connues

- **Coin externe étiré.** La peau du visage y a une grille de 512² : une cellule peut couvrir 3 à 5 mm sur Aoi, Lani et Tuya. Le 90e centile de l'écart y atteint 3 à 5 mm pour les formes Naturel et Classique.
- **Lani, œil droit.** L'atlas saute environ 3 mm de peau au coin de l'œil : une aile de moins de 6 mm n'a pas de point exact où finir.
- **Œil fermé**, le trait s'épaissit de 1,2 à 1,8 fois : la paupière se déplie, comme sur une vraie peau.
- **Stabilisateur « Précis »** : il coupe la fin de tous les traits, pas seulement du liner. Défaut antérieur, corrigé ensuite (`2026-12-25-stabilisateur-brouillon-rapport.md`).

## Retour arrière

Retirer `LinerGuide` de `App.tsx` et sa clé de `storage-keys.ts`. Les études déjà tracées restent lisibles : elles ne contiennent que des gestes ordinaires.

# Exports du studio et restauration de la vue

Le module `look-capture.ts` orchestre la vignette de galerie, la photo, le rideau et la fiche look. Il choisit la résolution de sortie, fige les indicateurs pendant chaque capture, enchaîne les portraits dans la même tâche puis rétablit la vue de travail. Le studio garde le verrou de projet et les changements de matériaux. Le pinceau 3D retrouve désormais sa visibilité d’entrée comme les deux curseurs.

Le test d’échec simule un contexte 2D indisponible pendant la copie du premier portrait. Il vérifie le retour à la résolution initiale, la recomposition de la vue de départ, la visibilité propre à chaque indicateur et le rendu de restauration. Les cinq tests de captures et de calques, le typage et le build passent.

## Recette des trois moteurs

Chromium sans écran, profils isolés, même checkpoint de douze gestes. Le banc compte les pixels dont la somme des différences absolues RVB entre les deux portraits dépasse dix. Il télécharge les PNG par les boutons de l’application et compare par SHA-256 les champs de matière avant et après les captures.

| Moteur | Pixels différents du rideau | Photo | Fiche |
| --- | ---: | ---: | ---: |
| WebGPU compute | 2 911 | 1 764 × 1 920 | 2 048 × 1 380 |
| CPU sur WebGPU | 2 913 | 1 764 × 1 920 | 2 048 × 1 380 |
| WebGL2 mobile émulé | 5 514 | 1 048 × 1 920 | 2 048 × 1 748 |

Sur les trois parcours, le journal reste intact après export. L’effacement de la zone puis du produit le ramène de douze à huit puis à quatre gestes et préserve les champs des produits indépendants. Résultats locaux dans `output/2026-11-29-captures/qualification/rapport.json`.

Le premier parcours CPU sur WebGPU a produit un rideau sans différence visible. La cause reste indéterminée. Une relance instrumentée, la recette complète ci-dessus et trois relances supplémentaires du pilote d’origine ont réussi. Chacune des trois dernières a donné 2 913 pixels différents.

La v36 est publiée. Sur le Site public, les 727 routes antérieures répondent. Les tests de tutoriel, galerie, réglages de rendu et essayage photo réversible aboutissent sans erreur applicative.

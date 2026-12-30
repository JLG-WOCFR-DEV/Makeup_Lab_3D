# Outils actifs pendant l'enregistrement du brouillon — 30 décembre 2026

Environ 3 secondes après un trait, le brouillon automatique lit l'étude. Pendant cette lecture, toute l'interface se désactivait : un changement d'outil fait à ce moment était ignoré, sans message. Durée relevée : 0,5 à 0,85 s sur un Mac très chargé ; non mesurée sur un Mac libre.

Le défaut a été vu par la recette : un cran de molette sur la capsule se perdait de temps en temps.

## Règle

`studio.canAdjust()`, publié dans `snapshot.adjustable` : l'outil, la taille et la symétrie peuvent changer quand l'interface est libre, **ou** quand seule la lecture du brouillon l'occupe et qu'aucun appui n'attend.

Un appui commencé pendant la lecture est retenu, puis posé avec ses propres réglages. Les changer l'annulerait : ils se figent donc dès que l'appui est reçu.

Commandes concernées : capsule (bouton, molette, glisser, taille, symétrie), menu radial, touches B, S, E, C, R, −, + et M, molette avec Alt ou Maj. Tout le reste attend comme avant (Annuler, calques, produits par leur chiffre, exports). Un enregistrement demandé fige toujours tout.

## Contrôles

`scripts/draft-tools-drive.mjs` tient le brouillon ouvert lui-même : aucune durée n'entre en jeu.

| Contrôle | Résultat |
|---|---|
| Bureau, carte graphique et processeur | validé |
| Mobile | validé |
| Molette, touches B, + et M pendant le brouillon ; Annuler attend toujours | validé |
| Trait commencé pendant le brouillon : réglages figés, trait posé ensuite | validé |
| Brouillon lu pendant que les réglages changent, comparé à un brouillon lu au calme | validé, 0 écart (223 à 303 champs) |
| Test unitaire (`tests/studio-held-samples.test.ts`) | validé |

## Retour arrière

`canAdjust()` rend `this.snapshot.interactive` : l'interface se désactive de nouveau entièrement pendant le brouillon.

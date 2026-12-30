# OP-25 · guide des lèvres (`lip-guide-v1`)

30 décembre 2026. Le contour des lèvres, sur le même principe que le guide de liner.

## Ce qui est livré

- Étape Lèvres, bouton « Guide des lèvres » (aussi dans ⌘K). Quatre points sur la bouche : arc du haut, épaisseur, coin, bas de la lèvre. Aperçu en pointillés qui suit la bouche ; rien n'est posé avant « Tracer ».
- Quatre formes : Naturel, Défini, Relevé (coins de la lèvre du bas nus), Affiné (trait en dedans du bord). Quatre curseurs en millimètres, trois teintes de crayon ; un rouge ou une encre déjà en main convient aussi.
- « Retracer » remplace le contour précédent. Un tracé = un seul Annuler.
- Gestes ordinaires : ni format, ni solveur, ni shader changés. Préférence `makeup-lab.lip-guide.v1`, hors look et hors projet.
- Une ligne du tutoriel Lèvres présente le bouton.

Un seul guide est ouvert à la fois : ouvrir l'un ferme l'autre, et les yeux retrouvent leur pose.

## Le trait ne déborde jamais

Un produit de lèvres ne se pose que sur les deux zones de lèvres. Leur limite a été comparée au bord coloré de la peau (chroma le long de vingt repères, neuf visages) : elle le suit le plus souvent à 2 mm près. Au sommet de l'arc, le bord coloré est presque partout 1 à 2 mm plus haut, 3 mm chez Lani.

Le guide s'appuie donc sur cette limite, ou rentre. **Il n'y a pas de réglage pour déborder** : l'« overline » conseillé pour des lèvres fines demanderait une zone plus large, donc un nouveau masque versionné.

## Ce que les mesures ont fait corriger

| Défaut | Cause | Correction |
|---|---|---|
| Geste coupé en morceaux près des coins | Bord dessiné en courbe lisse, jusqu'à 0,14 mm hors de la zone | Bord en segments, celui de la zone peinte ; l'aperçu montre le vrai bord |
| Un coin plus pâle que l'autre (0,58 du milieu sur Asha, 0,6 exigé) | Le crayon s'épuise d'un coin à l'autre | Départ de chaque coin vers le centre, comme le geste de métier (MAC) |
| Point d'aperçu absent sur Ada et Lani | Une cellule du dépliage sans peau, près du coin | L'aperçu l'enjambe |

## Défaut du guide de liner trouvé au passage

Pendant l'enregistrement automatique du brouillon, la pointe du liner ne suivait plus le doigt : lire un point de peau (`skinAt()`) exigeait que l'étude soit modifiable, alors que cette lecture ne modifie rien. Elle ne s'arrête plus que sans visage affiché ou après une erreur (`tests/guide-reading.test.ts`). Le défaut est encore dans la version en ligne `1798614074-3bfb`.

## Contrôles

Moteur : `scripts/lip-guide-drive.mjs`. Interface : `scripts/lip-guide-ui-drive.mjs` (`PROFILE=mobile`). Forme : `tests/lip-guide.test.ts`.

| Contrôle | Résultat |
|---|---|
| Dépôt hors des lèvres, neuf visages, quatre formes | validé : 0 cellule |
| Largeur posée contre largeur demandée | validé : écart médian 0,34 mm au plus, 0,94 mm au pire point |
| Trait sans creux, le plus pâle rapporté au milieu | validé : 0 creux, 0,64 au moins (0,6 exigé) |
| Moitié droite contre moitié gauche | validé : rapport de 1,00 à 1,07 |
| Aperçu, bouche fermée puis entrouverte (2,4 à 2,8 mm) | validé : aucun point perdu |
| Un appui, une annulation, un retour exact | validé, 36 fois sur 36 |
| Durée du tracé | validé : 0,13 à 0,34 s (0,5 exigé), sur un Mac très chargé |
| Repli CPU, Neutre | validé pour le dépôt ; durée non exigée |
| Interface au bureau et sur mobile simulé | validé : 21 et 20 contrôles |
| Mesure de durée à charge normale (moins de 4) | **non exécuté** : charge de 50 à 120 |
| Téléphone réel, lecteur d'écran réel | **non exécuté** |
| Avis d'une personne | **non exécuté** |

L'ouverture est celle du relâchement de mâchoire, la plus grande que le studio sache tenir : il n'a pas de bouche grande ouverte.

Les parties communes aux guides sont sorties du guide de liner : `skin-grid.ts` (peau en mm), `guide-overlay.ts` (aperçu), `guide-card.tsx` (carte et poignées). Ses deux contrôles d'interface et son contrôle de dépôt sont repassés au vert.

## Limites

- Les deux moitiés de la bouche se règlent ensemble.
- Sur une lèvre fine, l'épaisseur est bornée à 80 % de la hauteur disponible.
- Creux de paupière et blush : pas commencés, un par un ensuite.

## Contrôles généraux

- Types, lint, format : validés. Budget : 690 902 o au démarrage et 1 836 447 o au total, dans les limites.
- Guide de liner, bureau et mobile simulé : validé, 19 contrôles chacun ; dépôt remesuré, inchangé.
- Tests unitaires, rapides et lents : validés. Trente-quatre fichiers ont dépassé leur délai (Mac à 60–100 de charge) ; repris avec des délais longs, tous sont verts.
- Recette complète du studio : **non exécutée** sur ce lot. Quatre entrées y sont ajoutées pour les guides.

## Retour arrière

Retirer le bouton, l'entrée ⌘K et `LipGuide` de `App.tsx`. Les contours déjà posés restent des gestes ordinaires.

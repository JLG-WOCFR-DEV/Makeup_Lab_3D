# Salon de coiffure (24 décembre 2026)

Demande : « peux-tu ajouter un outil de coiffure hyper développé (en s'inspirant des meilleures app du marché) ? ». Ni poussé ni mis en ligne.

## Ce qui est livré

`hair-salon-v1`, chargé à la demande : Cheveux → « Coiffer cette coupe ». On travaille directement sur les mèches de la coupe affichée, avec un pinceau posé sur la tête.

| Groupe | Contenu |
|---|---|
| Outils | peigner, couper, tondre (sabot réglable), allonger, boucler (rayon réglable), lisser, gonfler, plaquer, effiler, regrouper, rendre la mèche d'origine |
| Réglages | taille et force du pinceau, zone (toute la tête ou une partie), miroir, « toute la zone » en un clic |
| Coiffages prêts | raies milieu, gauche et droite, en arrière, frange droite, frange rideau, dégradé, longueurs égalisées |
| Coupe au trait | hauteur et pente visibles sur la tête avant de couper |
| Garder | Annuler et Rétablir propres au salon, brouillon automatique, « Mes coiffures » sur l'appareil, retour à la coupe d'origine |

- La racine reste fixe, la longueur est tenue et la peau est évitée ; le T-shirt aussi.
- Une coupe qui n'existe qu'en cartes ne s'ouvre pas dans le salon : il faut des mèches.
- Ni le look ni le fichier `.makeup` ne changent. Clés : `makeup-lab.hair-custom.v1` et la base locale `makeup-lab-hairstyles`.
- Sur mobile, le panneau couvre le bas de l'écran et la tête remonte entière au-dessus.

## Ce qui vient des applications étudiées

Toca Hair Salon : peigne, ciseaux, tondeuse, fers, lotion qui fait repousser. XGen et MetaHuman Groom Tools : travail à la mèche, regroupement, longueur tenue. Je n'ai trouvé ni vraie annulation ni réglage par zone, au-delà de la frange, dans les pages lues ; le salon a les deux.

Sources : [Toca Hair Salon 4](https://apps.apple.com/app/id1485387513), [XGen](https://help.autodesk.com/cloudhelp/2023/ENU/Maya-CharEffEnvBuild/files/GUID-A00D16BD-9ECC-4C63-BAB5-B0278BF596BB.htm), [MetaHuman Groom Tools](https://dev.epicgames.com/documentation/metahuman/groom-tools), [Digital Salon](https://arxiv.org/html/2507.07387v1), [YouCam](https://www.perfectcorp.com/consumer/blog/hair/how-to-virtual-try-on-hairstyles-best-app).

## Contrôles

Pilote `scripts/hair-salon-drive.mjs`, sur « Long lisse ».

| Contrôle | État | Résultat |
| --- | --- | --- |
| Outils, annulation au bit près | validé | `PART=tools`, `tests/hair-salon.test.ts` 7 sur 7 |
| Enregistrer, recharger, revenir à l'origine, supprimer | validé | `PART=store` |
| Coiffure portée par d'autres visages | validé | `PART=faces`, Aoi et Lani seulement |
| Téléphone simulé 390 × 844 : peigne au doigt, tête visible, cibles de 44 px | validé | `PART=mobile` |
| Budget | validé | JS initial 798 374 / 800 000 o, total 1 744 301 / 1 940 000 o, 42/42 pipelines |
| Types, lint, format | validé | 0 erreur |
| Suite complète | validé avec réserve | aucune erreur après correction, mais délais de 5 s (tests) et 10 s (préparation) dépassés sous une charge de 25 à 150 ; ces fichiers passent tous une fois rejoués avec un délai long, configuration inchangée |
| Images par seconde pendant un geste | non exécuté | charge du Mac trop haute |
| Vrai téléphone, Safari | non exécuté | |

Temps relevés avec une charge de 20 à 25, donc indicatifs : ouverture 1,0 à 1,7 s, un contact 5 à 13 ms, fin d'un coup de peigne environ 21 ms, fin d'une coupe qui refait les tampons environ 375 ms, boucler toute la tête environ 270 ms.

## Place gagnée : bijoux compressés

Le salon dépassait le budget total (1 958 555 o). Le seuil n'a pas bougé : `jewelry-pack-v1` réécrit les géométries de bijoux en entiers, sans perte, soit environ 216 Ko de moins. `tests/jewelry-import.test.ts` exige l'égalité au bit près avec les sources. Après toute modification d'une source : `node scripts/jewelry/pack-geometry.mjs`.

## Défauts trouvés et corrigés en route

- Une raie tirait les longueurs vers les épaules et laissait une marche à la nuque : l'attraction s'arrête maintenant à la tête, et une mèche posée sur l'épaule glisse devant ou derrière.
- `tests/jewelry-loading.test.ts` simulait la panne sur l'ancien fichier de bijoux ; il vise le nouveau.

## Limites

- Pas de nattes, chignons, torsades ni élastiques : il faut un générateur dédié.
- Les bijoux et la physique suivent encore les cartes de la coupe d'origine : une longue coupée au carré garde le mouvement d'une longue.
- Une coiffure faite à partir d'une coupe Epic n'a pas le recul automatique du dos sur les visages plus forts.
- « Mes coiffures » reste sur l'appareil et n'est pas dans l'export `.makeup`.
- Le brouillon s'écrit 1,2 s après le dernier geste : une page fermée avant rend l'état précédent.

## Retour arrière

Retirer le bouton « Coiffer cette coupe » de `HairGallery.tsx` suffit à masquer le salon. Pour revenir à une coupe livrée : la choisir dans la galerie. Pour les bijoux : réimporter `src/data/*.json` dans `jewelry-import.ts`.

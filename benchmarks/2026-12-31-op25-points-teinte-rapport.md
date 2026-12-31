# OP-25 · points des guides et fard espresso

31 décembre 2026. Suite des quatre guides : les points suivent le doigt sur les neuf visages, et une peau très foncée reçoit un fard qui ombre vraiment. En ligne (`1798722457-25c9`).

## Les points sous le doigt

Les contrôles sur mobile ne passaient que sur Neutre. Refaits sur les neuf visages, ils ont montré cinq défauts, déjà présents en ligne.

| Défaut | Cause | Correction |
|---|---|---|
| Creux, Zuri : tirer « Largeur » ou « Hauteur » vers le haut rétrécit le fondu | Sous le sourcil, dix largeurs mettent le point au même endroit | La recherche part du réglage en cours, ne va jamais contre le geste et n'avance que si le point avance (`nearestCrease`) |
| Liner, Zuri et Lani, téléphone : toucher « Épaisseur » prend « Pointe » | Les cibles de 44 px se recouvrent | Le point le plus proche du doigt gagne, dans les quatre guides (`nearestHandle`) |
| Creux, Ada, téléphone : « Étirement » hors de l'écran | Vue trop serrée | La vue recule juste assez à l'ouverture et au choix d'une forme, jamais pendant un réglage |
| Liner, Aoi : « Épaisseur » cachée d'un côté | Le point tombe sur un triangle du pli, détourné de la caméra | Un point reste saisissable tant que la plus grande part du contour se voit (`gripSpot`) |
| Liner, Aoi : tirer « Épaisseur » vers le haut ne l'augmente pas | Au-delà de 1,7 mm, le bord part dans le pli et redescend | Le point continue tout droit après le pli (`unfoldRail`) |

Sur Aoi, au-delà de 1,7 mm, le point s'écarte donc du bord dessiné : ce bord est dans le pli, invisible œil ouvert. Le trait posé, lui, ne change pas.

## Fard espresso

Sur une peau très foncée, le chocolat éclaircit le creux au lieu de l'ombrer. Le catalogue gagne `fard-espresso`, brun presque noir et mat. Aucun produit existant n'est modifié.

Clarté du creux tracé, œil ouvert, comparée à la peau nue (ΔL\*) :

| Visage | Chocolat | Espresso | Prune |
|---|---|---|---|
| Zuri (très foncée) | +1,0 | **−4,8** | +0,1 |
| Ada (foncée) | −2,5 | – | – |
| Asha | −4,1 | – | – |
| Neutre | −5,6 | – | – |
| Tuya | −6,1 | – | – |
| Vivian | −11,8 | – | – |

- Le guide propose l'espresso puis la prune aux peaux très foncées, le chocolat puis la prune aux peaux foncées. Les autres gardent leurs trois teintes.
- L'étape Yeux s'ouvre sur l'espresso pour une peau très foncée ; il rejoint aussi les choix du coin externe.
- Les recettes de styles ne changent pas : elles remplacent encore le caramel et le taupe par le chocolat sur Zuri. Le corriger demande une nouvelle version des recettes.

## Contrôles

| Contrôle | État |
|---|---|
| Creux sur mobile simulé, neuf visages (forme étirée comprise) | validé, 9 sur 9 |
| Liner sur mobile simulé, neuf visages | validé, 9 sur 9 |
| Lèvres et blush sur mobile simulé, Aoi et Zuri | validé |
| Les quatre guides au bureau (Neutre ; creux et liner aussi sur Aoi) | validé |
| La première teinte proposée assombrit (`scripts/crease-shade-drive.mjs`) | validé, six visages |
| Types, lint, format, validateurs | validé |
| Budget | validé : 695 492 o au démarrage, 1 865 082 o au total, 29 pipelines |
| Tests rapides | validé |
| Accessibilité et mise en page sur mobile | validé, accessibilité au bureau aussi |
| Tests lents | **non exécuté** : ni solveur ni recette modifiés |
| Téléphone réel, avis d'une personne sur la teinte | **non exécuté** |

Trois tests lourds (racines, larmes et éclats de verre) suivent maintenant `PATIENT=1`, comme les autres : seul leur délai change, pas leurs seuils.

## Retour arrière

Points : reprendre `guide-card.tsx`, `guide-overlay.ts`, `liner-overlay.ts`, `crease-overlay.ts`, `nearestCrease` et les deux cartes au commit `6eea2ce`. Teinte : rendre à `creaseShades()` et à `step-defaults.ts` leurs anciennes listes, mais **garder `fard-espresso` au catalogue** : une étude peut déjà s'en servir.

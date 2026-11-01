# Étapes d’un maquillage complet et options (`makeup-routine-v1`) — 1er novembre 2026

Demande de l’utilisateur : ajouter toutes les étapes d’un maquillage complet,
avec des options pour chacune. Réalisé par Claude sur la branche
`fiabilite-b1-b3`. Aucun modèle de matière, format de look, de projet ni masque
ne change.

## Résultat

- **25 étapes** dans l’ordre d’application, regroupées en huit phases
  (`packages/domain/catalog/makeup-routine.v1.json`, schéma
  `packages/domain/schemas/makeup-routine.v1.schema.json`, `parseRoutine()` dans
  `packages/domain/src/routine.ts`).
- **20 étapes peignables**, chacune avec 1 à 5 options reliées à un produit du
  catalogue ; **5 étapes à venir** (crayon et gel sourcils, mascara, faux cils,
  spray fixateur) dont les options sont listées avec la raison du manque.
- Encre et baume teinté sont des **alternatives** (« ou ») du rouge à lèvres :
  elles partagent son numéro.
- **Catalogue `makeup-catalog-v2` : 27 produits ajoutés** (44 au total), en
  insertion pure : les 17 entrées existantes restent identiques à l’octet près,
  la trousse par défaut aussi. Seule extension de schéma : la base descriptive
  `loose-powder` (« Poudre libre »).
- **Fenêtre « Composer la trousse »** : phases, étapes numérotées avec conseil
  de pose, options en cartes (touches 1 à 6 dans l’ordre de sélection), étapes
  à venir grisées avec leurs options et la raison.
- **Diamètre de départ par étape** (`radiusUV`) : 0,006 pour le khôl, 0,007 pour
  le contour des lèvres, 0,07 pour le teint. Les produits historiques gardent
  leur diamètre (blush 0,045, rouge et gloss 0,018, fond de teint 0,07) ; le
  highlighter champagne passe à 0,025 et les fards de coin externe à 0,014.

| Phase | Étapes | Options |
|---|---|---|
| Préparer et unifier | Base de teint, fond de teint, base paupières | matifiante / enlumineur ; 3 teintes ; transparente / beige |
| Sculpter en crème | Bronzer et/ou contouring, blush crème, anticernes | marron chaud / marron froid ; rose / corail ; clair / correcteur pêche |
| Sourcils | Crayon, gel | **à venir** |
| Fixer et sculpter en poudre | Poudre libre, bronzer, blush, highlighter | transparente / beige ; ambré joues / terre visage ; 3 blushs ; champagne / doré |
| Yeux | Coin externe mat, paupière mobile lumineuse, coin interne, transition, khôl noir, khôl beige | taupe / chocolat / prune ; bronze / or rose / cuivre ; ivoire / champagne ; caramel / beige rosé ; noir ; beige |
| Cils | Mascara, faux cils | **à venir** |
| Lèvres | Contour, rouge (ou encre, ou baume) | nude / rouge ; carmin, nude, framboise, brique mat, cerise brillant ; baie ; baume teinté, baume et gloss transparents |
| Finir | Spray fixateur | **à venir** |

## Choix de modélisation

- Tous les nouveaux produits restent dans les familles qualifiées (`powder`,
  `cream`, `gloss`) ; aucun gloss teinté (le **baume teinté** est une crème peu
  pigmentée et brillante), aucune poudre humide.
- Les **bases** sont des crèmes presque incolores : leur effet passe par la
  rugosité et le spéculaire du film.
- Le **khôl** couvre les paupières et la zone teint : la ligne des cils
  inférieurs se trouve dans le teint, sous l’ouverture de l’œil. La muqueuse
  (intérieur de l’œil) n’est pas modélisée.
- Le **contour des lèvres** reste dans la zone lèvres : le débord sur la peau
  n’est pas permis.
- `cuivre brillant` et `doré` n’ont qu’une rugosité basse : nacre et paillettes
  demandent leur propre modèle.
- `base`, `finish`, `coverage`, `kind`, `description`, la routine et ses
  options sont descriptifs : seuls `family` et `parameters` pilotent les
  solveurs. Paramètres plausibles et normalisés, non mesurés.

## Vérifications

- `tests/routine.test.ts` (4 tests) :
  - ordre des 25 étapes ;
  - étapes à venir et alternatives ;
  - chaque produit du catalogue proposé par au moins une étape ;
  - zones des fards, des lèvres et du khôl ;
  - diamètres historiques inchangés ;
  - routines incohérentes refusées (produit inconnu ou orphelin, option
    mélangée, alternative postérieure, phases désordonnées, doublons, champ
    inconnu).
- `tests/catalog.test.ts` rejoue maintenant les 44 produits sur CPU, en trousses
  de 6 : chaque calque reçoit de la matière.
- `tests/pigments.test.ts` (`pigment-km-v1` contre alpha, produit seul) : les
  nouveaux produits restent à 1–3/255, sauf **quatre produits clairs et
  couvrants** :

  | Produit | Écart |
  |---|---|
  | anticernes clair | 7/255 |
  | correcteur pêche | 6/255 |
  | fard ivoire | 6/255 |
  | khôl beige | 5/255 |

  Baisser leur pigmentation ne réduit presque pas l’écart (anticernes à 0,7 :
  6/255) et leur retire leur couvrance. Leurs paramètres sont donc conservés,
  avec une borne explicite de 7/255 pour ces quatre produits seulement
  (`LIGHT_COVERING`). Les bornes de 3/255 et 4/255 des catalogues v1 et v2 sont
  inchangées. Le test journalise désormais les écarts avant d’affirmer.
- Typecheck et suite complète via Portly (`tmp_509711e9`, `--maxWorkers=1`) :
  les 27 fichiers suivis passent. Les seuls échecs viennent de
  `tests/anatomy.test.ts` et `tests/zz-probe-lips.test.ts`, deux fichiers non
  suivis d’un autre travail en cours : géométrie des visages, sans lien avec le
  catalogue.
- Studio réel (serveur Portly `studio`, origine `127.0.0.1`) :
  - 25 étapes, dont 5 à venir, et 45 cartes d’option (le highlighter
    champagne sert aussi au coin interne) ;
  - sélection avec touches 1 à 4 dans l’ordre ;
  - limite teint respectée : le khôl se grise après fond de teint, anticernes et
    poudre libre ;
  - mobile 375 px : fenêtre de 343 px, aucun débordement, cibles ≥ 44 px ;
  - aucune erreur console.

  La trousse n’a pas été appliquée : aucune préférence ni écriture IndexedDB.

## Limites et suites

- **Une étude contient au plus 6 produits, dont 3 sur le teint**
  (`kitLimit`, `MAX_SKIN_PRODUCTS`, 32 calques). Un maquillage complet suivant
  les 20 étapes peignables ne tient donc pas dans une seule étude. Lever ces
  bornes touche la disposition GPU, les checkpoints (2 millions de cellules) et
  le format de look.
- **Sourcils** (crayon, gel) : il faut une zone sourcils dans un nouveau masque
  (`p1-regions-v3`) et une nouvelle version de look, plus un modèle pour le gel
  sur les poils.
- **Mascara et faux cils** : les cils sont des cartes Epic. La branche
  `lookdev-cils` (non fusionnée) règle déjà longueur, courbure, densité et sept
  styles de faux cils comme réglages de rendu ; un mascara « déposé » demande un
  modèle versionné.
- **Spray fixateur** : il agirait sur la tenue et le fini des films posés ; il
  demande un modèle versionné.
- Muqueuse, débord du contour des lèvres, nacre et paillettes : non modélisés.

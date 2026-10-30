# Types de peau — 30 octobre 2026

Demande : proposer plusieurs types de peau. Première étape choisie par l’utilisateur : l’aspect visuel des types cosmétiques (normale, sèche, grasse, mixte, mature). Le comportement du maquillage selon le type viendra ensuite, dans un modèle physique versionné à part.

## Modèle `skin-type-v1`

`apps/web-studio/src/skin-type.ts`. Réglage de rendu « Peau · Type de peau » (DialKit), mémorisé sous `makeup-lab.skin-type.v1`, hors look, hors champs et hors projet. Il est disponible quand `skin-shading-v1` l’est (MetaHuman avec normale et SRMF Epic).

Chaque type multiplie des termes de la peau native, uniformément ou différemment dans la zone T :

| Type | Rugosité hors / zone T | Spéculaire hors / zone T | Pores hors / zone T | Relief Epic | Duvet |
|---|---|---|---|---|---|
| Normale | 1 / 1 | 1 / 1 | 1 / 1 | 1 | 1 |
| Sèche | 1,18 / 1,18 | 0,85 / 0,85 | 0,85 / 0,85 | 1,1 | 1,35 |
| Grasse | 0,85 / 0,6 | 1,15 / 1,45 | 1,15 / 1,4 | 1 | 0,75 |
| Mixte | 1,06 / 0,65 | 1 / 1,35 | 1 / 1,3 | 1 | 1 |
| Mature | 1,06 / 1,06 | 0,92 / 0,92 | 1,35 / 1,35 | 1,45 | 1,15 |

- **Zone T** : carte 256² en UV canonique (`tZoneMask`), construite depuis des repères MediaPipe. Elle couvre le front au-dessus des sourcils (105/334) entre les tempes (54/284), un ruban de la racine du nez (168) à sa pointe (1) de la demi-largeur des ailes (129/358), et une ellipse sous la lèvre inférieure (17) vers le menton (152). Bords adoucis de 0,018 UV. Elle suit le visage choisi par l’UV1 transféré.
- **Branchements** : la rugosité native (`nativeRoughness`, partagée par les chemins de peinture GPU et CPU), le spéculaire Epic (F0), la profondeur des pores procéduraux, l’échelle de la normale Epic et le duvet de `skin-shading-v1`. Changer de type ne modifie que des uniforms, sans recompilation.
- **« Normale » = rendu antérieur** : les facteurs valent `a + (b − a)·zoneT` avec a = b = 1, soit exactement 1. `mix()` aurait calculé `(1 − t) + t`, qui peut s’écarter de 1 d’un ulp.

## Vérifications

- `tests/skin-type.test.ts` : la zone T couvre front (151), racine et pointe du nez (168, 1) et menton (199), mais ni les joues (117, 346), ni les coins des yeux (33, 263), ni ceux de la bouche (61, 291). « Normale » vaut 1 partout, les facteurs restent entre 0,5 et 1,5, et les types gras ou mixtes brillent plus en zone T.
- Build et `npm test -- --maxWorkers=1` via Portly, dans un worktree dédié : 27 fichiers, 190 tests réussis. Le test `brush-transfer` lit une donnée de `output/`, liée depuis la copie principale.
- Studio réel, WebGPU, MakeupNeutral sans cheveux, vue ¾ : « Grasse » fait briller nettement le front et un peu les joues ; « Mixte » fait briller le front avec des joues mates ; « Sèche » est plus mate. En gros plan sur la joue, « Mature » creuse un peu les pores et le relief. WebGL2 : les cinq types sans erreur. Interface : sélection de « Grasse » au clic dans DialKit, avec rendu, ligne d’aide et préférence mise à jour.

## Limites

- Facteurs choisis à l’œil, non mesurés ; ce n’est pas une simulation du sébum ni de la desquamation.
- « Mature » ne fait qu’accentuer le relief existant : sur une peau jeune comme MakeupNeutral, l’effet est léger. Des rides réelles demandent des textures âgées ; les visages Aoi et Lani en apportent.
- Les solveurs de maquillage ignorent le type de peau : tenue, brillance qui traverse le fond de teint, poudre qui accroche le relief et séchage plus rapide relèvent d’un futur modèle physique versionné.
- La zone T s’arrête au bord du mapping canonique : le haut du front, au-delà, garde le facteur hors zone.

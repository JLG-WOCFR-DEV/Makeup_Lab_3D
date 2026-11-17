# Fondu des styles et réponse des matières — 16 novembre 2026

Le diagnostic sépare deux défauts : des plages de paupière peu couvertes par les recettes, puis un paramètre spéculaire ignoré par les films non-gloss. Le premier se corrige par des trajets et pinceaux adaptés ; le second exige un nouveau modèle de composition. Les coefficients de dépôt, les contacts et le prélèvement v0.17 ne sont pas modifiés.

## Hypothèses confrontées aux images et aux champs

Les images consolidées v7 de `output/look-templates-intensite-2026-11-16/consolide/` montrent un reflet clair déjà présent sur les paupières nues fermées. Le Smoky ajoute des zones sombres disjointes mais laisse une grande part de ce reflet natif.

Trois hypothèses ont été communiquées avant les comparaisons :

1. **Bandes de fard trop étroites et espacées.** Le contact shader a un aspect de 0,367 ; au rayon 0,018, sa demi-largeur verticale maximale n’est que d’environ 0,0066 UV, avant le dégradé de poids. Passer au pinceau rond doit remplir les intervalles, même sans nouveau solveur.
2. **Reflet principalement natif.** Si la poudre manque sur la zone brillante, enlever la base transparente ne suffira pas ; une couverture contrôlée de poudre doit réduire le reflet.
3. **Réponse spéculaire du produit ignorée.** À champ, couleur et rugosité identiques, passer `parameters.specular` de 0 à 1 ne change rien dans l’ancien compositeur. Le même contre-exemple doit distinguer les deux paramètres après correction.

Le test rouge `tmp_7306cdcf` a confirmé la troisième hypothèse : `tests/cosmetic-finish.test.ts` échouait avec deux sorties strictement identiques. Le rejeu du vrai Smoky confirmait simultanément les deux premières : à u=0,35, les points v=0,645 et 0,655 avaient **0 % de couverture poudre**, tandis que la rugosité restait respectivement dépendante à 84,3 % et 92,9 % de la peau native.

## Mesure du fondu de recette, indépendante de v0.18

`scripts/measure-style-coverage.mjs` rejoue les journaux réels sur CPU, avec le masque v5 et leurs grilles denses. Il ne modifie ni recettes ni projets. La comparaison est entre le Smoky consolidé v7 et le témoin `temoins-contraste/smoky.look.json` de l’agent chargé des essais, tous deux encore en v0.17.

Dans la bande centrale des trajets de fard, u=0,32–0,39 et v=0,645–0,665, 114 cellules de diagnostic sont sur un masque valide :

| Mesure | Recette v7 | Témoin au pinceau rond |
|---|---:|---:|
| Cellules sans poudre mesurable en RGBA8 | 35 / 114 (30,7 %) | 0 / 114 |
| Couverture poudre moyenne | 13,2 % | 41,4 % |
| Couverture au point (0,35 ; 0,645) | 0 % | 61,2 % |
| Couverture au point (0,35 ; 0,655) | 0 % | 61,6 % |

Cette mesure montre que le corps du fard ne reste plus entrecoupé de peau nue dans la bande visée. Elle ne constitue pas un score esthétique ni une recommandation d’opacité maximale. Les essais visuels choisissent ensuite la dose et l’estompe. Les points plus bas v=0,625/0,635 restent à zéro dans les deux journaux ; leur interprétation dépend du mapping et de la zone réellement accessible, ils ne sont pas inclus dans la bande centrale.

Résultat : `output/cosmetic-surface-results/style-coverage.json`, jobs `tmp_082f65ce` et `tmp_c37da535`. La recommandation transmise est d’utiliser un pinceau rond pour le corps du fard et de réserver le shader étroit aux accents, sans changer les constantes historiques.

## Correction de composition v0.18

`cosmetic-surface-v1` est activé par un nouveau geste continu marqué. La réponse spéculaire lit désormais le paramètre du produit et se mélange selon la couverture réelle de son film. Une poudre ou crème posée au-dessus d’un vernis atténue le reflet de ce vernis. Les couleurs diffuses, normales, détails de peau, champs et budgets de matière restent inchangés.

Le contrat est décrit dans `COSMETIC_SURFACE_MODEL.md`. Les anciens v0.17 restent lisibles et gardent leur rendu jusqu’à une nouvelle action marquée. Le marqueur est refusé dans l’ancien schéma. La composition CPU ajoute une texture de finition ; le GPU calcule directement le facteur depuis ses propres champs, sans readback de décision.

## Contre-exemple visuel dans le Studio

`scripts/cosmetic-surface-proof.ts` pose une poudre taupe sur les deux paupières fermées, puis compare exactement les mêmes buffers Float32 en v0.17 et en v0.18. Une continuation sans transfert active la réponse et conserve les champs bit à bit. Un autre témoin change seulement le paramètre spéculaire ; les images deviennent distinctes, ce qui échouait avant correction.

Dans deux rectangles fixes des paupières de la capture 800² (x=170–289 et 510–629, y=390–432), la luminance affichée moyenne vaut :

| Backend | v0.17 | v0.18 | Écart maximal d’un canal |
|---|---:|---:|---:|
| WebGPU compute | 104,82 | 98,05 | 26 / 255 |
| CPU / WebGPU | 104,84 | 98,05 | 26 / 255 |
| CPU / WebGL2 | 104,87 | 98,09 | 26 / 255 |

Cette baisse concerne la lumière réfléchie dans cette scène fixe ; ce n’est pas une mesure physique de réflectance. La couleur diffuse est calculée à l’identique et les plis/textures restent visibles. La modification ne floute pas la peau. Les images `webgpu-v17.png` et `webgpu-v18.png` constituent le comparatif direct, avec le témoin natif `webgpu-bare.png`.

## Vérifications

Le cycle `tmp_cd187f0f` passe TypeScript, 103 tests ciblés (composition, pigments, projets, continuité et prélèvement), puis les trois moteurs. L’écart maximal des champs GPU par rapport au rejeu CPU vaut 5,36 × 10⁻⁷ dans ce cycle ; les deux moteurs CPU donnent zéro. Une nouvelle peinture est exécutée avec de vrais événements de pointeur, et les gestes émis portent bien le marqueur v0.18.

Les vérifications de rendu comparent également :

- le chemin v0.17 neutre avec l’ancien shader sans `specularIntensityNode` : pixels identiques ;
- le rendu v0.18 avant et après archive `.makeup` : pixels identiques ;
- le rechargement du v0.17 et la remise à zéro : rendu historique et peau nue identiques ;
- undo, redo, puis nouvel undo : champs exacts et répétables ;
- l’annulation/rétablissement du tout premier marqueur d’activation, dans le complément `tmp_d7e2db8d`.

Ce complément est vert sur les trois moteurs (`activationUndoExact=true`) ; son erreur maximale CPU/GPU est de 5,96 × 10⁻⁷. Le geste réel dépend de son arrivée temporelle enregistrée, donc les valeurs finales de ce deuxième appui ne sont pas prétendues identiques à celles du premier cycle.

Les sorties sont dans `output/cosmetic-surface-results/`. Les mesures de pixels sont reproductibles par `scripts/measure-cosmetic-reflection.py`. Les processus du banc sont gérés par Portly sur le port local 5364. Aucune écriture de l’étude courante, aucun commit ni push.

La qualification des six recettes complètes reste le travail du banc des styles : la réponse matière ne remplace ni le choix d’une teinte, ni la couverture du trajet, ni l’équilibre entre poudre mate et accent satiné.

## Vérification des pointes externes du Smoky charbon

Le témoin `charbon-v18` montre encore deux petites limites sombres aux coins externes. Elles apparaissent à l’étape de dépôt khôl, avant son estompe ; le voile taupe antérieur ne les présente pas. Les gestes concernés réservent bien faceSkin et les paupières compatibles.

`scripts/probe-outer-eye-mapping.mjs` vérifie 60 vrais rayons sur MakeupNeutral, paupières fermées, autour des deux coins (u=0,27–0,32 et miroir, v=0,63–0,67). Aucun UV n’est nul. La bande haute v=0,65–0,67 des pointes conserve le retour UV à l’arrondi numérique ; les recouvrements du pli fermé apparaissent dans la bande basse v=0,63. Ce sondage ne prouve pas une absence universelle de défaut de mapping, mais ne confirme pas une coupure UV à cet endroit. La piste prioritaire transmise aux essais est l’estompe du bord chargé, en commençant légèrement au-delà de l’empreinte au lieu de repartir de son centre. Aucune modification de production n’a été faite pour ce sondage (`tmp_7023da4c`, `outer-eye-mapping.json`).

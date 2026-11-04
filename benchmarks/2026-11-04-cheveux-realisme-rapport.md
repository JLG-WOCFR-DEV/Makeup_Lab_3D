# Cheveux : lumière volumique — 4 novembre 2026

`hair-shading-v10`, **Fibres · lumière volumique**, remplace le transport de la lumière de v9. Couverture, cartes, fibres, stabilisation caméra et ombres profondes sont inchangées. Le modèle reste non calibré : aucune équivalence avec le groom Unreal ni mesure photométrique n'est revendiquée.

## Pourquoi

Sous « Studio doux », en coupant tour à tour chaque source sur la coupe longue lisse, l'environnement fournit 66 à 69 % de la luminance des cheveux (vue ¾, après tone mapping). Or v9 le traitait par une seule lecture teintée, sans lobes TT/TRT réels ni ombre volumique. Les 15 lumières clés viennent de l'avant : le contre-jour n'existait presque pas. La diffusion multiple, calée sur le brun historique, tirait le blond vers le kaki.

## Ce qui change

**`hair-dual-scattering-v1`.** Les fractions d'énergie d'une fibre vers l'avant `a_f` et vers l'arrière `a_b` sont intégrées depuis le modèle de Chiang 2016 (η = 1,55, β_n = 0,3, lobes p ≤ 3), pas réglées à la main : `scripts/hair-dual-scattering-fit.mjs`, table dans `2026-11-04-cheveux-double-diffusion.json`. Forme réduite : `a(σ) = plancher + amplitude · exp(−k σ^q)`, écart RMS sous 0,0006 sur 19 valeurs de σ. La couleur de la masse suit Zinke 2008 : `A_b` pour le retour local, lumière diffusée vers l'avant avec reflet élargi.

Contrôle indépendant : sans aucun réglage, `2·d_b·A_b` retrouve la couleur de masse publiée par Chiang, `exp(−5,888 √σ)`, avec un écart logarithmique de 0,15 au plus pour σ de 0,01 à 0,6.

**Environnement par lobes.** Deux lectures R de part et d'autre de la fibre (±45° d'azimut), une lecture TRT teintée, une lecture TT à travers la masse, une lecture diffuse. Les directions suivent le cône longitudinal de la fibre, plus la normale de la carte : les reflets ne facettent plus avec les cartes. Le flou PMREM de R et TT tient compte de leur grand étalement en azimut.

**`hair-volume-v1`.** Une grille par coupe et par visage, mesurée une fois dans un worker, stocke le nombre de couches de cartes traversées vers ±x ±y ±z (cube ambiant). Une direction quelconque lit les mêmes deux texels 3D : aucune passe par image. La peau y forme une coque dense qui bloque les rayons à travers la tête. La grille suit la matrice de repos (proportions de la tête) et n'est pas reconstruite avec les flexions, inférieures à 3 mm.

**Teintes.** `HAIR_TINTS_V10` redéfinit les concentrations de mélanine pour ce modèle ; mêmes identifiants, aucune préférence réécrite, `HAIR_TINTS` reste celle de v1–v9. Le noir passe à des concentrations proches de celles de PBRT : avec les anciennes valeurs, il virait au roux à contre-jour.

## Compatibilité

- v10 possède ses propres matériaux, compilés à la première demande. Les modèles v1–v9 gardent exactement leurs nœuds : le retour à v9 après v10 ne change aucun octet de l'image.
- Le look, les projets, les champs de peinture, le picking et les morph targets ne changent pas. Les sourcils gardent leur modèle indépendant.
- Préférence `makeup-lab.hair-shading.v6`. Un v9 enregistré dans la clé v5 adopte v10, comme les précédentes migrations ; une comparaison explicite reste respectée, les anciennes clés sont préservées.

## Contrôles

Banc isolé `scripts/hair-realism-proof.ts`, construit par `scripts/build-hair-realism-proof.mjs`, sans IndexedDB ni préférence de l'étude. Mesures dans `2026-11-04-cheveux-realisme-mesures.json`.

| Moteur | Peinture | Pause | Retour v9 | Retour v10 | Champs |
| --- | --- | --- | --- | --- | --- |
| WebGPU | WebGPU compute | 0 octet différent | 0 | 0 | inchangés |
| WebGPU | CPU | 0 | 0 | 0 | inchangés |
| WebGL2 | CPU | 0 | 0 | 0 | inchangés |

Revue visuelle sur planches : six teintes, ambiances Studio doux, rasante, lumière du jour, soir, heure dorée et gélatines ; coupes long lisse, ondulations, carré, boucles, Afro, chignon ; vues ¾, face et dos. Ce sont des appréciations d'images, pas des mesures de ressemblance.

Tests : 13 nouveaux cas sur le volume, la double diffusion, la migration, le picking rasant et les gros plans. Suite complète : 1 585 réussis, 8 échecs sans lien avec ce lot (voir fin de rapport).

## Coût

**Correction :** la mesure ci-dessous, panneau masqué et Mac chargé, ne permettait pas de conclure. Le contrôle sans écran de `2026-11-04-cheveux-meches-rapport.md` montre un surcoût réel d'environ 3 ms pour v10 et v11 cumulés (22,2 → 25,3 ms). Ce même rapport mesure la stabilité en mouvement, non vérifiée ici.

Mesure alternée, quatre blocs par modèle, seize images après huit de chauffe, attente de fin GPU, 1920 × 1080, long lisse, panneau masqué, Mac chargé : médiane des médianes **environ 42 ms en v9, 44 ms en v10**. Les blocs vont de 36 à 46 ms en v9 et de 35 à 53 ms en v10 : l'écart est dans le bruit de cette session, sans preuve d'absence de surcoût. Même nombre d'appels de dessin (33). Ces temps sont environ le double de ceux du 3 novembre sur le même type de scène, ce qui confirme la charge ; ils ne constituent pas une mesure de FPS du studio.

Grille : deux textures RGBA8, de 47 × 64 × 42 à 63 × 64 × 59 voxels, soit 1 à 1,9 Mio par coupe hors surcoût du moteur. Mesure : 0,5 à 0,7 s hors charge, 2,3 s pendant que la suite de tests tournait.

## Limites

- Pendant la mesure de la grille, à la première présentation d'une coupe, les cheveux sont rendus sans occlusion : la lumière change d'un coup à son arrivée.
- La grille vaut 6 à 8 mm par voxel sur les longues coupes. Elle suit la masse, pas les mèches, et le cube ambiant sous-estime certains trajets diagonaux.
- Le noir s'écrase franchement sur les côtés opposés à la lumière ; la brillance large de v9 était plus présente, mais moins juste.
- Le reflet reste trop métallique sur l'Afro en noir : ses cartes larges et leurs tangentes atlas y montrent leurs limites.
- L'auburn reste plus orangé que rouge.
- La teinte de la peau sous les racines (`hair-scalp-v1`) utilise encore `HAIR_TINTS`.
- La variation par mèche n'est pas traitée : le reflet garde une continuité trop régulière. C'est le prochain lot le moins coûteux.

## Échecs de la suite complète

Aucun ne passe par le code v10. `anatomy.test.ts` (cinq cas de géométrie du visage), `avatar-surface.test.ts` (`long-side-waves`, fichier introuvable), `brows.test.ts` (attend cinq teintes, la sixième date du 4 novembre) et `zz-probe-lips.test.ts` (variable `PROBE_OUT` absente). Les trois premiers fichiers échouent de la même façon dans le worktree `portrait-etude`, resté en v9 ; `zz-probe-lips.test.ts` dépend seulement de sa variable. Ils n'ont pas été modifiés.

## Sources

[Chiang et al., Eurographics 2016](https://media.disneyanimation.com/uploads/production/publication_asset/152/asset/eurographics2016Fur_Smaller.pdf) ; [PBRT, Scattering from Hair](https://www.pbr-book.org/4ed/Reflection_Models/Scattering_from_Hair) ; Zinke et al., *Dual Scattering Approximation for Fast Multiple Scattering in Hair*, SIGGRAPH 2008 ; Karis, *Physically Based Hair Shading in Unreal*, SIGGRAPH 2016.

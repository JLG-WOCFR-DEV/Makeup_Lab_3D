# Coupes à dessiner — du classique au moderne (23 décembre 2026)

Vingt-deux coupes, dont dix-neuf pour femme et trois mixtes. « Difficulté » est mon estimation pour notre générateur de
mèches : ★ réemploie ce qui existe (queue, boucles, dégradé), ★★ demande une nouvelle forme, ★★★ demande une nouvelle
technique (tressage, torsades, cheveux posés sur les épaules). « Remplace » cite une coupe actuelle du studio dont elle
prendrait la place si elle est plus belle.

## Classiques

| #   | Coupe                                                   | Forme                                                             | Longueur  | Difficulté | Remplace           |
| --- | ------------------------------------------------------- | ----------------------------------------------------------------- | --------- | ---------- | ------------------ |
| 1   | **Carré droit** [1]                                     | une seule ligne nette, sans dégradé                               | mâchoire  | faite      | Carré court        |
| 2   | **Carré français** [1][2]                               | lèvres ou menton, frange, texture souple                          | menton    | faite      | Carré à frange     |
| 3   | **Carré plongeant** [1]                                 | plus court à la nuque, plus long devant                           | menton    | faite      | —                  |
| 4   | **Lob, carré long** [1]                                 | entre le menton et la clavicule                                   | clavicule | faite      | Mi-long souple     |
| 5   | **Pixie** [3]                                           | nuque et côtés courts, dessus un peu plus long                    | courte    | faite      | Pixie              |
| 6   | **Long dégradé** [3]                                    | long, mèches étagées qui encadrent le visage                      | longue    | faite      | Long lisse         |
| 7   | **Ondulations Hollywood** [4]                           | grands crans brillants, raie de côté, œil dégagé                  | longue    | faite      | Longues ondulations |
| 8   | **Chignon bas** [4]                                     | chignon serré sur la nuque, tempes tirées                         | attachée  | faite      | Chignon            |
| 9   | **Chignon banane** [4]                                  | longueurs roulées verticalement à l'arrière                       | attachée  | faite      | —                  |

## Rétro revenues à la mode

| #   | Coupe                                                   | Forme                                                             | Longueur  | Difficulté | Remplace           |
| --- | ------------------------------------------------------- | ----------------------------------------------------------------- | --------- | ---------- | ------------------ |
| 10  | **Shag années 70** [3][5]                               | dégradé très marqué, frange, pointes effilées                     | mi-longue | faite      | Shag dégradé (IA)  |
| 11  | **« Rachel » années 90** [4]                            | mi-long dégradé, mèches tournées vers le visage                   | mi-longue | faite      | —                  |
| 12  | **Hime** [6]                                            | frange droite, mèches latérales à la joue, long et lisse derrière | longue    | faite      | —                  |
| 13  | **Afro ronde** — mixte                                  | boule régulière de boucles très serrées                           | volume    | faite      | Afro               |

## Modernes

| #   | Coupe                                                   | Forme                                                             | Longueur  | Difficulté | Remplace           |
| --- | ------------------------------------------------------- | ----------------------------------------------------------------- | --------- | ---------- | ------------------ |
| 14  | **Courte bouclée, nuque dégradée** [5] — **faite**      | boucles en volume dessus, côtés et nuque courts                   | courte    | faite      | —                  |
| 15  | **Queue haute ondulée** — **faite**                     | queue haute, mèches de tempe libres                               | attachée  | faite      | Queue de cheval    |
| 16  | **Bixie** [1][2][7]                                     | plus longue qu'une pixie, plus courte qu'un carré                 | courte    | faite      | —                  |
| 17  | **Micro-carré** [1][2]                                  | très court, structuré, aux lèvres                                 | lèvres    | faite      | —                  |
| 18  | **Carré italien** [1][7]                                | contour droit, intérieur souple, plus de corps                    | sous menton | faite    | —                  |
| 19  | **Papillon** [7]                                        | étages courts autour du visage, longueurs gardées                 | longue    | faite      | —                  |
| 20  | **Wolf cut court** [5][7]                               | dessus en volume, étages francs, nuque plus longue                | mi-longue | faite      | —                  |
| 21  | **Crop texturé, côtés fondus** [8] — mixte              | court, haché, petite frange, dégradé sur les côtés                | courte    | faite      | —                  |
| 22  | **Mulet doux** [4][8] — mixte                           | court devant et sur les côtés, long sur la nuque                  | mi-longue | faite      | —                  |

La troisième coupe mixte est l'afro ronde (13). Tresses plaquées et nattes ne sont pas dans cette liste : elles demandent
un générateur de tressage, à traiter comme un lot à part.

## Ordre proposé

1. **Bixie, pixie et crop texturé** : faites le 23 décembre, avec un générateur de coupes étagées (`scripts/hair-groom/layers.mjs`).
2. **Carré droit, français, plongeant, italien, micro** : faits le 24 décembre, un seul générateur réglé cinq fois
   (`scripts/hair-groom/falls.mjs`).
3. **Chignon bas** : fait le 24 décembre ; il partage les longueurs tirées de la queue de cheval (`scripts/hair-groom/tied.mjs`).
4. **Lob** : fait le 24 décembre, sixième réglage du générateur de carrés. **Shag**, **wolf cut**, **« Rachel »** et **mulet doux** :
   faits le même jour, avec des étages. **Afro ronde** : faite le même jour, avec son propre générateur (`scripts/hair-groom/afro.mjs`).
5. **Long dégradé** : fait le 24 décembre, avec des longueurs posées sur chaque buste (`hair-drape.ts`).
6. **Papillon** et **hime** : faites le 24 décembre, sur la même pose. **Hollywood** : faites le même jour, avec
   `hair-drape-fit-v2`, qui garde les grandes ondulations sous l'épaule. **Chignon banane** : fait le même jour, le
   dernier du catalogue, avec son propre rouleau (`scripts/hair-groom/french-twist.mjs`).

Depuis le 24 décembre, le salon de coiffure du studio permet aussi de partir d'une coupe et de la retailler à la main :
frange, dégradé, longueur, boucles, raie. Il ne remplace pas ce catalogue pour les nattes, chignons et torsades.

## Sources

Les tendances 2026 viennent de magazines et de coiffeurs cités par eux, pas de statistiques. Forme de l'afro ronde : aucune
source précise trouvée. Les pages 1 à 3 et 5 ont été lues, en partie pour 2 et 5 ; les autres seulement par le résumé de la
recherche. Placement en « rétro » ou « moderne », difficulté et ordre : mon avis.

1. [Hadviser, 30 types de carrés](https://hadviser.com/types-of-bob-haircuts)
2. [Who What Wear, coupes courtes 2026](https://www.whowhatwear.com/uk/beauty/hair/short-hair-trends-2026)
3. [Latest Hairstyles, 30 coupes classiques](https://www.latest-hairstyles.com/galleries/classic-haircuts-for-women.html)
4. [Stacker, coiffures par décennie](https://stacker.com/stories/2895/popular-hairstyles-through-decades)
5. [Marie Claire, 15 tendances courtes 2026](https://www.marieclaire.com/beauty/hair/short-hair-trends-2026/)
6. [W Magazine, la coupe hime](https://www.wmagazine.com/beauty/hime-haircut-tiktok-trend-explainer) et [Wikipedia](https://en.wikipedia.org/wiki/Hime_cut)
7. [NewBeauty, coupes du printemps 2026](https://www.newbeauty.com/most-popular-haircuts-spring-2026)
8. [MR PORTER, cheveux courts et mulets](https://www.mrporter.com/journal/grooming/hair-microtrends-men-25467668)

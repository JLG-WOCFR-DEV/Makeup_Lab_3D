# Intensité du Smoky et du Douyin, 16 novembre 2026

Les témoins utilisent MakeupNeutral, WebGPU compute, la même caméra, le même éclairage et de nouveaux profils Chrome. Le visage est figé dans la pose de travail et le film est en pause. Les comparaisons initiales isolent les yeux du Smoky et les lèvres du Douyin sur le même moteur v0.16. Les gestes proviennent du pointeur du Studio. Les gros plans gardent le cadrage et la résolution du navigateur.

Le pilote lit des carrés de 5 × 5 pixels autour de repères UV fixes dans le rendu sRGB. Les moyennes en unités 0–255 décrivent ces régions de l'image sous cet éclairage. Les plages nues du Smoky ont des valeurs identiques avant les deux essais.

## Smoky

Le chocolat réchauffe le coin externe et le ras inférieur. Un passage de khôl noir au pinceau plat place le noyau charbon dans le tiers externe, près de la racine des cils. Quatre chemins par œil au pinceau Estompe tirent la matière vers le creux et l'intérieur. Les huit gestes portent effectivement le modèle de prélèvement. La paupière garde sa texture et un coin interne plus clair.

Le premier essai assombrissait franchement le haut du pli. Il formait une virgule séparée de la ligne des cils. Le relevé de rayons sur la paupière fermée a déplacé le noyau vers la racine réelle. Les coordonnées y sont fortement comprimées dans l'atlas. Deux passages y saturaient le charbon en aplats, tandis qu'une pose très légère au pinceau rond restait trop discrète. L'essai retenu reprend un seul passage au pinceau plat avec une dose intermédiaire, et un trajet d'estompe supplémentaire vers le centre. Les quatre témoins restent dans `essai-1/` à `essai-4/`.

| Mesure au ras externe | Visage nu | Recette précédente | Smoky retenu |
|---|---:|---:|---:|
| Luma, yeux ouverts | 44,7 | 41,7 | 29,7 |
| Luma, yeux fermés | 79,5 | 75,8 | 60,3 |

Les gros plans `temoin-racine/smoky-yeux-*.png` et `essai-4/smoky-yeux-*.png` montrent le rapprochement du charbon vers les cils et le fondu vers le creux. Les reflets de la peau restent visibles au centre des paupières fermées.

## Douyin

Un voile nude léger atténue la teinte native aux bords. Deux passages d'encre baie concentrent la couleur près de la jonction intérieure. Quatre gestes avec l'outil Estomper partent de l'encre et la tirent vers les côtés, sur les deux lèvres. Ils portent effectivement le modèle de prélèvement dans le look exporté.

| Mesure des lèvres | Recette précédente | Recette renforcée |
|---|---:|---:|
| Luma au centre | 59,1 | 44,4 |
| Luma aux bords | 60,3 | 62,3 |
| Écart centre moins bords du canal rouge moins vert | 9,7 | 31,6 |

Les gros plans `temoin/douyin-levres-open.png` et `essai-1/douyin-levres-open.png` montrent le renforcement du centre et la transition sur la lèvre du bas. L'étape d'estompe supplémentaire porte la recette Douyin à neuf étapes. Aucun produit de paillettes ou de cils en touffes n'entre dans cette recette.

## Vérification des ancres de mascara

Trois coordonnées d'îlots de cils avaient été arrondies à quatre décimales dans le pilote. Avec leurs valeurs d'origine, les trois projections réussissent déjà sur le moteur précédent. Le témoin `cils-coordonnees-temoin/` dépose 31 gestes et 4 010 / 3 933 cellules pigmentées sur les cils droit / gauche, sans ancre indisponible. Ce résultat isole une imprécision du pilote. L'acquisition des fibres par le pointeur est qualifiée séparément.

## Témoin sur le moteur v0.17

Les deux étapes d'estompe utilisent `brush-pickup-v2` et le Studio mesure une réserve positive après chacune. Le Smoky garde un ras externe plus sombre que l'ancienne recette, avec des moyennes de 33,4 yeux ouverts et 64,3 yeux fermés. L'écart rouge moins vert du Douyin entre centre et bords atteint 34,3. Ce témoin de transition précède le lot complet qui inclut la correction du nez. Voir `optique-v17/`.

## Série complète v0.17

Les six recettes draft-5 ont enregistré **56 étapes sur 56, 481 gestes et 98 captures d'étapes**. Les 1 100 ancres contrôlées sont toutes utilisables. Aucun refus de produit, refus d'allocation ni erreur JavaScript n'est enregistré. Le lot est consolidé à partir de deux parcours sur le même bundle figé, avec un processus Chrome neuf par style.

| Style | Étapes posées | Gestes | Ancres indisponibles / contrôlées |
|---|---:|---:|---:|
| Clean girl | 8/8 | 48 | 0/128 |
| Smoky classique | 11/11 | 58 | 0/234 |
| Old Hollywood | 8/8 | 124 | 0/217 |
| Latte | 8/8 | 45 | 0/154 |
| Soft glam | 12/12 | 108 | 0/202 |
| Douyin | 9/9 | 98 | 0/165 |

Dans le lot final, la luma du ras du Smoky mesure 35,2 yeux ouverts et 67,1 yeux fermés. Le dégradé s'étend du ras externe vers le creux, avec des reflets visibles au milieu de la paupière. Pour le Douyin, la luma du centre et des bords mesure respectivement 45,2 et 67,1. L'écart du canal rouge moins vert atteint 32,2 contre 9,7 dans le témoin précédent. Le Smoky et le Douyin enregistrent huit et quatre gestes d'estompe v2, respectivement, avec prélèvement mesuré.

Chacune des cinq étapes de mascara utilise douze tractions sur les cils des deux yeux. Le journal et les champs pigmentés GPU confirment les deux calques de cils. Les gros plans d'Old Hollywood, de Soft Glam et de Douyin montrent la teinte sur les deux ailes du nez et une lisière de teint progressive sur le front. Les ombres des plis du nez restent visibles.

Les captures et looks sont dans `output/look-templates-intensite-2026-11-16/consolide/`. Les comparatifs juxtaposent la référence à gauche et le nouveau résultat à droite. `comparatifs/smoky-ouvert.png`, `comparatifs/smoky-ferme.png` et `comparatifs/douyin-levres.png` reprennent les recettes précédentes comme références. `comparatifs/front.png` et `comparatifs/nez.png` comparent le visage nu et le fond de teint Old Hollywood au même cadrage. Chaque dossier de fond de teint contient aussi ses propres vues de front et de nez.

Les 14 tests de capacité passent. La série visuelle est réalisée sur MakeupNeutral en WebGPU compute. Les différences d'horodatage des événements de pointeur modulent la quantité de dépôt entre deux relectures.

# Cheveux : silhouette sous-pixel et cuir chevelu (hair-shading-v2) — 31 octobre 2026

Suite du diagnostic du 30 octobre (gros plans de la coupe « Carré court » sur MakeupNeutral, WebGPU, Studio doux).
Les deux défauts les plus visibles de face étaient : une lisière nette « peinte » sans cuir chevelu, et des mèches
fines rendues comme des traits sombres. `hair-shading-v2` les traite ; `hair-shading-v1` et l’historique
`epic-hair-cards-v1` restent sélectionnables et inchangés. Approximation web : aucune équivalence avec le groom
Unreal n’est revendiquée, les constantes sont des choix visuels versionnés.

## Ce qui change à l’écran

- **Mèches fines** : plus de contours sombres autour des pointes et des mèches isolées ; la masse reste dense, la
  silhouette s’effile. Les plaques « mouillées » de v1, dues à des mèches épaissies, disparaissent.
- **Cuir chevelu** : sous la coupe, la peau s’assombrit à travers la couleur des fibres là où les racines sont
  denses, des follicules apparaissent et se raréfient progressivement vers la lisière, la peau devient plus mate et
  perd la lumière ambiante sous le volume. La raie et l’espace entre les tresses ne ressemblent plus à un front nu.

## Diagnostic de la silhouette

L’atlas Attribute Epic est binaire : sur `bob-attribute.png` (4096²), toutes les valeurs de couverture sont 0 ou 1,
11,4 % de couverture moyenne, mèches de 1 à 2 texels de large (médiane 2, p90 7). v1 affûtait la couverture filtrée
au seuil 0,12 à toute distance : dès que l’atlas est réduit (cas courant à l’écran), une mèche couvrant un tiers de
pixel devenait opaque, d’où des mèches épaissies et sombres.

Première tentative : garder la fraction filtrée et laisser l’alpha-to-coverage la traduire. Les mèches
deviennent fines, mais en vue moyenne la masse du carré à frange devient translucide et grise. Cause vérifiée par une
expérience A/B dans le studio : avec le même alpha, toutes les cartes allument les mêmes échantillons MSAA, donc
cinq couches à 30 % couvrent toujours 25 % au lieu de 83 %. Un tirage indépendant par couche rend la masse opaque.
Three 0.186 n’expose pas `sample_mask` en TSL, d’où la solution retenue.

## Modèle `hair-shading-v2` (`apps/web-studio/src/hair-shading.ts`)

- Atlas agrandi (moins de 0,6 texel par pixel) : affûtage au bord réel de la mèche (0,5) au lieu de 0,12.
- Atlas réduit (plus de 1,4 texel par pixel) : la fraction filtrée devient une probabilité. Chaque fragment la compare
  à son propre seuil, un bruit à gradient entrelacé décalé par la graine de mèche (B de l’atlas) : indépendant entre
  couches et fixe pour une image en pause. La rampe de 0,35 reste presque binaire et laisse l’alpha-to-coverage
  lisser le grain.
- Le reste du matériau (BSDF R/TT/TRT, mélanine, carte d’opacité profonde) est celui de v1. v1 et v2 partagent un
  seul matériau ; un uniform sélectionne la silhouette, sans recompilation, et le chemin v1 garde ses nœuds.

## Modèle `hair-scalp-v1` (`hair-scalp-map.ts`, `hair-scalp-worker.ts`, `hair-scalp.ts`)

Les cartes Epic arrivent sans casque ni texture de cuir chevelu (rapport des coupes du 26 octobre). Quand une coupe
est affichée pour la première fois, un worker mesure, depuis ses cartes ajustées au visage, une carte 256² en UV0 de la
peau :
- **R, racines** : couverture des fibres posées sur la peau (de −2 à +4 mm), noyau gaussien latéral de 1,6 mm,
  densité = 1 − e^(−1,5 × couches de couverture par aire de peau) ;
- **G, occlusion** : couverture des fibres au-dessus de la peau jusqu’à 2,7 cm, pondérée par l’angle solide caché,
  occlusion = 1 − e^(−0,8 × angle caché), mesurée un texel sur quatre puis interpolée.

Échantillonnage déterministe (suite R2) : fin (1,3 mm) sur les cartes proches de la peau, grossier (4,4 mm) ailleurs,
sur l’atlas moyenné par blocs de 8². Les échantillons sont agrégés par voxels (centroïdes) puis regroupés en seaux
de la taille du rayon de recherche. Les îles UV débordent de deux texels pour le filtrage bilinéaire.

Sur la peau (`AvatarSurface.nativeColor`, `nativeRoughness`, `aoNode`), uniquement avec `hair-shading-v2` et une coupe
visible :
- couleur × mix(1, filtre d’une fibre de la teinte courante, 0,55 × densité), puis follicules : un point décalé par
  cellule de 1 mm environ, conservé avec une probabilité de 1,25 × densité (lisière progressive), opacité 0,8,
  ramené à sa couverture moyenne quand la cellule passe sous deux pixels ;
- rugosité tirée vers 0,85 (× 0,7 × densité) ;
- lumière indirecte × (1 − 0,75 × occlusion).

`nativeColor` alimente à la fois la composition GPU et la superposition CPU : les deux chemins voient le même cuir
chevelu, les champs peints et le MakeupLook ne changent pas. La carte appartient à la coupe (`AvatarHair.scalp`),
libérée avec elle ; une mesure qui se termine après la libération est ignorée. Hors look, hors projet.

## Vérifications

- `tsc --noEmit` réussi ; **196 tests / 27 fichiers** via Portly (`npm test -- --maxWorkers=1`), dont
  `tests/hair-scalp.test.ts` (racines sous une carte posée, lisière progressive, occlusion sans racines sous une carte
  haute, rien sous la peau, couverture vide, déterminisme au bit près, débordement des îles UV) et
  `tests/hair-shading.test.ts` (modèles, constantes v1 intactes, v1/v2 sur le même matériau).
- Harness `scripts/hair-shading-proof.html`, étendu à trois colonnes (historique, v1, v2) et à l’attente du calcul
  du cuir chevelu : 3 coupes (carré, mi-long souple, chignon) × 3 ambiances × 2 vues, panneau masqué
  (`?timerFrames`), canvas 960 × 800.
  - **WebGPU** (Apple Metal 3) : réussi. Pause pixel-identique (0 pixel) pour les 3 modèles × 3 coupes ; look JSON et
    SHA256 des buffers inchangés ; aucune erreur GPU ; effet de la carte d’opacité identique au rapport du 26 octobre
    (32 267 / 37 601 / 28 130 pixels assombris). Rapport `output/hair-v2/hair-shading-webgpu.json`.
  - **WebGL2** : planches, carte d’opacité (32 287 / 37 645 / 28 169 pixels assombris) et look inchangé conformes.
    Première passe complète en échec sur une seule pause : chignon v2, 767 983 pixels différents sur 768 000,
    écart 243 dès le pixel 0 du fond, donc une image entière vide ou différente et non un bruit des cheveux. La relance
    du chignon seul (`?styles=bun`) a réussi avec 0 pixel pour les trois modèles. L’événement n’est pas expliqué ;
    rapports `hair-shading-webgl-run1.json` (échec) et `hair-shading-webgl.json` (relance).
    Coût « soumission + readPixels » identique entre v1 et v2 : 8,0 / 8,0 ms carré, 9,1 / 9,1 ms mi-long,
    4,3 / 4,1 ms chignon (historique 0,8 à 1,3 ms, sans cheveux 0,9 ms).
- Captures dans le studio réel (`output/hair-v2/`, non versionné : rendus d’assets Epic) : gros plans face, tempe,
  sommet, trois-quarts, frange, tresses plaquées et long lisse, v1 contre v2.

## Coût

- Rendu : v2 ajoute deux dérivées et un bruit par fragment de carte, plus une texture 256² et quelques nœuds sur
  la peau. Le temps « soumission + attente » du harness WebGPU est du même ordre pour v1 et v2 (16,4 / 16,3 ms carré,
  16,6 / 17,0 ms mi-long, 5,0 / 3,8 ms chignon), mais cette mesure reste instable en WebGPU et n’est pas une mesure par
  passe.
- Cuir chevelu : hors du fil principal. Panneau visible, carré : 290 ms de calcul dans le worker (échantillonnage
  130 à 150 ms), 0,7 s jusqu’à l’affichage, chargement du module compris. Panneau masqué (harness), les mêmes étapes
  ont pris 1,1 à 1,9 s. Le fil principal ne fait que copier les positions et le masque de couverture (16 Mo).
  Une première version synchrone bloquait l’interface 2,2 s : à ne pas réintroduire.

## Limites

- Grain résiduel sur la silhouette (seuils stochastiques fixes dans l’espace écran), visible en gros plan et qui
  ondule quand la caméra bouge. Une accumulation temporelle ou un masque d’échantillons le réduirait, mais pas sans
  changer la vérification de pause.
- La carte du cuir chevelu est mesurée sur la forme du visage au moment de l’affichage ; les modifications de
  morphologie ultérieures ne la recalculent pas (l’UV0 reste valable, le décalage est faible).
- Les tresses plaquées gardent des taches de racines irrégulières entre les tresses (cartes courtes éparses).
- Pas de cheveux de lisière ni de duvet en géométrie, pas de tangente lissée pour un reflet en anneau, pas
  d’occlusion volumique des cartes elles-mêmes : pistes 3 à 5 du diagnostic, encore à faire.

# Étude de portrait sur photo — 4 novembre 2026

Première intervention après le rejet du portrait à curseurs. Tout vit dans le worktree `.claude/worktrees/portrait-etude` (branche `claude/portrait-etude`, non commitée), instantané du dossier principal. Aucun fichier partagé, asset existant, étude IndexedDB ou projet n’est modifié.

**Ce n’est ni un sosie ni une reconstruction de la personne.** Aucune mesure ci-dessous ne prouve une ressemblance : le critère est la comparaison à l’aveugle par Jérôme. Étude locale, à ne pas publier ni diffuser. La licence MetaHuman n’a pas pu être lue (page sous connexion) et reste à vérifier.

## Méthode

- **Banc** (`scripts/portrait-etude/bench.ts`) : studio réel, même pose et même cadrage que la photo. Pose estimée : lacet −16,6°, tangage 1,4°, roulis −0,9°. Le lacet et le tangage passent par la position de la caméra (focale longue, champ de 8°) ; le roulis n’est pas appliqué.
- **Visage** (`fit.py`, `build.py`) : 10ᵉ base locale `etude`, dérivée et non versionnée.
  - Les 9 bases se correspondent exactement par UV0 (24 408 points), une fois recalées sur le crâne (décalages allant jusqu’à 158 mm entre elles).
  - Mélange d’identités (Neutre 34 %, Asha 28 %, Vivian 26 %, reste faible) borné au visage, plus déformation dense symétrique depuis 376 repères visibles sur 468.
  - Résidu de reprojection : 7 px avec le mélange, 3 px après déformation (0,5 mm). Déplacement maximal 5,5 mm par rapport à Vivian.
  - UV0, UV1 et indices inchangés : le maquillage fonctionne. Dents, coque des yeux, cils et sourcils suivent la peau ; les globes se déplacent rigidement.
  - Correction manuelle assumée : paupière supérieure abaissée d’environ 1 mm, inférieure remontée de 0,5 mm.
- **Peau** (`skin.py`) : albédo de Vivian désaturé et réchauffé. La photo n’est pas projetée et son maquillage n’est pas figé. Testées sur la même géométrie, Neutre, Aoi, Lani, Aera, Asha et Ada ne donnent pas mieux.
- **Coiffure** (`hair.py`) : les rubans Epic Long Straight sont reposés sur des guides, en trois copies (103 074 triangles), atlas et UV inchangés. Raie décalée, balayage sur le front, mèches groupées en S cohérents, élargissement vers la poitrine.
- **Couleur** : teinte locale `etude-ombre`, dégradé selon la hauteur. Le modèle mélanine seul ne peut pas atteindre le rapport R:V:B de la photo ; un terme d’absorption propre à cette teinte le complète. Non versionné, à requalifier avant toute intégration.
- **Look** : vrais gestes du moteur sur les repères (fard chocolat, eyeliner noir, rouge nude, gloss). Le fond de teint et le bronzer ont été retirés car leur rejeu était trop lent : le teint chaud vient de la texture.

## Résultats

- Planche : `output/etude/planche-aveugle.png`. Photo, puis X, Y et Z, avec la même pose, la même lumière et le même look. Clé dans `output/etude/b9-cle.json`, à n’ouvrir qu’après le jugement.
- Vues larges de la base d’étude : `output/etude/b9-face.png`, `b9-trois-quarts.png`, `b9-dos.png`.
- Corrections trouvées en route : azimut qui faisait traverser le visage à des cartes arrière ; bases non recalées (46 mm de décalage médian au premier essai) ; repères mal masqués par une inversion x/y du recadrage.

## Limites visibles

- **Visage** : une seule vue, pas de modelage fin de l’expression ; bouche fermée contre bouche entrouverte sur la photo ; iris plus clair et plus visible.
- **Cheveux** : les pointes tirent sur le gris, sans l’or pêche de la photo ; les rubans restent visibles de près ; le dos présente des trous à la nuque, un artefact sur la couronne et une mèche isolée trop longue. Rien de tout cela n’est qualifié.
- **Non vérifié** : tests du projet sur ces ajouts, autres ambiances, WebGL2, mouvement des cheveux, performances avec 103 074 triangles. La base d’étude n’est pas intégrée au sélecteur de portraits.

## Deuxième passe (recalage sur le code courant)

Le worktree est recalé sur le dossier principal du 4 novembre au matin : `hair-shading-v10`, Visage vivant, nouvelles collections. Mes rustines de teinte v2 sont abandonnées.

- **Couleur** : dégradé selon la hauteur porté sur `hair-shading-v10` (racines eumélanine dominante, pointes dorées), variation par carte réduite à 16 % car 50 % faisait des blocs. Local au worktree, non versionné.
- **Dos** : plus de trou à la nuque. Pas de raie à l'arrière, phase des ondulations continue en azimut, amplitude réduite. Longueur plafonnée pour supprimer la mèche trop longue.
- **Tempe** : cartes avant plaquées au crâne au niveau du visage, évasement sous la mâchoire. Supprime le vide noir.
- **Expression** : pose figée du rig existant (`jawRelax` 1, `softSquint` 0,8, fermeture de paupière 0,16). Les morphs de Vivian s'appliquent car l'ordre des sommets est conservé. Aucune sculpture.
- **Iris** : gris-bleu sombre `#3e4a55` en remplacement local du gris du catalogue.
- **Rendu** : pilote sans écran `scripts/portrait-etude/drive.mjs` (Chrome for Testing, WebGPU), indépendant du panneau.

Planche : `output/etude/planche-aveugle-2.png`, clé `output/etude/c5-cle.json`. Mêmes pose, expression, lumière et look pour K, L et M.

Essai écarté : plaquer aussi le côté droit ne supprime pas les rubans clairs en haut à droite et casse la zone près de l'œil.

Limites encore visibles : rubans clairs détachés en haut à droite, plaques de cartes de près, marque claire sur le cou, sourcils peu marqués. La coiffure actuelle (fibres lisses) reste de plus près la plus propre : le gain de la nouvelle coupe porte sur la silhouette, pas sur la surface. Le dégradé et l'iris modifient des valeurs locales : à versionner proprement avant toute intégration. Tests du projet non relancés sur ces ajouts.

## Reconstruction multi-vues du 5 novembre : deux bases d'étude

Bases `etude-sydney` et `etude-scarlett`, dérivés locaux non versionnés. Études locales, non publiées, sans sexualisation et sans revendication d'identité. La licence MetaHuman reste à vérifier par Jérôme. Pour Scarlett, seuls la couleur rousse et l'esprit de la période sont visés : ni costume, ni accessoire, ni image du film.

- **Sources** : `output/portraits/refs/sources.json` (lien, auteur, licence, date, sha256), toutes sur Wikimedia Commons, CC BY 2.0/3.0/4.0, CC BY-SA 4.0 ou domaine public. Les photos ne sont intégrées à aucun asset ni texture.
- **Période réelle** : Sydney, septembre 2024 à octobre 2025, aucune photo libre datée de 2026. Scarlett, 2 photos sur 12 d'octobre 2010, le reste de 2008 et 2012, blonde sur la plupart, donc la couleur des cheveux ne vient pas des photos.
- **Angles** : lacet de −24° à +37° (Sydney) et de −34° à +34° (Scarlett). Aucun vrai profil : les vues de profil sont extrapolées, pas mesurées.
- **Méthode** (`fit-multi.py`) : une pose par photo, mélange d'identités et déplacements symétriques partagés, Huber, visibilité par normale, poids figés pendant la résolution de pose. Les sourires ne contraignent que le haut du visage.
- **Résidu moyen pondéré** : 1,04 mm (Sydney, 9 vues) et 0,83 mm (Scarlett, 12 vues). Il mesure la reprojection des repères, pas une ressemblance.
- **Photo écartée** : `4cbe25b6` montrait une autre personne à l'arrière-plan, car le sujet, de profil, n'est pas détecté. Repérée sur la planche, retirée de l'ajustement. Le choix du plus grand visage ne suffit pas à valider une photo : il faut regarder les planches.
- **Coiffures** : `etude-sydney-waves` et `etude-scarlett-curls`, 206 148 triangles, cartes Epic reposées sur guides, 6 copies à demi-largeur. Dégradé racines-pointes local (`apply-local.py`), non versionné.
- **Sourcils** : recalés en hauteur sur leurs repères (−0,6 à −1,2 mm).

Planches : `output/portraits/planches/`. Une comparaison par photo, plus les planches `*-final.png` et les tours `*-final-tour.png`.

Limites visibles : sourires du rig plus faibles que sur les photos ; regard de Scarlett encore trop ouvert ; roux brun cuivré à pointes olive, pas un roux franc ; cartes visibles sur le dessus et les côtés de la tête ; bande sombre et raie à l'arrière, trou à la nuque ; aplats des cartes de profil. Le maquillage est une approximation par gestes, sans reprise des looks des photos.

Non vérifié : suite de tests du projet sur les rustines locales, WebGL2, performances avec 206 148 triangles, mouvement et bijoux sur ces coupes. Studio réel : les deux visages s'ouvrent sur WebGPU sans erreur ; le choix des coupes dans la galerie n'a pas été parcouru.

## Coiffures, passe du 6 novembre

Corrections du générateur `hair.py`, sans changement de la base de visage :

- **Arrière** : plus de borne en azimut, regroupement des mèches et phase des ondulations périodiques. ±180° se rejoignent, la raie arrière et le trou de nuque disparaissent.
- **Dessus** : passage progressif entre les régimes avant et arrière (66° à 100°), au lieu d'un seuil net à 83°. Le croisillon sur le dessus diminue, sans disparaître.
- **Visage** : les cartes avant longent la lisière jusqu'à la tempe avant de descendre, et une zone est interdite entre le front et le menton. Les racines dispersées ne descendent plus sous leur lisière. Une première tentative de dispersion avait fait passer des mèches devant l'œil.
- **Finesse** : 8 copies à 0,38 de largeur, 274 864 triangles par coupe, GLB de 17,1 Mo contre 6,4 Mo pour le premier réglage à 103 074 triangles. Copies arrière étalées en azimut.
- **Couleur** : terme d'absorption local `tintExtra`, propre aux teintes d'étude, en plus de la mélanine. Il donne un vrai roux sans pointes olive. Blond moins sombre aux racines. Non versionné, à requalifier avant toute intégration.

Vérifié : les deux coupes se choisissent dans la galerie du vrai studio, sans erreur, sur WebGPU. Les vignettes de ces deux coupes n'existent pas : la galerie affiche son repli.

Limites encore visibles : aplats sur les flancs de profil, front plus dégagé que sur les photos, petite ouverture dans l'ourlet arrière de la coupe blonde, base du dos sombre. Les coupes ne reprennent pas les chignons et queues de cheval des photos : la coiffure demandée diffère de celles photographiées. Performances non mesurées avec 274 864 triangles, WebGL2 et mouvement non vérifiés, suite de tests non relancée.

## Visages, passe du 6 novembre : boucle de contrôle sur le rendu

Avant cette passe, l'ajustement ne visait que le maillage. `refine-round.sh` et `refine.py` détectent maintenant les mêmes repères sur le rendu réel, sans cheveux, mesurent l'écart à la photo et le réinjectent dans `fit-multi.py`, lissé par arêtes. Quatre vues sans sourire par portrait.

Écart moyen entre repères de la photo et repères détectés sur le rendu (mm) :

| Zone | Scarlett avant | Scarlett après | Sydney avant | Sydney après |
|---|---|---|---|---|
| Paupières | 2,06 | 0,96 | 1,21 | 1,13 |
| Sourcils | 3,07 | 1,15 | 1,87 | 1,30 |
| Nez | 1,90 | 1,25 | 0,91 | 0,62 |
| Lèvres | 2,66 | 1,43 | 1,37 | 1,12 |
| Contour | 4,51 | 1,61 | 3,50 | 3,86 |

Ces chiffres comparent deux détections et ne mesurent pas une ressemblance. Le contour de Sydney n'est pas fiable : ses cheveux cachent la mâchoire sur ces photos, il est donc exclu de la correction. Pour Scarlett, les paupières sont remontées de 0,64 à 0,96 mm volontairement.

Choix fondés sur les gros plans, pas sur les chiffres :

- **Paupière de repos** : fraction du clignement Epic intégrée à la forme (50 % pour Scarlett, 22 % pour Sydney), car l'ajustement seul laissait un regard écarquillé. Les corrections de paupières sont exclues de la boucle. Le clignement animé part maintenant d'une paupière déjà abaissée : non vérifié.
- **Iris** : gris local assombri (`#39403b`), réglage de teinte non versionné.
- **Sourcils** : style épais pour Scarlett.
- **Bouche** : arêtes des lèvres moins souples et corrections lissées.

Bug corrigé : en ajoutant le choix du rouge à lèvres dans `studyLook`, le paramètre `lip` avait été masqué par la variable de boucle. Aucun geste de rouge à lèvres n'était appliqué depuis ce changement, ce qui concerne les planches des deux passes précédentes. Les lèvres pâles qu'on y voit ne décrivaient donc pas le modèle.

Limites encore visibles : sourires du rig plus faibles que sur les photos, regard de Scarlett encore un peu fixe, front haut, lèvres peintes plus petites que sur les photos, sourcils plus clairs et plus raides. Le rouge est celui du catalogue, pas celui de chaque photo.

## Sourires, passe du 6 novembre

`softSmile` est un léger sourire (coin de bouche à 40 %, sans ouverture) : il ne pouvait pas reproduire les photos. Canal d'étude `broadSmile`, calculé hors ligne depuis le `head.dna` local de Vivian par `bake-smile.mjs`, dans `output/portraits/smile-bake/` : traction du coin 85 %, lèvre supérieure 45 %, lèvre inférieure 40 %, étirement 20 %, pommette 55 %, pli nasolabial 30 %, ouverture de mâchoire 14 %.

Les seize canaux de `face-motion-v1` et les assets partagés sont inchangés. `broadSmile` n'existe que sur `etude-sydney` et `etude-scarlett`. Ajout local au worktree, non versionné : il devrait devenir un nouveau modèle et un nouveau calcul des neuf visages pour entrer au studio.

Mesure sur quatre photos souriantes par portrait, en unités de distance entre les coins externes des yeux :

| | Largeur | Remontée | Ouverture |
|---|---|---|---|
| Scarlett, photos | 0,663 | 0,068 | 0,181 |
| Scarlett, rendu | 0,688 | 0,063 | 0,177 |
| Sydney, photos | 0,731 | 0,061 | 0,131 |
| Sydney, rendu | 0,741 | 0,067 | 0,150 |

Ces trois proportions décrivent l'ampleur du sourire, pas sa ressemblance. La pose est la même pour toutes les photos : elle ne reproduit pas chaque sourire.

Dents : texture de Vivian éclaircie et désaturée (`teeth.py`), gencives préservées. Les bases `etude-*` utilisent ce dérivé local.

Essai : `http://localhost:3019/?sourire` fige la pose dans le vrai studio. Les deux visages s'y ouvrent sans erreur sur WebGPU. Cette pose fige aussi Visage vivant, qui n'utilise pas `broadSmile`.

Limites : dents trop espacées et sombres entre elles, surtout de près ; sourire plus figé que sur les photos, pommettes et plis moins marqués ; les deux visages partagent la mécanique de Vivian. Suite de tests, WebGL2, performances et clignement non vérifiés.

## Clignement et performances, passe du 6 novembre

Deux défauts venaient de la passe précédente, et ils sont corrigés.

**Clignement.** `blink-check.py` mesure l'écart entre les bords des paupières et leur marge devant la cornée, à l'œil fermé.

| Visage | Croisement avant | Croisement après | Marge cornée avant | Marge cornée après |
|---|---|---|---|---|
| Vivian (référence) | −0,68 mm | −0,68 mm | +0,28 mm | +0,28 mm |
| Sydney | −3,18 mm | −0,68 mm | −1,71 mm | −0,38 mm |
| Scarlett | −4,88 mm | −0,68 mm | −2,48 mm | −1,15 mm |

- Amplitude du clignement réduite à 78 % pour Sydney et 63 % pour Scarlett, car la paupière de repos est déjà abaissée.
- Globes reculés rigidement de 2,0 mm et 2,76 mm. Sans ce recul, l'iris traversait la paupière fermée à l'image, alors que l'écart de paupières était juste. Le recul améliore aussi le regard au repos.
- Une première mesure de pénétration du globe a été écartée : elle comptait les replis cachés de l'orbite, y compris sur Vivian.
- La marge reste négative sur la mesure, mais les paupières fermées couvrent l'iris à l'image. Cette mesure dépend de la sélection des sommets : à lire comme une tendance.
- Visage vivant : 14 s d'animation réelle sur chaque visage, clignements complets, aucune erreur. L'aspect en mouvement n'a pas été observé à l'œil, et `broadSmile` n'y est pas utilisé.

**Performances.** Banc `perf.ts`, 1920 × 1080, WebGPU, Chrome sans écran, trois tours alternés, premier tour écarté pour les temps d'image. Les valeurs sont plafonnées à 60 images/s, le Mac était chargé (charge moyenne de 7 à 12) et le rAF sans écran ne vaut pas une session réelle. Ce worktree ne contient pas les optimisations de fluidité du 5 novembre.

| Configuration | Triangles rendus | Chargement | Arrêt (médiane / p95) | Rotation | Cheveux animés |
|---|---|---|---|---|---|
| Référence Vivian | 768 049 | 5,8–6,1 s | 16,7 / 16,7 ms | 16,7 / 16,8 ms | 16,7 / 16,8 ms |
| Sydney, 8 copies | 2 184 105 | 6,7–7,3 s | 25,0 / 33,3 ms | 25,0 / 33,3 ms | 41,6 / 50,0 ms |
| Scarlett, 8 copies | 2 174 265 | 8,5–9,3 s | 25,0 / 33,3 ms | 16,7 / 33,3 ms | 33,3 / 50,0 ms |
| Sydney, 5 copies | 1 771 809 | 5,8–6,3 s | 16,7 / 16,8 ms | 16,7 / 16,8 ms | 33,3 / 33,4 ms |
| Scarlett, 5 copies | 1 761 969 | 6,7–7,2 s | 16,7 / 16,8 ms | 16,7 / 33,4 ms | 33,3 / 33,4 ms |

Les chargements des 8 copies et de la référence ne viennent pas du même passage ; la référence a pris 6,5 s lors du passage des 8 copies. Version retenue : 5 copies à 0,52 de largeur, 171 790 triangles par coupe, GLB de 10,7 Mo, un peu moins fine. Avec les cheveux animés, les coupes d'étude restent à environ 30 images/s contre 60 pour la référence : ce coût reste à réduire avant toute intégration. Coût mémoire GPU non mesuré. WebGL2 et suite de tests non vérifiés.

## Fluidité de l'animation, passe du 7 novembre

Le surcoût n'apparaissait qu'en mouvement : l'ombre des cheveux est recalculée à chaque image, sur toute la géométrie (171 790 triangles contre 34 790 pour la coupe standard). Couper cette ombre divisait le temps par image par deux, et les fibres représentaient le poste suivant.

Corrections locales, limitées aux coupes `etude-*` :

- ombre calculée sur une copie de cartes sur cinq, opacité compensée par `cardWeight` ;
- ombre rafraîchie une image sur deux pendant le mouvement ;
- moitié moins de fibres, les cartes plus nombreuses portant déjà la masse.

Temps moyen par image, cheveux animés, 1920 × 1080. Test alterné sur la même page (`perf.ts?ab`), première paire écartée, pour annuler la charge du Mac, restée élevée (charge moyenne de 5 à 18). Les deux colonnes ont déjà la moitié des fibres : ce test isole l'ombre.

| Coupe | Ombre complète | Ombre allégée |
|---|---|---|
| Référence (non modifiée) | 21,1 ms | 20,9 ms |
| Sydney | 46,6 ms | 25,9 ms |
| Scarlett | 61,9 ms | 35,2 ms |

Passe précédente du même test, avant réduction des fibres et moins chargée : 48,7 → 32,5 ms et 51,4 → 32,7 ms. Les valeurs absolues varient avec la charge, seul le rapport dans un même test est fiable. L'effet propre de la réduction des fibres n'est pas établi : sous charge, 29,3 → 23,5 ms sur Scarlett, mais 29,2 → 27,7 ms avec beaucoup de dispersion sur Sydney.

Image : sur rendu fixe, l'ombre allégée change en moyenne 1,1 à 1,5 niveaux sur 255, avec 4 à 6 % de pixels au-delà de 8 niveaux. Un rendu témoin identique donne 0 : cet écart est donc réel, pas du bruit. La réduction des fibres ajoute 0,15 à 0,26 niveau et 0,5 à 0,8 % de pixels. Le décalage d'une image de l'ombre n'a pas été contrôlé en mouvement.

Non vérifié : session réelle avec écran, WebGL2, suite de tests, mémoire GPU. Modification locale, à versionner avant toute intégration, comme le reste de l'étude.

## Tests et WebGL2, passe du 7 novembre

**WebGL2** (`?backend=webgl`) : les deux visages, leurs coupes, le maquillage, le sourire, la bouche entrouverte et l'œil fermé s'affichent sans erreur, de façon cohérente avec WebGPU. Planches `gl-syd*.png` et `gl-sca*.png`. Performances WebGL2 non mesurées.

**Suite de tests** (`vitest`, un processus, délai de 60 s). Le premier passage avec le délai par défaut donnait 62 échecs, dont la plupart étaient des dépassements de temps sur un Mac chargé (charge moyenne jusqu'à 90). Le diagnostic, avec un délai plus long, en a laissé 35.

Défaut réel trouvé et corrigé : des racines des coupes d'étude passaient jusqu'à 2 mm sous le crâne au repos (`hair-motion`).
- Une marge globale plus grande les décollait au-delà de 3 mm et supprimait l'ancrage (1 racine ancrée au lieu de plus de 500).
- Correction retenue : racines à 3 mm, et seuls les sommets sous le crâne sont repoussés à 1,2 mm (`VERTEX_CLEARANCE`).
- Les tests ne trouvaient pas les coupes d'étude, car ils construisent le nom `<coupe>.glb` : liens locaux ajoutés. Elles passent maintenant les tests de géométrie, d'antialiasing, de fibres, de mouvement et de surface (103 sur 103 dans ces fichiers, dont 10 portant sur elles).
- `tests/hair-motion.test.ts` remplace `Math.min(...gaps)` par une réduction : avec 171 790 triangles, l'étalement dépassait la pile.
- Quatre fichiers de test de la copie dataient d'avant leurs corrections dans le code principal (`portrait-appearance`, `anatomy`, `hair-library`, `avatar-surface`) : versions courantes recopiées. Ces fichiers, exécutés sur le code principal, passent 161 tests sur 161.

Résultat final : **1 826 sur 1 840**. Les 14 échecs restants sont attendus et expliqués :

| Échecs | Fichier | Cause |
|---|---|---|
| 10 | `face-motion` | canal d'étude `broadSmile` ajouté à la liste du studio ; les visages publiés n'en ont que 16 |
| 1 | `brows` | deux teintes d'étude ajoutées à la liste (8 au lieu de 5 prévues) |
| 1 | `eye-color` | gris assombri localement pour l'étude |
| 1 | `brush-transfer` | `output/playwright/avatar-painted.look.json` absent de la copie (`output/` non recopié) |
| 1 | `zz-probe-lips` | sonde exploratoire d'une autre session, qui exige `PROBE_OUT` |

Pour intégrer l'étude au studio, il faudrait versionner `broadSmile` comme nouveau modèle de visage vivant, calculé sur les neuf visages, et versionner les teintes plutôt que modifier les listes existantes. Les deux derniers échecs relèvent de l'environnement, pas du code.

## Dents, passe du 8 novembre

Gros plans à 7,5 cm de cadre, côte à côte avec les photos souriantes. Trois défauts :

- **Gencive découverte** : la lèvre supérieure se relevait trop (45 %).
- **Dents du bas** : la rangée inférieure restait visible (lèvre inférieure abaissée à 40 %), alors que les photos montrent presque seulement les dents du haut.
- **Interstices** : la texture de Vivian contient de la gencive rose et des triangles gris entre les dents, que le sourire élargi rendait visibles.

Corrections, toutes locales à l'étude :

- **`broadSmile`** recalculé : lèvre supérieure 22 %, lèvre inférieure 18 %, mâchoire 21 % au lieu de 14 %. La mâchoire, plutôt que la lèvre, rend l'ouverture : les dents du bas descendent avec elle et restent derrière la lèvre.
- **`teeth.py`** : dans la bande des dents de l'atlas, chaque interstice est comblé par l'émail voisin (moyenne pondérée horizontale) ; émail désaturé (25 %) et éclairci (×1,8) ; gencives inchangées. Un premier essai de contrôle sur la texture visait la mauvaise zone : le jugement s'est fait sur le rendu.

Ampleur du sourire, quatre photos souriantes par portrait (unité : distance entre les coins externes des yeux) :

| | Largeur | Remontée | Ouverture |
|---|---|---|---|
| Scarlett, photos | 0,663 | 0,068 | 0,181 |
| Scarlett, rendu | 0,692 | 0,064 | 0,163 |
| Sydney, photos | 0,731 | 0,061 | 0,131 |
| Sydney, rendu | 0,737 | 0,067 | 0,138 |

La version intermédiaire, sans ouverture supplémentaire de la mâchoire, tombait à 0,141 et 0,118 d'ouverture. Elle a été écartée.

Contrôle WebGL2 sur un gros plan de Scarlett : sans erreur. Les tests `face-motion` et `avatar-surface` gardent les résultats de la passe précédente (seul l'échec attendu du canal d'étude subsiste).

Limites visibles : dents de Vivian un peu irrégulières et décalées, contrairement aux dents régulières des photos ; teinte encore légèrement crème ; petits triangles sombres au bord des gencives ; matériau des dents inchangé (rugosité 0,4), donc moins brillant que sur les photos. Le bord du rouge à lèvres reste net, comme une découpe. Il relève du maquillage, pas des dents.

## Rouge à lèvres, passe du 8 novembre

**Constat** : le bord net du rouge venait du masque de région, pas du produit. Les anciens gestes (rayon 0,019 UV, pression 0,85) étaient centrés sur le contour extérieur des lèvres : la moitié de chaque empreinte débordait et le masque la coupait. On voyait alors ses segments droits entre repères MediaPipe, surtout sous la lèvre inférieure. Chez Sydney, la teinte framboise rendait en plus un magenta éloigné de la photo.

**Correction, dans le look d'étude uniquement** (`studyLook`, disposition `soft` par défaut, ancienne disposition sous `lips=v1`) :
- contours intérieur et extérieur de chaque lèvre lissés en spline de Catmull-Rom (49 points) ;
- cinq bandes entre ces contours (f = 0,2 à 0,93), découpées en tronçons dont le rayon suit l'épaisseur locale de la lèvre ;
- pression décroissante vers l'extérieur (0,62 au cœur, 0,24 puis 0,11 au bord) : le dépôt s'éteint avant la limite du masque.

Ce sont de vrais gestes du moteur, avec le solveur historique et ses coefficients inchangés. Aucun applicateur à contact n'est utilisé : le format l'exige avec une horloge matière.

**Teintes** : Sydney passe de `rouge-framboise` à `lipstick-carmin`, plus chaud et proche de la photo (`lv-syd-framboise.png` contre `lv-syd.png`). Scarlett garde `rouge-cerise-brillant`.

**Contrôles** : planches complètes `sydney-levres*.png` et `scarlett-levres*.png`, gros plans `lv-syd.png` et `lv-sca.png`, contrôle WebGL2 `gl-lv-syd.png` sans erreur. Les anciennes planches sont conservées.

**Limites** : le bord fondu s'étale sur environ 1 mm. Il est un peu plus diffus que le trait défini des photos, et la lèvre inférieure paraît un peu moins pleine. De petits éclats rouges subsistent aux commissures, du côté des dents. Le contour reste celui des repères canoniques transférés, pas le vermillon réel de chaque base. Aucune mesure chiffrée de netteté du bord.

## Netteté du contour des lèvres, passe du 8 novembre

**Mesure ajoutée** : `scripts/portrait-etude/lip-edge-measure.ts` rejoue le look d'étude sur la référence CPU (`PaintAtlas`, masque et densité du look) et lit l'opacité vue α = 1 − exp(−2,3 q) de la composition. Les profils vont du contour intérieur au contour extérieur, sur les segments droits du masque, commissures exclues (18 profils par lèvre). Lancement : `npx vitest run --config scripts/portrait-etude/lip-edge.config.ts` (variables `LIP`, `LIPS`, `BANDS`). Cette configuration est séparée : la mesure n'entre pas dans la suite de tests. Les millimètres sont ceux du maillage canonique, calibrés de commissure à commissure.

`studyLook` vit désormais dans `study-look.ts`, sans dépendance au rendu, et `bench.ts` le réexporte.

**Cause du flou** : l'ancienne disposition `soft` atteignait la moitié de l'opacité à 1,1 mm de la limite du masque. Le rouge y tombait encore à 13 % de l'opacité locale, et il ne couvrait près du bord que 0,57 d'opacité.

**Correction** (disposition `crisp`, désormais par défaut ; `soft` et `v1` restent disponibles) :
- même remplissage intérieur, renforcé (pression 0,52 à 0,62) ;
- deux bordures fines à pleine pression, de rayons 0,08 et 0,04 fois l'épaisseur locale ;
- chaque bordure est posée à un rayon en retrait du contour, si bien que l'empreinte (1 − d²)^0,7 du pinceau crème s'arrête exactement sur lui ;
- le masque relie les repères par des segments droits. Sur une partie convexe, la courbe lissée sort de ces segments. Chaque contour est donc ramené au plus proche entre la courbe lissée et le segment du masque.

| Lèvre | Disposition | 50 % du rouge avant la limite | Opacité à la limite (médiane / max) | Opacité près du bord |
|---|---|---|---|---|
| Supérieure | v1 | 0 mm | 1,00 / 1,00 (coupé) | 0,72 |
| Supérieure | soft | 0,60 mm | 0,13 / 0,29 | 0,57 |
| Supérieure | crisp | 0,17 mm | 0,00 / 0,22 | 0,76 |
| Inférieure | v1 | 0 mm | 1,00 / 1,00 (coupé) | 0,86 |
| Inférieure | soft | 0,58 mm | 0,14 / 0,30 | 0,57 |
| Inférieure | crisp | 0,17 mm | 0,00 / 0,36 | 0,75 |

Avec `crisp`, la transition médiane de 90 % à 10 % de l'opacité locale (prise aux 8/10 de l'épaisseur) passe à 0,22 mm. Le maximum d'opacité à la limite se trouve au profil le plus proche d'une commissure, où la lèvre est la plus fine et le rayon minimal domine.

**Contrôles** : gros plans `ln-syd.png` et `ln-sca.png` sur les mêmes vues que `lv-*.png`, planches `sydney-contour*.png` et `scarlett-contour*.png`, gros plan WebGL2 `gl-ln-sca.png`.

**Essai écarté** : épargner la moitié intérieure des trois échantillons de chaque commissure ne change rien de visible. Les éclats rouges côté dents viennent de la face intérieure de la lèvre, repliée contre les dents dans le sourire et éclairée en plein. C'est une question de géométrie et d'occlusion de la bouche, pas de contour.

**Limites** : la mesure suit les segments droits du masque, donc les repères canoniques transférés et non le vermillon réel de chaque base. Elle est faite sur la référence CPU, sans contrôle du rendu final, qui ajoute éclairage, brillance et filtrage. Aucune comparaison chiffrée aux photos n'est faite.

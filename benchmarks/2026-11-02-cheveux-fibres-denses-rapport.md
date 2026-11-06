# Fibres sur toute la chevelure — hair-fibres-v2

**Correction du 3 novembre :** les mesures de rendu ci-dessous pouvaient réutiliser une passe de scène entre deux frames Three et sous-estimer le coût, surtout à l’arrêt. Les mesures corrigées sont dans [le rapport de stabilité](2026-11-03-cheveux-stabilite-rapport.md). Les contrôles de géométrie et de densification restent valables.

## Résultat

Les quinze coupes disposent maintenant de fibres géométriques réparties dans les mèches, sur les côtés et à l’arrière, en plus de la lisière. Environ 80 % des brins générés suivent l’intérieur des cartes. Le réglage **Cheveux → Répartition des fibres → Toute la chevelure** est actif par défaut avec `hair-shading-v3`. **Quantité de fibres · %** ajuste le nombre ; **Lisière · précédent** conserve la comparaison v1.

Ce rendu reste hybride : les cartes assurent la masse, les tubes ajoutent des fibres distinctes. Les courbes sont guidées par les cartes Epic locales, sans extraction du groom Unreal. La densité optique et la quantité géométrique restent deux réglages distincts. Le look, les champs de peinture, les projets et les assets sources ne changent pas.

## Géométrie et coût borné

`HAIR_FIBRES_V2` dans `hair-fibres.ts` versionne les nouveaux coefficients sans modifier `HAIR_FIBRES` v1. Dix candidats par carte, dont huit intérieurs, sont distribués par un hachage déterministe. Le tri de sélection est indépendant du tri de variation de teinte : réduire le nombre ne concentre pas les brins dans une zone ni une couleur. Les segments incomplets et sauts supérieurs à 35 mm restent exclus.

Chaque tube possède 17 sections triangulaires, soit 96 triangles, contre 144 en v1. Rayon de référence : 35–55 µm ; décollement lisse : 0,15–1,2 mm, nul à la racine. Ce sont des paramètres visuels, pas une calibration physique. Positions, normales, tangentes et quatre flexions proviennent des cartes. Les tangentes et UV v2 sont compactés sur 16 bits normalisés. Les quinze coupes conservent leurs positions source bit pour bit ; déplacement maximal mesuré : 2,182 mm.

Le budget dépend de la taille projetée de la tête, en pixels CSS : **1 200 / 3 000 / 4 800 fibres**, avec seuils 360 / 520 px et hystérésis de 6 %. Il est multiplié par la quantité choisie et limité au nombre de courbes valides. Les coupes contiennent entre 3 595 et 4 800 brins valides ; un arrondi entre plusieurs maillages peut retrancher un brin. Seule la plage dessinée change au zoom, sans reconstruction ni épaississement artificiel des fibres. Le niveau proche ajoute au plus 460 800 triangles.

La construction v2 est effectuée dans un worker, un seul à la fois, avec copies transférables des sources et restitution des résultats par transfert. Le séquenceur ne retient pas les buffers de la dernière coupe. Annulation, erreur et délai de 30 secondes terminent le worker. Le chargement reste asynchrone et la coupe précédente reste affichée jusqu’à la suivante. Les buffers appartiennent à la coupe et suivent le cache LRU existant de trois coiffures. Les deux variantes restent disponibles en mémoire pour la comparaison.

Maximum des tableaux typés v2 avant adaptation du backend : **27 072 000 octets**, soit 25,82 Mio. Avec la v1 conservée, le navigateur WebGPU observe jusqu’à **38 145 600 octets** de tableaux de fibres par coupe. Cela exclut les cartes, textures, boîtes de picking et allocations du moteur ; ce n’est pas une mesure de VRAM. Sur la preuve WebGPU, la préparation totale v2 prend 1,07 s pour le premier carré à froid, puis environ 278 ms pour boucles et chignon, worker et montage compris.

## Fluidité, ombres et pinceau

- L’ombre profonde est réutilisée tant que la géométrie, sa transformation, l’atlas et la matrice d’ombre restent identiques. Mouvement des mèches, changement de quantité/niveau, coupe, visage ou lumière invalident le cache. Une rotation de caméra seule ne le fait pas, sauf changement de niveau. La comparaison avec recalcul forcé donne zéro pixel différent.
- Dans les deux passes d’ombre, la v2 échantillonne au plus environ 1 500 fibres par une sélection stable. La couverture est compensée par le rapport du nombre visible au nombre échantillonné. Toutes les cartes restent projetées. Les plages de dessin sont restaurées dans `finally` avant le rendu visible ; les 3 000 ou 4 800 fibres du portrait restent donc dessinées. La v1 conserve ses ombres complètes. MAX et isolation du MRT restent inchangés.
- Cette ombre est une approximation supplémentaire : face au calcul de toutes les fibres, écart RMS de **0,14 à 0,64/255** sur l’image entière des trois coupes ; maximum local de **39 à 49/255**. Les passes de preuve permettent de forcer toutes les fibres via `fullFibres`. Ne pas revendiquer une égalité pixel à pixel pour cet échantillonnage.
- `HairPicker` construit une hiérarchie de boîtes sur des plages de 96 triangles. Les boîtes englobent toutes les flexions signées ; elles sont reconstruites après l’ajustement au visage. Les candidats passent ensuite par le raycast natif déformé de Three. Les cartes gardent leur filtre de couverture. Aucun index source n’est réordonné ; les plages masquées sont exclues ; le pinceau ne peint pas les cheveux.

## Mesures 1080p

Chromium 156 du navigateur intégré, Mac / Apple Metal 3 pour WebGPU, DPR 1, 1920 × 1080, carré, lumière Studio doux. Trente rendus chauds par variante après cinq échauffements, soumission CPU **et attente de fin GPU**. La boucle automatique est arrêtée pendant cette mesure. Les raycasts mesurent trente points sur le haut de la tête dans le graphe entier de l’avatar, sans dépôt de peinture. D’autres applications tournent sur le Mac ; les chiffres sont sensibles à la charge. Ils ne constituent pas une mesure de FPS du studio complet.

| Backend / variante | Fibres visibles | Rendu médian / p95 (ms) | Raycast médian / p95 (ms) |
| --- | ---: | ---: | ---: |
| WebGPU, v1 immobile, ombre recalculée | 1 200 | 3,5 / 9,7 | 7,2 / 9,1 |
| WebGPU, v2 immobile, ombre réutilisée | 3 000 | 1,9 / 15,2 | 8,7 / 16,5 |
| WebGPU, v1 animée | 1 200 | 12,6 / 16,6 | 17,0 / 22,6 |
| WebGPU, v2 animée | 3 000 | 15,3 / 15,9 | 21,1 / 27,4 |
| WebGL2, v1 immobile, ombre recalculée | 1 200 | 6,2 / 7,1 | 4,6 / 6,1 |
| WebGL2, v2 immobile, ombre réutilisée | 3 000 | 2,1 / 2,4 | 5,8 / 12,1 |
| WebGL2, v1 animée | 1 200 | 7,9 / 8,3 | 10,6 / 19,3 |
| WebGL2, v2 animée | 3 000 | 8,0 / 8,4 | 12,9 / 19,7 |

La variante v1 ci-dessus utilise aussi la nouvelle hiérarchie de picking ; elle reproduit sa quantité et le recalcul systématique de l’ombre pour isoler les coûts du rendu. La trace initiale, avant hiérarchie et échantillonnage, est conservée dans `output/hair-dense-2026-11-02/hair-dense-webgpu-before-picking-shadow.json`. Les mesures entre lancements ne permettent pas d’attribuer tout leur écart aux seules optimisations.

Le rendu immobile bénéficie nettement du cache. En animation, le coût supplémentaire reste mesuré et le picking peut dépasser 16,7 ms sur ce Mac chargé. Il n’y a donc pas de promesse de 60 FPS pendant tous les gestes, ni de budget 1080p complet qualifié. Le niveau de détail borne la géométrie selon le zoom ; ce n’est pas un régulateur automatique selon le temps GPU.

## Vérifications et reproduction

- `npm run typecheck`, `npm run build` et **96 tests ciblés** passent : quinze géométries réelles, héritage v1, mouvement, bornes, raycasts, couverture, LRU, ajustement au visage, shaders et surfaces. Les tests comparent les buffers source bit pour bit, valident la distribution dans quatre secteurs et vérifient 48 rayons natifs/accélérés sur cartes et tubes aux deux signes de flexion et sur une plage partielle.
- WebGPU compute et CPU/WebGL2 : carré, boucles serrées et chignon, face et trois-quarts. Zoom : 3 000 → 1 200 → 4 800 → 3 000 (± un brin pour le chignon). Pause, retour au mode complet et cache/recalcul forcé donnent zéro pixel différent. L’animation modifie bien l’image. Sans cheveux puis retour fonctionne.
- CPU sur WebGPU : mêmes contrôles sur le carré. Aoi contrôlé sur WebGPU. Dans les trois parcours : look et hashes des champs inchangés, aucune erreur GPU ou console. Les harness ne lisent ni n’écrivent IndexedDB.
- DialKit vérifié sur une origine de preuve distincte : choix de comparaison, clavier 100 → 95 %, rechargement conservant 95 % et le mode, puis réinitialisation à Toute la chevelure / 100 %. Curseur de 44 px à 1280 et 390 px de largeur ; bouton de répartition de 51,94 px à 390 px. Aucun enregistrement de projet effectué.
- React Doctor local 0.9.14, `--no-score --json --no-parallel` : zéro erreur et dix avertissements, dont complexité des panneaux et chargement séquentiel volontaire des textures. Pas d’appel à l’API de score.

Preuve : `scripts/build-hair-fibres-dense-proof.mjs`, puis servir son dossier de sortie via Portly et ouvrir `?timerFrames&sink=<port>&styles=bob,coils,bun&perf&face`. Ajouter `backend=webgl` ou `paint=cpu`. Le récepteur est `scripts/capture-sink.mjs`. Les JSON `2026-11-02-cheveux-fibres-denses-{webgpu,webgl,webgpu-cpu,controles}.json` conservent mesures, versions et hashes des sources. Captures locales sous `output/hair-dense-2026-11-02/`.

Préférences : quantité historique `makeup-lab.hair-fibres.v1` préservée ; mode indépendant `makeup-lab.hair-fibres.v2`. Ni persistance DialKit, ni changement de version du look/projet, ni nouvel asset Epic. Les limites de sous-échantillonnage des cheveux très fins et l’absence de simulation de collision restent celles du rendu hybride.

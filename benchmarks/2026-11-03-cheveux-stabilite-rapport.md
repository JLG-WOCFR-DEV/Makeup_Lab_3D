# Cheveux : grain réduit et stabilité en mouvement

## Rendu livré

`hair-shading-v4`, proposé dans **Cheveux → Qualité → Fibres · rendu stable**, réduit le grain des cartes et les variations rapides pendant les déplacements. C’est le défaut pour une préférence absente ; un ancien choix de comparaison explicitement mémorisé reste respecté. Densité, douceur, teinte, quantité et répartition des fibres restent disponibles dans DialKit, hors look et hors projet.

Les quinze coiffures reçoivent ce matériau. Le diamètre et la géométrie des fibres ne changent pas : les hashes de `hair-fibres.ts`, `hair-fibres-build.ts`, `hair-fibres-data.ts`, `hair-fibres-worker.ts` et `hair-fibres-detail.ts` sont identiques au contrôle du 2 novembre. Les budgets 1 200 / 3 000 / 4 800, les flexions, le worker, le LRU et les ombres profondes restent en place.

## Traitement

Le seuil de transparence v2/v3 dépendait des coordonnées des pixels. Une mèche qui traverse l’écran rencontre donc d’autres valeurs du motif, ce qui produit du grain et des variations rapides. La stabilité du hachage et le maintien de la couverture sous-pixel sont des problèmes documentés dans [Hashed Alpha Testing, Wyman et McGuire, 2017](https://research.nvidia.com/sites/default/files/pubs/2017-02_Hashed-Alpha-Testing/Wyman2017Hashed.pdf).

La v4 utilise un seuil déterministe **constant par carte connexe**, calculé une fois au chargement dans `prepareHairCoverage()`. Deux cartes ayant les mêmes UV gardent des seuils indépendants. Le seuil suit la carte pendant sa flexion et le déplacement de la caméra. Les UV et les atlas Epic restent inchangés.

Le shader applique une rampe continue à la couverture filtrée et corrigée par la densité. L’inverse analytique de la moyenne de cette rampe garde `E[alpha] = couverture` pour des seuils uniformes, y compris près de zéro et de un. Le test numérique sur 4 096 seuils donne un écart inférieur à 10⁻⁶. Cette propriété porte sur l’alpha continu ; elle ne rend pas exacte la composition des échantillons MSAA superposés. Les v1/v2/v3 conservent leurs expressions et coefficients.

Pour les reflets R/TT/TRT, la variance des gaussiennes reçoit la variance locale estimée sur un pixel : `(dθ/dx² + dθ/dy²) / 12`, bornée à 0,0025, avec `θ = sin θL + sin θV`. Leur normalisation est conservée. Les lobes deviennent moins sensibles aux détails angulaires trop petits pour un pixel, sur les cartes comme sur les tubes. Les teintes et l’absorption restent identiques.

Ce traitement reste dans le matériau, avec le MSAA existant. Il n’ajoute ni passe plein écran, ni texture d’historique, ni accumulation temporelle. Il ne demande donc pas de convergence après un arrêt. À titre de contexte, le [TRAA fourni par Three.js](https://threejs.org/docs/pages/TRAANode.html) exige de désactiver le MSAA et d’alimenter profondeur, vélocité et historique ; ce pipeline n’a pas été introduit ici.

Le picking v4 applique aussi le seuil stable de la carte : une carte devenue entièrement invisible laisse passer le pinceau. Les modes historiques gardent leur filtrage précédent. Les cheveux restent exclus du maquillage. Le seul attribut ajouté contient un Float32 par sommet de carte, soit **108 312 à 453 572 octets** selon la coupe ; il est libéré avec sa géométrie. Aucun nouveau buffer de fibres n’est créé.

## Méthode de qualification

`scripts/hair-stability-proof.ts` utilise le vrai Studio et un look synthétique, sans IndexedDB. Pour chaque coupe et angle, les deux modèles partagent caméra, lumière, quantité de fibres et trajectoire. Le contrôle compare :

- le RMS du résidu entre un pixel et la moyenne de ses quatre voisins, comme indicateur de grain ;
- le RMS de la seconde différence entre images successives, comme indicateur de variations rapides ;
- seize décalages de caméra de 1/8 pixel, puis seize poses de cheveux de 0 à 0,5 s ;
- un rectangle fixé à x = 31–69 % et y = 10–30 % de l’image 960 × 800, DPR 1, couvrant la couronne et ses contours.

Le banc échoue si le grain ne diminue pas, si l’indicateur caméra ne baisse pas d’au moins 10 %, si celui de flexion ne baisse pas d’au moins 50 %, ou si le nombre de fibres change. Ces indicateurs ne sont pas une mesure perceptuelle universelle : ils comprennent les contours et les détails naturels, dans cette zone et sur ces trajectoires.

### Correction du banc de performance

Les passes `PassNode` de Three sont calculées une fois par frame interne. Arrêter le callback du Studio puis appeler plusieurs fois `RenderPipeline.render()` trop vite peut réutiliser la scène précédente. Les anciennes mesures de rendu immobile, notamment celles du rapport de densification du 2 novembre, **ne constituent donc pas une mesure fiable d’une image complète**.

Le banc attend maintenant une nouvelle frame Three avant chaque capture et chaque mesure. Il vérifie aussi les appels de dessin : **20 par rendu immobile, 24 avec recalcul des ombres**, identiques entre v3 et v4 dans les essais. `hair-fibres-dense-proof.ts` reçoit la même correction pour ses mesures futures. L’attente de frame est hors du chronométrage.

Les mesures retenues incluent soumission CPU et attente de fin GPU, après dix échauffements, sur trente images par variante, en alternant leur ordre et en utilisant la même pose. Ce ne sont pas des FPS du Studio complet. Le Mac exécute aussi d’autres compilations, navigateurs et une VM ; les durées absolues varient sensiblement entre exécutions. Un essai de timestamps GPU via Three a fourni des durées négatives : ces données sont rejetées, aucune durée GPU isolée n’est revendiquée.

## Invariants et tests

103 contrôles ciblés sont validés sur plusieurs exécutions : quinze GLB pour les seuils stables, couverture moyenne, picking des cartes invisibles, géométrie/flexions/bornes des fibres, modes historiques, LRU, couverture, matériau, cuir chevelu et ajustement au visage. Un test de picking dense a dépassé cinq secondes sous charge ; son fichier a ensuite passé ses 19 tests sans relever le délai. Le test de densité historique fixe désormais explicitement v3 pour ne pas confondre son contrat avec le seuil par carte de v4.

`npm run typecheck` et `npm run build` réussissent. React Doctor local, sans API de score : zéro erreur, onze avertissements sur l’état partagé du dépôt, aucun dans `hair-antialias.ts`. Les avertissements de complexité des panneaux et de chargement séquentiel restent visibles.

Les preuves conservent les hashes du look et des buffers de peinture. La pause et le retour après mouvement du nouveau mode sont contrôlés pixel par pixel ; le passage Sans cheveux → coupe fonctionne. Les captures et essais ne remplacent pas l’étude courante. Le matériau de sourcils conserve son lobe indépendant : le filtrage v4 est désactivé sur ce matériau partagé, avec un contrôle dédié. Certains allers-retours du mode v3 ont changé 3 à 5 pixels ; le banc conserve ce constat et exige le retour exact du nouveau mode.

Le parcours UI isolé sur le port 5210 valide le choix v3 → v4, le réglage clavier 100 → 95 %, la mémorisation après rechargement puis le retour à 100 %. À 1 280 et 390 px, le curseur mesure 44 px de haut ; le bouton Qualité mesure 51,94 px sur mobile. Aucune erreur console ni action Enregistrer. Les trois serveurs temporaires et les onglets de preuve ont été fermés après usage.

## Résultats mesurés

Apple Metal 3, navigateur intégré Chromium 156, DPR 1. Les pourcentages suivants sont les baisses des indicateurs v4 par rapport à v3, avec le même nombre de fibres.

| Coupe / vue · WebGPU | Grain | Variation caméra | Variation flexion |
|---|---:|---:|---:|
| Carré · face | −21.0 % | −54.9 % | −82.1 % |
| Carré · ¾ droit | −23.6 % | −56.7 % | −83.0 % |
| Boucles · face | −39.7 % | −76.2 % | −94.3 % |
| Boucles · ¾ droit | −33.3 % | −75.4 % | −93.5 % |
| Chignon · face | −7.8 % | −34.6 % | −83.1 % |
| Chignon · ¾ droit | −4.4 % | −36.7 % | −81.6 % |

WebGL2 passe les mêmes six comparaisons : grain réduit de 3,9 à 37,7 %, variations caméra de 35,0 à 76,3 %, flexion de 81,1 à 94,3 %. Le rendu WebGPU avec peinture CPU est aussi validé, sur le carré face/¾ en lumière rasante : grain −18,8 à −22,1 %, caméra −54,0 à −54,9 %, flexion −75,3 à −81,2 %. Aucune erreur GPU ou console dans les séries finales. Retour au repos exact sur toutes ces captures finales.

### Coût d’une image 1 920 × 1 080

Médiane puis p95 entre parenthèses, en millisecondes, scène entière synchronisée. Chaque série utilise trente paires de rendus après dix échauffements.

| Backend | Fibres / état | v3 | v4 |
|---|---|---:|---:|
| WebGPU | 3,000 · immobile | 11.4 (15.4) | 11.2 (16.1) |
| WebGPU | 3,000 · animé | 15.7 (22.7) | 17.0 (24.0) |
| WebGPU | 4,800 · immobile | 43.0 (64.7) | 37.1 (66.1) |
| WebGPU | 4,800 · animé | 16.1 (19.5) | 16.4 (26.0) |
| WebGL2 | 3,000 · immobile | 16.9 (19.8) | 16.5 (21.4) |
| WebGL2 | 3,000 · animé | 24.7 (27.1) | 24.4 (28.6) |
| WebGL2 | 4,800 · immobile | 21.1 (25.0) | 20.7 (27.6) |
| WebGL2 | 4,800 · animé | 22.1 (32.2) | 21.9 (25.5) |

Le nombre d’appels de dessin reste identique. Les médianes animées WebGPU ajoutent 0,3 à 1,3 ms dans cette série ; WebGL2 reste comparable. La série WebGPU immobile à 4 800 fibres est nettement plus lente que la série animée : cette instabilité de charge empêche d’en déduire un coût GPU isolé ou une amélioration de vitesse. Les chiffres provisoires pris avant la correction du banc sont écartés.

Traces : `2026-11-03-cheveux-stabilite-webgpu.json`, `-webgl.json`, `-webgpu-cpu.json` et `-controles.json`. Comparatifs locaux dans `output/hair-stable-2026-11-03/`.

## Limites

Il reste un rendu hybride cartes/tubes et une approximation MSAA. La rasterisation des brins plus fins qu’un pixel, les changements de niveau de détail et certains reflets extrêmes peuvent encore produire des variations. Aucun flou de l’image complète ni grossissement des fibres n’a été ajouté. Le traitement ne constitue pas une reproduction du groom Unreal ou une calibration physique. Les mesures ne garantissent pas 60 FPS pendant tous les gestes.

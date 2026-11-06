# Styles de cils indépendants en haut et en bas — 4 novembre 2026

## Résultat

Chaque groupe **Le rendu → Cils → Cils du haut / Cils du bas** dispose de son sélecteur de style, des quatre curseurs et d’une réinitialisation de ses proportions. Les six choix sont disponibles sur les deux rangées : Classiques, Courts, Fournis, Légers, Œil de biche et Volume. Il est possible de choisir des faux cils en haut et des cils naturels en bas, ou l’inverse.

Le changement de style conserve les curseurs déjà ajustés, ainsi que le style et les proportions de l’autre rangée. « Proportions du haut » et « Proportions du bas » rétablissent uniquement les quatre valeurs ciblées à 100 %, sans changer le style. La collection de faux cils reste un raccourci pour le haut ; son état actif, son aide et sa notification l’indiquent, et elle préserve le bas.

## Modèle et migration

`eyelash-styles-v4` normalise les options en deux apparences complètes, `upper` et `lower`, chacune portant `style`, `length`, `thickness`, `density`, `curl`. Les nouvelles écritures conservent la clé `makeup-lab.eyelashes.v1`. Le look, le projet et la peinture ne changent pas.

Le style commun v1–v3 ne transformait que la frange supérieure. Pour conserver l’apparence existante, il devient `upper.style`, avec `lower.style: natural`. Tous les multiplicateurs historiques, communs ou déjà séparés, restent conservés. La lecture ne réécrit pas la préférence.

Les coefficients de style sont inchangés. Ils s’appliquent désormais aussi aux guides inférieurs, avec leurs rayons natifs plus fins et un signe négatif pour le supplément vertical de courbure. Les UV de maquillage, les étiquettes anatomiques et les liaisons `eyelashBinding` aux morphs du rig sont conservés. Aucun solveur de coiffage/contact n’est modifié.

## Vérifications

- 60 tests ciblés réussis dans cinq fichiers, incluant les 49 tests précédents de géométrie, styles, proportions indépendantes et courbure.
- Avant modification, 54 signatures SHA-256 des attributs v3 ont été capturées sur les neuf visages et six styles, avec des proportions différentes en haut et en bas. Toutes sont retrouvées exactement après migration. Fixture : `2026-11-04-cils-styles-legacy.json`. Le script temporaire de capture a été retiré.
- 108 configurations de style au repos (neuf visages × six styles × deux rangées) : attributs finis, style effectif, positions/normales/UV de la rangée opposée identiques bit pour bit. La migration et la validation de styles inconnus sont également contrôlées.
- TypeScript, build de production et preuve figée construits via Portly. React Doctor exécuté localement sans score distant : aucune erreur et 14 avertissements dans l’ensemble du studio ; les fichiers React modifiés ne présentent que les alertes de complexité d’App et RenderDials.

La preuve `scripts/eyelash-curl-proof.tsx?rowstyles`, construite par `scripts/build-eyelash-curl-proof.mjs`, compare naturels/naturels, volume/naturels et naturels/légers, puis teste une combinaison œil de biche/légers avec des proportions distinctes et un dépôt de mascara au pointeur. Les contrôles portent sur les champs, l’historique, le projet, la morphologie et le retour exact des styles après stabilisation des contacts. Aucun accès IndexedDB ni mutation de l’étude principale.

Le premier bundle a rencontré la limite de huit tampons de sommets WebGPU dans le rendu des paupières, en cours d’évolution dans un autre chat. Après reconstruction avec son correctif déjà présent dans le dossier (UV de paupière et validité réunis), le parcours WebGPU passe sans erreur. Les captures et mesures retenues proviennent du bundle reconstruit ; aucune modification de ce shader n’a été faite ici.

Les trois parcours passent : WebGPU compute, CPU sur WebGPU et CPU sur WebGL2. Le dépôt de mascara est effectif ; champs, historique, archive, retour de morphologie et retour aux styles retrouvent leurs bits. Aucune erreur GPU ou de contacts n’est rapportée.

Le panneau réel a été utilisé pour choisir Volume en haut et Courts en bas, après réglage des longueurs à 150 % et 60 %. Les choix de style conservent ces valeurs et l’autre rangée. Une nouvelle ouverture, contrôlée en WebGL2 après une réinitialisation WebGPU restée en attente, retrouve les deux styles et les longueurs. Chaque reset ne change que ses quatre proportions et conserve les deux styles. Boutons de 44 px ; aucun geste ajouté. Ce contrôle utilise seulement les préférences de l’origine de preuve `127.0.0.1:5212`.

Les résultats navigateur et de l’interface sont consignés dans `2026-11-04-styles-cils-haut-bas-mesures.json` ; captures dans `output/eyelash-row-styles/`. Les styles restent procéduraux et artistiques, sans bande adhésive ni simulation de pose physique de faux cils.

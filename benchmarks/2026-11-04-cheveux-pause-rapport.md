# Cheveux — test de densité et pause, 4 novembre 2026

Le test restant charge maintenant la même sculpture que le studio. Le défaut d’image périmée à la pause est reproduit avant correction et disparaît après correction. Aucun diamètre, nombre de fibres, modèle de couverture ou budget de détail n’est modifié par ce correctif.

## Test de la sculpture longue

`tests/hair-fibres-dense.test.ts` construisait le nom `<id>.glb`, alors que `HairLibrary` suit le manifeste. Pour `long-side-waves`, il testait donc un ancien fichier à 2 144 fibres. Le manifeste courant désigne `long-side-waves-v4.glb`, qui génère 1 750 fibres. Le chargement de test suit désormais `manifest.styles[id].geometry`.

La sculpture possède une référence spécifique : exactement 1 750 fibres et SHA-256 des positions générées et des flexions `5cf4377152f9708e77b0556dbd2d00213c5b6ff70843cdc6709b1a11e5fd597c`. La borne historique supérieure à 3 000 reste exigée pour les autres coupes. Tous les contrôles de répartition intérieure, quatre quadrants, bornes, données finies, mémoire et déplacement inférieur à 3 mm sont conservés. Il ne s’agit pas de supprimer des fibres pour réussir le test : les buffers de production restent inchangés.

## Reproduction de la pause

Three 0.186 mémorise les passes `FRAME` avec `NodeFrame.frameId`, normalement avancé par son horloge d’animation. Deux présentations dans le même tick peuvent donc partager une image calculée avant le changement d’état. Une capture immédiate après une image animée pouvait réutiliser le résultat temporel précédent.

`StudioLighting.render()` avance maintenant ce compteur une fois par présentation, avant les ombres et le pipeline. Les sous-passes partagent toujours la même identité. Cet accès interne à Three est isolé et commenté ; le test doit être conservé lors d’une mise à jour de Three. Aucun nouveau passage de rendu n’est ajouté à la boucle normale.

Le test `studio-render-frame.test.ts` utilise le vrai `NodeFrame` : avant le correctif, la présentation « pause » renvoie encore « animé » ; après, animation, pause et nouvelle caméra produisent chacune leur résultat. `studio-frame-proof` vérifie également l’ancien et le nouveau chemin avec le vrai renderer : image périmée avant, image exacte après, sur WebGPU et WebGL2.

Le banc `hair-camera-proof` reproduit ensuite le mécanisme avec le long relevé (`long-messy`), le même modèle v9 et les mêmes 4 799 fibres : dernière image animée et première capture en pause dans le même tick, puis comparaison au tick suivant.

| Contrôle réel WebGL2 | Ancien chemin | Correctif |
|---|---:|---:|
| Pixels différents à la pause immédiate | 160 349 | 0 |
| Pixels différents en pause entre deux ticks | 0 | 0 |
| Pixels résiduels après changement de caméra | 0 | 0 |
| Fibres visibles | 4 799 | 4 799 |
| RMS de différence seconde, zoom animé, 16 images | 14,992145 | 14,992145 |
| Luminance moyenne de la région | 93,308427 | 93,308427 |

Les hashes du look et des champs sont identiques. Le banc mémorise aussi l’identifiant de frame **après** la capture : une compilation peut faire avancer cet identifiant pendant le rendu. L’assertion de pause reste une égalité exacte, sans tolérance.

L’incident intermittent du précédent parcours groupé n’a pas été reproduit à l’identique avec son ordonnanceur d’origine. Le mécanisme de cache qui permet une image périmée est désormais isolé, reproduit de façon déterministe sur le long relevé et couvert par une régression rouge/verte.

## Fluidité

Le comparatif WebGL2 1080p alterne quatre blocs par variante, 24 images par bloc dont huit de chauffe, avec attente de fin GPU. Les deux chemins gardent exactement **33 appels de dessin**. Médiane des médianes : 142,35 ms avant et 179,50 ms après. Les médianes par bloc varient de 105,9 à 297,9 ms avant et de 88,2 à 235,1 ms après ; les pointes atteignent 6,2 secondes dans cette session partagée. Cette dispersion ne permet de conclure ni à une accélération ni à l’absence de régression. Les mesures brutes sont conservées, sans écarter les blocs défavorables. Le correctif ne change pas le travail géométrique ou le nombre de passes, mais une qualification de fluidité sous charge maîtrisée reste nécessaire.

## Validation et limites

121 tests ciblés réussissent dans 17 fichiers, notamment toutes les coupes de la bibliothèque, les transitions de détail, le picking, les ombres et les historiques temporels. TypeScript et build de production réussissent. Les attentes de préférences et d’identifiants ont été alignées sur v10, ajouté parallèlement dans le dossier partagé ; le comparatif de cette correction garde v9 des deux côtés.

La scène complète est qualifiée ici sur WebGL2. Une tentative WebGPU avec l’avatar complet a rencontré `Vertex buffer count (9) exceeds maximum number vertex buffers (8)` dans l’état partagé du projet. Le banc minimal WebGPU passe, mais il ne remplace pas une qualification de l’avatar complet sur ce backend. Aucun contournement de cette limite ni changement de géométrie n’est inclus dans ce correctif.

Les preuves n’accèdent pas à l’étude sauvegardée. Captures et résultats bruts : `output/hair-pause-2026-11-04/`. Les mesures consolidées sont dans `2026-11-04-cheveux-pause-mesures.json`. Les rapports précédents restent historiques et conservent leurs échecs observés.

## Reproduire

Compiler via Portly `node scripts/build-studio-frame-proof.mjs`, puis servir `output/studio-frame-proof` localement : `?sink=<port>` pour WebGPU, `?webgl&sink=<port>` pour WebGL2.

Compiler `node scripts/build-hair-camera-proof.mjs`, servir `output/hair-camera-proof` et utiliser `?timerFrames&sink=<port>&variants=legacy-frame,fixed-frame&model=hair-shading-v9&style=long-messy&move=zoom&noTiming&burst&backend=webgl&quick`. Pour la fluidité 1080p alternée : remplacer `move=zoom&noTiming&burst&quick` par `timing`. Le sink local est `scripts/capture-sink.mjs`, géré par Portly comme les serveurs.

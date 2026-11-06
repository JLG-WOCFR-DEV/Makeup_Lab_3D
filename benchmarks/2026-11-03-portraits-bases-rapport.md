# Quatre bases distinctes pour les portraits — 3 novembre 2026

Les quatre préréglages modérés utilisaient encore le personnage ouvert, ce qui
leur donnait la même peau et une structure largement commune. La sélection
complète charge maintenant un personnage propre à chaque portrait.

| Portrait | Personnage de départ | Apparence conservée |
| --- | --- | --- |
| Élise | Neutre (`makeup-neutral`) | Mi-long souple blond, sourcils arqués châtain clair, yeux verts |
| Clara | Vivian | Long lisse blond, sourcils naturels bruns, yeux bleus |
| Maëlle | Aera | Carré brun, sourcils fins bruns, yeux gris |
| Inès | Asha | Carré bouclé auburn, sourcils fournis châtain clair, yeux noisette |

Le choix vient de l’examen des neuf personnages installés et de leurs vignettes.
Les quatre bases ont des maillages et des textures Epic natifs différents. Les
26 coefficients modérés de `FACE_PORTRAITS_V3` restent inchangés, ainsi que les
gains du déformeur. Aucun asset, texture de peau ou nouveau DNA n’est généré.

## Application et compatibilité

`portrait-selection.ts` porte `portrait-bases-v1`, la reconnaissance forme +
base et l’orchestration `applyPortrait()`. Le chargement du personnage réussit
avant la modification de forme ; les préférences ne sont écrites qu’après le
succès. Le sélecteur est désactivé pendant le chargement, et l’interface affiche
l’erreur en cas d’asset indisponible. Un nouveau choix pendant ce verrou est
refusé explicitement plutôt que d’intercaler deux chargements.

Sur la base déjà ouverte, aucune recharge de personnage n’est nécessaire.
Depuis le canonique, la sélection d’un des quatre portraits revient au MetaHuman
correspondant. Un changement manuel de base affiche « Personnalisé » même si les
coefficients correspondent encore au portrait. Le bouton « Réappliquer
l’apparence associée » garde son effet limité aux cheveux, sourcils et iris.
Le retour à la forme d’origine et l’historique de forme gardent le personnage
actuel. Les inspirations ajoutées dans un autre chat ne reçoivent pas de base
implicite.

La base est mémorisée avec `makeup-lab.face.v1`. Le projet `.makeup` conserve
toujours seulement les valeurs de morphologie ; les imports n’imposent pas
de personnage. Cette séparation est expliquée dans le panneau. Le MakeupLook,
le format d’archive et les champs peints sont inchangés ; l’étude courante n’est
ni lue ni remplacée par les preuves.

## Vérification

- **191 tests réussis**, cinq fichiers : `portrait-selection`,
  `portrait-appearance`, `head-shape`, `project`, `diverse-faces`.
- Les SHA-256 des fichiers GLB et des textures de peau donnent quatre valeurs
  distinctes. Les contrôles de géométrie/UV et de déformation modérée sur les
  neuf avatars continuent de passer.
- Attente de chargement, erreur de manifeste, interruption, verrou, même base,
  sortie du canonique, reconnaissance et retour au neutre testés.
- **Build de production et harness statique réussis**, TypeScript compris.
  Le script de preuve des cheveux qui bloquait le build précédent a depuis
  été corrigé dans le travail concurrent.
- React Doctor local, sans API de score : **0 erreur**, 13 avertissements
  globaux ; aucun sur le nouveau module ou `FaceEditor`/`StudioInspector`.
- Parcours WebGPU compute : quatre bases reconnues avec leurs coiffures,
  sourcils et iris ; hashes du look et des buffers peints inchangés. Comparaisons
  de face sur une base commune puis sur les quatre bases propres, et quatre
  profils examinés. Les différences viennent des assets natifs.
- Échec de chargement réel simulé par une réponse 503 du manifeste Aera :
  personnage, profil et options précédents conservés. Import de l’archive et
  réapplication de l’apparence sans changement de base ; resélection explicite
  d’Inès rétablissant Asha. Aucune erreur GPU capturée.
- Le même parcours passe sur **CPU + WebGL2** : quatre bases, champs et look
  inchangés, réapplication/import, erreur 503 et retour explicite qualifiés.
- Interface réelle : sélection de Clara → Vivian, puis Maëlle → Aera,
  chargement signalé et sélecteur désactivé jusqu’au succès. Choisir ensuite
  Vivian dans la galerie fait afficher « Personnalisé ». À 390 px après
  redimensionnement : largeur du document 375 px, sélecteur de 44 px, bouton
  de réapplication conservé, textes lisibles sans débordement horizontal.

Sources : `scripts/portrait-bases-proof.ts`, `scripts/portrait-appearance-ui.tsx`.
Construction : `node scripts/build-portrait-appearance-proof.mjs --bases`.
Logs : `output/portrait-bases-*.log`. Captures et résultats de navigateur :
`output/portrait-bases-proof/`. Serveurs de preuve gérés par Portly, origine
isolée sans accès IndexedDB. Aucun commit ni push.

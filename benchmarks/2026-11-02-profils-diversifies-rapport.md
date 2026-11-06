# Visages et carnations — 2 novembre 2026

## Résultat

Aera, Asha, Ada et Tuya rejoignent Neutre, Vivian, Aoi, Lani et Zuri dans
**Le rendu → Personnage**. La galerie propose neuf visages avec leurs vignettes.
L’utilisateur souhaitait « Une sélection variée de visages et de carnations ».
Chaque nouveau preset possède sa propre géométrie et ses textures Epic natives ;
la galerie garde les noms des presets sans leur attribuer d’origine ethnique.

Le visage reste un choix de rendu indépendant du MakeupLook et du projet.
Le changement conserve les champs peints, le journal et la morphologie ouverte.
Les cinq anciens assets, la préférence de visage et les solveurs sont inchangés.

## Production et autorisations

L’accord « Oui, autoriser ces quatre visages » couvre les requêtes Epic de rig
et textures pour Aera, Asha, Ada et Tuya. Les quatre requêtes ont abouti ; ne pas
les répéter. `pipeline/metahuman/cloud-request-status.json` conserve l’accord dans
`diverse_faces_authorization`. Aucun portrait personnel ni identifiant n’a été
lu par les scripts ; aucune nouvelle condition contractuelle n’a été acceptée.

Le premier export FBX exigeait Metal Toolchain 27B47. Le composant Apple a été
rétabli, avec copie exportée sur le NVMe : voir
`pipeline/metahuman/metal-toolchain-2026-11-02.json`. DDC et Zen restent sur
`/Volumes/Dev/Caches/UnrealEngine/`, chemins confirmés dans les logs Unreal.

Le premier export DCC d’Aera a été arrêté par Portly (143), puis la reprise
directe a été refusée par l’auto-review. L’utilisateur a ensuite répondu
« Oui, autoriser ces exports locaux » pour les quatre exports hors Portly,
séquentiels et bornés à 30 minutes chacun avec arrêt du groupe de processus.
Cet accord est conservé dans `diverse_faces_local_dcc_authorization`.
Les quatre exports ont réussi entre 21:19 et 21:23 UTC, sans modifier Portly.
Leurs rapports `faces/<Nom>/dcc-export.json` portent `saved: true`.
Les autres préparations et vérifications passent par Portly.

## Assets et scripts

- Chaque tête statique conserve 59 426 triangles, UV0 natif, tangentes et UV1
  transféré depuis MakeupNeutral. À chaque point UV0, UV1 est strictement
  identique à la référence, malgré des sommets dédoublés différents à l’export.
- Cinq PNG natifs par visage : peau, normale, SRMF, yeux et dents. Les normales
  restent linéaires avec `normalScale = (1, -1)` ; aucun recoloriage de peau.
- Contours des yeux, ajustement des cheveux, six styles de sourcils, cils Epic
  (1 722 triangles) et mapping du cou (1 590 sommets) sont présents et vérifiés.
- `prepare-web-skin.py` n’écrase plus le nom du personnage avec le nom de la
  dernière texture ; les libellés et la provenance des nouveaux exports sont
  corrects. Les anciens exports ne sont pas réécrits.
- `prepare-brow-fit.mjs [face-id …]` et `prepare-neck-mapping.py [face-id …]`
  permettent de cibler les ajouts. Le comportement par défaut des cinq anciens
  profils est conservé. `prepare-eyelashes.py` reprend le script qualifié du
  worktree `lookdev-cils` pour rendre l’export reproductible depuis ce checkout.
- Vignettes 192² rendues par `render-face-thumbnails.py` dans Blender. Ce sont
  des illustrations de galerie ; les captures de validation proviennent du Studio.

## Vérifications

| Vérification | Résultat |
| --- | --- |
| Build de production et TypeScript | Réussis ; avertissement existant de taille des chunks |
| Tests ciblés, cinq fichiers | 53 réussites, dont 17 pour les nouveaux assets |
| Géométries et textures de peau | Quatre SHA-256 distincts pour chaque catégorie |
| Fichiers, tailles, hashes, UV et conventions | Vérifiés pour les quatre profils |
| Ajustements des six styles de sourcils | Vérifiés sur les neuf profils de la galerie |
| Studio WebGPU compute | Quatre changements et retour au neutre réussis |
| Studio CPU sur WebGPU | Même parcours réussi |
| Studio CPU sur WebGL2 | Même parcours réussi |
| Champs, réserves d’outil, journal, morphologie | Hashes inchangés à chaque changement et au retour |
| Galerie réelle, 1280 × 900 | Neuf vignettes chargées ; Asha sélectionnée par sa vignette |
| Galerie réelle, 375 × 812 | Aucun débordement horizontal ; cibles 73,5 × 101,5 px |
| Clavier | Flèche droite : Asha → Ada, chargement confirmé |

Tests : `diverse-faces`, `face-hair-fit`, `avatar-surface`, `brows`,
`extended-mapping`. La suite entière n’a pas été répétée pour cet ajout.

`scripts/diverse-faces-proof.html` charge une étude synthétique de 20 gestes,
sans stockage ni préférences. Pour chaque visage : peau nue, même maquillage,
trois quarts, régions, puis retour au neutre. Les trois parcours n’ont signalé
aucune erreur GPU. La vraie galerie est vérifiée depuis une copie du build sur
une origine distincte ; l’étude enregistrée de l’utilisateur n’a pas été ouverte
ni remplacée. Les serveurs et onglets temporaires sont fermés après les contrôles.

Résultats : `2026-11-02-profils-diversifies-mesures.json`.
Captures : `output/profils-2026-11-02/`, notamment `faces-webgpu-selection.png`.

## Limites

Le mapping frontal reste expérimental et hérite des limites de MakeupNeutral.
Ces contrôles vérifient l’intégration des assets et la conservation du maquillage ;
ils ne constituent pas une validation anatomique indépendante de chaque région,
une calibration des carnations, une équivalence avec les matériaux Unreal ou un
profilage 1080p. Les assets Epic et leurs dérivés restent locaux et ignorés par git.

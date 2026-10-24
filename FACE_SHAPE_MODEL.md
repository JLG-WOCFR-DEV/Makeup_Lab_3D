# Morphologie locale — local-face-shape-v1

Demande actuelle : modifier le visage, les yeux, la bouche et les autres traits
dans Makeup Lab. Cet éditeur agit sur l’export statique synthétique MakeupNeutral
et le canonique, sans nouvelle requête Epic.

## Contrat

`FaceProfile` reste indépendant de `MakeupLook` : `model: local-face-shape-v1`
et onze paramètres finis entre -1 et +1 ; zéro signifie la forme neutre.
Les clés absentes, inconnues et les modèles inconnus sont refusés. Les
coefficients sont versionnés ; une évolution incompatible exige un autre modèle.

| Groupe | Réglages |
| --- | --- |
| Visage | largeur, longueur, largeur de mâchoire, volume des joues |
| Yeux | taille, écartement, inclinaison symétrique |
| Nez | largeur, longueur |
| Bouche | largeur, volume des lèvres |

Les intensités sont normalisées, sans unité biométrique. Les deux profils
extrêmes simultanés +1 et -1 conservent l’orientation des triangles du GLB testé.

## Géométrie

Les repères canoniques localisent les traits dans les coordonnées de la racine.
Au contour, un sommet mappé proche sert de repli si l’UV exact dépasse le bord
ajusté. Les globes réels affinent les centres des yeux. Les champs lisses
déplacent peau, yeux et dents ensemble ; le volume des lèvres agit sur la peau.
Les cheveux gardent leur géométrie.

La forme est une somme linéaire de onze champs calculés depuis une copie
immuable du neutre. Aucune déformation ne s’accumule. La préparation est
paresseuse au premier réglage ; les buffers sont réutilisés puis libérés avec
l’avatar. La Jacobienne des champs est précalculée par différences centrales
de pas `hauteurVisage × 10⁻⁴`. Les normales importées suivent son inverse
transposée ; les tangentes suivent la matrice directe, puis sont réorthogonalisées.
Le signe W et le signe de la normale Epic restent identiques. Aucun moyennage
ne crée de nouvelles coutures UV. Le neutre recopie exactement les positions,
normales et tangentes importées. Les bornes sont recalculées pour le picking.

Indices et UV0/UV1 restent bit pour bit identiques. Les champs cosmétiques,
réserves, régions et journal ne sont pas réécrits. Le maillage canonique est
copié avant modification pour préserver les repères immuables du solveur.
Les rayons suivent la géométrie déformée et retrouvent les UV des joues et lèvres.

## Interface et projets

« Le rendu → Modifier le visage » contient les curseurs natifs. Flèches pour
ajuster ; Début/Fin pour les bornes. Un glissement forme une action, validée au
relâchement ou à la sortie du champ. Annuler/Rétablir la forme disposent d’un
historique distinct de la peinture, borné à 100 états. Visage neutre est annulable.
La modification termine le geste de peinture actif et reste indisponible pendant
un import. Les réglages sont conservés en passant Canonique/MetaHuman.

`makeup-project-v2` ajoute `faceProfile` au manifeste des mêmes quatre fichiers
ZIP. Aucun maillage, texture, portrait ou repère caméra n’est ajouté. Les projets
v1 restent lisibles et retrouvent leur neutre historique. L’export de gestes JSON
reste indépendant du visage ; son import conserve la forme courante. Seul
l’état de forme est archivé, pas son historique.

## Limites

Pas de nouvelle identité DNA, de rig, d’expression, de sculpture libre,
d’asymétrie, d’ouverture de bouche ou de retouche de couleur d’iris. Les cheveux
ne sont pas refittés. Une future animation faciale demandera une qualification.
Les textures existantes suivent les UV ; elles ne sont pas régénérées.
Le P0 complet reste en cours.

Le [Head Sculpt d’Epic](https://dev.epicgames.com/documentation/metahuman/metahuman-creator-head-sculpt-tool-in-unreal-engine)
utilise la base de visages MetaHuman ; cette fonction web est une déformation
locale différente. Les buffers et les bornes suivent
[BufferGeometry](https://threejs.org/docs/pages/BufferGeometry.html).

Preuves : `tests/face-shape.test.ts`, `tests/project.test.ts`, harness
`scripts/face-ui-proof` et `benchmarks/2026-10-24-face-rapport.md`.

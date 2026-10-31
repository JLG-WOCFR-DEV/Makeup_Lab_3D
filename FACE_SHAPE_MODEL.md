# Morphologie locale — local-face-shape-v1 et v2

Demande actuelle : modifier le visage, les yeux, la bouche et les autres traits
dans Makeup Lab. Cet éditeur agit sur l’export statique synthétique MakeupNeutral
et le canonique, sans nouvelle requête Epic.

## Contrat

`FaceProfile` reste indépendant de `MakeupLook` : `model: local-face-shape-v1`
et onze paramètres finis entre -1 et +1 ; zéro signifie la forme neutre.
En mémoire, un profil est toujours v2 (vingt et un paramètres) ; un profil v1 se lit
comme un v2 aux dix nouveaux réglages nuls.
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

## local-face-shape-v2 (30 octobre)

Demande : affiner le nez « comme une rhinoplastie », repulper les lèvres « au
botox » (en pratique, l’acide hyaluronique ; la toxine botulique agit sur les
coins de la bouche et les sourcils). La v2 garde les onze champs v1 à
l’identique et en ajoute dix, toujours symétriques et bornés à ±1 :

| Groupe | Réglages v2 | Effet à +1 (fraction de la hauteur du visage *h*) |
| --- | --- | --- |
| Yeux | hauteur des sourcils | +0,022 h, plus sur la queue ; rien ne bouge à moins de 0,045 h au-dessus des yeux |
| Nez | largeur de l’arête | ×1,55 en x au centre du dos, nul avant les canthus internes |
| Nez | bosse de l’arête | +0,02 h vers l’avant au milieu du dos |
| Nez | volume de la pointe | ×1,35 en x, ×1,14 en y autour du lobule |
| Nez | pointe relevée | rotation de 0,2 rad du lobule et de la columelle autour de la base des ailes |
| Nez | largeur des ailes | ×1,25 en x, champ large et sans plateau (pli alaire) |
| Bouche | lèvre supérieure / inférieure | bord vermillon déplacé de 35 / 40 % de la hauteur de la lèvre, +0,02 h vers l’avant |
| Bouche | projection des lèvres | +0,025 h vers l’avant |
| Bouche | coins de la bouche | +0,02 h vers le haut |

Les signes suivent la v1 : une valeur négative affine ou abaisse. Les nouveaux
repères canoniques sont le nasion (168), la pointe (4, 1), le subnasal (2), les
ailes (129/102, 358/331), le stomion (13, 14), les bords des lèvres (0, 17) et
les sourcils (105, 66, 52, 65 et symétriques). Les lèvres se séparent au stomion
par une bande lisse : deux points confondus bougent ensemble. Le déplacement du
bord vermillon est absorbé par le philtrum jusqu’au subnasal (ou 0,07 h sous la
lèvre inférieure) ; une première version proportionnelle à la distance au stomion
retournait des triangles du philtrum et a été écartée. Les champs lèvres, nez et
sourcils n’agissent que sur la peau (et les cartes qui la suivent).

Trois retouches (« Nez affiné », « Lèvres repulpées », « Sourcils liftés »)
fixent leurs seuls réglages en une action annulable. Simulation visuelle, sans
valeur médicale.

Les champs sont calculés au premier usage de chaque réglage, au bit près comme à la
préparation. Les repères sont lus une fois sur la peau neutre et partagés par toutes
les copies de la forme (sourcils, cils), qui centrent aussi les champs des yeux sur
les vrais globes.

## Géométrie

Les repères canoniques localisent les traits dans les coordonnées de la racine.
Au contour, un sommet mappé proche sert de repli si l’UV exact dépasse le bord
ajusté. Les globes réels affinent les centres des yeux. Les champs lisses
déplacent peau, yeux et dents ensemble ; le volume des lèvres agit sur la peau.
Les cheveux gardent leur géométrie.

La forme est une somme linéaire de champs (onze en v1, vingt et un en v2) calculés depuis une copie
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
d’asymétrie ou d’ouverture de bouche. La couleur d’iris est un réglage de rendu
(`eye-color-v1`), hors profil. Les cheveux
ne sont pas refittés. Une future animation faciale demandera une qualification.
Les textures existantes suivent les UV ; elles ne sont pas régénérées.
Le P0 complet reste en cours.

Le [Head Sculpt d’Epic](https://dev.epicgames.com/documentation/metahuman/metahuman-creator-head-sculpt-tool-in-unreal-engine)
utilise la base de visages MetaHuman ; cette fonction web est une déformation
locale différente. Les buffers et les bornes suivent
[BufferGeometry](https://threejs.org/docs/pages/BufferGeometry.html).

Preuves : `tests/face-shape.test.ts`, `tests/project.test.ts`, harness
`scripts/face-ui-proof` et `benchmarks/2026-10-24-face-rapport.md`.

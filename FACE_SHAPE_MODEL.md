# Morphologie locale — modèles v1 et v2

Les sections initiales décrivent le contrat historique `local-face-shape-v1`,
conservé sans changement. L’extension du 3 novembre est documentée en fin de fichier.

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
ne sont pas refittés. L’animation faciale est un modèle distinct, voir `FACE_MOTION_MODEL.md`.
Les textures existantes suivent les UV ; elles ne sont pas régénérées.
Le P0 complet reste en cours.

Le [Head Sculpt d’Epic](https://dev.epicgames.com/documentation/metahuman/metahuman-creator-head-sculpt-tool-in-unreal-engine)
utilise la base de visages MetaHuman ; cette fonction web est une déformation
locale différente. Les buffers et les bornes suivent
[BufferGeometry](https://threejs.org/docs/pages/BufferGeometry.html).

Preuves : `tests/face-shape.test.ts`, `tests/project.test.ts`, harness
`scripts/face-ui-proof` et `benchmarks/2026-10-24-face-rapport.md`.

## Extension du 3 novembre 2026 — local-face-shape-v2

La v2 conserve les onze champs v1 et ajoute cinq champs bornés entre −1 et +1 :
`eyeRoundness`, `upperLidDrop`, `lidHood`, `eyeProjection`, `lipFullness`.
Les cinq zéros donnent les mêmes bits de géométrie que le profil v1 équivalent.
`neutralFaceProfile()` et la lecture des anciens projets restent en v1.
Un choix ou curseur utilisant un nouveau champ active explicitement la v2.
Le parseur exige toutes les clés du modèle choisi, sans clé supplémentaire,
et refuse NaN, les infinis ou les valeurs hors bornes avant toute mutation.

La rondeur agit sur les paupières, avec déplacement en profondeur qui suit
approximativement la courbure du globe ; elle ne déforme pas le globe lui-même.
La descente vise la paupière supérieure. Le recouvrement rapproche le pli
supérieur sans déplacer le bord mobile par ce champ. Le relief translate
localement le globe et son entourage. L’épaisseur des lèvres agit sur la peau,
avec une amplitude plus forte que le réglage historique de volume, conservé.
Les cils, contours des yeux et sourcils suivent les mêmes champs neutres.

Les coefficients v2 sont définis dans `face-shape.ts` : rondeur XY −0,08 / +0,22 ;
descente de paupière 0,055 × largeur de l’œil ; pli Y/Z −0,012 / +0,008 × hauteur
du visage ; projection 0,008 × hauteur ; épaisseur des lèvres Y ×0,55 et
Z +0,012 × hauteur. Les poids spatiaux, eux aussi versionnés, bornent les zones
affectées. Modifier ces champs après qualification exige une nouvelle version.

`face-presets.ts` propose six catégories combinables, chacune n’écrivant que ses
propres paramètres : taille des yeux, forme, paupières, relief, lèvres, contour
de bouche. Douze variantes complètent les choix d’origine. Les paramètres,
et non les identifiants de préréglage, sont sauvegardés dans `faceProfile` du
projet `.makeup` v2. Un réglage fin différent affiche « Personnalisé ».
Une sélection forme une action annulable ; les curseurs gardent leur validation
au relâchement, au clavier et au blur. « Visage neutre » retrouve la v1 neutre.

Le panneau natif de morphologie reste distinct de DialKit : il édite un état de
projet, pas une préférence de rendu. Les réglages fins sont repliés derrière
« Ajuster finement ». Les contrôles gardent 44 px et des libellés associés.

Le rendu est une approximation locale, symétrique et relative à chaque avatar.
Ce n’est ni une identité DNA, ni une simulation anatomique clinique, ni une
régénération des textures. Pas de requête Epic. Les limites du mapping frontal
restent présentes. Preuves : `tests/face-presets.test.ts`,
`scripts/face-presets-proof.html`, `benchmarks/2026-11-03-formes-visage-rapport.md`.

## Extension des préréglages : contours et nez — 3 novembre 2026

`face-presets.ts` contient désormais huit catégories, soit 24 variantes en plus
des formes d’origine. « Visage · Contour » ajoute rond, ovale, carré, allongé et
en cœur. « Nez · Forme » ajoute fin, large, court, allongé, retroussé, pointe
tombante et saillant. Ce sont des directions relatives au personnage ouvert.

Le contour utilise largeur/longueur du visage, mâchoire, joues, tempes,
pommettes et largeur/hauteur du menton. Le nez utilise largeur, longueur,
projection et inclinaison de la pointe. Ces champs existent déjà dans
`local-face-shape-v3` ; aucun coefficient de déformation n’est changé ici.
Les paramètres globaux de tête et la projection du menton restent indépendants.
Les catégories écrivent des ensembles de paramètres disjoints : changer de
nez conserve les choix de contour, yeux et bouche. Revenir à l’origine dans
une catégorie remet seulement ses paramètres à zéro. Les valeurs sont
sauvegardées dans le projet, sans dépendance envers un identifiant de preset.

Ces choix sont distincts des portraits complets, qui remplacent tous les traits.
Le harness prend `?features=face-nose` pour capturer les contours de face et les
nez de trois quarts. Rapport : `benchmarks/2026-11-03-contours-nez-rapport.md`.

## Tête entière et portraits — `local-face-shape-v3` (3 novembre 2026)

Le modèle v3 ajoute dix paramètres aux seize paramètres v2. `headWidth`,
`headHeight` et `headDepth` changent les proportions de toute la tête, sans le
masque de profondeur frontal historique. Les gains maximaux sont respectivement
±10 %, ±8 % et ±10 %, autour du milieu des yeux, reculé de 0,30 hauteur de visage.
Un raccord smoothstep entre −0,30 et −0,08 hauteur sous le menton protège le bas
du cou et le buste. Les contrôles historiques largeur/longueur du visage gardent
leur comportement frontal ; l’interface les nomme désormais « · avant ».

Sept réglages locaux supplémentaires affinent la largeur des tempes, la hauteur
des pommettes, la largeur/hauteur/projection du menton et la projection/pointe du
nez. Les coefficients, supports spatiaux et le centre global sont définis dans
`head-shape.ts` et `FaceShape.displacement()`. Ils appartiennent à v3 ; ne pas les
modifier sans nouveau modèle versionné. Les anciens coefficients restent
inchangés. `neutralFaceProfile()` reste v1 ; un ancien profil lu ne migre jamais
implicitement. `completeFaceProfile()` et une modification explicite d’un nouveau
champ produisent v3, en conservant toutes les valeurs v1/v2.

La peau, les globes, dents, contours des yeux, cils et sourcils utilisent la même
transformation de tête. Les coiffures appliquent sa matrice affine à leur matrice
d’ajustement neutre : cartes, fibres, flexions et picking suivent ensemble. La
matrice de repos est conservée par coupe ; changement de coupe, retour du cache
et retour au neutre ne cumulent pas la transformation. Les ombres sont invalidées
par `shadowRevision`. Les sommets et morph targets des cheveux ne sont pas
réécrits. Les cheveux longs suivent la transformation globale, sans simulation
de collisions avec le buste ni adaptation aux sept nouveaux traits locaux.

Quatre portraits complets dans `face-portraits.ts` : Élise, Clara, Maëlle et Inès.
Ce sont des assemblages de coefficients relatifs au personnage ouvert, avec des
noms fictifs et sans identité de personne réelle. Un choix remplace toute la forme
en une action annulable ; un réglage individuel affiche « Personnalisé ». Les
textures et avatar de départ ne sont pas changés. Dans cette première version,
la teinte des yeux et la coiffure restaient également inchangées (voir l’extension
d’apparence ci-dessous pour Élise et Clara). Il
s’agit de directions de traits, pas de sosies exacts ni d’un nouveau DNA Epic.

Les 26 valeurs du profil v3 sont enregistrées dans le même manifeste `.makeup` v2.
Le MakeupLook, ses UV, masques et buffers restent inchangés. Aucun identifiant de
portrait ni préférence DialKit ne remplace le profil. La rotation horizontale des
MetaHumans est désormais complète ; le canonique garde sa limite frontale.

Qualification : `tests/head-shape.test.ts`, `scripts/head-shape-proof.html`,
`benchmarks/2026-11-03-tete-portraits-rapport.md`.

## Contours avec crâne coordonné — `face-feature-presets-v2` (3 novembre 2026)

Le choix Rond / Ovale / Carré / Allongé / En cœur dans « Visage · Contour »
associe maintenant les champs locaux à `headWidth`, `headHeight` et `headDepth`.
Il agit donc aussi sur l’arrière, les côtés et le sommet du crâne. Les trois
curseurs restent disponibles ; les modifier affiche « Personnalisé ». Le choix
d’origine remet également ces trois proportions à zéro. Yeux, nez, bouche et
projection locale du menton restent indépendants du contour.

| Contour | Largeur tête | Hauteur tête | Profondeur tête |
| --- | ---: | ---: | ---: |
| Rond | 0,65 | −0,65 | 0,35 |
| Ovale | −0,20 | 0,35 | 0,15 |
| Carré | 0,55 | −0,25 | 0,25 |
| Allongé | −0,50 | 0,80 | 0,45 |
| En cœur | 0,40 | 0,10 | −0,25 |

Valeurs normalisées, converties par les gains v3 existants, pas des mesures
anatomiques. Le carré conserve un crâne arrondi naturel au-dessus d’une mâchoire
plus large ; le cœur associe le haut de tête plus large au menton affiné. Les
cheveux suivent les proportions globales par le chemin v3 déjà qualifié.

`FACE_PRESETS_V1` conserve les anciens assemblages. Les nouveaux préréglages ne
s’appliquent que lors d’une sélection : aucun profil lu n’est recalculé ou migré.
Un ancien contour sans proportions globales peut apparaître Personnalisé ; ses
valeurs et sa géométrie restent identiques jusqu’à une action explicite. Le
déformeur `local-face-shape-v3`, les formats, UV et coefficients de ses champs
sont inchangés. Rapport : `benchmarks/2026-11-03-contours-crane-rapport.md`.

### Palette de portraits accentuée — `face-portraits-v2`

La deuxième palette accentue les différences de silhouette, de mâchoire, de
regard et de bouche. Élise et Clara poursuivent les deux directions de traits
demandées ; Maëlle et Inès opposent davantage longueur/angles et rondeur. Elle
ne modifie aucun champ ni coefficient de `local-face-shape-v3` : seuls les nombres
appliqués par un nouveau choix changent. `FACE_PORTRAITS_V1` garde la palette
initiale pour les comparaisons. Les projets enregistrés restent inchangés et
peuvent donc afficher « Personnalisé » jusqu’à un nouveau choix explicite.
Qualification et limites : `benchmarks/2026-11-03-portraits-contrastes-rapport.md`.

### Apparence associée — `portrait-appearance-v1`

La sélection explicite d’Élise ou Clara applique aussi une coiffure, sa teinte,
un style et une teinte de sourcils, ainsi qu’une couleur d’iris. Élise reçoit le
mi-long souple blond, les sourcils légèrement arqués châtain clair et les yeux
verts ; Clara reçoit le long lisse blond, les sourcils naturels bruns et les yeux
bleus. Les noms restent fictifs, avec les assets et palettes déjà disponibles.

Ces associations vivent dans `portrait-appearance.ts`, hors domaine du profil.
Elles utilisent les préférences de rendu existantes et restent ajustables dans
DialKit. Le bouton « Réappliquer l’apparence associée » restaure ces cinq choix
sans changer la forme. Aucun effet automatique ne les réapplique après une
retouche de forme, un historique ou un import de projet. « Annuler la forme »
continue à concerner uniquement la forme. Dans cette première association,
Maëlle, Inès et le neutre ne changeaient pas les choix d’apparence ; v2 étend
l’association aux quatre portraits (voir ci-dessous).

Le modèle de fibres choisi est conservé. Si le matériau historique sans teinte
est actif, l’application explicite passe à `hair-shading-v4` pour afficher le
blond. Ni le MakeupLook ni le format `.makeup` ne changent ; les cheveux, sourcils
et iris restent des préférences locales, non archivées dans le projet.
Rapport : `benchmarks/2026-11-03-portraits-apparence-rapport.md`.

### Proportions naturelles et quatre apparences — 3 novembre 2026

Après retour utilisateur sur les traits trop exagérés, `face-portraits-v3`
remplace la palette accentuée. Les quatre profils reviennent près des proportions
du maillage neutre : tête presque inchangée, moindre cumul longueur du visage /
menton / nez, paupières et lèvres moins poussées. Chaque portrait garde une
direction modérée (ovale sculpté, cœur doux, ovale régulier, contour arrondi).
Le déformeur `local-face-shape-v3` et ses amplitudes de curseurs restent inchangés.

`portrait-appearance-v2` ajoute Maëlle (carré court brun, sourcils fins bruns,
iris gris) et Inès (carré bouclé auburn, sourcils fournis châtain clair, iris
noisette). Les associations d’Élise et Clara restent identiques. Coiffure,
sourcils et iris participent à la distinction sans amplifier la déformation.

`FACE_PORTRAITS_V1` et `FACE_PORTRAITS_V2` conservent leurs valeurs historiques.
Un projet ancien n’est pas modifié et peut afficher « Personnalisé » ; sélectionner
à nouveau le portrait applique la nouvelle forme et son apparence. Forme seule
dans `.makeup`, préférences de rendu locales, historique de forme et peinture
inchangés. Aucun portrait photographique n’est incorporé aux assets.

La qualification remplace le seuil historique de contraste 1,8× par un recul
de l’écart au neutre, une borne de déplacement et la distinction des six paires
sur les neuf avatars. Ces contrôles de géométrie ne mesurent ni la beauté ni la
ressemblance. Comparaisons visuelles de face et de profil dans
`benchmarks/2026-11-03-portraits-naturels-rapport.md`.

### Quatre personnages de départ — `portrait-bases-v1`

Les quatre portraits naturels partent maintenant de géométries et de textures
natives distinctes : Élise utilise Neutre, Clara Vivian, Maëlle Aera et Inès
Asha. Les coefficients de `FACE_PORTRAITS_V3` ne changent pas. La distinction
vient d’abord des personnages déjà disponibles, sans nouvel étirement ni
recoloriage de la peau. Les associations de coiffure, sourcils et iris restent
les mêmes.

La correspondance appartient au studio dans `portrait-selection.ts`, hors
profil de forme et domaine du MakeupLook. Une sélection complète charge d’abord
le personnage. Elle applique ensuite la forme et les cinq choix d’apparence,
et mémorise la base avec la préférence locale existante. L’interface désactive
les réglages pendant le chargement et remonte une erreur si l’asset manque.
La base précédente et la forme restent alors affichées.

Le nom sélectionné est reconnu par la forme et le personnage : modifier
manuellement l’un des deux affiche « Personnalisé ». Réappliquer la seule
apparence ne change ni base ni forme. « Forme d’origine » remet la morphologie
au neutre du personnage actuel. « Annuler la forme » garde sa portée sur les
coefficients, sans historique des choix de personnage.

Le format de projet reste inchangé : `.makeup` conserve le profil relatif,
le personnage est une préférence de ce navigateur. Aucun import ne choisit
une base en déduisant un nom de portrait ; une ancienne étude est préservée
jusqu’à resélection explicite. Les deux inspirations ajoutées séparément
continuent à s’appliquer au personnage ouvert.

Qualification : `benchmarks/2026-11-03-portraits-bases-rapport.md`.

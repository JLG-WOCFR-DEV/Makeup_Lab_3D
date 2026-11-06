# Contours avec proportions du crâne — 3 novembre 2026

## Changement

Le menu **Visage · Contour** règle maintenant l’avant du visage et les trois
proportions de tête. Le rond élargit et abaisse le crâne, l’allongé le resserre
et l’élève ; ovale, carré et cœur utilisent des proportions distinctes de
largeur, hauteur et profondeur. Le carré garde une calotte naturelle au-dessus
de la mâchoire élargie ; le cœur associe le haut plus large au menton affiné.
Les variations de profil et de dos sont désormais visibles sur le même avatar.

Le choix d’origine remet le contour **et** les trois proportions globales à zéro.
Les curseurs restent disponibles et affichent Personnalisé si les valeurs sont
modifiées. Les catégories yeux/nez/bouche gardent leurs coefficients et leur
indépendance ; la coiffure suit le changement global.

## Compatibilité

`face-feature-presets-v2` dans `face-presets.ts`. Les trois proportions sont
ajoutées aux champs locaux existants, inchangés. `FACE_PRESETS_V1` conserve la
première version. Les 26 champs de `local-face-shape-v3`, leurs coefficients,
le pipeline de coiffure, le format `.makeup`, le MakeupLook et les UV ne changent
pas. Aucun appel Epic.

La lecture d’un profil ne réapplique jamais un préréglage : les projets déjà
enregistrés gardent leur forme exacte. Un ancien contour peut donc s’afficher
Personnalisé. Il faut sélectionner à nouveau la forme pour adopter son crâne
coordonné ; l’action est annulable. La sauvegarde conserve les valeurs complètes.

## Vérifications

- Build de production réussi, TypeScript inclus ; avertissement habituel de
  taille des chunks conservé.
- 392 tests réussis, trois suites : 265 presets, 110 tête entière, 17 projets.
  Les neuf avatars réels sont couverts. Les nouveaux tests exigent un déplacement
  arrière pour chaque contour, une variation sur les trois dimensions, cinq
  géométries arrière distinctes et le bas du buste inchangé. Le rapport largeur /
  hauteur arrière suit l’ordre rond > carré > cœur > ovale > allongé.
- Compatibilité des anciens profils, indépendance des catégories, sélection
  explicite, retour d’origine et reconnaissance Personnalisé vérifiés.
- Aucun triangle retourné pour les presets ; UV et retour au neutre exacts.
- Trois parcours réels réussis via `face-presets-proof` : WebGPU compute, CPU
  sur WebGPU, CPU sur WebGL2. Douze variantes à chaque passage, hashes des champs
  et du journal identiques, annuler/rétablir et archive exacts, profil conservé
  sur Asha puis le canonique. Aucune erreur GPU.
- Interface compilée isolée : Rond → largeur 0,65 / hauteur −0,65 / profondeur
  0,35 ; Allongé → −0,50 / 0,80 / 0,45. Yeux en amande et nez retroussé conservés.
  Annuler remet les trois proportions à zéro, rétablir les retrouve ; le clavier
  sur la profondeur affiche Personnalisé, origine remet les trois valeurs à zéro.
- Mobile 375 × 812 : menu et trois curseurs de 330 × 44 px, document sans
  débordement horizontal ; console sans erreur.
- React Doctor 0.9.14 local sans score : zéro erreur, treize avertissements
  ailleurs dans le projet partagé, aucun sur FaceEditor.

Log ciblé : `output/cranial-presets-tests.log` (71,73 s sous charge). Aucun délai
ou seuil historique augmenté. La suite entière du dépôt n’a pas été relancée.

Les captures sont produites par `scripts/face-views-proof.html?sink=5215`, puis
avec `&hair=bob`. Même caméra et éclairage que la comparaison précédente ; angles
0°, −90°, 180°, sans maquillage. Les matrices de coiffure changent pour chacun
des cinq contours et retrouvent exactement le neutre. Les fichiers sont dans
`output/contours-crane-2026-11-03/`, notamment `comparatif-face.png`,
`comparatif-profil.png`, `comparatif-dos.png` et les versions `hair-…`.

Les études et préférences du studio principal n’ont pas été touchées. La vraie
interface est contrôlée depuis une copie du build sur une origine locale séparée.
Serveurs et onglets de preuve fermés après vérification ; studio principal
Portly conservé. Aucun commit ni push. Les mesures sont regroupées dans
`2026-11-03-contours-crane-mesures.json`.

## Limites

Les proportions globales utilisent une transformation affine avec raccord au
cou. Ce sont des directions esthétiques relatives au personnage, sans nouvelle
identité DNA, reconstruction anatomique ou modification de texture. Les champs
locaux ne sculptent pas une forme géométrique littérale dans la calotte. Les
cheveux suivent les proportions globales, sans simulation de collision avec le
buste ni réajustement aux détails locaux. Aucune nouvelle revendication de
performance du Studio complet.

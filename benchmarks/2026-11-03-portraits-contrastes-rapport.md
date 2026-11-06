# Portraits plus distincts — 3 novembre 2026

La palette `face-portraits-v2` remplace les choix proposés dans « Portraits ».
Elle utilise les 26 champs déjà qualifiés de `local-face-shape-v3`, sans changer
leur formule, amplitude ou support spatial. Les anciennes valeurs restent dans
`FACE_PORTRAITS_V1` pour comparaison. Les noms visibles restent fictifs.

## Directions retenues

- **Élise** : ovale plus court, mâchoire dessinée, menton plus affirmé, pommettes
  hautes, yeux étirés aux paupières marquées, nez plus court et légèrement relevé,
  bouche plus compacte et davantage pulpeuse.
- **Clara** : contour en cœur, tempes plus ouvertes, mâchoire et menton fins,
  yeux plus grands avec inclinaison légèrement descendante et paupières basses,
  nez fin et court, bouche plus large. Les rapports yeux/bouche et mâchoire
  l’opposent à Élise.
- **Maëlle** : tête et contour plus longs et étroits, joues moins pleines,
  menton/nez plus saillants et lèvres plus fines.
- **Inès** : contour plus court et arrondi, joues pleines, petit menton, yeux
  plus ronds et bouche plus petite.

Les références ont été consultées visuellement via leur navigateur, sans copie
locale ni ajout d’images au produit : [référence A, photo de photocall](https://commons.wikimedia.org/wiki/File:Scarlett_Johansson-8591.jpg),
[référence B, portrait de distribution](https://www.themoviedb.org/person/115440-sydney-sweeney/images/profiles).
Ce sont des directions artistiques relatives au maillage ouvert, pas des mesures
faciales ni une reconstruction exacte des deux identités. Textures et avatar
initial restent les mêmes. La première itération trop longue de Maëlle et les
yeux trop ouverts d’Inès ont été modérés après examen des captures.

## Compatibilité

Le projet stocke déjà les valeurs et non l’ID du portrait : aucun projet ouvert
ou sauvegardé n’est réinterprété. Une ancienne variante s’affiche « Personnalisé »
si elle ne correspond plus à la palette courante. Resélectionner le nom applique
la nouvelle variante, en une action annulable. Le format du profil, le format
`.makeup`, le MakeupLook et les contrôles DialKit ne changent pas.

## Validation

- Nouveau test de contraste sur le vrai GLB des neuf personnages : pour chacune
  des six paires de portraits, l’écart RMS entre les mêmes sommets frontaux doit
  dépasser **1,8 fois** celui de la palette initiale. La palette initiale échoue
  bien à ce test (rapport 1) ; la palette finale le passe sur les neuf avatars.
  C’est un garde-fou de différence géométrique, pas un score de ressemblance
  perceptuelle ou de fidélité à une personne.
- **127 tests réussis** (`head-shape.test.ts`, `project.test.ts`, un worker via
  Portly) : contrôle des orientations, normales, tangentes, UV, retour neutre,
  anciens modèles, parseur strict et archives.
- `npm run build` réussi, incluant TypeScript. La première tentative de typecheck
  rencontrait des fichiers de grooming en cours de modification dans un autre
  chat ; le contrôle final est vert sans intervention sur ces fichiers.
- Harness statique `head-shape-proof.html?compare` : même lumière, cadrage, peau,
  yeux et avatar. La vue avant maquillage permet de comparer les formes sans
  changer les champs peints. Vue de face avant/après et vues de profil examinées.
- WebGPU compute et CPU sur WebGL2 : mêmes invariants d’archive, annulation,
  champs et look inchangés, coiffures chargées/cache/restaurées, Asha et canonique,
  sans erreur de shader capturée.

Preuves locales dans `output/portrait-contrast-proof/` : `gpu-comparison.png`,
`gpu-profiles.png`, `gpu-report.json`, `webgl-report.json`. Sources et logs de
compilation/tests dans `scripts/head-shape-proof.ts` et `output/portrait-contrast-*`.
L’étude enregistrée n’a pas été ouverte ou modifiée par ces essais. Aucun commit
ni push ; les textures et géométries Epic restent hors git.

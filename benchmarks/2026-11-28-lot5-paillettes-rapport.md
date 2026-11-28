# Lot 5.2 — Paillettes et micro-nacres directionnelles (`makeup-sparkle-v1`) — 28 novembre 2026

Demande : terminer le lot 5, sujet 2. Nouveau modèle versionné ; option ou produit absent = rendu historique au pixel près ; CPU = GPU ; aucune texture ni aucun attribut ajouté à la peau.

## Modèle

- **Réglage de rendu**, hors look et hors projet : DialKit « Pigments · Paillettes et nacres » (étape Rendu, MetaHuman), préférence `makeup-lab.sparkle.v1`, **désactivé par défaut**. Option `sparkle` absente ou `off` = rendu historique.
- **Produits** : aucun produit, paramètre, catalogue ni format ne change. `SPARKLE_PRODUCTS` (`packages/paint-engine/src/sparkle.ts`) attribue, par identifiant source (les copies `-free` héritent), une part de paillettes et une part de micro-nacre à six produits satinés ou brillants existants : fard cuivre (0,9 / 0,35), or rose (0,25 / 0,7), bronze (0,1 / 0,5), ivoire (0 / 0,55), highlighters champagne (0,05 / 0,85) et doré (0,12 / 0,85). Le fard cuivre annonçait « Paillettes non modélisées ».
- **Composition** : pour chaque film visible, dans l'ordre des calques, `poids = poids × (1 − couverture) + profil × couverture`, avec la couverture matérielle de `cosmetic-surface-v1` (`(1 − e^(−2,3·total)) × opacité`). Un fard mat posé dessus recouvre les particules. Duvet et gel des sourcils sont exclus, comme pour la surface.
- **Reflets** (`makeup-sparkle.ts`) : chaque cellule d'UV canonique (420 par unité pour les paillettes, 1 300 pour la nacre) porte au plus une facette, tirée au hasard de façon déterministe (présence, position, inclinaison, azimut). La facette renvoie la lumière clé quand sa normale s'aligne sur le demi-vecteur lumière/caméra : le scintillement suit la caméra, la lumière et les mouvements du visage. Une facette plus petite qu'un pixel reste un point dont l'énergie suit son aire ; quand la cellule devient plus petite qu'un pixel, les facettes se fondent dans leur moyenne. Le reflet est teinté à 65 % par la couleur composée.
- Le terme s'ajoute en émission à la lumière sortante, sur le côté éclairé : il **ne suit pas l'ombre portée** et ne lit que la lumière clé (pas l'IBL). C'est une approximation visuelle non calibrée.

## Contraintes respectées

- **Aucune texture ajoutée** : sur le chemin CPU, les poids occupent G (paillettes) et B (nacre) du tableau `finish` RGBA8 existant, dont G, B et A valaient 255 sans lecteur. Le fragment de peau reste à 16 textures en CPU/WebGL2.
- **Aucun attribut de sommet** : coordonnées de peinture, normale et position existantes.
- **GPU** : les poids entrent dans les composantes `w` des lignes 5 et 6 de la table de calques (`LAYER_ROWS` inchangé), qui valaient 0. `surfaceNodes().sparkle()` est une boucle distincte, construite seulement si le matériau la demande : option éteinte, le shader de peau est celui d'avant.
- Option éteinte, `bindPaintMaterial` laisse `emissiveNode = null` comme avant.

## Vérifié

- `tests/makeup-sparkle.test.ts` (3 cas) : table limitée aux produits du catalogue, copies libres, composition par couverture, recouvrement par un fard mat, poids nuls sans produit à particules et autres sorties inchangées. `cosmetic-finish` et `storage-keys` au vert.
- **CPU = GPU**, `pigment-qualification` et `density-qualification` étendus au tableau `finish` G/B contre `preview('sparkle')` : **0/255** sur les deux bancs. Le banc de densité contient le highlighter champagne sur joue, paupière et teint (tuiles 64 à 256, lecture bilinéaire) : pic de poids 49/255. Les autres contrôles restent à 0/255, champs à 1,2e-6.
- **Pixels du studio**, `perf-made-up-pixels.mjs`, bundle figé de référence `deb620d` contre ce lot (0/255 de plancher référence/référence) :
  - soft glam, option absente : **0/255** de face et sur les yeux ;
  - smoky (aucun produit à particules), option active : **0/255** ;
  - soft glam, option active : de face, 124 pixels changent (max 6/255, cellules à peine résolues) ; vue Yeux, 743 pixels (max 90/255, 43 pixels ≥ 8/255) : quelques reflets ponctuels sur la paupière (or rose, 0,25 de paillettes) et une nacre discrète. Captures dans `output/lot5-sparkle/captures/`.
- Réglage : un premier jeu de constantes (lobe 900, gains 3,2/1,1) ne changeait que 10 pixels de plus de 3/255 ; les constantes versionnées sont celles du second essai (lobe 280/110, gains 7/3, inclinaison de nacre 0,3).
- Charge du Mac pendant les mesures : 19 à 30.

## Laissé ouvert

- Pas d'ombre portée ni d'IBL sur les facettes ; pas de calibration (taille, densité, gains choisis à l'œil).
- Les produits à particules sont choisis par une table : un nouveau produit pailleté demandera une entrée de table (et un nouveau modèle si les constantes changent), pas un paramètre de produit, faute de version de format.
- Le clignement des facettes dépend du pas d'UV canonique : là où le mapping frontal s'étire (ailes du nez), les facettes s'allongent.
- Aucune recette de style n'a été modifiée pour mettre en valeur les paillettes.

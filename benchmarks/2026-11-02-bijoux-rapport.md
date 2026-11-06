# Bijoux du visage — premier lot, 2 novembre 2026

## Fonctionnalités

`face-jewelry-v1` ajoute neuf emplacements indépendants dans **Le rendu → Bijoux** : trois lobes à gauche, trois à droite, les deux narines et le septum. Les lobes proposent puce ou petite créole ; les narines puce ou anneau fin ; le septum anneau ou fer à cheval ouvert vers le bas. Chaque emplacement peut rester vide.

Métaux : argenté, or jaune, or rose et titane noir. Le réglage de taille commun va de 80 à 120 %, par pas de 5 %. « Retirer tous les bijoux » conserve le métal et la taille. Gauche et droite sont anatomiques, celles du personnage.

Cette première version est un **choix de rendu**, mémorisé sous `makeup-lab.jewelry.v1`, initialement sans bijoux. Elle n'entre ni dans `MakeupLook`, ni dans les archives `.makeup`. La sauvegarde de compositions dans un futur format de projet appartient à l'étape suivante du plan. Aucun enregistrement de l'étude courante n'a été effectué pendant la qualification.

## Attaches et morphologie

- `jewelry.ts` : catalogue des emplacements, styles, finitions et validation bornée des préférences.
- `jewelry-anchor.ts` : résolution de chaque UV0 natif dans le GLB réellement chargé. Aucun transfert d'indices entre visages : Lani peut avoir une triangulation différente. Les UV0 glTF sont utilisés tels quels, sans la conversion V de l'atlas de maquillage.
- `avatar-jewelry.ts` : neuf repères relevés sur MakeupNeutral, géométrie procédurale et cycle de vie. Les UV du lobe droit sont issus d'une projection géométrique des relevés gauches ; `scripts/prepare-jewelry-anchors.mjs` conserve cette préparation.
- Les attaches sont préparées sur la peau neutre dès la création de l'avatar. Leur position interpole les trois sommets du triangle courant ; l'orientation transporte une base tangentielle neutre par les arêtes et les normales déformées.
- `AvatarSurface.setFaceProfile()` met à jour les attaches après la peau. Seule la transformation rigide de chaque bijou change : les sommets métalliques, le rayon et l'épaisseur restent inchangés. L'ajout après une déformation utilise les mêmes repères neutres que l'ajout avant.
- Le septum conserve une correction d'attache de +1 mm verticalement et −1,5 mm en profondeur, transportée avec sa base locale, pour cacher le sommet dans la columelle.

Dimensions de base : diamètre extérieur des créoles de lobe 10,2 mm (rayon central 4,5 mm, tube 0,6 mm), anneaux de narine 8,4 mm (3,8/0,4), septum 8,8 mm (4/0,4). Les billes de puce mesurent 2,5 mm aux lobes et 1,7 mm aux narines. Ces choix géométriques ne constituent pas une recommandation de bijouterie réelle.

## Rendu et interactions

Géométries locales en mètres, matériaux métalliques PBR communs, un maillage par bijou. Aucun téléchargement, texture ou modification des assets Epic. Les primitives temporaires sont libérées après fusion ; les anciens maillages et le matériau sont libérés au retrait/changement ou avec l'avatar.

Le rayon du pinceau rencontre le métal et ne reçoit aucune coordonnée de maquillage pour celui-ci. Les trous des anneaux restent traversables. Les bijoux ne modifient ni le masque, ni les UV, ni les champs, ni l'historique de peinture ou de forme.

Les réglages rejoignent le contrôleur DialKit existant via `jewelry-dials.ts`. Pas de persistance DialKit, pas de nouvelle dépendance ni de requête de police. Ordre de `.render-settings` préservé. Les boutons d'action DialKit ont désormais une hauteur minimale de 44 px, comme les sélecteurs et curseurs.

## Vérifications

- **71 tests dédiés passent** sur Neutre, Vivian, Aoi, Lani et Zuri : neuf attaches par visage, onze paramètres de morphologie testés séparément à −1/+1, rigidité des bijoux, retour exact, absence de dérive, ajout tardif sur forme modifiée, conservation des indices/UV et rayons traversant les anneaux.
- **Build et TypeScript passent.**
- `scripts/jewelry-proof.html`, figé par `scripts/build-jewelry-proof.mjs` et servi par Portly, réussit sur **WebGPU compute, CPU sur WebGPU et CPU sur WebGL2**. Deux gestes synthétiques, aucune opération IndexedDB. Captures rapprochées des cinq visages, morphologie, annuler/rétablir, retrait/réajout, changement de métal/taille et coiffure.
- Sur les trois parcours : retour au neutre et retrait pixel-identiques ; look, buffers Float32 et réserve d'estompeur inchangés bit pour bit. Les pixels ne sont pas comparés entre backends.
- Composition de preuve à neuf pièces : **9 728 triangles**. Les tableaux de géométrie occupent 301 856 octets après rendu WebGPU et 243 488 après WebGL2 ; ces valeurs décrivent les tableaux CPU, **pas la VRAM**. Pas de revendication de performance 1080p.
- Interface essayée à 375, 768 et 1 280 px : pas de débordement horizontal ; réglage au clavier et sélection indépendante. Préférence rechargée : une créole au premier lobe gauche et un septum fer à cheval, taille 100 %, métal argenté. Les choix de démonstration sont mémorisés sur l'appareil ; aucun clic sur Enregistrer.
- React Doctor 0.9.18 local (`--no-score --json --no-parallel`) : **0 erreur, 9 avertissements**. Les avertissements portent sur les composants d'orchestration et les chargements existants ; aucun diagnostic dans les nouveaux modules de bijoux. L'alerte de complexité de `RenderDials` reste visible.

Mesures : [2026-11-02-bijoux-mesures.json](2026-11-02-bijoux-mesures.json). Captures : `output/jewelry-2026-11-02/` (non versionnées).

## Échecs indépendants dans la suite complète

La suite complète exécutée pendant ces travaux donne **493 tests réussis et 6 échecs** :

- cinq assertions de `tests/anatomy.test.ts` (dégagement des paupières Aoi/Lani, repli du mapping Lani, centrage des lèvres Zuri) ;
- `tests/zz-probe-lips.test.ts` attend la variable `PROBE_OUT`, absente d'un `npm test` ordinaire.

Le contrôle `output/jewelry-baseline.config.ts` remplace `AvatarJewelry` par une classe vide, sans attaches ni mutation de scène : **les mêmes six échecs sont reproduits** (77 autres cas réussis). Aucun seuil anatomique, timeout ou test étranger aux bijoux n'a été modifié. Ces échecs empêchent de présenter la suite globale comme entièrement verte.

## Limites et suite

Pas encore de galerie illustrée, ajustement individuel de position/taille, composition archivée, mouvement de pendant ou collision dynamique avec les cheveux. L'occlusion suit la géométrie existante ; les cheveux ne sont pas déplacés pour montrer les bijoux. La politique d'ombre existante, notamment l'intensité de l'ombre clé sans cheveux, reste inchangée. L'intégration ne vaut pas qualification d'un rig facial animé ni d'un suivi caméra.

Les prochains emplacements (hélix, tragus, lèvres, etc.) doivent conserver les attaches/coefficients déjà qualifiés et ajouter leurs propres contrôles anatomiques.

# Paupières, teint, fards et fond de teint (`p1-regions-v2`, MakeupLook v0.6) — 26 octobre 2026

Point 9 de la vague 2 de `BILAN_PROPOSITIONS_2026-10-24.md`, première partie (9a),
réalisée par Claude sur la branche `vague-1-eclairage`.

## Découpage du point 9

- **9a (fait) :** régions des paupières et du teint, format v0.6, catalogue v2
  avec fonds de teint, fards à paupières et un highlighter satiné.
- **9b (à faire) :** atlas adaptatif, plus fin autour des yeux et des lèvres, plus
  grossier sur le teint. Il touche la disposition et tous les solveurs CPU/GPU ;
  il lèvera aussi la limite d’un produit de teint par trousse.
- **Nacre et paillettes du highlighter :** prévues en vague 3 par la feuille de
  route.

## Résultat

- **Masque anatomique `p1-regions-v2`**, construit depuis les repères MediaPipe
  du canonique :
  - les quatre régions historiques gardent exactement leurs polygones et leurs
    codes (1 à 4) ;
  - nouvelles régions : paupière droite (5) et gauche (6), entre le pli de la
    paupière supérieure et le bas du sourcil ;
  - **teint** (7) : l’ovale du visage, percé aux ouvertures des yeux et de la
    bouche.

  À 1024², chaque paupière compte environ 13 000 texels, symétriques à moins de
  5 % près.
- **MakeupLook v0.6** (`makeup-look.v0.6.schema.json`, généré par
  `scripts/generate-regions-schema.py`) :
  - la v0.5 plus les régions `leftEyelid`, `rightEyelid` et `faceSkin` ;
  - atlas `regionMaskVersion: 'p1-regions-v2'` obligatoire ;
  - mêmes solveurs, mêmes événements d’étalement et de nettoyage.

  Les formats v0.1 à v0.5 refusent toujours ces régions.
- **Catalogue `makeup-catalog-v2`.** Les dix produits v1 restent inchangés, et
  la trousse par défaut reste identique à l’octet près. Sept produits génériques
  s’ajoutent, tous dans les familles de matière déjà qualifiées :
  - fonds de teint (crème fluide) : clair rosé, beige doré, caramel ; teint,
    joues et paupières ;
  - fards à paupières (poudre) : taupe mat, bronze satiné, prune fumée ;
  - highlighter champagne satiné (poudre à rugosité basse), sur les joues et les
    paupières, ce qui couvre l’arcade sous le sourcil.
- **Une étude ne passe en v0.6 que si sa trousse l’exige**
  (`createStudyLook`) ; sinon elle reste en v0.4 sur l’ancien masque.
- **Fenêtre « Composer la trousse » :** produits groupés en Teint, Joues, Yeux,
  Lèvres. Le diamètre de départ dépend de la zone : large pour le teint, fin pour
  les paupières.

## Mise en œuvre

- `packages/face-canonical/src/model.ts` :
  - codes de région globaux (`REGION_IDS`, `regionCode`) ;
  - versions `MASK_VERSIONS` ;
  - `regionClassifier`, avec des polygones préparés une seule fois ;
  - `buildMask`, `regionAt` et `regionPolygons` prennent la version, qui vaut v1
    par défaut.
- **Types élargis** dans `packages/domain/src/types.ts` (`FaceRegion`,
  `CosmeticProduct`, `MakeupLayer`, `RegionsLook`), sans modifier le contrat
  archivé.
- **Prédicats `hasFlow()` et `hasPickup()`** à la place des tests
  `schemaVersion === '0.5.0'` : la v0.6 hérite ainsi de l’étalement, de
  l’estompeur, des checkpoints `paint-f32-v2` et du cache d’historique.
- **Studio :** un masque par version, construit une fois. `adoptMask()` déplace
  vers le masque du look affiché :
  - l’atlas CPU ;
  - la surbrillance des zones ;
  - la vue des régions.

  Chargement, rejeu, projet et trousse utilisent `maskFor(look)`. Un projet v0.6
  porte le hash du masque v2 ; un projet v1 garde celui du masque v1.
- **Archives :** chaque tuile doit porter le code de région de son calque, au
  plus 4 en v1 et 7 en v2.
- **Limite de cellules.** La tuile du teint couvre l’essentiel de l’atlas,
  environ 870 000 cellules. Avec deux produits sur le teint, une trousse
  atteignait 2 028 232 cellules, au-delà de la borne de 2 millions des
  checkpoints et des archives. D’où, jusqu’à l’atlas adaptatif :
  - un seul produit de teint par trousse (`MAX_SKIN_PRODUCTS`) ;
  - le highlighter reste hors de la zone teint.

  La trousse de test retenue compte 1 196 200 cellules, soit 22,8 Mio.
- `vitest.config.ts` exclut `.claude/**` : d’autres sessions y gardent leurs
  arbres de travail git, et leurs tests ne doivent pas tourner depuis ce dépôt.

## Vérifications

- `tests/regions.test.ts`, 4 tests, à 1024² :
  - masque v2 identique au v1 partout où le v1 a une région, et seulement des
    codes 5 à 7 ailleurs ; disposition identique pour la trousse par défaut ;
  - paupières symétriques ; trous aux pupilles et à la bouche ; front classé en
    teint ;
  - v0.4 pour la trousse historique, v0.6 et ATLAS_V2 pour une trousse avec fond
    de teint et fard ;
  - fards peints et rejoués sur les deux paupières ; projet v0.6 encodé puis
    décodé avec le hash du masque v2 ;
  - refus des nouvelles régions en v0.5, et d’un atlas v1 en v0.6.
- `tests/catalog.test.ts` : chaque produit du catalogue v2 est peint dans sa
  propre zone, sur le masque de son étude, et reçoit de la matière au rejeu.
  Deux fonds de teint dans une trousse sont refusés.
- `tests/pigments.test.ts` : un produit seul reste à 3/255 de l’alpha historique
  pour les dix produits v1. Pour les nouveaux, l’écart mesuré est de 4/255 pour
  le fond de teint clair et le highlighter, les teintes les plus claires, et de
  1/255 pour les autres.
- Build et suite complète via Portly `tmp_645c9ff2` : 20 fichiers, 134 tests,
  sortie 0.
- Studio réel `?avatar=metahuman` :
  - **WebGPU**, trousse fond de teint clair, blush, highlighter, deux fards et
    rouge : 17 calques ; 16 gestes au pointeur, chacun sur le calque attendu ;
    pastille « Teint », « Paupière droite », « Paupière gauche ». Les polygones
    des paupières tombent entre la paupière et le sourcil du MetaHuman. Planche
    dans `output/regions-v2/` (non versionnée).
  - **WebGL2 + peinture CPU** : étude v0.6, fond de teint caramel et fard
    peints ; annuler puis rétablir redonnent les mêmes totaux de matière.

  Préférences de test retirées. Aucune écriture IndexedDB, aucun Enregistrer.

## Limites

- **Densité de l’atlas.** À 1024², une paupière fait environ 190 × 100 texels :
  assez pour un fard, trop peu pour un trait d’eyeliner. C’est l’objet de
  l’atlas adaptatif (9b).
- **Un seul produit de teint par trousse**, et pas de highlighter sur le nez ou
  l’arc de Cupidon tant que l’atlas adaptatif n’est pas fait.
- **Paupières sur le MetaHuman.** La correspondance frontale reste
  expérimentale ; sur ce MetaHuman, la paupière mobile est en grande partie
  cachée sous le pli.
- **Teintes.** Le fond de teint clair rosé ne convient pas à cet avatar (tache
  pâle), d’où la teinte caramel ajoutée. Paramètres et teintes sont plausibles,
  non mesurés.
- **Highlighter.** Seul l’aspect satiné vient de la rugosité basse : ni nacre
  ni paillettes.
- **Coût.** Un fond de teint fait passer l’atlas GPU d’environ 0,1 à 1,2 million
  de cellules. Le cache d’historique (64 Mio) garde alors moins de checkpoints.
  Le coût par image n’a pas été mesuré.

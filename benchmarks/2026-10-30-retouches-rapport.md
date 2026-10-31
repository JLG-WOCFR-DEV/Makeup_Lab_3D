# Retouches du visage, couleur des yeux, cils et faux cils — 30 octobre 2026

Demande : « ajoute le système de cils et faux cils ; pouvoir changer la couleur des yeux ; pouvoir faire des nez plus fins comme de la chirurgie esthétique, et du botox pour les lèvres », puis « et les sourcils ».

Le travail part de la branche `lookdev-cils`, qui rendait déjà les cartes de cils Epic (`epic-eyelash-cards-v1`, affichées ou masquées) et six styles de sourcils (`epic-brow-cards-v1`, teinte des cheveux). Tout ce qui suit est un réglage d’avatar ou de rendu : hors `MakeupLook`, hors champs peints. Seule la morphologie entre dans le projet `.makeup`, comme avant.

## Morphologie `local-face-shape-v2`

Détail des champs dans `FACE_SHAPE_MODEL.md`. Dix réglages s’ajoutent aux onze de la v1, qui gardent leurs coefficients :

- **Nez** : largeur de l’arête, bosse de l’arête, volume de la pointe, pointe relevée, largeur des ailes.
- **Bouche** : lèvre supérieure, lèvre inférieure, projection des lèvres, coins de la bouche.
- **Yeux** : hauteur des sourcils.

Trois retouches en un clic, chacune une seule action annulable et ajustable ensuite :

| Retouche | Réglages fixés |
|---|---|
| Nez affiné | largeur −0,3, arête −0,75, bosse −0,7, pointe −0,7, pointe relevée +0,45, ailes −0,6 |
| Lèvres repulpées | supérieure +0,7, inférieure +0,55, projection +0,45, coins +0,3 |
| Sourcils liftés | hauteur +0,6 |

Elles sont présentées comme une simulation visuelle, sans valeur médicale.

**Compatibilité** : un profil v1 se lit comme un v2 aux dix nouveaux réglages nuls. Le projet écrit `local-face-shape-v1` tant que ces dix réglages sont nuls : les projets restent lisibles par les studios antérieurs, octet pour octet.

**Champs paresseux** : chaque champ est calculé au premier usage du réglage, au bit près comme lors de la préparation. Une forme neutre ne coûte rien, et vingt et un champs ne doublent pas la mémoire.

**Retournements écartés.** Deux versions intermédiaires retournaient des triangles avec tous les réglages à ±1 :

- **Lèvres** : un étirement vertical proportionnel à la distance au stomion comprimait le philtrum au bord du champ. Le bord vermillon est maintenant déplacé d’une fraction de la hauteur de la lèvre, et ce déplacement est absorbé jusqu’au subnasal.
- **Ailes du nez** : leur champ à plateau pliait le sillon alaire. Il est remplacé par un champ large, sans plateau.
- **Sourcils** : le lift à −1, combiné à des yeux à −1, écrasait le pli palpébral. Le gain est passé à 0,022 h et la garde des paupières a été remontée à 0,045 h.

**Repères partagés** : les repères canoniques sont lus une seule fois, sur la peau neutre. Les copies de la forme (sourcils, cils) centrent les champs des yeux sur les vrais globes. Avant ce changement, une copie créée sur un visage déjà modifié lisait ses repères sur la peau déformée.

## Couleur des yeux `eye-color-v1`

Huit choix : couleur d’origine, brun foncé, noisette, ambre, vert, bleu-vert, bleu, gris.

- **Recoloration de l’iris Epic** : la luminance est divisée par sa moyenne locale (mip 4), avec un contraste de 1,8 borné à 3, ce qui garde fibres et cryptes.
- **Teinte** : elle va de la collerette (`inner`) au limbe (`outer`), assombrie vers le bord limbique.
- **Masques** : pupille 0,043 UV, iris 0,152 UV, mesurés sur les cinq textures.
- **Coût** : les uniformes sont partagés par les deux yeux ; changer de couleur ne recompile pas le matériau.
- **Réfraction** : la recoloration suit la cornée réfractive d’`eye-shading-v1`.
- **Réglage** : « Yeux · Couleur de l’iris », mémorisé sous `makeup-lab.eye-color.v1`.

Une première palette, trop claire et peu contrastée, donnait un iris plat. Elle a été assombrie et son contraste relevé, après comparaison en gros plan.

## Cils et faux cils `lash-styling-v1`

**Analyse des cartes** (`lash-styling.ts`) : les 211 cartes de chaque visage sont des bandes.

- **Racine** : la texture place les racines au V minimal. La géométrie le confirme pour 209 cartes sur 211 ; les deux autres sont couchées sur la paupière.
- **Paupière** : elle est donnée par la position de la racine dans l’ouverture de l’œil (milieu de la boîte des racines de cet œil) : de 129 à 147 cartes hautes selon le visage, le reste en bas.
- **Tangente** : celle de la paupière vient de la courbe des racines voisines. L’axe latéral seul dégénérait pour les cils des coins.

**Réglages** :

- **Longueur** (×0,7 à ×1,6) : le long de l’axe de la carte, sans changer sa largeur.
- **Recourbés** (0 à 0,9 rad à la pointe, en along^1,5) : les cils supérieurs montent ; les inférieurs descendent à 40 %.
- **Densité** : une copie décalée de 0,3 mm et tournée pour une part des cartes.
- **Couleur** : d’origine, noir mascara, brun, bleu nuit, prune.

**Faux cils** : seulement sur les paupières supérieures, au choix Naturels, Volume, Œil de chat, Poupée, Effilés, Dramatiques ou Bouquets individuels.

- **Cartes** : ce sont des copies des cartes Epic, avec un profil de longueur selon la position sur la paupière, une courbure propre et 1 à 3 copies par carte.
- **Ruban** : un tube de 0,22 mm suit les racines lissées, sauf pour les bouquets.
- **Couleur** : celle choisie, noire pour la couleur d’origine.
- **Rendu** : même atlas et même alpha-to-coverage que les cils.

**Montage** : les réglages par défaut redonnent le maillage Epic au bit près, ordre des triangles compris.

- **Morphologie** : à chaque reconstruction, les cils reçoivent leur propre copie de `local-face-shape-v2`, comme les sourcils, créée seulement quand le visage n’est pas neutre. Avant ce travail, ils suivaient la forme de la tête.
- **Réglage** : « Cils » dans DialKit (Afficher, Faux cils, Longueur, Recourbés, Densité, Couleur), mémorisé sous `makeup-lab.lash-style.v1`. « Afficher » masque l’ensemble.

## Sourcils

La couleur des sourcils s’ajoute : « Comme les cheveux » par défaut, ou l’une des teintes de mélanine des cheveux, avec ses propres uniformes. Le réglage est mémorisé sous `makeup-lab.brow-tint.v1`. Les styles existants sont inchangés. La hauteur des sourcils se règle dans la morphologie, et les sourcils la suivent.

## Vérifications

**Tests** : `npm run build` et `npm test -- --maxWorkers=1` via Portly : 31 fichiers, 221 tests réussis.

- `tests/face-shape.test.ts` :
  - lecture v1 → v2 et réécriture en v1 ;
  - effet mesuré de chaque retouche : arête −25 % au moins, ailes, pointe, bosse, lèvres, coins, sourcils ;
  - une lèvre ne bouge pas l’autre (0,1 µm) ;
  - le lift ne touche ni la paupière ni les globes ;
  - orientation des triangles conservée avec les vingt et un réglages à +1 puis à −1.
- `tests/lash-styling.test.ts` :
  - analyse des cartes sur les cinq visages ;
  - défaut identique à Epic au bit près ;
  - allongement ×1,5 exact, courbure ;
  - faux cils sur les seules paupières supérieures ; œil de chat plus long au coin externe ;
  - racines centrées sur les vrais globes à 1 µm près quand les yeux grandissent ;
  - retour exact au neutre ;
  - triangles comptés et masquage.
- `tests/project.test.ts` : projet écrit en v1 si les réglages v2 sont nuls, en v2 sinon, et relu à l’identique.

**Studio réel** sur MakeupNeutral, WebGPU puis WebGL2 :

- iris bleu, vert, bleu-vert ;
- mascara (longueur, courbure, densité, noir) ;
- faux cils Œil de chat et Poupée choisis par DialKit ;
- sourcils noirs sur des cheveux bruns ;
- trois retouches de face et de profil, le bouton « Lèvres repulpées » donnant une action annulable ;
- aucune erreur de console.

Un changement de style de cils prend 3 ms. Les préférences de test ont été retirées du navigateur ensuite.

## Limites

- Constantes choisies à l’œil, sans mesure anthropométrique ni équivalence avec un geste médical.
- Symétrie imposée, comme en v1.
- La retouche ne régénère pas les textures : un nez affiné garde la peinture de l’albédo Epic, qui suit les UV.
- Les faux cils sont des cartes Epic copiées, sans simulation de colle ni d’ombre portée. Les cils restent hors de la carte d’ombre, comme avant.
- Le coût GPU n’est pas profilé : les faux cils Dramatiques ajoutent environ 4 000 triangles.
- La couleur d’iris ne modifie pas la texture de la pupille ni la sclère. Hétérochromie et anneau limbique réglable ne sont pas faits.
- Les retouches et la couleur des yeux ne sont vérifiées visuellement que sur MakeupNeutral ; les tests de cartes couvrent les cinq visages.

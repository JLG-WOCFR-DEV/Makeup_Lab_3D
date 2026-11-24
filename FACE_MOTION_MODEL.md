# Visage vivant — modèle `face-motion-v1`

Demande du 4 novembre : un visage légèrement animé en continu, sans gêner le
maquillage, des yeux fermés pendant certaines étapes, et une moue à la fin du
rouge à lèvres ou du gloss. Le réglage appartient au rendu : il est hors
`MakeupLook`, hors `.makeup`, et mémorisé sous `makeup-lab.face-motion.v1`.

## Chaîne

1. `scripts/prepare-face-motion.mjs` lit le `head.dna` local de chaque visage,
   sans réseau ni nouvelle requête Epic. `scripts/face-motion/rig-pose.mjs`
   reproduit RigLogic LOD0 : contrôles bruts, PSD, articulations (translation
   neutre + delta, rotation neutre × delta, Euler XYZ), skinning linéaire.
2. Chaque sommet des GLB publiés est apparié au DNA par plus proche voisin :
   l'export dédouble et réordonne les sommets, mais garde repère et positions
   (écart maximal 0,8 µm sur les neuf visages). Un sommet sans correspondance
   arrête le bake. Les GLB ne sont jamais réécrits.
3. `face-motion.json` + `face-motion.<hash>.bin` (environ 2,8 Mo, ignorés par git)
   contiennent 16 canaux creux quantifiés en Int16. Le studio vérifie hash, taille,
   géométrie et liste de canaux. Fichiers absents : visage statique, sans erreur.
4. `face-motion-rig.ts` installe des morph targets relatifs sur peau, dents, yeux,
   coque, bord lacrymal et cils. Three les applique sur GPU, dans les ombres et dans
   `Mesh.getVertexPosition` : le pinceau touche le visage affiché.
5. `face-motion.ts` (`FaceMotionDirector`) décide les poids à chaque frame. Il est
   déterministe à graine égale et ne dépend ni de Three ni du navigateur.

## Canaux

| Groupe | Canaux | Contrôles Epic |
| --- | --- | --- |
| Paupières | `blink{Left,Right}{Open,Closed}` | `eyeBlink` à 0,55 puis de 0,55 à 1 |
| Regard | `lookUp/Down/Left/Right` | `eyeLook*` à 0,4 |
| Lèvres | `lipsPress`, `lipsPout`, `lipsRub` | `mouthLipsPress` ; `Purse` + `Towards` ; `LipShift` |
| Micro-vie | `browRaise`, `softSmile`, `breath`, `softSquint`, `jawRelax` | sourcils, coin de bouche, narines/gorge, plissement, mâchoire |

Deux étapes de paupière suivent l'arc du globe, qu'un seul morph linéaire traverserait.
`mouthLipsPress` reste sans `RollIn` : les lèvres roulées ouvraient un jour clair aux commissures.

## Règles de non-perturbation

- Pinceau dans la zone des yeux (1,75 largeur d'œil) : ni clignement, ni saccade, ni
  expression nouvelle. Dans la zone de la bouche (1,25 largeur) : bouche figée, et une
  moue en cours s'éteint en douceur (τ = 60 ms).
- Aucun recalcul de contacts ni rejeu du maquillage : le look, les champs et les
  projets sont strictement inchangés.
- L'ombre de la tête n'est refaite que par paliers de 0,2 de poids.
- Horloge suspendue en arrière-plan, sans rattrapage. Aperçus d'éclairage et exports
  repassent au neutre exact. Les délais suivent l'horloge du visage : un gel de
  compilation de shader ne consomme pas la fenêtre d'une pose.
- Réduction de mouvement du système : micro-vie et moue coupées par défaut. La pose des
  yeux reste active car elle sert au geste.

## Poses par étape

`FACE_STEP_POSES`, séparé du catalogue versionné `makeup-routine-v1`.
Yeux fermés : base paupières, les quatre fards, eyeliner. Regard levé : anticernes,
khôl beige. Le mascara et le khôl noir gardent les yeux ouverts, sans clignement près
du pinceau. La pose suit le produit sélectionné, tient 3 s après sa sélection et tant
que le pinceau est sur le visage, puis les yeux se rouvrent 1,4 s après sa sortie
(permanente au doigt et au stylet, faute de survol). L'outil Rotation et Avant/après rouvrent les yeux.

`work-pose-v1` (`head-poise.ts`, 24 novembre) : un appui pendant une transition attend la pose de travail (250 ms au plus)
avant d'être projeté ; seul un dépôt yeux fermés prépare le regard de fin de trait. Lire
`benchmarks/2026-11-24-pose-perle-cheveux-rapport.md`.

Moue (`LIP_FINISH_STEPS` : rouge, encre, baume et gloss, sans le contour) : armée par un
geste réel, jouée une fois 1,5 s après le dernier geste quand le pinceau a quitté la
bouche. Presse, frottement, moue, retour en 2,3 s. Elle est aussi disponible par action
DialKit. Elle est visuelle : elle ne transfère aucune matière d'une lèvre à l'autre.

## Corrections du rendu des paupières

- `lidUV` (vec4 : UV1 prolongé, validité, masque de paupière mobile) remplace
  `facePaintValid` dans le shader : la peau occupe déjà les huit tampons de sommets
  de WebGPU. Les plis cachés de face étaient sans UV1 ; une extension harmonique les
  rend maquillables, sans changer `uv1`, ses repères ni le contrat des looks. Ces UV
  sont interpolés, pas mesurés.
- Normales : dans un pli serré, la normale d'export diverge de la topologie et une
  somme de deltas n'est plus unitaire (point noir observé). Le canal d'ouverture y vise
  la normale topologique absolue.
- Albédo : Epic peint le pli plus sombre, ses cartes de couleur animées ne sont pas
  intégrées. `lidLift` (gain 1,42) relève la seule paupière mobile selon la fermeture.
  C'est une compensation empirique, non calibrée.
- `fitLids()` mesure l'ouverture de chaque œil après la morphologie et ajuste la fin de
  course. La texture de morphs de Three n'est pas modifiable après création, et aucun
  morph n'est recuit.

## Surfaces attachées

Cils : chaque section de brin rejoue les quatre sommets de carte dont elle dérive
(`eyelashBinding`), allongement de style compris ; géométrie reconstruite à chaque
changement de style. Sourcils : sommet de peau mobile le plus proche, canaux
`browRaise` et `softSquint` uniquement. Y ajouter le clignement accrocherait des
cartes voisines à la paupière. Bijoux : translation de l'attache UV0, sans refaire
les contacts.

## Limites

Rig `JOINTS_ONLY` : pas de blendshapes correctifs, de cartes de rides ni de cartes de
couleur animées Epic. Normales et tangentes : normales morphées, tangentes figées.
Pas de cheveux, de mouvement de tête ni de collision œil/paupière. La moue ne déplace
pas le maquillage. À morphologie extrême (`lidHood` +1), un pli peut rester marqué
sur la paupière fermée. Le modèle n'est ni calibré sur une capture ni présenté comme
équivalent à l'animation Unreal.

# Taches de rousseur — 2 novembre 2026

## Usage

Dans **Le rendu → Taches de rousseur**, activer les taches puis régler densité, intensité, taille, étendue et teinte (Miel, Cuivré, Brun). « Nouvelle disposition » change le motif ; « Réinitialiser les taches » retrouve les valeurs initiales et désactive l'ajout. Les réglages sont mémorisés sous `makeup-lab.freckles.v1`, hors MakeupLook et hors projet `.makeup`.

L'ajout est désactivé par défaut. Il complète la texture de peau native ; il ne retire pas les marques déjà présentes dans les textures Epic. L'étendue prolonge la bande joues/nez vers le front et le bas des joues. L'intensité et la teinte restent relatives à la carnation.

## Modèle et intégration

- `skin-freckles-v1` dans `apps/web-studio/src/freckles.ts` : 4 200 candidats déterministes, positions non symétriques, tailles, opacités et contours irréguliers. Augmenter la densité ajoute des taches sans déplacer les précédentes. Le changement de graine reste explicite.
- Masque d'affichage 1024² calculé depuis le canonique avec `p1-regions-v2`, indépendant de la version du look : seules joues et peau sont autorisées. Lèvres, paupières, ouvertures et extérieur sont exclus. Ni UV ni topologie ne sont modifiés.
- `FreckleSurface` compose une absorption RGB relative dans `AvatarSurface.nativeColor`, avant les pigments. Le même nœud sert au compute et aux superpositions CPU. La peau UV0 reste intacte ; le motif suit les UV canoniques, convertis depuis UV1 glTF comme le maquillage. Le mode Avant conserve les taches de la peau.
- Le motif se recalcule seulement lors d'un changement de densité, taille, étendue ou graine. Intensité et teinte utilisent des uniforms. Les préférences sont validées, finies et bornées, même si localStorage est corrompu ou inaccessible.
- Texture RGBA linéaire, `flipY=true` car le raster est écrit du haut vers le bas, filtrage linéaire avec mipmaps. La texture est allouée à 1024² dès sa création : changer une texture déjà allouée de 1² vers 1024² faisait échouer `WriteTexture` WebGPU à la première activation. Le harness active les taches après le premier rendu pour conserver ce contrôle.
- Texture CPU : 4 Mio ; masque paresseux : 1 Mio. Ces tailles calculées ne sont pas des mesures de VRAM. La texture appartient à l'avatar et est libérée avec lui.
- Contrôles dans `RenderDials.tsx`, sans persistance DialKit ni nouvelle dépendance. Ils utilisent le verrou `ready`, les rangées de 44 px et la protection des raccourcis du Studio. L'ordre relatif des autres groupes est conservé.

## Vérifications

Mesures : [2026-11-02-taches-rousseur-mesures.json](2026-11-02-taches-rousseur-mesures.json).

`scripts/freckles-proof.html` utilise une étude synthétique de vingt gestes, sans accès à l'étude enregistrée ni aux préférences. `scripts/build-freckles-proof.mjs` produit un bundle figé pour éviter les rechargements HMR pendant les modifications concurrentes. Tous les jobs et serveurs ont été gérés par Portly.

| Contrôle réel | WebGPU compute | CPU / WebGPU | CPU / WebGL2 |
| --- | --- | --- | --- |
| Activation visible, canaux RGB changés de plus de 1/255 | 11 199 | 11 190 | 11 163 |
| Intensité nulle = désactivé, écart maximal /255 | 0 | 0 | 0 |
| Même graine restaurée, écart maximal /255 | 0 | 0 | 0 |
| Désactivation = peau initiale, écart maximal /255 | 0 | 0 | 0 |
| Look et champs scalar/material inchangés au bit près | Oui | Oui | Oui |

Neutre, Vivian, Aoi, Lani et Zuri ont été chargés et capturés sur WebGPU avec les mêmes réglages. La planche locale est dans `output/freckles-proof/gpu-sheet.png` ; la comparaison de trois intensités est dans `output/freckles-proof/cpu-sheet.png`. Les dérivés des assets restent ignorés par git.

Dans le Studio compilé, sur une origine de test distincte (`127.0.0.1:5203`) : activation, quatre curseurs au clavier, teinte, nouvelle disposition, rechargement avec valeurs conservées, réinitialisation puis réactivation aux valeurs initiales. La touche S sur un curseur ne change pas d'outil. À 1440 et 375 px, curseurs de 44 px ; aucun débordement horizontal à 375 px (document : 360 px). Inspection visuelle du panneau et des captures effectuée.

Les **44 tests ciblés** passent : taches, peau native, morphologie, projets et pigments. **Vérification finale TypeScript et build réussis**. Un passage global dans le dossier partagé a donné 289/296 : cinq échecs de recette anatomique (Aoi/Lani/Zuri), un test de liste de modèles cheveux en cours de modification et la sonde `zz-probe-lips` sans `PROBE_OUT`. Ces tests et les modifications concurrentes ont été conservés, sans assouplir leurs assertions. Les erreurs TypeScript transitoires des travaux concurrents sont distinguées de la validation ciblée.

React Doctor local 0.9.14 (`--no-score --json --no-parallel`) : zéro erreur, huit avertissements dans le dossier partagé, dont la complexité du panneau `RenderDials` et les chargements de cheveux. L'avertissement ajouté sur le résultat de `.find()` dans `FreckleSurface` a été corrigé par une valeur de repli. Rapport local : `output/freckles-react-doctor.json`.

## Limites

Aspect procédural, non calibré dermatologiquement. Répartition frontale héritée du mapping expérimental ; aucune modification d'identité DNA ni suppression des marques natives. Pas de qualification de coût en 1080p ni d'équivalence Unreal revendiquée. Le P0 n'est pas déclaré complet.

# Relief et réflectance de peau — 24 octobre 2026

Le MetaHuman du studio utilise maintenant sa normale neutre de tête et le
canal spéculaire natif de SRMF. « Détails de peau » permet la comparaison avec
le matériau précédent. Les deux modes conservent les mêmes champs de maquillage.
Cette étape améliore le matériau PBR ; le P0 complet reste en cours.

## Sources et conventions

Le PNG `Head_Normal.png` est copié sans modification depuis le DCC Epic local.
SHA-256 : `f4cf10c1fb96e3605634ae3e6b30a7b1275817ce2424c7546e5f24c3d6760817`.
Il est lu en données linéaires, sur UV0, sans flipY de l’image. UV1 continue
à adresser seulement le maquillage. Aucun nouveau calcul cloud n’est nécessaire.

Le GLB contient ses tangentes explicites. Le diagnostic
`pipeline/metahuman/normal-convention.json` compare les dérivées croisées d’un
petit champ de hauteur dans la base tangentielle réelle, sur cinq zones :
deux joues, deux lèvres et front. La configuration Y = −1 donne une énergie
de curl normalisée de 0,110 à 0,272, contre 1,732 à 1,883 pour Y = +1.
Ce diagnostic local est limité par la courbure et la quantification ; il
identifie ici une incohérence nette du signe non inversé. Le shader utilise
donc `normalScale=(1,-1)`, sans retourner les pixels du fichier source.

La séparation BaseColor, SRMF et normale est conforme à la
[description des matériaux MetaHuman](https://dev.epicgames.com/documentation/metahuman/metahuman-materials-and-textures).
La [documentation Three](https://threejs.org/docs/pages/MeshStandardMaterial.html)
décrit les normales comme données non colorées et la correction de convention
par normalScale.y. Le code installé de Three 0.186.1 et les tangentes exportées
sont également inspectés, sans déduire le signe du seul nom du fichier.

Pour les non-métaux, le shader Unreal installé définit F0 = 0,08 × Specular
(`Engine/Shaders/Private/ShadingCommon.ush`, `DielectricSpecularToF0`). Le studio
lit R de SRMF. Avec IOR 1,5, Three donne F0 = 0,04 ; le nœud specularColor est
donc multiplié par 2 × R. L’intensité spéculaire reste à 1 pour conserver la
limite de Fresnel rasante. Le canal G continue à donner la rugosité.
Cette adaptation est paramétrique, sans prétendre transposer tout le shader Unreal.

Le modèle publié dans le manifeste est `epic-skin-detail-v1`. Le script
`scripts/prepare-web-skin.py` exige le rapport de convention avant publication
locale. Ne pas modifier ses constantes ni réinterpréter les canaux sans
nouvelle qualification et version de matériau.

## Qualification du rendu

`scripts/skin-proof.html?avatar=metahuman` vérifie le vrai Studio. Les variantes
`paint=cpu` et `backend=webgl` vérifient ses deux replis. Les trois rapports
`2026-10-24-skin-{gpu,cpu,webgl}.json` passent sans erreur console :

- un contrôle shader avec normale constante donne `[128,64,238]`, identique
  à la normale CPU attendue après correction et normalisation ;
- le contrôle du canal spéculaire donne `[15,15,15]`, conforme au F0 attendu ;
- la vraie texture est linéaire, flipY=false, canal UV0, avec tangentes présentes ;
- le vrai visage est comparé sous Studio doux, lumière rasante et lumière neutre ;
- les 20 gestes synthétiques, le temps et tous les octets des champs de peinture
  sont inchangés après ces changements de rendu.

Les captures de `output/playwright/skin-details-comparison.jpg` montrent à gauche
le matériau précédent et à droite relief et reflets natifs, sous le même
éclairage. Le gloss se compose avec le relief des lèvres. Les différences
d’image mesurent un effet du matériau, pas une note de photoréalisme.

Les parcours sont à 840 × 700, DPR 1, sur Chromium 155 / Apple Metal du Mac mini.
Les FPS ponctuels dans les rapports ne constituent pas un benchmark 1080p.
La normale ajoute 6 663 242 octets de fichier ; GLB et cinq PNG représentent
26 102 360 octets de fichiers. Ces nombres ne mesurent pas la VRAM.

## Interface et tests

Le bouton « Détails de peau » a été désactivé puis restauré à son état initial
dans le Studio. L’étude ouverte conserve ses 32 gestes. Voir
`2026-10-24-skin-ui.json`. Aucune nouvelle sauvegarde ni remplacement de l’étude
par un fixture n’a été effectué pour ce contrôle.

Le regroupement des réglages évite que l’ajout des cheveux et de la peau
repousse « Afficher » sous l’atlas aux petits points de rupture.
`2026-10-24-skin-layout.json` conserve les mesures de deux vraies frames,
768 × 1024 et 390 × 844, sur ce Mac : aucun débordement horizontal ; sélecteurs
et commande de peau de 44 px. Ce n’est pas un essai sur appareil mobile.

58 tests et le build passent via Portly (`tmp_007cecad`), avec TypeScript incluant
les harness. React Doctor reste à 92/100, code 0 (`tmp_a88c2834`). Une exécution
parallèle précédente a dépassé les 5 s par test sous charge. Les comparaisons
des gros checkpoints ont été remplacées par une égalité native des octets,
plus directe et au moins aussi stricte, sans assouplir tolérance ou timeout.
La suite complète repasse. Les 20 SHA256 de l’archive source restent conformes.

Le chunk principal courant est à environ 417 ko gzip ; ce relevé inclut les
ajouts de coiffure présents dans le dossier. Le warning Vite de taille reste
visible. Les ajouts de coiffure ont été préservés ; leurs évolutions sont
documentées séparément.

## Limites conservées

La diffusion sous la peau, le fuzz, la cornée et la réfraction d’œil, les
normales animées et les grooms Unreal ne sont pas reproduits. Les coiffures
paramétriques du prototype ne remplacent pas des grooms Unreal. Le mapping
canonique frontal reste expérimental. Les modèles de maquillage ne changent pas
dans cette étape : diffusion autonome, prélèvement du pinceau, références,
mesures 1080p et pont image/vidéo restent dans le périmètre du P0.

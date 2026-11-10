# Cheveux : reflets continus, couleur façon Blender et contre-jour — 9 novembre 2026

Premier lot issu de l’analyse `2026-11-09-cheveux-references-pistes.md` : pistes **R1** (flux de tangentes), **R2** (couleur) et **R6** (ambiance contre-jour). Ce sont des réglages de rendu, hors MakeupLook, hors projet et sans effet sur l’étude courante. Aucun asset ni GLB n’a été réécrit.

## Ce qui change

**`hair-shading-v13`, « Fibres · reflets continus »** = v12 avec deux ajouts. Il partage les matériaux volumétriques de v10–v12 ; un uniforme choisit entre les nœuds v13 et v12 par `select`, si bien que le retour à v12 ne change aucun octet de l’image.

- **`hair-flow-v1` (R1).** Chaque carte n’a que sa propre direction (atlas Tangent), d’où un reflet coupé en stries d’une carte à l’autre. Le worker de `hair-volume-v1` mesure maintenant aussi, sur la même grille, un champ de directions :
  1. lecture de la direction de chaque carte comme le fait le shader (T·x + B·y, G inversé pour glTF) ;
  2. accumulation par voxel en tenseur de structure, sans signe, pondéré par la couverture ;
  3. deux passes de filtre en tente ;
  4. extraction de l’axe principal et de sa cohérence (λ₁ − λ₂)/(λ₁ + λ₂) ;
  5. propagation du signe de voisin en voisin, pour que l’interpolation trilinéaire ne s’annule pas.

  Dans le shader, l’axe est ramené dans le plan de la carte et orienté comme elle, ce qui conserve le sens de la cuticule. Il est ensuite mélangé à la direction de la carte avec un poids de 0,7 × cohérence. L’inclinaison des mèches de v11 est réduite de moitié. Les boucles serrées (Afro) ont une cohérence faible et gardent donc leur direction de carte. Texture RGBA8 sur la grille du volume, libérée avec elle ; aucun attribut de sommet n’est ajouté.
- **`hair-color-v1` (R2).** La couleur reprend le paramétrage du Principled Hair BSDF de Blender :
  - **Mélanine** m : quantité −ln(max(1 − m, 1e−4)) ;
  - **Rousseur** : part de phéomélanine ;
  - spectres d’absorption de Blender (0,506 ; 0,841 ; 1,653) et (0,343 ; 0,733 ; 1,924) ;
  - **Coloration** : couleur convertie par l’inverse de Chiang §4.2 (βN = 0,3), ajoutée sans variation par mèche ;
  - **Variation de couleur** et **Variation des reflets** par mèche, dont les valeurs par défaut (35 % et 15 %) reproduisent exactement les variations historiques.

  Les mèches (`hair-locks-v1`) et les racines restent appliquées.
- **Préréglages `HAIR_TINTS_V13`.** Blond, blond beige et noir convertissent les teintes v10 à 3 % près. Brun (0,72 / 0,25), châtain (0,45 / 0,35) et auburn (0,72 / 0,88) ont été choisis par balayage visuel. À faible concentration, seul le bleu est absorbé et la masse paraît dorée, voire olive ; c’était le défaut du brun relevé dans l’analyse. L’auburn devient cuivré au lieu de doré.
- **Teinte et ajustement.** L’ajustement de couleur mémorise la teinte qu’il modifie. Si la teinte change ailleurs (portrait, sourcils assortis), son préréglage est repris ; la coloration et les variations restent.
- **`backlight`, « Contre-jour, cheveux » (R6).** Seizième ambiance de `studio-light-v1`, placée en fin de liste : deux bandes derrière la tête, la clé sur la plus forte (−0,62 ; 0,42 ; −0,66), un débouchage faible. C’est une ambiance de contrôle de la coiffure, pas de maquillage. Le guide, l’export de grille et les libellés comptent désormais les ambiances au lieu d’afficher « 15 ».

## Interface et préférences

- DialKit, Cheveux : Mélanine · %, Rousseur · %, Coloration, Intensité de coloration · %, Variation de couleur · %, Variation des reflets · %. Ces réglages n’apparaissent qu’en v13. « Valeurs des cheveux » remet la couleur au préréglage de la teinte.
- Préférence `makeup-lab.hair-color.v1`. Le modèle est mémorisé sous `makeup-lab.hair-shading.v9` : un v12 enregistré sous v8 adopte v13, et une comparaison explicite reste respectée. Les anciennes clés ne sont ni réécrites ni effacées.
- Le studio garde `hair-shading-v12` comme valeur de repli quand une option est absente, pour que les anciens bancs restent reproductibles. L’application passe la préférence explicitement.

## Contrôles

Banc isolé `hair-realism-proof`, Chrome for Testing sans écran (`hair-realism-drive.mjs`), serveurs Portly temporaires sur 5291/5292, arrêtés après usage. Nouveaux paramètres : `base=` (modèle de référence du retour), `dye=`/`amount=`, `melanin=`/`redness=`. Mesures dans `2026-11-09-cheveux-v13-mesures.json`.

| Moteur | Peinture | Pause | Retour v12 | Retour v13 | v12 ≠ v13 | Champs |
| --- | --- | --- | --- | --- | --- | --- |
| WebGPU | WebGPU compute | 0 octet | 0 | 0 | 874 130 octets | inchangés |
| WebGPU | CPU | 0 | 0 | 0 | 874 130 | inchangés |
| WebGL2 | CPU | 0 | 0 | 0 | 873 236 | inchangés |

Champ de flux sur long lisse : grille 48 × 64 × 47, 39 847 voxels renseignés sur 144 384, cohérence moyenne 0,53. Mesure du volume et du flux ensemble : 0,35 à 0,78 s dans le worker.

Planches dans `output/hair-v13-proof/` (non versionné) : long lisse, carré bouclé, chignon, Afro, mi-long souple, ondulations ; vues ¾, profil et gros plan ; Studio doux et contre-jour ; brun, châtain, blond, noir, auburn ; coloration violette. Appréciation visuelle :

- les reflets des longueurs forment une bande plus continue et les stries carte par carte diminuent ;
- le brun n’est plus olive ;
- l’Afro est presque inchangé, comme attendu ;
- la coloration se voit sur blond et peu sur brun, ce qui est cohérent avec une absorption ajoutée.

Coût en 1080p (long lisse, Studio doux, quatre blocs alternés, 16 images mesurées après 8 de chauffe, attente de fin GPU) : médiane des médianes **≈ 18,2 ms en v12 et ≈ 19,6 ms en v13** (blocs de 17,3 à 18,8 ms et de 18,8 à 20,3 ms), 33 appels de dessin dans les deux cas. Mac partagé avec d’autres projets : ce n’est pas une mesure de FPS du studio.

Tests : `hair-flow.test.ts` (7) et `hair-color.test.ts` (6) sont nouveaux ; la liste des modèles, les migrations de préférences et l’ordre des ambiances sont mis à jour. Suite complète : **1 671 réussis, 1 échec** (`zz-probe-lips.test.ts`, sonde non suivie d’une autre session qui attend `PROBE_OUT`, sans lien avec ce lot). `npm run build` réussit.

## Limites

- Le grain sombre en pointillés dans la masse et le halo gris de la silhouette restent (pistes R5 et R4).
- Le champ ne suit que la masse : 8 à 11 mm sur les longues coupes. Il est mesuré au repos et ne suit ni les flexions (< 3 mm) ni les déformations locales du crâne. Pendant sa mesure, à la première présentation d’une coupe, v13 rend les directions de carte.
- Le canevas 2D prémultiplie l’atlas : les texels proches des racines (alpha < 0,1) sont ignorés par le champ.
- Coloration : modèle d’absorption, qui ne peut donc pas éclaircir une base foncée. Il n’y a ni décoloration ni mèches colorées séparées.
- Les sourcils assortis et la teinte du cuir chevelu (`hair-scalp-v1`) suivent toujours le préréglage de teinte, pas les curseurs v13.
- Ni calibration colorimétrique ni équivalence revendiquée avec Cycles : seuls la paramétrisation et les spectres sont repris de Blender.

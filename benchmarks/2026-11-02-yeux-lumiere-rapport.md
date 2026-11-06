# Yeux, cornée et exposition — 2 novembre 2026

Branche de travail : `fiabilite-b1-b3`. Aucun commit ni envoi. Les trois fichiers de tests anatomiques non suivis d’une autre session sont préservés.

## Diagnostic reproduit

Le matériau des yeux n’émet aucune lumière. Avec environnement et lumière directe à zéro, les pixels du visage sont noirs sur WebGPU et WebGL2. L’ambiance « Soirée tamisée » conserve une lampe et une exposition positive : ce n’est pas un test de noir absolu.

Deux défauts distincts ont été reproduits avant correction :

1. **Deux interfaces spéculaires superposées.** L’iris utilisait une base plastique PBR à IOR 1,5, recouverte d’un clearcoat à F0 4 %. Un iris noir dans un environnement de radiance blanche uniforme renvoyait **0,076437** à incidence normale. Le contrôle `eye-optics-control.ts`, limite 0,04, était rouge. Cela ajoutait un voile clair au-dessus des détails de l’iris.
2. **Les globes et le bord lacrymal ne recevaient pas les ombres portées.** Dans une scène avec la seule lumière clé, un écran opaque placé devant celle-ci assombrissait la peau mais laissait les iris identiques. Les deux échantillons restaient respectivement à 0,36936 et 0,27681 en moyenne RGB encodée. Le contrôle d’ombre était rouge.

La recoloration `eye-color-v1`, ses teintes et sa normalisation n’ont pas changé. La couleur bleue peut rester claire : les ombres propres anatomiques ne sont pas toutes simulées, voir limites.

## Correction `eye-shading-v2`

- `EyeNodeMaterial` utilise le modèle physique de Three avec une seule interface spéculaire humide. Le substrat iris/sclère garde sa couleur diffuse, sans seconde réflexion plastique.
- La réflexion de cornée utilise F0 = ((1,376 − 1)/(1,376 + 1))² ≈ **2,504 %** ; la surface lacrymale de la sclère utilise n = 1,336, soit ≈ 2,069 %. La dépendance à l’angle est conservée, avec une limite de Fresnel rasante à 1.
- Le clearcoat standard de Three 0.186 fixe F0 à 4 %. Le modèle remplace ses contributions GGX directe, IBL et son atténuation par les valeurs ci-dessus. Il retire aussi le résidu spéculaire direct rasant du substrat (Three fixe son F90 à 1 même quand `specularIntensity` est nul).
- La normale de réflexion est explicitement celle du dôme. L’iris garde sa normale de disque et sa réfraction par la jacobienne écran ; profondeur, limbe et rugosités v1 sont inchangés, constantes historiques conservées dans `EYE_SHADING_V1`.
- Les deux globes et le bord humide reçoivent désormais les ombres de la scène, notamment celles des cheveux. Aucun changement du mécanisme d’ombre des cheveux ou de l’extinction de cette ombre quand la coiffure est absente.
- Le bouton DialKit existant « Cornée et larmes » active la v2 ; désactivé, il conserve la comparaison avec le matériau physique simple. Même préférence booléenne, aucun nouveau contrôle.

Référence d’API : [MeshPhysicalNodeMaterial](https://threejs.org/docs/pages/MeshPhysicalNodeMaterial.html). Le code réellement installé (`three` 0.186) a été contrôlé pour GGX, le clearcoat et les normales ; aucune dépendance mise à jour.

## Ring light

Exposition du préréglage : **0 → +0,6 IL**, soit un gain de **1,516× avant tone mapping**. Température 5 600 K et géométrie de l’anneau inchangées. La correction personnelle d’exposition reste additive et n’est pas écrasée. Les quatorze autres ambiances conservent leurs réglages.

Mesure sur MakeupNeutral, vue de face 800 × 800 : rectangle central x = 37–63 %, y = 30–64 %, sans fond ; luminance linéaire calculée après décodage sRGB de la capture. C’est un indicateur de comparaison du rendu, **ni une mesure en lux, ni une cible IRE, ni une exposition universelle de peau**.

| Ambiance | Médiane avant | Médiane après |
|---|---:|---:|
| Studio doux | 0,1731 | 0,1729 |
| Rasante | 0,0612 | 0,0611 |
| Neutre | 0,1293 | 0,1291 |
| Fenêtre | 0,1523 | 0,1521 |
| Bureau | 0,0996 | 0,0993 |
| Miroir de loge | 0,0872 | 0,0870 |
| **Ring light** | **0,0867** | **0,1481** |
| Soirée | 0,0705 | 0,0703 |
| Papillon | 0,1214 | 0,1214 |
| Clamshell | 0,1344 | 0,1344 |
| Rembrandt | 0,0949 | 0,0949 |
| Ciel couvert | 0,1640 | 0,1637 |
| Soleil | 0,1026 | 0,1025 |
| Heure dorée | 0,0782 | 0,0781 |
| Gélatines | 0,0537 | 0,0536 |

La ring light rejoint une luminosité proche du préréglage Fenêtre, avec zéro pixel dont un canal atteint 254/255 dans cette zone de mesure. Les différences minimes des autres lignes viennent des yeux présents dans le rectangle.

## Références makeup : TikTok, Instagram, YouTube

L’utilisateur a précisé que « chaque app » désigne ces trois plateformes. La comparaison des quinze ambiances ci-dessus est un contrôle interne supplémentaire.

| Plateforme / référence | Éléments effectivement consultés | Conséquence pour le studio |
|---|---|---|
| **YouTube — Angela Bright**, [How I Film My Makeup Tutorials](https://www.youtube.com/watch?v=PwPuIvXJcI8) | Transcription : à 0:45–1:26, deux panneaux LED latéraux et une ring light frontale, reste de la pièce sombre ; à 9:12–10:30, exposition manuelle ajustée au cadrage et à la lumière. | Un rendu beauté lumineux résulte aussi du débouchage latéral. Monter modérément l’exposition de notre anneau seul ; utiliser Studio doux ou Clamshell pour une démonstration très lisible. |
| **YouTube — Lisa Eldridge**, [Finding the Right Shade of Foundation](https://www.youtube.com/watch?v=cVVnn0myFeI) | Transcription : 0:23 et 1:21, comparaison de la peau et du cou à la lumière du jour ; 10:04, conserver texture et variations de peau. | Garder Fenêtre / Neutre comme contrôles des teintes, sans chercher à effacer pores et reliefs par surexposition. |
| **Instagram — Caroline Barnes / woman&home**, [Reel sur l’éclairage du maquillage](https://www.instagram.com/p/Db2NqdZDTLY/) | Reel ouvert, images observées : lumière douce, latérale, visage distinct d’un fond plus sombre, reflets localisés. Légende et [explication publiée par le même média](https://www.womanandhome.com/beauty/makeup/mirror-mistake-professional-makeup-artist-tip/) : éviter le seul plafonnier, comparer à la lumière du jour. | Même exigence de détails et de couleurs lisibles ; aucune raison établie d’ajouter systématiquement des IL pour Instagram. |
| **TikTok — ressources officielles** | [Creative Accelerator, section Lighting](https://ads.tiktok.com/business/creativecenter/quicktok/online/tiktok_creative_accelerator/pc/en) : privilégier un éclairage naturel ; [Beauty Playbook 2025](https://ads.tiktok.com/business/library/English_SMB_Beauty_META_Playbook_English_Final.pdf) : contenu montrant la peau et le résultat réel. Les vidéos TikTok individuelles n’ont pas été accessibles via la recherche. | Fenêtre / Ciel couvert pour un rendu naturel, Ring light ou Clamshell pour une démonstration frontale. Recommandation qualitative, pas mesure de vidéos TikTok. |

La [démonstration de studio de James Charles documentée par Aputure](https://aputure.com/en-US/case-studies/lighting-a-home-studio-glow-up-with-james-charles) complète ce constat : sources larges et diffuses, exposition ajustable pour conserver les détails quand il tourne au téléphone. C’est une étude de cas commerciale, pas une norme de luminosité.

**Limite de l’analyse par plateforme :** les fichiers originaux et leur chaîne HDR/SDR ne sont pas disponibles. Les vidéos YouTube n’ont pas pu être décodées dans le lecteur intégré ; leurs transcriptions ont été analysées. Le Reel Instagram a été observé visuellement. Aucune statistique de luminance des vidéos ni comparaison quantitative des trois applications n’est revendiquée. Il faudrait les mêmes clips témoins exportés et lus dans les trois apps pour mesurer leurs écarts. Il n’y a donc pas de gain d’exposition automatique par plateforme dans le studio.

## Qualification

Harness : `scripts/eye-lighting-proof.html`, `eye-lighting-proof.ts`, `eye-optics-control.ts`, tous typés par `tsconfig.json`. Scène séparée, sans lecture ni écriture IndexedDB ou des préférences. Look identique avant/après. Captures dans `output/eye-lighting-2026-11-02/`, ignorées par git.

- **WebGPU et WebGL2 réels**, Chromium 156, Apple Metal : quinze ambiances, gros plans cornée activée/désactivée, noir complet, écran d’occlusion.
- Contrôle optique : **0,0250428** à incidence normale ; **0,000250428** lorsque l’environnement vaut 1 % ; **0** sans lumière ; **0,0541278** à 60°, ce qui confirme que le reflet augmente à incidence oblique.
- Écran opaque : les deux échantillons d’iris tombent à **0** après correction ; ils restaient inchangés avant.
- WebGPU : Bob → Sans cheveux → Bob et vue de trois quarts, sans erreur GPU ni arrêt du rendu.
- Build réussi, **14/14 tests ciblés**. Suite complète : **275/281**, mêmes six échecs préexistants dans les fichiers non suivis `anatomy.test.ts` (5) et `zz-probe-lips.test.ts` (1, `PROBE_OUT` absent), déjà documentés le 1er novembre. Aucun de ces tests n’a été modifié.
- Pas de changement React, de look, de solveur, de checkpoint ou de projet. Aucun fichier Epic versionné.

Reproduction locale, avec le serveur Portly du studio et le récepteur de captures lancé par Portly :

```text
http://127.0.0.1:5194/@fs/Volumes/Dev/Code/Makeup_Lab_3D/scripts/eye-lighting-proof.html?all&hair
http://127.0.0.1:5194/@fs/Volumes/Dev/Code/Makeup_Lab_3D/scripts/eye-lighting-proof.html?all&backend=webgl
```

La page affiche son verdict et ses mesures ; `sink=<port>&tag=<nom>` permet de conserver PNG et JSON via `scripts/capture-sink.mjs`. Les timers du harness permettent la compilation même lorsque le panneau est masqué.

## Limites restantes

Cornée à surface unique et réfraction approchée ; pas de caustiques, de pupille adaptative ou d’équivalence avec le shader Epic. L’occlusion anatomique des paupières reste celle d’`eye-surround-v1`, pas une nouvelle ombre directionnelle détaillée des cils/arcades. Recevoir une ombre nécessite un objet qui la projette : ce lot n’active pas une auto-ombre de la peau entière. Modèle GGX/IBL qualifié avec la lumière directionnelle du studio, pas avec des lumières rectangulaires directes ajoutées ultérieurement. Pas de calibration radiométrique ni de profilage 1080p.

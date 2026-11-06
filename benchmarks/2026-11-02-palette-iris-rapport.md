# Palette des iris — 2 novembre 2026

Demande : vérifier les autres couleurs après la correction du bleu, et réduire celles qui paraissent trop lumineuses dans les ambiances sombres.

Mise à jour après relance : voir `2026-11-02-iris-validation-rapport.md`. Les 14 tests ciblés passent, le schéma manquant et les deux erreurs TypeScript des cheveux sont résolus. Le build rencontre désormais quatre erreurs dans les sourcils ; la suite complète conserve 15 échecs sur 347. Les détails ci-dessous conservent le déroulement de la validation initiale.

## Diagnostic visuel

Audit des **six choix**, sur MakeupNeutral sans coiffure, dans Soirée tamisée, Rembrandt, Ring light et Studio doux. Le gris présentait un disque très pâle, le vert ressortait fortement et le noisette paraissait trop doré. Le marron était déjà plus sobre. La texture Epic native, moins lumineuse que l’ancien noisette dans les échantillons mesurés, reste la référence non recolorée.

Les captures d’audit sont conservées dans `output/iris-palette-2026-11-02/audit-v2-*-audit.png`. Il s’agit d’un jugement de rendu à éclairage fixe, pas d’une mesure physiologique ou d’une calibration de couleurs d’yeux réelles.

## `eye-color-v3`

| Choix | Avant, v2 | Après, v3 | Luminance linéaire d’albédo avant → après |
|---|---|---|---:|
| Gris | `#8b969e` | `#60686d` | 0,29770 → 0,13492 (−55 %) |
| Vert | `#6f8c5c` | `#55634b` | 0,22908 → 0,11363 (−50 %) |
| Noisette | `#8c6c3e` | `#705b3f` | 0,16648 → 0,11286 (−32 %) |
| Bleu | `#4c6576` | Identique | 0,12152 |
| Marron | `#5c3b22` | Identique | 0,05519 |
| Texture Epic | Texture native | Identique | Dépend de la texture |

Le vert et le noisette sont également moins saturés. La correction porte uniquement sur les couleurs moyennes d’albédo. Fibres, pupille, limbe, normalisation de texture, cornée et éclairage restent régis par les mêmes nœuds. Aucun réglage spécifique aux ambiances sombres : la couleur répond normalement à l’éclairage PBR.

`EYE_COLOR_V1` / `EYE_COLORS_V1` et `EYE_COLOR_V2` / `EYE_COLORS_V2` conservent les modèles historiques. Le paramètre facultatif `setEyeColor(id, model)` sert au comparatif. L’interface continue de proposer les mêmes identifiants ; `makeup-lab.eye-color.v1` reste valide. Aucun nouveau réglage, look, projet ou format de sauvegarde.

## Contrôles

Le harness `scripts/iris-color-proof.html?palette` compare v2/v3 sur les six choix dans quatre ambiances, puis éteint environnement et lumière clé pour chaque couleur. Scène isolée, sans lecture ni écriture des préférences ou d’IndexedDB. Avant/après d’une paire : seul l’albédo peut changer. Vue rapprochée de face 800 × 800.

Mesures WebGPU en Soirée tamisée : luminance après décodage sRGB, moyenne de deux zones de 5 × 5 pixels projetées depuis UV (0,57 ; 0,5), une par iris. Ce ne sont ni une moyenne de l’iris entier, ni des valeurs IRE. Le tone mapping et les reflets expliquent les rapports différents de l’albédo brut.

| Choix ajusté | Iris 1 avant → après | Iris 2 avant → après |
|---|---:|---:|
| Gris | 0,12907 → 0,05410 | 0,05346 → 0,01798 |
| Vert | 0,10792 → 0,05673 | 0,05012 → 0,02213 |
| Noisette | 0,09239 → 0,06303 | 0,04285 → 0,02610 |

- Build TypeScript/Vite et **14/14 tests ciblés** (`eye-color`, `eye-shading`, `lighting`) réussis lors du premier contrôle, après modification de la palette. Suite complète non relancée pour ce changement de palette.
- Dernière relance ciblée après la seule modification de mise en page des captures : neuf tests réussis, suite `eye-color` bloquée avant exécution par l’import concurrent de `packages/domain/schemas/makeup-look.v0.10.schema.json`, encore absent à ce moment. Les cinq tests de cette suite avaient passé lors du premier contrôle ; leurs assertions et la palette n’ont pas changé depuis. Ce dernier résultat n’est pas présenté comme une réussite des 14 tests.
- Dernière vérification TypeScript globale : deux erreurs dans le fichier concurrent `tests/hair-fibres.test.ts` (TS2367 à la ligne 11, comparaison avec `none` déjà exclu par le filtre ; TS6133 à la ligne 54, variable `p` inutilisée). Aucun fichier de cheveux modifié par ce lot. Le chargement du catalogue a aussi été temporairement invalide pendant son extension dans une autre session ; le parcours WebGL2 a été relancé avec succès une fois son schéma mis à jour. Ces changements concurrents empêchent de présenter le dernier état global comme intégralement validé.
- WebGPU et WebGL2 réels (Chromium 156) : **24 paires et six extinctions par moteur** ; toutes les teintes ajustées sont moins lumineuses, les trois autres sont stables. Noir exact sur les deux échantillons pour les six choix. Look exporté identique ; aucune erreur GPU ni console capturée. Résultats visuels concordants entre les deux moteurs.
- Les captures confirment des iris moins clairs, avec les fibres et reflets localisés de cornée encore visibles. En lumière forte, le gris reste clair, le vert et le noisette restent distincts du marron.

Les mesures brutes et les résultats par moteur sont consignés dans `2026-11-02-palette-iris-mesures.json`. Images ignorées par git dans `output/iris-palette-2026-11-02/`. Les fichiers `*-comparison.png` montrent les six couleurs ; `*-adjusted.png` regroupent les trois couleurs modifiées.

Reproduction avec le serveur du studio géré par Portly :

```text
http://127.0.0.1:5194/@fs/Volumes/Dev/Code/Makeup_Lab_3D/scripts/iris-color-proof.html?palette
http://127.0.0.1:5194/@fs/Volumes/Dev/Code/Makeup_Lab_3D/scripts/iris-color-proof.html?palette&backend=webgl
```

Ajouter `&sink=<port>&tag=<nom>` pour conserver PNG et JSON via `scripts/capture-sink.mjs`, lancé par Portly. Les limites anatomiques d’`eye-shading-v2` restent celles du rapport de cornée : occlusion approchée des paupières, pas de pupille adaptative. Aucune calibration radiométrique ni nouvelle qualification des cinq visages revendiquée. Aucun commit ni push.

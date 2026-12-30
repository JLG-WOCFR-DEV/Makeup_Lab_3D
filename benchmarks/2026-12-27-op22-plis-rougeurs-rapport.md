# OP-22 : plis et rougeurs d’expression d’Epic sur les neuf visages (27–28 décembre 2026)

Demande : garder la peau MetaHuman et y ajouter ses propres cartes de plis (`WM1`, `WM3`) et de couleur/rougeurs (`CM1`, `CM3`) pilotées par les expressions, éteint par défaut, puis étendre aux huit autres visages après avis favorable sur Neutre. **Aucune image du studio n’a été regardée.**

## Où et comment

Réglage : étape **Rendu**, mode **Avancé**, groupe **Peau**, « **Plis et rougeurs d’expression** » (éteint par défaut).

- **Zéro texture et zéro attribut ajoutés à la peau :** la peau est déjà au plafond WebGPU de 16 textures par fragment. `skin-wrinkles-v1` compose hors écran sur le GPU, en une seule passe MRT (`QuadMesh`, couleur sRGB + normale linéaire en 2048×2048, mipmaps complets, découpage GPU `scissor` aux boîtes des canaux modifiés), puis permute les deux textures résultantes sur les mêmes `TextureNode` du shader de peau.
- **Cartes préparées sur les neuf visages :** `MakeupNeutral`, `Ada`, `Aera`, `Aoi`, `Asha`, `Lani`, `Tuya`, `Vivian`, `Zuri` (13,6 à 18,4 Mo par visage : 4 WebP sans perte exact + 512 Ko de masques bruts, chargés uniquement à la première activation).
- **Au repos et hors expression :** dès que les huit poids sont nuls (ou l’option éteinte), les cartes d’origine sont remises directement : image identique au bit près, coût nul. Entre deux images d’une pose figée, aucune passe GPU n’est relancée.

## Résultats

| Contrôle | Résultat |
|---|---|
| Préparation des 9 visages (`scripts/prepare-skin-wrinkles.mjs`) | validé (9/9, empreintes SHA-256 vérifiées) |
| Au repos (`makeup-neutral`, `zuri`) : image d’origine au bit près | validé (écart 0/255) |
| Compositeur MRT forcé à poids nuls (UV, sRGB, normale, mipmaps) | validé (écart 0/255 sur Neutre et Zuri) |
| Option éteinte après activation : retour exact, aucun shader peau ajouté | validé (écart 0/255, 0 shader) |
| Neutre · sourcils (haut 11–12), sourire (haut 7, 91 %), moue (haut 13–16, 96 %), clin d’œil droit (G=200 816 vs D=1), yeux fermés (84 %) | validé |
| Zuri (peau foncée) · sourcils (haut 22–27), sourire (haut 6–8), moue (haut 19–27), clin d’œil droit (G=120 487 vs D=0), yeux fermés (72 %) | validé |
| 7 autres visages (`vivian`, `tuya`, `asha`, `ada`, `aera`, `aoi`, `lani`) | contrôles fonctionnels validés avant le passage MRT ; non relancés après le passage MRT |
| Pose figée : passes GPU inutiles | validé (0 passe sur 4 images) |
| Tests (`skin-wrinkles`, `storage-keys`, `skin-detail`), types, lint, format, budget (`check:performance`) | validé (679 811 o initiaux, 29 pipelines) |
| Coût en animation continue à chaque image, 1080p (seuil 0,8 ms) | **bloqué / indicatif** : relevé MRT +0,71 à +0,96 ms sur Mac très chargé par d’autres projets (charge 46,1 → 52,8, bruit 0,04–0,35 ms). À requalifier sous charge < 4 |
| Recette complète, téléphone réel | non exécuté |
| Avis sur l’image | validé sur Neutre (« très bien ») ; 8 autres visages à regarder |

## Limites

- Les cartes `CM2`/`WM2` (sourcils froncés, plissement du nez, tension du cou) ne sont pas encore câblées : aucun des 16 canaux actuels de `face-motion-v1` ne les déclenche.
- En animation continue à chaque image, le coût MRT avec mipmaps complets reste à valider sous charge < 4 (s’il dépasse 0,8 ms au calme, il suffira d’espacer la mise à jour à 30 Hz pendant la micro-vie comme `renderPaced`).

## Refaire, revenir en arrière

- Préparer les cartes : `for f in MakeupNeutral Ada Aera Aoi Asha Lani Tuya Vivian Zuri; do node scripts/prepare-skin-wrinkles.mjs "$f"; done`.
- Contrôles : `PART=wrinkles FACES=makeup-neutral,zuri node scripts/skin-closeup-drive.mjs` et `PART=cost COST=wrinkles FACES=makeup-neutral node scripts/skin-closeup-drive.mjs` (charge < 4).
- Retour arrière : désactiver le réglage (retour au bit près). Pour retirer le lot : supprimer `apps/web-studio/src/skin-wrinkles.ts`, `tests/skin-wrinkles.test.ts`, `scripts/prepare-skin-wrinkles.mjs`, les appels `syncSkinWrinkles`/`updateSkinWrinkles` dans `studio.ts` et `setSkinMaps` dans `avatar-surface.ts`.

## Correction du 30 décembre 2026 : erreur à l'activation

**Défaut** : pendant la préparation du shader des plis, le studio dessinait son image dans la cible des plis. WebGPU refusait ce dessin, l'image restait figée et les plis n'apparaissaient pas. Cela dépendait du moment : rien ne se voyait quand le shader était déjà en cache.

**Corrigé en deux temps**
1. L'état du studio revient avant l'attente. Même correction trouvée par deux sessions en parallèle ; la première est dans le commit `289612c`.
2. Le shader préparé ne servait jamais : mauvaise profondeur, et `QuadMesh.render()` remplaçait son code de sommets. La première expression en recompilait un en pleine image. Un seul shader maintenant, prêt avant la première passe.

**Pourquoi le contrôle ne voyait rien** : il n'écoutait que les exceptions, or Three annonce ce refus dans la console. Il écoute maintenant la console dans toutes ses parties, allonge la préparation de 300 ms pour que le cas arrive à chaque fois, et juge les égalités au bit près sur une image vue deux fois.

| Contrôle | État |
|---|---|
| Contrôle complété, ancien code (`b85a52c`), Neutre | échoue sur 5 points, comme attendu |
| Contrôle complété, code corrigé, neuf visages | validé |
| Plis composés, ancien et nouveau code : couleur et relief, cinq poses, Neutre et Zuri | validé, 0 valeur différente sur 16,8 millions par carte |
| Autres parties du même contrôle, console écoutée | validé : retour exact, duvet (Neutre, Zuri), caustiques (neuf visages), poudre et gloss (Neutre) |
| Tests, types, lint, format | validé |
| Budget | validé : 693 347 o au démarrage, 1 845 107 o au total, 29 pipelines |
| Recette rapide | validé, 11 sur 11 |
| Recette complète | non exécuté |

Retour arrière : rétablir `compile()` et `this.quad.render(renderer)` dans `skin-wrinkles.ts` remet l'à-coup, pas l'image figée si l'on garde `289612c`.

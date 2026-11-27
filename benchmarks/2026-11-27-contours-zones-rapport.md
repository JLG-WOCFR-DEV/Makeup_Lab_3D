# Contours pointillés des zones — 27 novembre 2026

Demande de l'utilisateur : « j'aimerais des options de délimitations de zone en pointillé (pour savoir quel pinceau peut faire quoi) ».

## Ce qui a été ajouté : `zone-outlines-v1`

Réglage d'affichage, **désactivé par défaut**, préférence locale `makeup-lab.zone-outlines.v1`, hors MakeupLook et hors projet `.makeup`.

| Option | Ce qui est tracé |
| --- | --- |
| Désactivées (défaut) | Rien : rendu identique au pixel près à la version précédente. |
| Zones du produit en main | Pointillés **noirs et blancs** : la limite que le produit choisi ne franchit pas. Pointillés **roses** (couleur du curseur autorisé) : ses zones d'usage (`primaryRegions`) — paupières pour un fard, joues pour un blush, teint pour un fond de teint. Au mascara (goupillon), les cils passent en tirets, puisqu'il ne dépose que sur les brins. Rien n'est tracé tant que l'outil est Rotation (pas de pinceau en main). |
| Toutes les zones | Les limites de toutes les zones du masque de l'étude, quel que soit le produit. Le nom de la zone survolée s'affiche déjà dans la pastille de survol existante (`snapshot.hover`). |

Où le régler :

- DialKit, groupe **Zones** (`RenderDials.tsx`), aux étapes de maquillage (Teint, Sculpter, Crayon & gel, Yeux, Mascara, Lèvres, étape cachée `makeup`) et à l'étape Rendu. Une phrase d'aide sous le groupe décrit l'option choisie.
- Bouton rapide **pointillé** sous les quatre outils de la barre flottante (`ToolOverlay.tsx`, bureau) : il alterne Désactivées ↔ Zones du produit en main et écrit la même préférence.
- Sur mobile, le groupe DialKit apparaît dans le panneau de l'étape (pas de barre flottante sur mobile).

La décision du 2 novembre est conservée : aucun remplissage coloré, seulement des traits ; `region-highlight.ts` reste inactif.

## Fonctionnement

- **Masque réel de l'étude.** `zoneClasses()` classe chaque texel du masque 1024² de l'étude ouverte (`RegionMasks.mask`, toutes versions p0…v8) : code de zone (« toutes »), ou interdit / autorisé / zone d'usage (« produit », avec `allowsPaintRegion`, la restriction de geste `faceTarget` et le cas mascara au goupillon). Aucune liste de zones en dur.
- **Champ de distance signée.** `signedZoneField()` calcule, en texels, la distance de chaque centre à la limite la plus proche (milieu de deux texels voisins), signée pour s'annuler sur la limite à l'interpolation bilinéaire, saturée à 8 texels. Les texels hors zone (code 0) reprennent la valeur de leur voisin (dilatation) : le filtrage au bord d'un îlot ne crée aucun faux trait. Deux canaux RG16F : R limite, G zones d'usage.
- **Taille constante à l'écran.** Le fragment divise la distance par la pente du champ à l'écran (`dFdx`/`dFdy`) : trait d'environ 2 px CSS et tirets de 12 px CSS (sombre, vide, clair, vide) quel que soit le zoom ; le rapport de pixels du canevas est un uniforme. Les tirets suivent l'axe d'écran le plus proche de la limite. Deux garde-fous écartent les faux traits : pas d'UV trop grand entre deux pixels voisins (raccord d'îlots) et pente supérieure à 1,6 texel par texel (inversion de signe à l'intérieur d'une zone en mode « toutes »).
- **Surimpression, pas de modification de la peau.** Le premier essai lisait la texture dans le matériau de peau : sur le chemin CPU (WebGPU) et en WebGL2, le fragment de peau utilise déjà 16 textures, et la 17ᵉ dépassait la limite (« The number of sampled textures (17) in the Fragment stage exceeds the maximum per-stage limit (16) » ; en WebGL2 la peau disparaissait). Les contours sont donc dessinés par un maillage enfant de la peau qui **partage sa géométrie** (positions, morphs du visage vivant, forme du visage, UV) et le même tableau de poids de morphs : matériau sans lumière, transparent, sans écriture de profondeur, décalage de polygone, sans picking, hors ombres et hors pré-passe d'occlusion. Il lit `surface.paintCoordinates`, les mêmes coordonnées que la composition (visage, cou, peau périphérique, prolongement des paupières).
- **Aucune recompilation au changement de produit.** L'activation compile une fois la surimpression et les cils ; ensuite produit, restriction, masque de l'étude et visibilité ne changent que la texture et des uniformes. Changer seulement l'option ne déclenche ni `gpu.sync` ni recomposition du maquillage (`dirty`).
- Aucun attribut de sommet, aucune UV, aucun masque, champ, solveur, format ou constante versionnée modifiés. Le shader de composition (`surfaceNodes`) n'est pas touché.

## Vérifications

Bundles de production figés (`perf-qualification.vite.config.mjs`) : référence au commit de base `0756d0b` et version modifiée, servis par `perf-static-serve.mjs` via Portly, Chrome for Testing sans écran, profils vierges, jamais d'IndexedDB ni d'onglet de l'utilisateur.

**Option désactivée — pixels.** `perf-made-up-pixels.mjs`, soft glam, vues face et yeux : écart **max 0, moyenne 0** entre référence et nouvelle version (plancher référence/référence : 0). `output/zone-outlines/pixels-off/ecarts.json`.

**Option désactivée — pipelines au chargement.** `load-shaders-drive.mjs` (`SCENARIOS=load,product,tool`) : référence et nouvelle version identiques — 95 modules WGSL (87 distincts, 797 Ko), 63 pipelines au chargement dont 19 jamais utilisés et 5 doublons, interactif à 3 284 ms dans les deux cas. `output/zone-outlines/load-shaders.txt`.

**Option active — trois moteurs, bureau et mobile.** `scripts/zone-outlines-drive.mjs`, soft glam sur Neutre, bureau 1440×900 (DPR 2) et mobile 390×844 (DPR 3, tactile) :

| Cas | Pixels changés (fond de teint / rouge / fard / mascara / toutes) | Retour à « off » | Changement de produit (contours actifs / désactivés) | Nouveaux modules au changement |
| --- | --- | --- | --- | --- |
| Bureau, WebGPU compute | 3 974 / 5 202 / 4 615 / 8 364 / 8 192 | identique (0) | 81 ms / 4 ms | 0 |
| Bureau, CPU sur WebGPU | 3 977 / 5 200 / 4 616 / 8 355 / 8 191 | identique (0) | 97 ms / 3 ms | 0 |
| Bureau, WebGL2 | 3 994 / 5 227 / 4 630 / 8 384 / 8 239 | identique (0) | 88 ms / 3 ms | 0 |
| Mobile, WebGPU compute | 3 640 / 4 722 / 2 368 / 2 542 / 7 561 | identique (0) | 98 ms / 4 ms | 0 |

Aucune erreur de page ni de console sur les quatre parcours. L'activation crée 20 modules WGSL en WebGPU (surimpression et cils, une seule fois). Les trois moteurs donnent les mêmes contours à quelques dizaines de pixels près.

**Interface.** Le groupe « Zones » est visible à l'étape Teint, la phrase d'aide suit l'option ; le bouton pointillé passe l'option à `product` (aria-pressed, préférence écrite) puis à `off`. Capture `desktop-ui-etape-teint.png`.

**Tests unitaires.** `tests/zone-outlines.test.ts` (8 tests) : distance signée exacte et saturée, dilatation des texels neutres ; classes du rouge à lèvres sur les lèvres et du fond de teint autour ; chaque limite change de signe sans faux trait pour les masques p0, v2, v4, v8 dans les deux modes (en « toutes les zones », seules les jonctions de trois zones, ≤ 1 % des limites, peuvent garder un signe) ; zones d'usage (paupières pour un fard, joues pour un blush) ; restriction « Zone T » ; préférence désactivée sans stockage ; champ 1024² en temps borné. Suite complète `npm test -- --maxWorkers=1` : 131 fichiers, 1 843 tests au vert (après liaison des assets locaux ignorés `assets-source/` et `output/playwright/`, absents du worktree).

## Captures

`output/zone-outlines/` (non versionné) :

- `desktop-gpu-{fond-de-teint,rouge-a-levres,fard-a-paupieres,mascara,toutes-les-zones}.png` et leurs versions `-sans.png` (option désactivée) ;
- les mêmes cinq cas en `desktop-cpu-*`, `desktop-webgl-*` et `mobile-gpu-*` ;
- `desktop-ui-etape-teint.png` : studio complet, bouton pointillé actif ;
- `report.json` : mesures et différences de pixels.

## Limites

- **Bords d'îlots non tracés.** Les texels hors zone (code 0) sont neutres : ouvertures des yeux, de la bouche et des narines, contour extérieur du visage, et raccords entre l'îlot frontal, le cou et la peau périphérique ne reçoivent pas de pointillés. Ces raccords n'existent que dans l'atlas (la peinture y continue). Conséquence : pour un fond de teint, seules les limites intérieures (lèvres, sourcils) apparaissent, pas la limite de la racine des cheveux.
- **Coût d'un changement de produit** avec l'option active : environ 80 à 100 ms sur une image (calcul des deux champs 1024² sur le fil principal). Désactivé, aucun coût. Un calcul en worker ou par tranches reste possible.
- **Jonctions de trois zones** en mode « toutes les zones » : quelques texels peuvent montrer un trait interrompu ou décalé d'un texel.
- Les tirets suivent l'axe d'écran dominant : leur longueur varie jusqu'à ×1,4 selon l'orientation de la limite, avec un raccord visible à 45°.
- La limite affichée est celle du masque 1024², en marches d'un texel aux très forts zooms ; elle correspond à la classification de la composition, pas aux grilles plus fines de certaines zones (lèvres et paupières à 2048).
- Les cils en tirets au mascara utilisent un motif d'écran, pas un contour ; les fibres de sourcils ne sont pas marquées (le crayon et le gel restent délimités sur la peau).
- Pas de nouvel essai sur appareil mobile physique ni sur Safari.

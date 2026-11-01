# Couleur des yeux et studio MetaHuman seul — 1er novembre 2026

## Demande

Retirer le rendu du visage canonique pour ne garder que le MetaHuman ; permettre de modifier la couleur des yeux, bleus par défaut.

## Studio MetaHuman seul

- Le studio charge toujours `loadAvatarSurface('metahuman', …)` au démarrage ; le paramètre `?avatar=` n’est plus lu.
- Le sélecteur « Visage » (Canonique / MetaHuman) est retiré de « Le rendu » ; la galerie **Personnage** est toujours affichée. La pastille du viewport indique toujours `MetaHuman · <personnage>`.
- Inchangé : le maillage canonique reste le support du solveur (masques, atlas, UV canonique), et la surface canonique reste disponible pour les harness (`avatar-paint-proof`, `face-ui-proof`, `hair-*-proof`) via `switchAvatar` / `loadAvatarSurface`.
- Sans les assets Epic installés localement (ignorés par git), le studio affiche désormais une erreur de chargement au lieu de se replier sur le canonique.

## `eye-color-v1`

Module `apps/web-studio/src/eye-color.ts`, appliqué dans `applyEyeShading()` à la couleur lue au point réfracté (`irisUV`). Réglage de rendu, hors look, hors projet, mémorisé sous `makeup-lab.eye-color.v1`. Les constantes de `eye-shading-v1` sont inchangées ; la couleur s’applique aussi quand « Cornée et larmes » est désactivé.

Profil radial mesuré (luminance linéaire, 512²) sur les cinq textures Epic :

| Rayon UV | Contenu |
| --- | --- |
| < 0,04 | pupille (L ≈ 0) |
| 0,05–0,12 | iris, L moyenne 0,045 (Aoi, Zuri) à 0,15 (Vivian) |
| 0,13–0,155 | limbe sombre puis ambré |
| > 0,16 | sclère neutre |

Modèle :

- `L_moy` = luminance moyenne de l’anneau 0,05–0,125 UV, mesurée une fois sur un canevas 128² par texture (repli 0,08 sans canevas).
- Iris : `teinte × min(L / L_moy, 2,5)`, masque `1 − smoothstep(0,135 ; 0,15 ; r)` ; la pupille reste noire, fibres et limbe sombre conservés. La même teinte donne la même couleur moyenne sur les cinq visages.
- Bord : la couleur Epic est désaturée vers sa luminance de 0,15 à 0,17 UV. Sans ce terme, un anneau ambré restait visible autour d’un iris bleu (constaté dans le studio).
- Préréglages sRGB : Bleu `#6a8fb3` (défaut), Gris `#8b969e`, Vert `#6f8c5c`, Noisette `#8c6c3e`, Marron `#5c3b22`, Texture Epic (aucune modification).

## Vérifications

- `tsc --noEmit` : OK.
- `tests/eye-color.test.ts` (3 tests) : défaut bleu (préférence, snapshot), option Texture Epic, mesure de l’anneau sur une image synthétique, bornes du masque.
- Suite complète `npm test -- --maxWorkers=1` : 273 réussis, 6 échecs dans `tests/anatomy.test.ts` et `tests/zz-probe-lips.test.ts`, fichiers non suivis d’une autre session (dégagement des paupières, plis des régions, variable `PROBE_OUT` absente), sans lien avec cette modification.
- Studio (serveur Portly `studio`, WebGPU, MakeupNeutral) : démarrage sur MetaHuman, sélecteur absent, `eyeColor = blue` ; gros plan de l’œil : iris bleu, fibres et pupille conservées, plus d’anneau ambré. Choix « Vert » dans DialKit → studio et préférence à `green`, rendu vert ; préférence ensuite effacée pour revenir au défaut bleu.
- Zuri (iris Epic le plus sombre, L_moy ≈ 0,045) en gros plan : même bleu moyen que MakeupNeutral, sans halo ; changement de visage par `switchAvatar` sans mémoriser la préférence, puis rechargement.
- Non vérifié : WebGL2 et peinture CPU (même matériau nodal, non rejoués), Aoi, Lani et Vivian en gros plan, coût GPU.

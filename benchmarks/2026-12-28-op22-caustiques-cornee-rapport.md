# OP-22 / OP-28 : caustiques de la cornée sur l’iris (`eye-caustics-v1`, 28 décembre 2026)

Demande : poursuivre avec la première idée issue de [`EddizEge/nobody`](https://github.com/EddizEge/nobody) (licence MIT) : la réfraction de la lumière par la cornée qui concentre un croissant lumineux sur le bord opposé de l’iris. **Éteint par défaut. Aucune image du studio n’a été regardée.**

## Où et comment

Réglage : étape **Rendu**, mode **Avancé**, groupe **Yeux**, « **Caustiques de la cornée** » (éteint par défaut).

- **Physique et licence :** algorithme et géométrie physiologique de la cornée (`R = 11,6 mm`, cornée `Rk = 7,8 mm`, `Q = −0,2`, `n = 1,376`) adaptés de `EddizEge/nobody` (`src/goz/kostik.ts` et `src/goz/olcu.ts`, licence MIT — Copyright (c) Ediz Ege Mercan) dans [eye-caustics.ts](file:///Volumes/Dev/Code/Makeup_Lab_3D/apps/web-studio/src/eye-caustics.ts).
- **Table 3D à la demande :** par symétrie de révolution, une table `64 × 64 × 16` (16 angles de 0° à 88°) est calculée une seule fois sur le CPU à la première activation, partagée par les deux yeux et tous les visages. Module chargé via `import()` uniquement quand l’option est active.
- **Zéro impact sur la peau :** le calcul se fait dans `EyeLightingModel.direct` ([eye-shading.ts](file:///Volumes/Dev/Code/Makeup_Lab_3D/apps/web-studio/src/eye-shading.ts)) en un seul échantillon trilinéaire `texture3D`, dans le repère orthonormé de chaque globe (`eyeFrame`).
- **Retour exact :** option éteinte au démarrage, aucun shader ni code caustique n’est émis ; une fois activée puis rééteinte, l’uniforme `causticsSwitch` remet exactement le rendu `eye-shading-v2` au bit près.

## Résultats

| Contrôle | Résultat |
|---|---|
| `makeup-neutral`, `zuri`, `aera` · retour éteint avant et après chargement | validé (**0/255**, 0 shader créé au basculement) |
| Lumière rasante (`raking`), gros plan yeux (3 visages) | validé (0,37–0,38 % de l’image = iris seuls · moyen 12,6–14,1 · haut 25–27 · max **+34 / −37** · côtés 86–96 %) |
| Lumière douce (`softbox`) et latérale (`side-light`) | validé (`softbox` +8–9 / −17–19 ; `side-light` +6 / −22–30 ; côtés 90–98 %) |
| Coût GPU 1080p, charge calme 3,7 → 3,2 (seuil 0,8 ms) | validé : bouche **−0,01 ms** (bruit 0,02), face **−0,03 ms** (bruit 0,04), yeux **−0,02 ms** (bruit 0,07) |
| Tests (`eye-caustics`, `eye-shading`, `storage-keys`), types, lint, format | validé (9/9, 0 erreur) |
| Budget (`check:performance`) | validé (680 602 o initiaux, 1 803 023 o total, 29 pipelines au démarrage) |
| 6 autres visages | validé le 30 décembre ([neuf visages](2026-12-30-neuf-visages-rapport.md)) |
| Recette complète, téléphone réel | non exécuté |
| Avis sur l’image | non exécuté : le tien |

## Limites

- Les caustiques s’appliquent à la lumière directe (`EyeLightingModel.direct`) ; l’éclairage ambiant (IBL) reste inchangé.
- L’ombre des cils et paupières supérieures sur le rayon entrant n’est pas encore couplée à la table (l’ombre statique / `eye-surround-v1` reste appliquée en aval).

## Refaire, revenir en arrière

- Contrôles : `PART=caustics FACES=makeup-neutral,zuri,aera node scripts/skin-closeup-drive.mjs` et `PART=cost COST=caustics FACES=makeup-neutral node scripts/skin-closeup-drive.mjs` (charge < 4).
- Retour arrière : désactiver le réglage (retour au bit près). Pour retirer le lot : supprimer `apps/web-studio/src/eye-caustics.ts`, `tests/eye-caustics.test.ts`, `syncEyeCaustics` dans `studio.ts`, `setEyeCaustics` dans `avatar-surface.ts` et le bloc `eyeCausticsTex` dans `eye-shading.ts`.

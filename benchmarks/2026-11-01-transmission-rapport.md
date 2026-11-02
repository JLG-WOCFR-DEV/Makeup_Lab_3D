# Lumière à travers les oreilles (`skin-transmission-v1`) — 1er novembre 2026

Demande : « je n’ai pas l’impression que le visage utilise le subsurface scattering, je ne vois pas de lumière à travers les oreilles ». Branche `peau-v2`, partie de `lookdev-cils`, dont elle réutilise `skin-thickness-v1` et les ambiances lookdev. Modèle de rendu seul : aucun look, champ, geste ni projet ne change.

## Diagnostic

Constaté sur `fiabilite-b1-b3` (sans `skin-thickness-v1`) :

1. **La lumière n’est jamais derrière.** La translucidité de `skin-shading-v1` ne réagit qu’à la lumière clé, la seule lumière directe. Dans toutes les ambiances de `studio-light-v1`, cette clé est devant le visage. Le lobe de Barré-Brisebois, V·(−L), y reste nul. Les contre-jours existent seulement dans l’environnement IBL, qui n’avait aucun terme de transmission.
2. **L’épaisseur est mal estimée.** La courbure en espace écran prend les bords courbés pour des parties minces. Clé placée derrière la tête : narines, plis des paupières et bout du nez rougissent, alors que l’oreille ne s’allume qu’à peine sur son bord. `skin-thickness-v1`, sur `lookdev-cils`, corrigeait déjà ce point.

Même avec `skin-thickness-v1`, il restait :

- le terme dépend encore de la direction du regard ;
- il ne vient que de la clé ;
- une oreille éclairée de face, ou par un liseré de l’environnement, ne transmet rien.

## Modèle `skin-transmission-v1`

`apps/web-studio/src/skin-thickness.ts` (`SKIN_TRANSMISSION`, `slabTransmittance()`) et `skin-shading.ts`.

**Lame mince.** Une partie mince éclairée sur sa face arrière renvoie, quel que soit le point de vue, une luminance égale à :

> irradiance de la face arrière × exp(−t/ℓ) × albedo / π

ℓ et t sont ceux de `skin-thickness-v1`, inchangés : le rouge traverse le mieux. Ce terme s’ajoute au lobe de `skin-thickness-v1`.

- **Clé :** irradiance max(0, −N·L) avec la couleur de lumière sans ombre, car la carte d’ombre masque justement la face arrière.
- **Environnement :** irradiance de l’environnement du studio selon −N (normale géométrique). On prend la même PMREM, la même rotation (`lookdev-v1`) et la même intensité que Three. `SkinEnvironmentNode` étend `EnvironmentNode` et remplit `skinBackIrradiance` du modèle d’éclairage.
  - Le terme est ajouté après l’occlusion ambiante, puisque celle-ci concerne la face avant.
  - Dans Three r186, `start()` évalue aussi les lumières et l’indirect : la variable doit être créée avant `super.start()`. Créée après, le WGSL contenait `* null` et le pipeline était refusé.
- **Seuil des cavités.** Chaque visage compte 400 à 900 sommets sous 1 mm : intérieur de la bouche, bords des paupières contre le globe. Leur face arrière est une cavité, pas de l’air. Il n’y a ensuite presque rien jusqu’à environ 2 mm, où commencent les ailes du nez et les oreilles. La lame s’efface donc entre 1 et 2 mm (`thinFadeMm`). Sans ce seuil, quelques pixels blancs saturés apparaissaient au coin des yeux.
- **Maquillage et réglages.** Le maquillage couvrant atténue le terme comme les autres (`coverScatter`). Le tout est multiplié par « Peau vivante » et par un uniforme `skinTransmission`, sans recompilation.
- **Option de comparaison.** L’option facultative du studio `skinTransmission` (vrai par défaut) n’a pas d’interface. Désactivée, on retrouve exactement `skin-thickness-v1`.
- **Sans données d’épaisseur**, rien ne change : `skin-shading-v1` est conservé tel quel.

## Vérifications

- **`tests/skin-thickness.test.ts`** : nouveau test sur les cinq visages. Plus de 300 sommets de cavité, plus de 1 000 sommets minces entre 2 et 7 mm, moins de 0,2 % dans la zone de transition.
- **`tsc --noEmit` et suite complète via Portly** (`--maxWorkers=1`) : 31 fichiers, 222 tests, sortie 0.
  - Le worktree doit lier `assets-source/`, sinon `avatar-surface.test.ts` échoue sur les cartes de cheveux.
- **Studio réel** (`studio-peau-v2`, port 3018, `?avatar=metahuman`, sans cheveux, vue ¾ gauche) : images avant/après prises par `studio.screenshot()`, avec la transmission désactivée puis activée.

  | Ambiance | Pixels modifiés | Résultat |
  |---|---|---|
  | Studio doux | 0,24 % | Bord de l’oreille légèrement rougi |
  | Lookdev · Contre-jour | 0,83 % | Toute la conque s’allume en rouge |
  | Lookdev · Trois points | 0,20 % | Effet limité à l’oreille |
  | Soirée tamisée | 0,02 % | Effet limité à l’oreille |

  Dans les quatre cas :
  - la hausse est presque toute dans le rouge : Σ ΔR / Σ ΔG ≈ 12 à 26, ΔB presque nul ;
  - aucun saut simultané du vert et du bleu (pixels blancs) après le seuil ;
  - deux captures identiques donnent 0 pixel d’écart.
- **WebGL2** (`&backend=webgl`) : matériau compilé, aucune erreur, oreilles rouges en contre-jour.

Aucune écriture IndexedDB, aucun Enregistrer.

## Limites

- **Approximation de lame.** La face arrière n’a ni ombre ni occlusion propres : une oreille dont l’arrière est caché par la tête reçoit quand même l’irradiance de l’environnement selon −N, atténuée seulement par l’épaisseur.
- **Pas de diffusion en espace écran ni de profil de Burley.** La bande rouge aux bords d’ombre et le flou de la diffusion restent ceux de `skin-shading-v1`, ce qui est la prochaine étape possible.
- **Épaisseur figée au neutre.** Elle n’est pas recalculée pour `local-face-shape-v2`.
- **Coiffures.** Avec une coiffure qui couvre les oreilles, l’effet reste peu visible.
- **Non mesuré.** Poids 1 et seuil 1–2 mm sont des choix visuels versionnés ; le coût GPU n’est pas profilé.
- **Ambiances.** Les ambiances ajoutées sur `fiabilite-b1-b3` (papillon, Rembrandt, scène…) n’existent pas sur cette branche. Il faudra les qualifier après la fusion.

# makeup-fx-halo-v1 : halo des éclats FX (10 décembre 2026)

Étape 3 du plan tiré de la vidéo de paillettes en Three.js WebGPU : la lumière qui déborde autour des éclats
(« bloom »). Étapes 1 et 2 : `glitter-brdf-v3` et `duochrome-gloss-v1` (rapports du même jour). Reste le curseur
d'ambiance.

## Modèle

`MAKEUP_FX_HALO` et `MakeupFxHalo` (`apps/web-studio/src/makeup-fx-halo.ts`, chunk de l'Atelier FX chargé à la
demande), branche `fxHalo` du matériau de `makeup-fx-overlay.ts`, crochet de sortie dans `studio-lighting.ts`.

- **Seuls les éclats débordent.** Un flou de toute l'image avec un seuil aurait aussi fait rayonner bijoux et reflets
  de peau. La surimpression FX est donc rendue une seconde fois, seule (couche 30, ajoutée à son maillage), à
  demi-résolution, dans le contexte `fxHalo` : elle n'y écrit que paillettes + reflet mouillé au-delà du seuil
  (0,1 en radiance linéaire, par canal), sans opacité. Duochrome et fluorescence n'y entrent pas.
- **Occlusion.** Un éclat est retiré de cette image quand la profondeur vue de la pré-passe d'occlusion (cheveux en
  cartes, nez, autre joue ; fibres exclues) est plus proche de plus de 0,3 unité (≈ 3 mm). La pré-passe est forcée
  avant la passe du halo (`frame.updateBeforeNode`) : rendue à l'intérieur, elle hériterait du fond retiré.
- **Flou.** Les mipmaps de cette image (générées par Three après la passe, WebGPU et WebGL2) donnent cinq flous de
  rayon ≈ 2 à 32 pixels, pondérés 0,3 / 0,25 / 0,2 / 0,15 / 0,1 (somme 1), puis × 3.
- **Composition.** `StudioLighting.render()` lit `scene.userData.makeupFxHalo` ; si la source est active (Atelier FX
  chargé, surimpression attachée et visible), la sortie devient `sortie + halo × illuminant`, avant le tone mapping.
  Une sortie par variante (AO, filtre temporel des cheveux), mise en cache.
- Seuil et intensité sont des uniformes (`halo.threshold`, `halo.strength`) : un réglage ne recompile rien.

Rendu seulement, actif par défaut (`fxOverlay.halo.enabled = false` pour les bancs). Looks, champs, composition et
formats inchangés. **Sans fini FX, rien ne change** : le module n'est pas chargé, aucune source n'est posée sur la
scène, la sortie reste le même nœud qu'avant (pixels identiques par construction ; pas de rejeu de la comparaison
0/255 entre bundles figés). Avec un fini FX et la pré-passe d'occlusion coupée (AO désactivée), le halo la fait rendre.

## Balayage

Pilote `scripts/lot30-fx-drive.mjs`, `HALO=1` (mesure puis arrêt), `HALO_SWEEP` (vue de face seulement). Paillettes
galaxie sur la joue gauche, vue de face, WebGPU. « Éclats » : pixels où la surimpression sans halo ajoute plus de 8 en
luminance. « Halo » : pixels où le halo ajoute plus de 2. Rapport = énergie ajoutée par le halo / énergie des éclats.

| Seuil × intensité | Ring light : halo / rapport | Softbox | Neutre |
|---|---|---|---|
| 0,35 × 1 | 186 px / 0,54 | 25 px / 0,04 | 18 px / 0,03 |
| 0,15 × 1 | 248 / 0,79 | 69 / 0,09 | 634 / 0,38 |
| 0,15 × 3 | 647 / 2,03 | 201 / 0,25 | 1 419 / 1,07 |
| 0,05 × 3 | 951 / 2,61 | 726 / 0,74 | 2 690 / 2,52 |
| 0,05 × 6 | 1 477 / 4,47 | 1 296 / 1,40 | 3 400 / 4,60 |

Avec 0,35 le halo n'existait presque que sous Ring light. Retenu : seuil 0,1, intensité 3.

## Mesures (seuil 0,1 × 3)

Image entière, 1440 × 900. « Loin » : pixels de halo à plus de 160 px de tout éclat visible. « Témoin » : pixels qui
changent de plus de 2 entre deux captures sans halo. ±40° : rotation de la caméra depuis la vue de face ; la joue
pailletée passe de profil (−40°) ou derrière le nez (+40°).

WebGPU, éclats / halo (pixels) et rapport d'énergie :

| Vue | Ring light | Softbox | Neutre | Papillon |
|---|---|---|---|---|
| Face | 123 / 769 · 2,27 | 316 / 263 · 0,34 | 383 / 2 064 · 1,65 | 22 / 266 · 1,60 |
| +40° | 12 / 0 · 0 | 26 / 22 · 0,25 | 65 / 103 · 0,80 | 0 / 0 |
| −40° | 261 / 1 012 · 1,51 | 313 / 1 718 · 2,16 | 673 / 2 928 · 1,29 | 43 / 377 · 1,98 |
| Profil gauche | 10 / 0 · 0 | 28 / 310 · 3,91 | 69 / 238 · 1,24 | 0 / 0 |
| Profil droit | 276 / 1 286 · 2,33 | 337 / 1 339 · 1,61 | 689 / 3 148 · 1,33 | 48 / 1 499 · 7,47 |

Partout : 0 pixel de halo loin des éclats, témoin à 0. Quand la joue pailletée est cachée (+40° et profil gauche
sous Ring light), le halo est nul. Pic ajouté : 5 à 140 niveaux.

CPU sur WebGPU et WebGL2 (Ring light, Neutre) : même comportement, 0 loin, témoin à 0. De face, Ring light : CPU
97 / 172, WebGL2 90 / 40 (moins d'éclats au-delà du seuil) ; Neutre : 196 / 3 030 et 198 / 2 776.

**Pixels assombris.** Sous Papillon de face, 14 pixels sombres près des éclats perdent jusqu'à 7 niveaux de
luminance (Ring light : 1 pixel, 3 niveaux). Ce n'est pas du bruit (témoin à 0) : le pied du tone mapping Neutral
retranche une fonction du canal le plus faible à tous les canaux. Un halo violet relève le bleu d'un pixel orangé
sombre, donc retranche plus au vert : linéaire (0,05 ; 0,015 ; 0,003) + (0,004 ; 0 ; 0,012) passe de (61, 29, 0) à
(57, 5, 5) en sRGB. Propriété du tone mapping, pas du halo.

**Coût.** Vue de face, AO active, médiane de six séries alternées de 30 images : 5,51 → 5,65 ms par image
(+0,14 ms ; charge du Mac 3,9 à 4,7). Non mesuré sans AO, où le halo ajoute la pré-passe.

**Budget** (`check:performance`, copie propre de `HEAD` + ces fichiers) : JS initial 768 110 / 800 000 o (+121 o),
total 1 937 049 / 1 940 000 o (+927 o), 39 pipelines au chargement.

## Validation

- Pilote complet `lot30-fx-drive.mjs` vert sur WebGPU, CPU sur WebGPU et WebGL2. Les mesures historiques des
  paillettes, du reflet mouillé et du Club UV se font halo coupé ; le halo a ses propres critères (rien loin des
  éclats, témoin nul, un halo de face dès 20 pixels d'éclats).
- `tests/makeup-fx-halo.test.ts` (poids, activation, une passe par caméra) ; 123 tests sur 8 fichiers dont
  `studio-render-frame` (scène factice sans `userData` : lecture tolérante).
- Aucune capture n'a été regardée : mesures numériques seulement.

## Limites

- Halo radial à cinq niveaux de mip : pas d'étoile ni de traînée anamorphique.
- Les fibres de cheveux ne cachent pas les éclats (absentes de la pré-passe).
- Aucun essai sur téléphone ; le coût sans AO et au niveau graphique Bas n'est pas mesuré. Le halo ne suit pas le
  niveau graphique.
- Modifier `MAKEUP_FX_HALO` exige un nouveau modèle versionné.

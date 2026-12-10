# duochrome-gloss-v1 et highlighter glass irisé (10 décembre 2026)

Étape 2 du plan tiré de la vidéo de paillettes en Three.js WebGPU : le reflet mouillé et irisé sous les yeux et sur
les pommettes (traînées violet-bleu qui reflètent les boîtes à lumière). Étape 1 : `glitter-brdf-v3`
(`2026-12-10-glitter-brdf-v3-rapport.md`). Restent le halo (bloom) et le curseur d'ambiance.

## Diagnostic

Le duochrome de `makeup-fx-v1` est un voile coloré pondéré par Fresnel et éclairé de façon diffuse : aucune
réflexion nette. La peau garde son reflet propre (`cosmetic-surface-v1`), sans couleur d'interférence.

## Modèle

`DUOCHROME_GLOSS` (`packages/paint-engine/src/makeup-fx.ts`), shader `duochromeGloss()` (`makeup-fx-overlay.ts`),
ajouté à la couleur de la surimpression FX.

- Reflet de `scene.environment` (PMREM, rugosité 0,1) dans la direction miroir de la peau, éteint sous l'horizon.
- Poids : Schlick (F0 0,25) × intensité composée du duochrome (`shiftStrength` × couverture) × gain 2,5. Un pigment
  interférentiel réfléchit bien plus qu'une peau mouillée : avec F0 0,08 et un gain de 2, le reflet n'ajoutait que
  1 à 2 niveaux en moyenne et aucun pixel franc.
- Couleur : teinte décalée ramenée à un maximum de 1, mêlée de 40 % de blanc, et irisation
  `1 + 0,35·cos(2π(teinte + décalages RGB))`, teinte = 0,55 + 0,28 × N·V (violet de face, bleu vers N·V = 0,4, cyan au
  bord). Un premier essai à 1,5 tour par unité de N·V passait par le vert de face : reflet ajouté vert dominant.
- Sans environnement, ou sans duochrome au texel : rien.

Rendu seulement, actif par défaut (`MakeupFxOverlay.setDuochromeGloss(false)` pour les bancs) : il s'applique aux
quatre produits duochrome du catalogue FX, rouge duochrome compris. Looks, champs et composition inchangés.

Nouveau produit `highlighter-glass-irise` (« Highlighter · glass irisé ») ajouté en fin du catalogue FX
(`makeup-catalog-fx-v1`, schéma inchangé) : crème humide transparente lilas (teinte 0,66 / 0,6 / 0,8), duochrome
−70° vers le bleu, intensité 0,8, joues, paupières et peau du visage. Une teinte plus claire (0,74 / 0,68 / 0,86)
dépassait la borne Kubelka-Munk / alpha de `pigments.test.ts` (5/255 pour 4) ; la force de pigment n'y changeait rien.
Le catalogue FX compte huit produits.

## Mesures

Pilote `scripts/lot30-fx-drive.mjs` avec `GLOSS=1` : trois tracés de glass irisé sur la joue droite, vue de face,
surimpression avec et sans reflet. Boîte de 7 308 pixels ; reflets francs > 24, légers > 8 en luminance ajoutée ;
« déplacés » = part des pixels francs qui changent après 10° de rotation de la caméra. WebGPU :

| Ambiance | Sans reflet | Avec reflet (francs / légers) | Ajout moyen R, G, B | Pic | Déplacés à 10° |
|---|---|---|---|---|---|
| Ring light | 0 / 0 | 0 / 81 | 0,8 ; 1,1 ; 2,1 | — | — |
| Studio doux | 0 / 0 | 140 / 988 | 2,1 ; 2,4 ; 4,9 | 52,6 | 55 % |
| Neutre | 0 / 0 | 620 / 1 485 | 4,1 ; 4,4 ; 8,5 | 33,3 | 19 % |
| Papillon | 0 / 0 | 0 / 0 | 0,3 ; 0,6 ; 1,0 | — | — |

CPU sur WebGPU et WebGL2 (essai à F0 0,25 et irisation finale, teinte précédente) : Studio doux 125 / 948 et
125 / 957, Neutre 571 / 1 463 et 572 / 1 457, à quelques pixels de WebGPU.

Le reflet dépend de ce que l'environnement place dans la direction miroir de la joue : sous Ring light et Papillon,
la source est hors de ce miroir en vue de face. Les traînées nettes demandent des boîtes à lumière (Studio doux,
Neutre), comme dans la vidéo.

Pilote complet sur les trois moteurs : WebGPU et WebGL2 réussis, profil CPU en échec à l'étape 1 (deux gestes au
blush non enregistrés, avant tout produit FX), sous une charge du Mac de 6 ; relancé seul, il réussit, aucune erreur
de page. Tests : 129 sur 8 fichiers (catalogue FX, pigments, aides, styles Euphoria, paillettes, gloss).
`check:performance` sur HEAD + gloss : JS initial gzip 767 989 / 800 000 o, total 1 936 122 / 1 940 000 o,
39 pipelines utiles. Aucune capture regardée, aucun essai sur téléphone.

## Limites

- Reflet de l'environnement seulement : pas de lobe de la lumière clé, pas d'ombre ni d'occlusion.
- La rugosité du reflet est une constante du modèle, pas celle du produit.
- Les rouges duochrome reçoivent aussi ce reflet, en plus du gloss des lèvres.
- Modifier une constante de `DUOCHROME_GLOSS` exige un nouveau modèle versionné.

# Smoky sans blocs ni halo cendré, yeux forcés — 22 novembre 2026

Demande de l'utilisateur, avec quatre captures prises dans Chrome : améliorer encore le smoky, et pouvoir forcer l'ouverture ou la fermeture des yeux partout dans l'app.

## Défauts constatés sur les captures

1. **Blocs au coin externe et au ras inférieur.** Le teint (`faceSkin`) est peint sur une grille à 512 (`atlas-density-v1`, échelle 0,5). La composition lisait la cellule la plus proche : en gros plan, l'aile et le ras de cils inférieur formaient des marches d'escalier.
2. **Halo gris cendré** autour du noir, surtout sur peau foncée. skin-shading-v1 multiplie l'éclat gris fixe du duvet par 1 + 1,6 × couverture de poudre, quelle que soit la teinte. Toute poudre, même noire, faisait donc ressortir un voile gris clair. Le taupe et le halo de noir peu chargé de la recette draft8 s'y ajoutaient.
3. **Transition plus claire que la peau sur teint foncé.** Le caramel et le taupe sont plus clairs que Zuri ou Asha : la transition formait un anneau clair.

## Changements

- **`layer-filter-v1`** (affichage seul). Une tuile dense plus grossière que l'atlas (teint à 512, joues à 768) se lit en bilinéaire sur ses quatre cellules voisines de la même région, avec des poids renormalisés. Sans voisine utilisable, la lecture de frontière historique (`SEAM_NEIGHBOURS`) reste. La règle est la même dans `PaintAtlas.filterReader` (CPU) et dans `read()` de `GPUPaintAtlas.surfaceNodes` (GPU). Les champs, les solveurs et le format ne changent pas. Les lectures du duvet et du gel des sourcils, ainsi que les tuiles historiques uniformes, restent directes.
- **`makeup-fuzz-tint-v1`** (`skin-shading.ts`, `paint-material.ts`). Avec la couverture de poudre, l'éclat du duvet passe de sa couleur native à l'albédo composé du maquillage × 0,6 × 2,6. Sans poudre, il reste identique à skin-shading-v1. Une poudre translucide sur peau claire garde à peu près son éclat poudré (albédo 0,38 ≈ 0,6). Un fard sombre n'ajoute plus de voile gris. Deux essais ont été écartés : un rapport par canal produisait un reflet vert sur peau très foncée, et un rapport de luminance laissait revenir le halo. Les constantes `SKIN_SHADING` sont inchangées.
- **Recette smoky `look-templates-draft-9`.** Transition et prolongement de l'aile au chocolat, plus sombre que la peau sur tous les teints ; plus de caramel ni de taupe. Le halo final est au chocolat au lieu d'un noir peu chargé. Le ras inférieur est fumé au chocolat après le khôl. Les étapes du noir sont inchangées.
- **Exemple rejouable** `src/assets/style-examples/smoky.look.json` : nouveau journal v0.21 (masque v8) de 208 gestes, au lieu de v0.18 et 211 gestes.
- **Yeux forcés.** `FaceMotionSettings.eyes` vaut `auto`, `open` ou `closed`, dans la préférence existante `makeup-lab.face-motion.v1`, hors look et hors projet ; une ancienne préférence vaut `auto`. `forcedEyePose()` passe avant la pose d'étape. Forcés fermés, les yeux restent clos sur toutes les étapes, pinceau ou non. Forcés ouverts, ils ne clignent plus et ne se ferment pas pour les fards ; le regard levé pour le dessous de l'œil reste permis. Le bouton œil (`EyesToggle.tsx`) est placé à côté d'Annuler, sur bureau et sur mobile. Il fait passer de « selon l'étape » à « toujours fermés », puis « toujours ouverts ». L'état est annoncé dans son libellé accessible et affiché en couleur d'accent. Aucun mouvement sous un appui : la règle de suspension existante est conservée.

## Mesures

Banc figé `look-templates-drive`, WebGPU, captures « yeux ». Luminance moyenne des sites relevés après le smoky (plus bas = plus sombre).

| Visage | Pose | Site | draft8 + lissage | draft9 |
| --- | --- | --- | ---: | ---: |
| Neutre | ouverts | coin externe | 60,1 | 43,9 |
| Neutre | ouverts | racine | 17,7 | 11,6 |
| Zuri | ouverts | coin externe | 54,7 | 34,5 |
| Zuri | ouverts | racine | 17,1 | 10,5 |
| Zuri | fermés | corps | 64,9 | 53,8 |

Les 16 étapes sont jouées sans refus ni erreur sur Neutre, Zuri et Asha. Gros plans dans le studio de développement, avec un profil vierge et l'exemple ouvert : plus de marches au coin externe ni au ras inférieur, plus de halo gris. Les yeux restent fermés puis ouverts selon le bouton, pointeur hors du visage.

## Vérifications

- `density-qualification` et `pigment-qualification` : composition et peau GPU = CPU à 0/255, champs à 1,2e-6. La tuile de teint du banc (64 sur un atlas de 128) passe bien par le nouveau chemin bilinéaire.
- Types ; suite complète `vitest --maxWorkers=2` : 1 803 tests passent. Le seul échec est `tests/zz-probe-lips.test.ts`, un fichier non suivi d'une autre session.
- Tests ajoutés : préférence `eyes` bornée et compatible, priorité des yeux forcés sur les poses d'étape, aucun clignement forcé ouvert, fermeture complète forcée fermée.

## Limites

- `layer-filter-v1` et `makeup-fuzz-tint-v1` changent l'affichage de toutes les études, y compris celles déjà enregistrées. Leurs champs et leur rejeu ne changent pas.
- Les tuiles à 1024 et 2048 (paupières, lèvres) gardent leur lecture au plus proche.
- Le noir reste moins profond sur Zuri que sur Neutre : le film noir mince garde une part de diffusion.
- Le surcoût GPU du lissage (quatre lectures par calque grossier) n'a pas été mesuré en 1080p.

Captures : `output/smoky-v9-2026-11-22/` (`base`, `v9a`, `v9b`, `v9c` retenue, `closeup`).

## Suite : vue Bouche, calques et barre d'outils flottante

Demande : une vue « Bouche » pour travailler les lèvres ; changer automatiquement d'outil en cliquant sur un calque ; un menu Déposer / Estomper / Rotation / Effacer posé sur la scène, en icônes seules.

- **Bouche** : choix de l'utilisateur, trois angles à hauteur des lèvres. Chaque appui passe de face à ¾ gauche, puis ¾ droit. Les angles sont `mouth-front`, `mouth-left` et `mouth-right` dans `MOUTH_VIEWS` (`shortcuts.ts`). La caméra est à 15 unités du centre des lèvres (`paintWorldPoint` en 0,5 / 0,30), de face ou à 40°, sur le même côté que « ¾ gauche ». Le bouton garde le libellé court « Bouche », pour que la barre des vues tienne sur une ligne. L'angle courant est dans son libellé accessible et son infobulle, et le bouton est en couleur d'accent quand la vue est active. Sur mobile, les trois angles sont dans la liste des vues. La touche V garde son cycle historique. Le cadrage « Lèvres » reste.
- **Calques** (`LayersPanel.tsx`) : chaque zone est maintenant un bouton qui prend son produit au pinceau, avec l'applicateur du produit (`productBrushOptions` : lèvres pour un rouge, liner pour un khôl, goupillon pour un mascara…). L'étape du produit s'ouvre par la règle existante. Estomper et Effacer restent actifs ; Rotation repasse à Déposer. L'œil est un bouton distinct de 44 px. Le groupe du produit tenu affiche « Au pinceau ». Sans `onSelect`, l'ancien comportement reste.
- **Barre flottante** (`ToolOverlay.tsx`) : quatre boutons de 44 px, dans l'ordre Déposer, Estomper, Rotation, Effacer, verticalement à gauche de la scène. Les icônes sont celles de la grille « Le geste ». Le nom et le raccourci sont dans le libellé accessible et l'infobulle, l'outil actif est signalé par `aria-pressed`. La barre est affichée sur bureau aux étapes de maquillage qui ont un produit ; sur mobile, la barre de pinceau existante garde ce rôle.

Vérification (pilote isolé, exemple smoky, profil vierge, aucune écriture dans l'étude) : quatre outils pilotés depuis la barre ; zones Rouge → `rouge-nude-free`/`lip`, Khôl → `khol-noir-free`/`liner`, Mascara → `mascara-noir-free`/`spoolie`, avec ouverture de l'étape Mascara ; cycle Bouche face → ¾ gauche → ¾ droit → face, barre sur une ligne ; aucune erreur de page. Types et suite complète : 1 803 tests passent (seul échec : `zz-probe-lips`, hors de ce travail). Captures : `output/vues-2026-11-22/ui/`.

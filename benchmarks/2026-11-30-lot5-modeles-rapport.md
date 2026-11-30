# Lot 5 · Modèles de comparaison des yeux, des cils et du visage

Les deux premières palettes d’iris et les modèles de cils v2 et v3 ont désormais leur module dans `apps/web-studio/src/legacy/`. Le regroupement des sommets de cils par coordonnée UV arrondie accompagne ces versions. Les sourcils et les cils v4 conservent leur regroupement courant. Le domaine conserve la première palette des formes du visage dans `face-presets-v1.ts`, dont la version courante reprend sept catégories et complète les contours du crâne. Les anciens chemins d’import restent utilisables.

Les modèles de cheveux v1 à v14 sont toujours proposés dans le sélecteur de rendu de `RenderDials.tsx`. Le modèle v15 utilise également certains de leurs paramètres de matière. Ces chemins actifs restent dans le module de rendu.

## Comparaison avec le code avant déplacement

- **Cils** — Les trois versions ont reconstruit les fibres à partir des cartes Epic des neuf avatars. Les 27 sommes SHA-256 calculées sur les index et les attributs de géométrie sont identiques avant et après.
- **Iris** — Le banc `scripts/iris-color-proof.ts` a rendu MakeupNeutral dans Chromium sans écran sur WebGPU. Il compare le bleu v1 et les six choix v2 à la palette courante sous quatre éclairages, puis éteint les lumières. Les 63 captures ont les mêmes pixels RGBA avant et après. Les mesures de luminance, le choix de palette et le look exporté concordent également.
- **Morphologie** — Les huit catégories et tous les coefficients sérialisés des deux versions sont identiques. Le typage, le build de production et les 298 tests ciblés sur la morphologie, les iris et les cils passent. Les relevés avant et après sont conservés dans `output/lot5-modeles/`.

## Démarrage à froid sur Mac M4

Trois ouvertures par version, dans des profils Chromium vierges, sous WebGPU avec Ring light. Chaque ouverture utilise un sel WGSL distinct. Le pilote `scripts/load-shaders-drive.mjs` mesure le premier visage et la disponibilité effective du pinceau dans le bundle instrumenté servi sur la boucle locale. Cette série a été lancée sans condition préalable sur la charge du Mac.

| Version | Premier visage sur les trois ouvertures | Pinceau disponible |
| --- | --- | --- |
| v50 | 3,259 s · 2,596 s · 2,357 s | 7,421 s · 6,304 s · 6,182 s |
| v51 | 2,588 s · 2,871 s · 2,701 s | 6,541 s · 7,084 s · 6,709 s |

Les six ouvertures respectent le seuil du premier visage sous 4 s. Chacune crée 39 pipelines, dont trois inutilisés pendant le scénario de chargement, sous le plafond de 19. Le pilote ne rapporte aucune erreur de page ou de moteur.

## Publication

La v51 est publiée depuis la révision Sites `ee4b496a226ff8602da9d6727f40b08ab67cedfa`. La comparaison des deux archives retrouve les 1 010 routes de la v50 hors page d’entrée, dont les huit fichiers de l’essayage photo. Sur le Site public, Chromium a ouvert Smoky, rejoint le premier puis le dernier chapitre et obtenu la mesure des deux joues sans erreur de page. [Ouvrir le studio](https://makeup-lab-3d.jewoc.chatgpt.site/?step=styles)

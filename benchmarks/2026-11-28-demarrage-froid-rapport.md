# Démarrage à froid — 28 novembre 2026

Demande : ramener « studio interactif » à froid sous 4 s, avec le protocole de `scripts/load-shaders-drive.mjs` (`CACHE=cold`, Chrome for Testing, WebGPU compute, 1 440 × 900 @1,5, profil vierge, sel WGSL). Référence `7b56093`.

**Résultat : la cible de 4 s n'est pas atteinte.** Un gain de 1,3 à 1,8 s a été obtenu sans changer un pixel. La suite de ce rapport détaille ce qui bloque.

## Charge du Mac

La machine était saturée par d'autres sessions pendant toute la série. La charge mesurée par le pilote allait de 16,5 à 24,5, puis de 75 à 82 pendant le contrôle des actions. Au-delà de 4, les durées absolues ne qualifient rien. Seuls les écarts alternés référence / variante sont indicatifs.

## Profil du chemin critique (référence, charge 16,5)

| Phase | Fenêtre | Durée |
| --- | ---: | ---: |
| HTML → code principal chargé, studio lancé | 0 → 0,49 s | 0,5 s |
| Moteur WebGPU, sonde de calcul, noyaux de peinture | 0,49 → 1,2 s | en parallèle des assets |
| Géométrie et textures du visage (réseau local) | 0,50 → 0,57 s | négligeable |
| Visage vivant, cou, cils, coiffure (0,56 s de fil principal), sourcils (0,5 s), morphologie | 1,2 → 4,38 s | 3,2 s |
| dont envois de textures sur le fil principal | 575 Mo | 1,55 s |
| Voile « Préparation du rendu » | 4,38 → 9,53 s | **5,1 s** |
| · construction des nœuds TSL (tâche longue unique) | 4,56 → 5,58 s | 1,0 s |
| · compilation Metal de la pré-passe d'occlusion (13 pipelines) | 5,58 → 7,15 s | 1,6 s |
| · compilation Metal de la passe principale (19 pipelines) | 7,15 → 8,90 s | 1,75 s |
| · rendu final, file GPU, préparation du picking | 8,90 → 9,53 s | 0,6 s |
| Interactif | | 9,57 s |

Pipelines créés au chargement : 46, dont 4 inutilisés (budget 19), aucun doublon.

Les deux vagues de compilation étaient strictement séquentielles. La passe principale attendait la fin de la compilation Metal de la pré-passe pour construire ses nœuds, alors que plus aucun état de précompilation de Three n'était actif à ce moment.

## Correction : `startup-overlap-v1` (`studio-lighting.ts`)

`StudioLighting.prepare()` déroule maintenant `PassNode.compileAsync()` : cible, MRT, contexte de nœuds et profondeur d'appel sont posés comme avant. Le nouvel utilitaire `trackBuilds()` résout dès que Three a construit les nœuds et demandé les pipelines de chaque élément de la pré-passe. La passe principale construit alors ses propres nœuds pendant que Metal compile encore la pré-passe. La restauration de la cible, des MRT et du contexte n'a lieu qu'à la fin des deux passes.

- Three ne lit le contexte de nœuds (`renderer.contextNode`) qu'en construisant. Le restaurer au milieu de la boucle de la passe principale aurait changé ses shaders. C'est pour cela que `PassNode.compileAsync()` n'est plus appelé directement.
- L'utilitaire repose sur deux méthodes privées de Three 0.187 : `_createObjectPipeline` et `_pipelines.getForRender`. Il compte les éléments mis en file, puis les demandes de pipelines. Si ces méthodes manquent ou sont déjà surchargées, ou si aucun élément n'a été mis en file, il revient à l'ancien enchaînement séquentiel.
- Le reste n'a pas changé : précompilation à la profondeur réelle, pré-passe dans le contexte du moteur, `compiling`, exclusion des fibres de la pré-passe et numéro d'appel avancé. Aucune constante, aucun modèle, aucun format ni aucune préférence n'ont été modifiés.

Observé sur la variante : les premiers pipelines de la passe principale sont créés à 6,41 s, alors que ceux de la pré-passe se terminent jusqu'à 7,96 s.

## Mesures alternées (`CACHE=cold`, `ROUNDS=2`)

| Passage | Charge | Référence | Variante |
| --- | ---: | ---: | ---: |
| 1 (réf. puis var.) | 24,5 / 23,9 | 11,01 s (voile 6,69) | 9,73 s (voile 5,57) |
| 2 (var. puis réf.) | 23,1 / 20,6 | 12,64 s (voile 7,01) | 10,88 s (voile 6,44) |

Écart : −1,3 s et −1,8 s. Dans les deux variantes : 46 pipelines créés, 4 inutilisés, 0 doublon, et aucune erreur de console ni de GPU. Le contrôle `MAX_UNUSED_STARTUP_PIPELINES=19` passe.

Session complète après chargement (charge 75–82, durées non significatives) : survol, appui, nouvelle zone, outil, produit, ambiance, annuler, rétablir, coupe et visage s'enchaînent sans voile et sans erreur, comme sur la référence. Le pilote ne compte aucun geste à l'appui, ni sur la référence ni sur la variante : le tracé synthétique tombe hors du visage dans cette mise en page. Ce n'est pas une régression. En WebGL2 (`backend=webgl`), le chargement et le changement de coupe se font sans erreur.

## Identité

- Pixels `perf-made-up-pixels.mjs`, soft glam, de face et sur les yeux, 1 265 936 pixels : **0/255** sans coiffure, **0/255** avec le carré court (`HAIR_PHASE=3`). Le plancher référence contre référence est également à 0.
- `tests/lighting.test.ts` et `tests/studio-render-frame.test.ts` : 8 sur 8.
- Champs : le moteur de peinture n'est pas touché.

## Ce qui bloque les 4 s

Sous cette charge, même en faisant chevaucher parfaitement les deux compilations, le minimum observable dépasse largement 4 s :

1. **3,2 s avant le voile** (coiffure, sourcils, morphologie, 575 Mo d'envois de textures). AGENTS.md impose la préparation séquentielle coiffure/sourcils et le préchauffage morphologique avant présentation. Présenter le visage avant la coiffure demanderait une préparation progressive sans voile, qui n'existe pas encore : sinon la coiffure masque à nouveau le canevas pour sa propre compilation. Réduire les envois (textures compressées) change les pixels : la variante KTX2 du lot 4 a été écartée pour cette raison.
2. **1,0 à 1,5 s de construction TSL** sur le fil principal, en une seule tâche longue. La pré-passe garde tout le code d'éclairage alors qu'elle n'écrit que la normale. Un matériau réduit serait un nouveau modèle versionné (`ao-prepass-v2`), avec requalification au pixel de l'occlusion.
3. **2,5 à 3,2 s de compilation Metal** pour environ 730 Ko de WGSL, même avec le chevauchement. Avec une charge de 20, le service de compilation du système est lui-même ralenti. Seul un rendu réduit pour la première image, sans occlusion, raccourcirait ce délai, mais il changerait l'image présentée jusqu'à la montée en qualité.
4. **La machine.** Avec une charge de 16 à 82, aucune mesure ne qualifie. Le rapport du 26 novembre donnait 7,1 s à froid sous une charge de 4,5 à 9,5. La cible doit être remesurée sur un Mac au calme.

Pistes à décider par l'utilisateur, toutes hors du périmètre « aucun pixel changé » : première image sans occlusion ni cheveux puis montée en qualité, `ao-prepass-v2`, textures compressées par défaut.

## Fichiers

- `apps/web-studio/src/studio-lighting.ts` : `trackBuilds()` et la nouvelle `prepare()`.
- Mesures brutes (ignorées) : `output/demarrage/`.

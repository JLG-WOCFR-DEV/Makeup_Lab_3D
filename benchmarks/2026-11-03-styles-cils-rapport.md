# Styles naturels et faux cils — 3 novembre 2026

## Résultat

Six styles dans **Le rendu → Cils** : Naturels Classiques, Courts, Fournis, Faux cils Légers, Œil de biche, Volume. Longueur 60–150 %, épaisseur 60–160 %, densité 50–180 %. Le bouton « Proportions du style » rétablit 100 % en conservant le style. Le sélecteur d’un nouveau style retrouve ses proportions à 100 %.

`eyelash-styles-v1` conserve le naturel v3 par défaut. Les styles et curseurs modifient réellement les tubes ; les faux cils étoffent uniquement la frange supérieure avant les multiplicateurs communs. Sources Epic et indices/UV de la peau inchangés. Voir `EYELASH_STYLES_MODEL.md`.

`EyelashController` possède les géométries remplaçables et leur déformation faciale. Il repart des guides d’origine, applique les mêmes repères de visage puis rejoue le goupillon. Le matériau reste connecté aux champs de mascara. Un changement de style clôture d’abord un éventuel geste actif.

Préférence locale `makeup-lab.eyelashes.v1`, séparée du MakeupLook et de `.makeup`. Aucun accès à l’étude IndexedDB dans les preuves ; aucune installation ou requête externe ajoutée.

## Vérifications

- TypeScript et build production réussis via Portly (`tmp_4e61676f`). **51 tests ciblés** : 11 styles, 18 finesse/morphologie, coiffage v1/v2 et surfaces étendues. Les six styles et les extrêmes sont construits sur les neuf visages ; aucune coordonnée invalide ni sortie des îlots de mascara, densité monotone et moins de 1 000 brins au maximum testé. Les sources restent exactes. Longueur et épaisseur gardent exactement les mêmes UV de maquillage.
- Harness statique `build-eyelash-styles-proof.mjs`, servi isolément sur 127.0.0.1:5212, captures sur 5213. Six vues comparables sous Studio doux, vue oblique, dépôt réel de mascara au pointeur et portrait. WebGPU compute, CPU sur WebGPU et CPU sur WebGL2 : dépôt présent, champs inchangés par les styles, retour au style précédent exact, annuler/rétablir et archive `.makeup` exacts, retour au visage neutre exact, aucune erreur GPU collectée.
- Contrôle supplémentaire sur WebGL2 : changer de style après déformation des yeux puis retrouver le style précédent donne aussi les mêmes bits (`shapedStyleReturn`).
- UI réelle DialKit : sélection Œil de biche, trois flèches clavier portant longueur/épaisseur/densité à 105 %, géométrie de 451 à 474 brins, aucun geste ajouté ; rechargement retrouvant les quatre valeurs ; réinitialisation à 100 % conservant Œil de biche. Les trois cibles de curseur mesurent 345 × 44 px dans le panneau de preuve de 360 px.
- React Doctor local 0.9.14, sans score ni service distant : zéro erreur, 13 avertissements dans le studio partagé, dont complexité de `RenderDials` et chargement asynchrone de `eyelashes.ts`. Rapport brut conservé ; aucun score ou audit global sans avertissement revendiqué.
- `git diff --check` sans erreur. Aucun commit/push.

## Coût observé et limites

Sur cette session Chrome/Mac, reconstruire un style au repos prend environ 19–41 ms sur le parcours WebGPU qualifié (option inchangée exclue). Le changement de style après un geste de goupillon prend environ 100–151 ms en moyenne sur deux changements selon le parcours, rejeu compris. Le premier prototype préparait inutilement les champs de morphologie et prenait environ 575 ms. Leur préparation est désormais différée jusqu’à une véritable édition du visage. Un visage déjà déformé demande toujours de recalculer les champs associés aux nouveaux brins.

Ces durées ponctuelles ne mesurent ni les FPS du studio complet, ni la VRAM, ni une latence garantie. Les faux cils sont procéduraux et ne simulent pas une bande adhésive. La pose et les forces entre fibres ne font pas partie de ce lot.

## Artefacts

- `output/eyelash-styles/qualified-{gpu,cpu,webgl}-report.json`
- `output/eyelash-styles/qualified-gpu-styles.png` : comparaison des six styles.
- `output/eyelash-styles/qualified-*-mascara.png` et `*-portrait.png`.
- `output/eyelash-styles/react-doctor.json` et `validation.log`.
- `benchmarks/2026-11-03-styles-cils-mesures.json` : résultats consolidés et empreintes des sources.

Les captures et assets MetaHuman restent ignorés par git.

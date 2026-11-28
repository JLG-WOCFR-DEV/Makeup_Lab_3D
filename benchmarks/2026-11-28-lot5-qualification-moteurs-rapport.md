# Lot 5 — Qualification de `makeup-sparkle-v1`, `tear-meniscus-v1` et `skin-sss-v2` sur trois moteurs — 28 novembre 2026

Demande : « continue sur les points ouverts du lot 5 », point 1. Les trois options n'avaient été rendues que sur WebGPU compute (rapports `2026-11-28-lot5-paillettes-rapport.md` et `2026-11-28-lot5-menisque-sss-rapport.md`). Aucun code de rendu n'a eu besoin d'être corrigé : ce lot ne livre que la mesure et son outillage.

## Méthode

- Bundle figé de ce commit (`perf-qualification.vite.config.mjs`, sortie `output/lot5-qualif/dist`), servi par `perf-static-serve.mjs` sur 127.0.0.1:5411 via un serveur temporaire Portly. Chrome for Testing sans écran, profils jetables : ni IndexedDB de l'utilisateur ni onglet ouvert.
- Exemple soft glam (156 gestes), pose neutre figée, sans coiffure, boucle arrêtée, vues Face et Yeux (`perf-made-up-pixels.mjs`).
- Trois moteurs : WebGPU compute (`gpu`), CPU sur WebGPU (`?paint=cpu`) et WebGL2 (`?backend=webgl`, peinture CPU). `perf-made-up-pixels.mjs` attend désormais 40 ms par image quand `renderer.backend.device` n'existe pas (WebGL2) ; le chemin WebGPU est inchangé.
- Quatre cas : options absentes, puis chacune des trois options seule. `scripts/lot5-options-backends.sh` enchaîne les 16 pages ; `scripts/option-effect-delta.mjs` calcule, par moteur, l'effet de l'option (image avec − image sans) puis l'écart de cet effet entre moteurs.
- Pourquoi comparer des effets et non des images : sans option, les trois moteurs diffèrent déjà (CPU sur WebGPU contre WebGPU : 60 380 pixels, max 47/255 de face ; WebGL2 : 74 489 pixels, max 101/255). C'est l'écart connu entre la superposition RGBA8 du chemin CPU, lue à la résolution de l'atlas, et les tuiles denses lues par le GPU, plus l'anticrénelage propre à WebGL2. Ce plancher ne dit rien des options. Le plancher WebGPU/WebGPU (deux pages) vaut 0.

## Résultats

Pixels modifiés par l'option, écart maximal, puis écart de l'effet entre moteurs (max et nombre de pixels ≥ 8/255) :

| Option | Vue | WebGPU | CPU sur WebGPU | WebGL2 | CPU − GPU | WebGL2 − GPU |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Paillettes | Face | 124 px, max 6 | 153 px, max 7 | 148 px, max 6 | max 5, 0 | max 5, 0 |
| Paillettes | Yeux | 743 px, max 90 | 754 px, max 92 | 798 px, max 89 | max 19, 8 | max 20, 9 |
| Ménisque | Face | 679 px, max 58 | 676 px, max 57 | 680 px, max 58 | max 1, 0 | max 32, 12 |
| Ménisque | Yeux | 3 752 px, max 64 | 3 759 px, max 64 | 3 743 px, max 64 | max 1, 0 | max 30, 20 |
| SSS v2 | Face | 88 740 px, max 6 | 88 864 px, max 6 | 88 556 px, max 5 | max 1, 0 | max 2, 0 |
| SSS v2 | Yeux | 132 141 px, max 6 | 131 669 px, max 6 | 131 784 px, max 6 | max 2, 0 | max 2, 0 |

- **Paillettes** : même nombre de reflets et même énergie totale à 10 % près sur les trois moteurs (somme des écarts 2 086 / 2 233 / 2 276 sur la vue Yeux). Les 8 à 9 pixels qui diffèrent de plus de 8/255 sont des facettes isolées : leur teinte suit la couleur composée, qui diffère déjà entre la superposition CPU et les tuiles GPU. Le chemin CPU lit G/B du tableau `finish` existant : aucune texture n'est ajoutée, le fragment de peau reste valide en WebGL2 (16 textures) et la peau s'affiche.
- **Ménisque** : CPU et GPU identiques à 1/255 près (même matériau, pas de champ peint). En WebGL2, 12 à 20 pixels diffèrent de plus de 8/255 au bord de la bande humide : l'anticrénelage MSAA de WebGL2 ne découpe pas ce bord fin comme WebGPU. L'attribut `tearMeniscus` n'appartient qu'à la bande humide : aucun dépassement de tampons de sommets, aucune erreur de pipeline.
- **SSS v2** : effet doux et étendu, identique à 2/255 près sur les trois moteurs. La texture de courbure au repos est déjà liée à la peau sur tous les chemins.
- Aucune erreur de console ni de pipeline dans les 16 pages.

## Conclusion

Les trois modèles sont qualifiés sur WebGPU compute, CPU sur WebGPU et WebGL2 : l'effet de chaque option est le même à la précision du chemin de composition près. Rien n'a divergé ; aucun correctif n'était nécessaire.

## Laissé ouvert

- Le retour pixel-identique « option absente » contre une référence antérieure n'a été rejoué que sur WebGPU (rapports d'origine). Sur CPU et WebGL2, il repose sur le même argument : sans option, le même code est construit.
- Constantes toujours choisies à l'œil ; aucune calibration.
- Charge du Mac pendant les mesures : 11 à 17.

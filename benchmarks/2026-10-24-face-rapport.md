# Édition de morphologie — 24 octobre 2026

« Le rendu → Modifier le visage » contient onze curseurs symétriques, avec
annuler/rétablir la forme et retour au neutre réversible. Le projet .makeup v2
conserve le profil séparément du maquillage ; v1 reste lisible. Voir
`FACE_SHAPE_MODEL.md` et `PROJECT_FORMAT.md`.

## Qualification

Build et 105 tests dans 13 fichiers passent (un worker pour borner la contention).
Les 20 sommes de contrôle de l’archive initiale sont identiques. Travail Portly
`tmp_c1b5df42`, sortie 0. Les 17 tests du vrai GLB vérifient les onze réglages,
l’absence de dérive, le retour exact aux attributs importés, les UV, les bases
normales/tangentes, les globes et le picking de quatre régions. Aucun triangle
testé ne retourne son orientation aux deux extrêmes simultanés +1 et -1.

Les trois rapports `2026-10-24-face-{gpu,cpu,webgl}.json` passent sur les moteurs
réels : les champs et le journal de maquillage restent identiques pendant la
modification et le changement Canonique/MetaHuman ; ZIP, profil invalide refusé
avant mutation, annulation/rétablissement et lecture v1 sont qualifiés.
Aucune erreur console, aucun champ peint CPU sur le chemin de peinture GPU.

Le parcours natif `2026-10-24-face-ui.json` vérifie les curseurs au clavier,
un dépôt de souris sur la joue déformée (six → sept gestes), puis un glissement
de largeur .99 → -.53. Une seule annulation retrouve .99, avec le septième geste
préservé ; Rétablir retrouve -.53. Le neutre et son annulation passent aussi.
Curseurs : 44 px de haut. Captures : `output/playwright/face-controls.png` et
`face-painted.png`. Aucun accès en écriture à IndexedDB.

React Doctor local : zéro erreur et les trois avertissements existants
(complexité d’App ; deux chargements de coiffures volontairement séquentiels
pour borner la mémoire). Aucun nouvel avertissement dans FaceEditor. Rapport
`2026-10-24-face-react-doctor.json`, sans API de score.

## Mesures et limites

Dernier relevé simultané : 381 / 341,5 / 367,9 ms au premier réglage, et
47,1 / 18,6 / 12,4 ms p95 pour douze ajustements, respectivement GPU, CPU sur
WebGPU et CPU sur WebGL2. La géométrie est calculée côté CPU dans les trois cas.
La charge concurrente influence ces mesures ; le premier relevé isolé donnait
260,3 / 12,8 ms sur WebGPU. Aucun budget de trame ou chiffre FPS n’est qualifié.
Buffers CPU de morphologie : 19 037 696 octets après préparation, hors VRAM.

Essais sur MakeupNeutral synthétique et six dépôts de fixture, pages locales
isolées. L’étude courante n’est pas remplacée. La bibliothèque et l’animation
des coiffures du travail concurrent sont préservées.

Cette sculpture locale expérimentale ne génère ni identité DNA ni rig Epic.
Pas encore de sculpture libre, asymétrie, ouverture de bouche, couleur d’iris
ou refit des cheveux. Les textures existantes suivent les UV. Le P0 reste en cours.

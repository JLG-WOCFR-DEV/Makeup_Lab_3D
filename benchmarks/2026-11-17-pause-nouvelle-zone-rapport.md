# Pause à chaque nouvelle zone — 17 novembre 2026

Demande de l'utilisateur : travailler sur les performances. Mesures dans le vrai
studio (serveur de développement, Chrome for Testing sans écran, WebGPU, profil
vierge, 1440 × 900). Le Mac était chargé (charge de 15 à 20) : les durées
absolues sont indicatives, les écarts avant/après sont nets.

## Constat

`scripts/perf-studio-drive.mjs` donne 60 images/s au repos et en peinture à
cette taille. Ce qui gêne n'est plus la cadence mais une pause : l'affichage se
fige à chaque nouvelle zone ou nouveau produit.

`scripts/zone-pause-drive.mjs` ajoute des calques dans un ordre tiré au hasard
(pour que la carte graphique n'ait jamais vu la combinaison) et relève les trous
d'affichage.

| Calques dans l'étude | Affichage figé, avant | Après |
| ---: | ---: | ---: |
| 4 | 2,3 s | 0,25 s |
| 8 | 3,0 s | 0,25 s |
| 12 | 4,3 s | 0,30 s |

## Cause

La composition de la peau écrivait chaque calque en dur dans le shader : trois
passes (couleur, surface, influence sur la peau) déroulées calque par calque.
Toute nouvelle zone donnait donc un shader de peau jamais vu, que la carte
graphique compilait pendant 2 s ou plus sans rien afficher. Le fil principal
n'était occupé que 0,3 à 0,5 s : la pause n'apparaissait pas dans un profil
JavaScript. Une combinaison déjà compilée (cache du système) ne coûtait que
0,3 s, ce qui masquait le défaut dans les essais répétés à l'identique.

## Correction

`apps/web-studio/src/gpu-paint.ts` : la composition boucle sur une table de
calques (tampon de 64 calques × 7 vec4 : tuile, région, opacité, famille,
profil de film, teinte, coefficients Kubelka-Munk). Le shader de la peau ne
dépend plus de la liste des calques.

- Un calque d'une autre région que le fragment est écarté avant toute lecture
  de ses champs. Avant, les champs de tous les calques étaient lus pour chaque
  pixel de peau.
- Opacité, visibilité, teinte et rugosité s'écrivent dans la table, envoyée
  seulement quand une valeur change.
- Le duvet et le gel des sourcils gardent leur lecture directe par calque.
- Aucun champ, solveur, format ni constante ne change. Les noyaux de calcul
  (séchage, étalement, prélèvement) écrivent encore les tuiles en dur : leur
  compilation reste asynchrone et ne fige pas l'affichage, mais la zone met
  0,15 à 0,3 s à devenir disponible.

## Vérifications

- `density-qualification` et `pigment-qualification` : composition et peau
  GPU = CPU à 0/255, champs à 1,2e-6.
- Vrai studio : dépôt visible, calques masqués (retour à la peau nue),
  calques réaffichés (même couleur qu'avant), sans erreur de console.
- Pilotes `gesture-trust`, `workflow-steps`, `hover-prewarm`, `bug-hunt` :
  réussis.
- `layer-allocation-drive webgpu`, jusqu'à 38 calques : champs et réserves
  intacts, historique et archive exacts, environ 0,3 s par ajout. Le banc se
  déclare en échec sur une seule condition, antérieure à ce travail : il attend
  encore le format 0.15.0 alors que l'étude est maintenant en 0.18.0.
- Vérification de types du projet.

Non refait : les bancs du duvet et du gel des
sourcils (chemins non modifiés), les moteurs CPU et WebGL2 (ils n'utilisent pas
ce shader), une mesure en Full HD ou sur écran Retina.

## Suite : le matériau de peau n'est plus reconstruit

Après la table des calques, il restait une image lente de 250 à 330 ms à chaque
nouvelle zone : Three reconstruisait le matériau de peau pour un shader
identique. Le moteur de remplacement reprend maintenant les nœuds de lecture du
précédent (`SurfaceView` dans `gpu-paint.ts`) et `takeOver()` n'en change que
les tampons ; Three relie alors les tampons sans reconstruire ni compiler.

| Calques | Trou d'affichage, table seule | Avec les nœuds hérités |
|---:|---:|---:|
| 4 | 250 ms | 0 ms |
| 8 | 267 ms | 0 ms |
| 12 | 334 ms | 67 ms |

Série de neuf ajouts au hasard : image lente absente à chaque fois, trous de 0
à 133 ms. Il reste une tâche d'environ 60 à 80 ms à la création du moteur. Mac
chargé (charge de 11 à 24) : durées indicatives.

Le duvet et le gel des sourcils écrivent encore leurs calques en dur. Quand
l'un d'eux reçoit une zone, la signature des nœuds change et le matériau est
relié comme avant (environ 0,3 s) ; les ajouts suivants héritent de nouveau.

Vérifications de cette suite : `density-qualification` et
`pigment-qualification` à 0/255 ; dépôt, masquage et réaffichage identiques
dans le vrai studio ; lèvres peintes après plusieurs remplacements ; ajout
forcé d'une zone de duvet puis de gel (matériau relié, dépôt antérieur
conservé, nouveau dépôt visible) ; quatre pilotes sans erreur ; types.

Suite de tests complète (`npm test -- --maxWorkers=2`, Mac chargé) : 1 715
réussis, 56 en échec dans 12 fichiers, aucun sur le moteur de peinture. Les
échecs relevés sont des dépassements du délai de 5 s (bijoux, sourcils,
`layer-allocation.test.ts`) et « Le raccord alaire exige le mapping de peau »
dans `skin-detail` et `hair-library`. Ils n'ont pas été rejoués sans charge ni
comparés à l'état d'avant ce travail. Les deux tests qui importent le studio
(`study-capacity`, `face-motion-pointer`) passent.

## Reste à faire

1. Duvet et gel des sourcils dans la table, pour que leurs zones n'obligent
   plus à relier le matériau. Demande leurs bancs de qualification.
2. Noyaux de calcul pilotés par la même table, pour ne plus remplacer le moteur
   du tout. Exige l'égalité au bit près des champs
   (`scripts/gpu-field-fingerprint.html`).
3. « Préparation du rendu » après Annuler et Rétablir.
4. Rendu limité par la carte graphique en Full HD et sur Retina (cheveux,
   occlusion ambiante) : pistes 4 à 6 du rapport du 8 novembre.

# Surface continue dans le Studio — 16 novembre 2026

La matière v0.16 est intégrée aux nouveaux gestes de peau et de lèvres des études à allocation différée. Chaque empreinte et son déplacement réservent les régions nécessaires avant le dépôt ; le geste reprend sans doubler son point de départ après allocation ou recharge. L’estompe transporte la matière entre ces régions. Les anciens gestes gardent leurs modèles.

La projection des recettes utilise maintenant les triangles déformés et les coordonnées de peinture des paupières et du cou, comme le picking. Le repère historique `worldPoint` des accessoires ne change pas. Pendant un appui ou une allocation en attente, l’animation du visage suspend sa pose.

## Parcours réel

`continuous-studio-proof.ts` utilise le vrai Studio, Neutre, masque v5, densité v4 et une trousse vierge. Aucun enregistrement IndexedDB. Un glisser à v=0,40 traverse joue droite et teint, avec allocation pendant l’appui, puis une estompe revient dans l’autre sens. Ce chemin est qualifié géométriquement dans le rapport des contours.

| Rendu / peinture | Résultat | Écart maximal avec référence CPU | Historique et archive |
| --- | --- | --- | --- |
| WebGPU / compute | réussi | 7,08 × 10⁻⁸ | exacts |
| WebGPU / CPU | réussi | 0 | exacts |
| WebGL2 / CPU | réussi | 0 | exacts |

Dans chaque cas : matière présente sur les deux zones, estompe partagée effective, continuation, annulation/rétablissement, seconde annulation, comparaison au rejeu complet et réouverture `.makeup`. Aucun message d’erreur navigateur/GPU. Les durées des gestes réels diffèrent selon le moteur ; les tableaux comparent chacun à son propre journal CPU, pas des masses entre runs.

Un premier faux échec d’annulation venait du pilote : la disponibilité était vérifiée avant une pause, puis une capture lançait une préparation de shaders. Le premier undo était refusé, donc ne retirait aucun geste. Le pilote attend désormais juste avant chaque action et vérifie qu’un appui a réellement été retiré. Aucune correction du cache n’a été nécessaire.

Résultats et captures : `output/continuous-studio-results/{webgpu,webgpu-cpu,webgl}.{json,png}`.

## Régressions

116 tests ciblés couvrent matière, contact, transfert, flux, pickup, cache, archive, capacité, allocation, projection et pose. Le premier lot donne 113 réussites et trois dépassements du délai de 5 s dans `layer-allocation` pendant la charge navigateur. Le fichier complet repasse ensuite seul (12/12) avec `--testTimeout=20000`, sans changement de configuration ni d’assertion. TypeScript et build de publication réussis.

React Doctor local sans score réseau retrouve les deux diagnostics préexistants de `ShelfPanel.tsx` (lignes 53/54) et 24 avertissements ; ce contrôle n’est donc pas annoncé entièrement vert.

## Limites

La physique reste normalisée. Le flux autonome reste régional. La preuve de continuité ne mesure pas toutes les frontières ni tous les avatars. Les six styles sont évalués séparément dans le rapport de placement ; une étape qui dépose n’est pas une preuve de ressemblance au style attendu.

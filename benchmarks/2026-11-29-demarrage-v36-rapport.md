# Démarrage à froid de la v36 sur Mac M4

La campagne est partie à une charge système sur une minute de 3,65, après une première fenêtre de quatre minutes restée au-dessus de 4. Chrome for Testing tourne sans écran sur WebGPU compute. Chaque passage utilise un profil vierge et sale le code des shaders pour éviter une réutilisation du cache Metal. Les deux bundles instrumentés sont servis sur la boucle locale. L’ordre s’inverse au deuxième tour.

| Ordre | Bundle | Premier visage | Studio interactif | Charge relevée en fin de passage |
| ---: | --- | ---: | ---: | ---: |
| 1 | Référence avant présentation progressive | 7,313 s | 7,334 s | 4,4 |
| 2 | v36 | 3,746 s | 7,770 s | 5,0 |
| 3 | v36 | 3,920 s | 8,058 s | 5,1 |
| 4 | Référence avant présentation progressive | 7,599 s | 7,619 s | 5,3 |

Les deux ouvertures de la v36 affichent le premier visage sous quatre secondes. Le studio autorise la peinture après la finition du personnage, au bout de 7,77 à 8,06 s. Deux ouvertures locales renseignent ce matériel et ce scénario. Le débit du Site public et les téléphones restent à qualifier. La charge est remontée pendant la campagne ; les deux passages v36 se terminent au-dessus de 4.

Chaque passage crée 46 pipelines, dont quatre inutilisés et aucun doublon. Le garde-fou de 19 passe. Le pilote ne relève aucune erreur de page ou de GPU. Journaux de mesure Portly `tmp_736d3edb`, avec `CACHE=cold ROUNDS=2 SCENARIOS=load MAX_UNUSED_STARTUP_PIPELINES=19`. Référence dans `output/demarrage-progressif/dist-ref`, v36 dans `output/2026-11-29-captures/dist`.

## Décomposition sur la v37

Le pilote local de profilage intercepte les méthodes de l’instance instrumentée avant son initialisation. Les deux passages WebGPU compute utilisent chacun un profil vierge et un sel WGSL distinct. La campagne est partie à une charge sur une minute de 3,92 et les passages se terminent à 4,6 et 5,7. Les temps sont en secondes.

| Étape | Premier passage | Deuxième passage |
| --- | ---: | ---: |
| Préparation des shaders du premier visage | 2,708 | 3,532 |
| Premier visage visible depuis l’ouverture | 3,879 | 4,810 |
| Coiffure après le premier visage | 1,112 | 1,617 |
| Sourcils | 0,426 | 0,557 |
| Préchauffage morphologique | 0,566 | 0,720 |
| Préparation finale des shaders | 1,809 | 1,990 |
| Peinture disponible depuis l’ouverture | 7,825 | 9,721 |

Les deux passages créent 46 pipelines, dont quatre inutilisés et aucun doublon. Aucune erreur de rendu constatée. Le premier affichage franchit le seuil de 4 s au second passage. L’attente après la première image provient principalement de la coiffure et de la préparation finale des shaders. Les contours restent désactivés au démarrage. Ces deux mesures instrumentées ne permettent pas d’attribuer la variation entre versions à la modification des contours. Pilote et bundle dans `output/2026-11-29-demarrage-phases/`, relevé Portly `tmp_76d8b333`.

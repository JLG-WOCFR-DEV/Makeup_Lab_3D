# Makeup Lab 3D — publication Sites du 26 novembre 2026

La **version 24** est publique sur [Makeup Lab 3D](https://makeup-lab-3d.jewoc.chatgpt.site). Sites avait déjà attribué le numéro 23 à la version temporaire de dépôt R2, retirée au profit de la v22. La publication en v24 a été autorisée explicitement. Le fichier du rapport conserve le nom demandé initialement.

- Source applicative `2026f824f2c715f8f588d9c14405db65621d8c56`, sur `main` et `origin/main`.
- Commit du checkout Sites `aae40122bd6dd57bd56974c1b2b136911cc68fde`. Archive SHA-256 `0652e185667afc5e772758f32a22ebb3286fdc57fe6f377c976350f4d09ad6d4`.
- Version sauvegardée `appgprj_6af90ebe81f881918cd70a00074e3bc8~appgver_fb077f462ee481918991cb7baa7817a4`. Déploiement `appgdep_6b079756bc588191b7e35ceca4d67426`, statut `succeeded` à 03:20:23 (heure de Paris). Sites confirme l’URL et l’accès public.

Le build TypeScript et Vite (Portly `tmp_ffc43ffb`) reprend les sept fichiers applicatifs du commit, dont les aides déportées à côté du rail et la précompilation des pipelines utilisés au rendu. Le chargement local simulé à froid passe de 11,7 à 7,1 s, avec un seul voile « Préparation du rendu ». [Rapport shaders](/Volumes/Dev/Code/Makeup_Lab_3D/benchmarks/2026-11-26-chargement-shaders-rapport.md)

Le chargeur WebP du Site est conservé. Le code du Worker est identique à la v22. La comparaison des manifests assemblés confirme les 414 routes antérieures hors point d’entrée, dont les 355 références R2 historiques, ainsi que les 94 jumeaux et les dix index sans perte. Les sept fichiers propres au build v22 ont été ajoutés aux fichiers historiques du build pour les onglets déjà ouverts. Aucun objet R2 n’a été téléversé.

## Vérifications en production

Le contrôle Portly `tmp_7483a7f0` a reçu 200 sur les 518 routes conservées, avec 66 empreintes de fichiers comparées après téléchargement et 452 réponses HEAD. Un PUT vide sur une route de jumeau a répondu 405 avec `Allow: GET, HEAD`. Les corps des 94 jumeaux avaient déjà été vérifiés en v22. Aucun onglet ni stockage utilisateur n’a été utilisé.

Sur bureau, le survol de « Teint » affiche une aide sans intersection avec les boutons du rail et le clic ferme l’aide (Portly `tmp_cf547495`). [Preuve](/Volumes/Dev/Code/Makeup_Lab_3D/output/gpt-sites/2026-11-26-v24/tooltip.json)

## Temps jusqu’au studio utilisable

Chrome for Testing sans écran, avec WebGPU disponible, viewport 1440 × 900, Neutre et trousse par défaut. Trois contextes vierges par version, chacun suivi d’une seconde navigation dans le même contexte avec le cache HTTP actif. Le temps court depuis la navigation jusqu’à l’activation de Comparer et la disparition des messages de chargement. Six navigations par version ont répondu 200 et atteint ce point, sans erreur de console ni réponse HTTP d’erreur. Les pages v24 ont effectivement servi le nouveau point d’entrée, `/assets/index-BQs7U1s5.js`.

| Médianes sur le Site | v22 | v24 |
| --- | ---: | ---: |
| Première visite, profil vierge | 7,46 s | 6,11 s |
| Visite suivante, même profil | 6,10 s | 6,01 s |

Les mesures ont été réalisées sur un seul Mac, avant puis après publication. Le cache shader du système a été conservé et la mesure inclut le réseau. La dispersion va de 6,35 à 10,08 s en première visite v22 et de 6,07 à 6,70 s en v24. Les visites suivantes se recouvrent entre les deux versions. [Mesures v22](/Volumes/Dev/Code/Makeup_Lab_3D/output/gpt-sites/2026-11-26-v24/v22.json) · [Mesures v24](/Volumes/Dev/Code/Makeup_Lab_3D/output/gpt-sites/2026-11-26-v24/v24.json)

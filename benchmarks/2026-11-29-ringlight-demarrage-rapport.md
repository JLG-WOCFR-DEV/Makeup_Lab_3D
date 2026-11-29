# Ring light au démarrage de la v42

L’environnement de Ring light est une scène procédurale de panneaux, de murs et de sol. Le studio recalculait les six faces de sa carte d’éclairage et leurs niveaux de rugosité à chaque ouverture. En v42, l’ouverture sur WebGPU avec Ring light charge directement le résultat de ce calcul. Les changements d’ambiance continuent d’utiliser le cache de la session. Le moteur calcule l’environnement sur place en WebGL2, pour les autres ambiances ou si le fichier optimisé est indisponible.

Le fichier gzip pèse 121 992 octets. Il conserve les six niveaux RGBA16F du cube 256² généré par Three 0.187. Une importation dans le GPU remplit les six faces de chaque niveau. Le cube suit le cycle de libération des autres environnements de StudioLighting. Il contient uniquement le résultat de la scène procédurale de Ring light.

Pour le régénérer, exécuter `node scripts/bake-ring-environment.mjs <URL du Studio instrumenté> <chemin.gz>` avec le module Playwright et Chrome for Testing du banc. Ce pilote ouvre un profil vierge et bloque le fichier précalculé pour exécuter le chemin procédural. Le test de repli a reproduit exactement le fichier publié (SHA-256 `59f894a833257f81517e1f58d4a7d8d99242d41c732f508235e1086e79b68870`). Refaire cette vérification après une modification de la scène Ring light ou une mise à jour de Three. Journal Portly `tmp_7d2e6599`.

## Mesures comparées

Mac M4, bundle de production instrumenté sur la boucle locale, Chrome sans fenêtre, profil navigateur vierge et sel WGSL distinct à chaque passage. Le pilote alterne l’ordre des versions. Le chargement se termine sur WebGPU compute sans erreur de page ou GPU.

| Version | Premier visage | Peinture disponible | Pipelines au chargement |
| --- | ---: | ---: | ---: |
| v41, premier passage | 3,642 s | 7,766 s | 46 |
| Ring light précalculée, premier passage | 3,154 s | 7,221 s | 39 |
| Ring light précalculée, second passage | 3,374 s | 7,426 s | 39 |
| v41, second passage | 3,704 s | 7,768 s | 46 |

Le gain sur le premier visage est de 488 et 330 ms dans les deux paires. Le pinceau est disponible 545 et 342 ms plus tôt. Les profils comptent trois pipelines inutilisés en v42, contre quatre en v41, et aucun doublon. La première image conservée est identique sur 495 444 pixels. Le style Soft glam avec la coiffure carré court est aussi identique sur les vues Face et Yeux avec la phase des cheveux fixée à 3 s. Journaux `tmp_7087c055` et `tmp_c5f15c7c`.

Le build TypeScript et Vite passe (`tmp_85309222`). Le parcours public de la v41 avait validé les 817 routes de la v40, la galerie, le style de 156 gestes, le tutoriel et l’adaptation réversible de lumière à la photo (`tmp_abc24aef`).

La v42 publique sert les 835 routes de la v41 hors entrée, dont 386 ressources incorporées dont le SHA-256 a été contrôlé et 449 objets R2 accessibles. Chrome a reçu les 121 992 octets de la carte de Ring light et transféré exactement ses six niveaux dans le GPU. Le tutoriel, les 156 gestes de l’exemple, la galerie et l’essayage photo avec adaptation de lumière réversible ont également passé leur recette sur l’URL publique. Journal `tmp_527f8055`.

Le bundle final de la v42 a passé trois ouvertures à froid supplémentaires en appliquant la limite stricte de 4 000 ms. Premier visage en 3,106 / 3,186 / 3,081 s, pinceau disponible en 7,091 / 7,164 / 7,035 s. Charge en fin de passage de 4,4 / 4,8 / 4,5. Chaque passage a créé les mêmes 39 pipelines. Ces trois passages ont démarré sans condition de charge initiale (`tmp_e43aca27`). Deux fenêtres distinctes avec la condition de départ inférieure à 4 ont différé la recette. La charge était encore à 4,11 et 5,18 à leur échéance (`tmp_d23e94e1`, `tmp_76577913`).

## Qualification du premier visage sous 4 s

Trois nouveaux profils vierges ont chacun démarré après vérification de la charge du Mac, avec un sel WGSL distinct et le plafond strict de 4 000 ms. Journal Portly `tmp_46cbe1a9`.

| Passage | Charge initiale | Premier visage | Peinture disponible |
| --- | ---: | ---: | ---: |
| 1 | 3,66 | 2,889 s | 6,831 s |
| 2 | 3,95 | 3,443 s | 8,093 s |
| 3 | 3,68 | 3,101 s | 7,062 s |

La recette passe trois fois sur le Mac M4, Ring light par défaut, WebGPU compute et serveur local. Le maximum du premier visage est de 3,443 s. Le banc a compté 39 pipelines par ouverture et aucune erreur de page ou de GPU. Cette série mesure le démarrage local sur Mac. La cadence soutenue, la chauffe et la latence tactile sur iPhone et Android restent à mesurer.

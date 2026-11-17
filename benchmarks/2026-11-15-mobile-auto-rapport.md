# Studio mobile, détection et rendu Auto — 15–16 novembre 2026

Implémentation locale demandée après l’audit `2026-11-15-mobile-performance-audit.md`. Le présent lot concerne la détection géométrique, la préparation du rendu et l’interface mobile. Les modifications de capacité des études et de Styles réalisées parallèlement dans le dossier partagé ne font pas partie de ce lot.

## Détection exacte

- La peau possède maintenant une hiérarchie de plages de triangles, avec le même test d’intersection natif Three. Aucun sommet, index, UV ou coefficient de morphologie n’est modifié.
- Un premier impact sur la peau borne la distance des recherches suivantes. Le parcours natif conserve l’ordre des objets, les layers, les filtres de couverture des cartes et des fibres, les cils et les bijoux. La limite `far` est restaurée systématiquement.
- Les boîtes de cheveux éliminent les plages entièrement au-delà de cet impact. Les distances sont converties sous les échelles non uniformes ; les origines à l’intérieur des boîtes sont prises en compte.
- Chaque sommet déformé est calculé une seule fois par rayon, dans un scratch Float64 partagé, borné par le plus grand maillage rencontré. Ce scratch n’est pas multiplié par les coiffures conservées en LRU.
- Les bornes sont invalidées sur remplacement/version des attributs, y compris les attributs entrelacés. Les poids signés sont réservés ; une hausse de gain réserve le cran entier suivant pour ne pas reconstruire à chaque petite variation.
- Des rayons de préparation chauffent ces chemins avant de rendre la scène interactive. Le premier pic de 122 ms observé pendant l’implémentation a ainsi disparu des essais suivants.

Les preuves navigateur comparent 80 rayons par format au parcours non borné avec peau native. Aucun écart d’objet, de triangle, de distance ou d’UV sur les formats testés. Cette référence réutilise le nouveau picker des cheveux : ce n’est pas une mesure directe de l’ancien bundle complet. Le premier audit reste la référence avant intervention.

## Shaders et nouveaux calques

Le studio prépare les passes réellement utilisées : cible MRT, contexte d’occlusion ambiante, ombres, applicateur et curseur. `PassNode.compileAsync()` prépare les matériaux ; des présentations sous le voile de chargement chauffent aussi le post-traitement. Les horloges sont suspendues pendant cette étape. Les passages asynchrones restaurent toujours la cible et le contexte du renderer.

Une nouvelle coupe, une vue technique, un changement de matériau ou d’applicateur demandent une préparation. La création d’un calque peut également changer les programmes qui lisent les buffers du maquillage : `swapPaintEngine()` attend alors la préparation avant de rejouer les événements retenus. Les mouvements du pointeur continuent à rejoindre la file existante avec leurs heures d’arrivée. Aucun atlas n’est réduit et aucun modèle de transfert n’est changé.

Les premiers survols mesurés ne créent plus de pipeline de rendu. Cela ne signifie pas que toutes les variantes futures sont compilées au démarrage : un nouvel asset ou une nouvelle disposition de calques peut encore nécessiter une préparation explicite.

## Auto à 30 FPS

`auto-graphics-v1` est un réglage de rendu DialKit, sous « Graphismes → Auto · 30 FPS ». La préférence existante `makeup-lab.graphics.v1` reste utilisée. Sans préférence, l’interface mobile choisit Auto ; le bureau et les anciens harness sans option gardent Élevé.

| Niveau Auto | DPR maximal | Fibres | Ombres de contact | Peau vivante si demandée |
| --- | ---: | ---: | --- | --- |
| 1 | 0,75 | 0 % | Non | Oui |
| 2 | 1 | 25 % | Non | Oui |
| 3 | 1 | 50 % | Oui | Oui |
| 4 | 1,25 | 75 % | Oui | Oui |
| 5 | 1,5 | 100 % | Oui | Oui |

Le niveau 5 est égal au profil Élevé historique. Les préférences fines restent conservées. Le visage, le vitiligo, les cartes de cheveux, les détails de peau demandés, les UV et les champs de maquillage ne sont pas simplifiés.

La cadence de présentation vise 30 Hz sur écrans 60/90/120 Hz, sans rafale après un retard. Les événements d’entrée et les pas de simulation gardent leur chemin indépendant. Le contrôleur observe le coût CPU, la latence d’achèvement de file WebGPU et les échéances manquées. Ce signal n’est pas un chronométrage GPU isolé. Il exclut l’intervalle volontaire de 33,3 ms.

Une surcharge durable (P80 supérieur à 29 ms, fenêtre d’environ 1,6 s, délai de stabilisation de 2 s) descend d’un niveau. Une marge durable sous 20 ms pendant 10 s permet de remonter. La charge est observée pendant un geste, mais les changements attendent son relâchement. En arrière-plan et pendant la préparation, l’adaptation est suspendue.

Une charge artificielle de 40 ms par présentation a fait descendre le niveau 5 au niveau 2. Après retrait de cette charge et réduction du viewport, le niveau 3 est revenu après environ 10 s. Le JSON du look et celui des préférences sont restés identiques. Cette preuve contrôle le mécanisme, pas les performances d’un téléphone précis.

## Interface tactile

- Quatre accès : Personnage, Maquillage, Calques, Rendu.
- Un panneau à la fois, sous le visage en portrait et sur le côté en paysage ; fermeture explicite et touche Échap, retour du focus au bouton de navigation.
- Catégories accessibles par sélecteur, raccourci vers les outils, choix Peindre/Estomper/Effacer/Observer, vues et annuler/rétablir. Les avatars, cheveux, cils, sourcils, bijoux, styles, vitiligo et fichiers restent accessibles.
- Canevas principal et atlas conservés au même emplacement React. Les aperçus de collections 3D sont ouverts à la demande sur mobile.
- Cibles de 44 px, zones sûres iOS, hauteur dynamique, champs à 16 px pour éviter le zoom automatique de saisie. Aucun redimensionnement animé du canevas.
- Une fenêtre tactile de 80 ms laisse le second doigt rejoindre le premier avant le premier dépôt. Un tap bref est conservé, une annulation est abandonnée, un geste à deux doigts tourne sans point initial dans le parcours testé. Une peinture déjà commencée avant l’arrivée tardive du deuxième doigt reste annulable.

## Mesures et limites

Chrome for Testing sur le Mac, WebGPU Metal, profils de navigateur isolés. Viewports 390×844, 360×640, 844×390, et bureau 1920×1080 ; DPR demandé 3 sur les formats mobiles. Le simulateur de viewport n’est pas un iPhone ou Android physique. Safari matériel, chauffe prolongée et pression mémoire mobile restent à qualifier.

Les premières preuves, avant les changements concurrents d’allocation différée, mesurent environ 30 FPS au repos et pendant la peinture en portrait. Le bureau reste proche de 60 FPS en Élevé. Après apparition de nouveaux calques différés, des préparations de première utilisation ont été observées ; les preuves finales distinguent première peinture et peinture chaude. Les résultats détaillés et captures sont dans `output/mobile-implementation-2026-11-15/`.

Le repli WebGL2 fonctionne mais n’est **pas qualifié à 30 FPS pendant la peinture** : une preuve mesure environ 10,6 FPS, avec 169 ms de composition CPU. Réduire les fibres ou le DPR ne supprime pas cette composition CPU. La porter hors du fil principal ou la rendre incrémentale est un travail distinct, à qualifier contre les champs de référence. Auto ne réduit pas encore les textures chargées ni la mémoire des coiffures mises en cache.

Les statistiques ne filtrent plus les pauses visibles supérieures à une seconde. P95, P99 et maximum sont disponibles dans les diagnostics ; l’arrière-plan et les périodes explicites de préparation sont exclus des mesures de présentation normale.

## Vérification et reproduction

Tous les serveurs et travaux bornés ont été exécutés par Portly. Le serveur de preuve est lié à `127.0.0.1:5396`. Les profils isolés n’ont pas lu ni écrit l’étude utilisateur ; aucun import/export par sélecteur de fichiers n’a été répété.

```sh
npm run typecheck
npm test -- --maxWorkers=1 tests/mobile-performance.test.ts tests/hair-fibres.test.ts tests/studio-modules.test.ts tests/vitiligo.test.ts
PERF_OUT=output/mobile-implementation-2026-11-15/dist npx vite build --config scripts/perf-qualification.vite.config.mjs
node scripts/perf-static-serve.mjs 5396 output/mobile-implementation-2026-11-15/dist apps/web-studio/public
node scripts/mobile-performance-drive.mjs 390x844
node scripts/mobile-performance-drive.mjs 844x390
node scripts/mobile-performance-drive.mjs 360x640
node scripts/mobile-performance-drive.mjs 390x844 webgl
BUDGET_PROOF=1 node scripts/mobile-performance-drive.mjs 1920x1080
```

Ces commandes sont à lancer via `portly temp`, le serveur de preuve étant borné puis arrêté. Le pilote utilise le Playwright et Chrome for Testing déjà installés dans l’environnement du projet.

React Doctor a été exécuté localement, `--no-score --json --no-parallel`. Aucune alerte dans les nouveaux composants mobiles. Deux erreurs signalées dans `ShelfPanel.tsx`, non modifié par ce lot, et des avertissements existants restent visibles dans `react-doctor-final.json` ; le scan global n’est donc pas présenté comme vert.

### Dernières preuves de peinture

| Vue WebGPU | Détection médiane accélérée / référence | FPS au repos | FPS peinture chaude | P95 / maximum, peinture chaude |
| --- | --- | ---: | ---: | --- |
| 390×844 | 2,2 / 17,4 ms | 30,00 | 30,01 | 36,5 / 37,5 ms |
| 844×390 | 0,3 / 6,9 ms | 30,00 | 30,00 | 37,4 / 41,0 ms |

80 rayons comparés par vue, aucun écart. Aucun nouveau pipeline lors du premier survol ni pendant la peinture chaude. La trajectoire et le cadrage sont différents selon le format : ne pas comparer directement les latences de picking portrait et paysage entre elles.

La première peinture, qui crée plusieurs calques différés, reste plus lente : environ 19,3 FPS en portrait et 17,7 FPS en paysage en incluant la préparation, avec un intervalle maximal de 1,29 s et 1,11 s respectivement. Les 4 puis 7 gestes de ces essais ont été restitués ; le deuxième passage porte les historiques à 8 et 14 gestes. Il reste donc une préparation initiale visible, distincte de la cadence stabilisée. Ces essais ne prouvent pas 30 FPS sans interruption sur tous les téléphones.

### Résultat des tests de non-régression

- TypeScript et builds de production : réussis.
- Tests ciblés de picking, cadrage de cadence, hystérésis, statistiques, cheveux et vitiligo : réussis. Le dernier ajout vérifie aussi l’invalidation d’un attribut entrelacé.
- Suite complète initiale : 1 677 tests réussis, 25 échecs, 17 ignorés. Elle a traversé une modification concurrente des exports de capacité (`studyCapacity`, `expandedStudyLook`, `deferredLayersLook` absents de modules déjà chargés), des dépassements du délai de 5 s sur les assets, et le probe temporaire `zz-probe-lips.test.ts` sans chemin de sortie.
- Rejeu frais des 11 modules concernés, sans changer la configuration du projet et avec `--testTimeout=20000` à titre de diagnostic : 87 tests réussis sur 88. Les tests de formats, bijoux, collisions et allocation auparavant en échec passent. Reste une assertion du nouveau `tests/study-capacity.test.ts:73` sur la capacité maximale, dans les changements parallèles de capacité ; aucun échec de ce lot mobile/picking n’a été identifié. Le probe temporaire non lié n’a pas été modifié.
- Le scan React global conserve deux erreurs dans `ShelfPanel.tsx` et 24 avertissements ; aucune alerte ne vise les nouveaux composants mobiles. Pas d’envoi à une API de score.

La suite globale du dossier partagé n’est donc pas entièrement verte. Les journaux bruts permettent de distinguer les vérifications de ce lot et les modifications simultanées.

### Build final et repli CPU

`npm run build` réussi sur l’état final, avec l’avertissement Vite déjà connu sur la taille du bundle principal. La preuve 360×640 finale conserve 30,01 FPS de peinture chaude (P95 36,4 ms, maximum 38,6 ms, aucun pipeline nouveau). Les dernières preuves CPU fonctionnent sans erreur de navigateur : 11,84 FPS de peinture chaude sur WebGL2 et 12,31 FPS sur WebGPU avec peinture CPU. Cette dernière crée encore deux pipelines pendant le parcours chaud ; ces voies restent à optimiser et ne bénéficient pas d’une qualification de fluidité à 30 FPS.

Le build qualifié final est `output/mobile-implementation-2026-11-15/dist/assets/index-mtBhhUBr.js`. Le build destiné à la production est généré dans `apps/web-studio/dist/`. Aucun commit, push, publication de site ou changement de l’étude utilisateur n’a été effectué dans ce lot.

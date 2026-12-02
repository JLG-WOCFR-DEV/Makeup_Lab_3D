# Lot 24 — rendu du Studio à la demande

## Mesure au premier plan

Chrome sans fenêtre, Metal, fenêtre de 1 280 × 800, qualité Élevée. Chaque moteur ouvre un contexte neuf. Le banc compte les appels effectifs à `StudioLighting.render()`. Il observe d’abord les préférences initiales, suspend le mouvement des cheveux, du visage et des bijoux ainsi que la simulation, puis réactive les mèches seules. Chaque fenêtre dure 2,5 secondes. Un second repos suit la reprise des mèches. La référence charge le bundle `index-tTcpmdT2` et la variante finale `index-DPhSB4My` sur les deux moteurs.

| Scène | WebGPU avant | WebGPU après | WebGL2 avant | WebGL2 après |
| --- | ---: | ---: | ---: | ---: |
| Préférences initiales | 150 | 151 | 148 | 150 |
| Scène immobile | 150 | 0 | 150 | 0 |
| Mèches réactivées | 150 | 150 | 150 | 146 |
| Retour au repos | 150 | 0 | 151 | 0 |

Les deux moteurs affichent le statut « Au repos » et une cadence de zéro à l’arrêt. L’empreinte des pixels au centre du visage présenté reste identique entre les deux extrémités de la première fenêtre. Le survol identifie la joue et le glisser conserve les neuf échantillons attendus. L’annulation, la rotation au bouton droit, la modification d’exposition et le redimensionnement ont chacun provoqué un rendu depuis le repos. Le visage présenté change lorsque l’exposition est modifiée. La lecture fait avancer le temps de simulation sur le dépôt et la pause le fige. En WebGPU, l’inspection différée rejoint la révision du dernier dépôt.

Sur un premier mouvement de pointeur depuis le repos, le délai de l’événement à la fin de la soumission CPU a été de 11,7 ms sur WebGPU et de 73,3 ms sur WebGL2. La charge système sur une minute variait de 47 à 60 pendant ces passages. Il s’agit d’un survol par moteur. Une distribution de latence écran nécessiterait une mesure dédiée. La durée réelle de chaque fenêtre figure dans le JSON du banc. Les résultats mesurent les soumissions de la scène. La consommation électrique et la proportion de temps au repos en usage libre restent à mesurer.

## Reproduction locale

Construire les versions avec `scripts/perf-qualification.vite.config.mjs`, puis les servir avec `scripts/perf-static-serve.mjs` et le dossier `apps/web-studio/public`. Sous Portly, lancer `node scripts/lot24-render-demand.mjs reference <url-référence>` puis `node scripts/lot24-render-demand.mjs demande <url-variante>`. Les relevés sont enregistrés dans `output/lot24-rendu/`.

## Horloges et présentation

Le tick de Three continue de traiter les entrées, les échéances de pose du visage, les pas de matière et les relectures GPU différées. Une scène immobile conserve l’image déjà affichée. Après un mouvement de caméra ou de coiffure, une dernière présentation permet au filtre temporel de retrouver la pose stable. Après 250 ms sans présentation, l’indicateur affiche « Repos ». La reprise exclut l’attente du calcul de cadence et du réglage automatique de qualité.

## Parité du visage maquillé

Le banc `perf-made-up-pixels.mjs` a comparé Soft glam en vue de face et en gros plan sur les yeux, sur 875 596 pixels par vue. Sans cheveux, le candidat reproduit au pixel près les deux références CPU et la seconde référence GPU. Entre les deux ouvertures de la référence GPU, sept pixels de la vue de face variaient d’un niveau sur 255.

Avec le carré bob figé à 0,5 s, le candidat reproduit exactement les deux vues du passage de référence qui liait correctement les grilles positives, négatives et de flux. Une autre ouverture de la même référence a donné un écart maximal de 41/255 dans la coiffure. L’inspection des shaders WGSL et des ressources liées a montré que Three pouvait fusionner les grilles positives et négatives lorsque la compilation précédait la réponse du worker. Les deux grilles temporaires possèdent désormais des identités distinctes. Les trois textures réellement liées ont été vérifiées dans le moteur WebGPU. Le test de volume couvre également la préparation du shader avant la réponse du worker.

## Vérification locale

Le build de production et le contrôle TypeScript passent. Sur 1 981 tests recensés, 1 980 ont réussi après reprises ciblées et un est marqué ignoré. Sous charge, des tests de bijoux et un test de collisions des sourcils ont dépassé leur délai de cinq secondes. Les 291 tests de bijoux ont réussi avec un délai de 25 secondes en ligne de commande et les neuf tests de sourcils ont réussi isolément avec le délai habituel. React Doctor relève zéro erreur et les deux avertissements de dépendances déjà présents dans App.tsx.

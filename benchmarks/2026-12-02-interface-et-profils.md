# Interface et mesures de référence du studio

Mesures du 2 décembre sur le Mac local. La référence est le commit `cad8897` (studio v72). Les navigateurs ont utilisé des contextes jetables. La recette de dix minutes sur iPhone et Android physiques est reportée à la demande de l’utilisateur.

## Interface du lot 22

Le bandeau propose Guide, également accessible avec `?`. Le choix est mémorisé sur cet appareil. Tutoriel rassemble les explications de l’étape et les notes de rendu disponibles. Coaching reprend les objectifs de l’étape. Raccourcis donne aussi accès aux commandes recherchables avec ⌘K ou Ctrl+K. Dans l’atelier, le sélecteur Après / Rideau / Avant et le bouton Essayer donnent accès aux comparaisons et aux deux sources d’essayage. Changer de source termine la session photo ou caméra en cours.

Le banc compare la hauteur défilable de l’inspecteur Visage, ouvert avec les mêmes préférences sur les deux versions. À 1440 × 900, elle passe de 907 à 779 px. À 390 × 844 en émulation tactile, elle passe de 675 à 547 px. Le gain est de 128 px dans les deux cas. Le parcours ouvre aussi le tutoriel, utilise une commande au clavier, passe de Photo à Caméra et sélectionne Avant. Le banc d’accessibilité du lot 6 vérifie les contrastes, la navigation clavier et les annonces en région vivante. Une écoute humaine avec VoiceOver reste à faire.

Le test de la molette vérifie le diamètre et la pression avec un zoom inchangé. Le menu contextuel s’ouvre sur un calque du look Soft glam. Sur le build de production, la recette photo vérifie les intensités 0, 50 et 100 %, le miroir et trois exports PNG. La caméra synthétique vérifie douze PNG issus des vues en direct et figées.

## Mesures du lot 23

| Mesure | Résultat et interprétation |
| --- | --- |
| Trois ouvertures bureau | Visage prêt à 1 206, 1 331 et 1 208 ms. Pinceau prêt à 3 989, 4 139 et 4 395 ms. Le cache navigateur est neuf à chaque ouverture. Les caches disque et pilote restent ceux du Mac. |
| Dépôt CPU sur WebGPU | Un geste sur la joue. 31 appels au solveur totalisent 4,1 ms. Les 32 compositions CPU totalisent 5 171 ms, soit 162 ms en moyenne. Composition et copie dans les textures totalisent 5 447 ms. Les 193 appels JS à writeTexture prennent 37 ms côté soumission. Ces compteurs imbriqués ne doivent pas être additionnés. |
| React pendant le survol | Sur 180 déplacements, le profileur CPU de Chrome attribue 124 ms de temps propre à React, React DOM et Scheduler sur 7,87 s écoulées. L’attribution utilise les source maps et exclut le code des composants applicatifs. |
| Repos avec préférences initiales | Au cours de trois secondes sans entrée, l’horloge des mèches avance sur 181 images sur 181. La proportion d’immobilité en usage libre reste inconnue. |
| Bundle | Sur tous les chunks JS du build de production, les segments attribués à DialKit représentent 167 890 octets minifiés, la famille Motion 159 772 octets et Ajv 201 870 octets. Ces tailles avant compression ne donnent pas la diminution du téléchargement que procurerait une suppression. |
| Rendu 1920 × 1080 | En soumission isolée avec attente de fin de file GPU, les deux références encadrantes ont des médianes de 8,7 et 6,9 ms. Occlusion coupée 8,5 ms, fibres coupées 6,6 ms, ombre portée coupée 7,4 ms. La variation de la référence empêche d’isoler un coût fiable des ombres ou de l’occlusion. |

Le banc de cadence existant a également donné, sur son deuxième passage, 6,57 ms de moyenne en référence, 4,91 sans fibres et 5,71 sans occlusion. Son premier passage contient des intervalles inférieurs à 0,1 ms avant stabilisation. La charge système a dépassé le seuil de 4 prévu dans la roadmap. Ces écarts justifient un nouveau passage au calme avant toute modification des niveaux graphiques.

## Décisions pour les lots suivants

- **Repli CPU.** Profiler et réduire les recompositions de textures pendant le glisser. Sur le geste mesuré, porter le solveur en Rust ne traite pas le coût dominant.
- **Rendu à la demande.** Le cas à explorer est celui des animations suspendues. Une boucle arrêtée au repos avec les préférences initiales interromprait les mèches.
- **Pré-passe d’occlusion.** Les mesures actuelles ne justifient pas un second matériau. Une mesure spécifique de la pré-passe reste nécessaire.
- **KTX2 et résolution dynamique.** Conserver les pixels du niveau Élevé comme référence. Une option KTX2 demande des comparaisons de qualité et de mémoire. Une variation continue de résolution demande de qualifier les réallocations pendant le geste.
- **DialKit.** Conserver les réglages existants. La taille mesurée permet d’étudier le chargement différé et de décider ensuite d’un éventuel remplacement.
- **Lot 24.** L’indication de zone sous le pointeur a désormais son propre abonnement React. Le banc `scripts/lot24-hover.mjs` enregistre 104 mises à jour React pour 100 mouvements sur la joue en référence, puis 9 après modification. Les deux versions indiquent « Joue gauche ». Les diagnostics ouverts continuent de recevoir les coordonnées UV. Les vues de face et des yeux de Soft glam ont un écart maximal de 0/255 sur 875 596 pixels chacune avec `perf-made-up-pixels.mjs`.

## Vérifications locales

Le build de production et le contrôle TypeScript passent. La suite complète a exécuté 1 977 tests et en a ignoré un. Au premier passage, 1 961 ont réussi et 16 tests de bijoux ont dépassé le délai de cinq secondes. Les 16 cas ont ensuite réussi en exécution isolée avec un délai de diagnostic de 30 secondes. La configuration des tests est inchangée. Le contrôle de disposition a trouvé zéro recouvrement sur les états bureau et mobile testés. React Doctor local relève deux avertissements sur les dépendances du cache des calques.

## Reproduction locale

Les scripts s’exécutent sous Portly. Construire la référence et la variante avec `scripts/perf-qualification.vite.config.mjs`, puis les servir avec `scripts/perf-static-serve.mjs` sur 5483 et 5484. Le serveur 5482 sert le build de production de référence avec source maps depuis `output/lot23/base`. Chaque serveur utilise `apps/web-studio/public` comme seconde racine. Les scripts `lot22-interface.mjs`, `lot23-baseline.mjs`, `lot23-bundle.mjs`, `lot23-frame.mjs` et `lot23-paint.mjs` dans `scripts/` produisent les relevés correspondants dans `output/lot23/`.

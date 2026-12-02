# Lot 24 · Délai du premier geste

Sur le Mac local, le délai médian entre la première image du visage et le pinceau prêt est passé de **3,17 à 2,73 s** sur deux ouvertures par version. Le geste de contrôle, commencé dès que le studio accepte le pointeur, a enregistré **21 échantillons sur 21** aux quatre ouvertures.

## Changement

Après affichage du premier visage, le studio lance le chargement de la coiffure et des sourcils dans leur ordre habituel. Après les sourcils, il capture la géométrie neutre du visage et des cils. Les champs utilisés pour déformer ces géométries dans l’éditeur se calculent ensuite pendant les temps morts du navigateur, par tranches de 3 ms au maximum entre deux vérifications de l’horloge. Une édition immédiate termine les calculs dont elle a besoin. Le remplacement des cils annule le travail restant sur leur ancienne géométrie, et la destruction de l’avatar annule les deux préparations.

Le pinceau s’ouvre quand la coiffure, les sourcils, le picking et les shaders sont prêts. Un changement de personnage ou un banc appelant le chargement complet attend toujours le préchauffage morphologique.

## Mesure et contrôles

Chrome sans écran, WebGPU, 1 440 × 900. Deux bundles de qualification locaux, construits avant et après le changement. Un contexte vierge à chaque passage, ordre référence / variante / variante / référence. Le cache du pilote et celui du disque sont partagés. Le délai mesure la première image où le studio accepte le pointeur. Le banc envoie ensuite un appui sur la joue, vingt mouvements et un relâchement.

| Passage | Charge sur 1 min | Visage | Pinceau | Écart visage → pinceau | Échantillons |
| --- | ---: | ---: | ---: | ---: | ---: |
| Référence 1 | 67,2 | 1 296 ms | 4 163 ms | 2 867 ms | 21 |
| Variante 1 | 67,9 | 1 383 ms | 4 197 ms | 2 815 ms | 21 |
| Variante 2 | 67,2 | 1 492 ms | 4 142 ms | 2 650 ms | 21 |
| Référence 2 | 67,3 | 1 402 ms | 4 869 ms | 3 467 ms | 21 |

Les deux variantes ont accepté le geste alors que les champs morphologiques du visage étaient encore en préparation. Le carré et les sourcils naturels étaient chargés aux quatre passages. L’écartement des yeux réglé à 0,25 juste après le glisser a produit exactement les mêmes positions de peau et de cils dans les deux versions. Annuler a restauré leur empreinte SHA-256 initiale à chaque passage. Cette édition a occupé le fil principal 1 068 et 1 496 ms en référence, 1 489 et 1 707 ms en variante. Une édition très précoce peut attendre les champs restants.

La première image conservée est identique aux quatre ouvertures sur les 935 680 pixels. La charge système de 67 à 68 dépasse le seuil de 4 retenu dans la feuille de route. Les durées absolues restent à qualifier au calme et sur appareil mobile.

Le contrôle TypeScript et les 26 tests ciblés de démarrage, surface avatar et morphologie ont réussi.

## Reproduction locale

Construire chaque version avec la configuration `scripts/perf-qualification.vite.config.mjs`, servir le bundle et `apps/web-studio/public` avec `scripts/perf-static-serve.mjs`, puis exécuter `scripts/lot24-brush-startup.mjs` sous Portly. Les adresses par défaut sont les ports 5490 et 5491. Les variables `REFERENCE_URL` et `VARIANT_URL` permettent de les changer. Le relevé détaillé est écrit dans `output/lot24-brush/gestes.json`.

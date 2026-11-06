# Validation des étapes et accès aux aperçus — 2 novembre 2026

## Cause et correction retenue

L’étape `fond-teint` contient désormais douze options. La borne historique de
huit options dans `makeup-routine.v1.schema.json` provoquait l’erreur
`/steps/2/options must NOT have more than 8 items` lors de l’initialisation de
`ROUTINE`, avant le montage du studio.

Au début de cette intervention, une modification concurrente avait déjà porté
la borne à **seize**. Elle est conservée et vérifiée avec les données réelles.
Le défaut étant identifié par le chemin précis de validation et la taille du
tableau, aucune instrumentation supplémentaire ni bisection n’était nécessaire.
Les vérifications des produits, des phases et des options restent actives.

Un test de non-régression dans `tests/routine.test.ts` vérifie le chargement de
la routine enrichie au-delà de huit options, l’acceptation de seize options et
le rejet de dix-sept. Les données du catalogue et des étapes sont préservées.

## Vérifications

- Tests initiaux catalogue + étapes : **9/9**, job Portly `tmp_4c992d66`.
- Après ajout de la régression : tests étapes, catalogue et éclairages
  **15/15**, puis `npm run build` réussi (TypeScript et Vite), job
  `tmp_b9b0d8d6`. Seul l’avertissement Vite de taille des bundles subsiste.
- Studio complet sur le serveur existant, `http://127.0.0.1:5194/` : visage
  chargé, backend WebGPU, ouverture du guide depuis « Voir les 15 éclairages ».
- **15/15 portraits distincts chargés**, chacun de 512 × 640, sans remplacement
  « Aperçu indisponible ». Schéma et portrait Rembrandt vérifiés côte à côte.
- « Utiliser cet éclairage » applique Rembrandt au studio, avec 5 200 K et
  correction d’exposition 0. Le guide rouvert le reconnaît comme ambiance
  courante. Aucune erreur de console relevée dans cet onglet.
- Aucun geste peint, aucune sauvegarde ni modification de l’étude enregistrée.
  Vérification dans un nouvel onglet sur l’origine 127.0.0.1, distincte de
  l’origine habituelle localhost.

Le guide est laissé ouvert dans le studio. Capture locale non versionnée :
`output/lighting-guide-studio-validation.jpg`.

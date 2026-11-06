# Reconstruction des poils

`FiberReconstruction` transforme les sommets des sections déjà orientées par `StrandGroom` et `FiberInteractions`. Il conserve tous les sommets, indices, UV et sections. Il ne calcule ni la courbure, ni la tenue du produit, ni les centres corrigés par les collisions.

La projection des positions, normales et tangentes reprend dans le même ordre les opérations Float64 des `Vector3` de la version Three.js installée. Les résultats sont arrondis en Float32 au moment de leur écriture dans les attributs, comme auparavant. Le signe W des tangentes et les sections inactives sont conservés. Aucun fast-math ou FMA n'est activé.

Le noyau calcule ensuite la boîte englobante et la sphère depuis les positions Float32 réellement écrites : une passe min/max, puis une passe de distance au centre de la boîte. Les bornes sont comparées bit à bit avec Three.js. Les géométries avec morph targets de position gardent le chemin Three.js complet.

## Mémoire et repli

Le module se charge localement et paresseusement sur le thread de l'interface. Aucun worker supplémentaire, réseau ou import système n'est nécessaire. Les centres et les angles restent immédiatement disponibles pour le calcul des contacts.

Une arène partagée grossit jusqu'à la taille du plus grand lot traité, puis est réutilisée. Elle ne référence aucun avatar et ne fait pas partie du look ou du projet. Les sources et destinations y sont distinctes : une section transformée ne devient jamais la source d'une autre. Les vues sont créées après l'allocation ; le noyau n'alloue pas pendant la reconstruction. Le résultat n'est copié vers Three.js qu'après succès.

Si WebAssembly est indisponible ou échoue, le même lot est reconstruit avec les opérations Three.js de référence. `apply(..., 'reference')` permet la comparaison explicite. Aucun cache d'une pose précédente ne change la géométrie.

## Reconstruction du module

Le fichier généré `apps/web-studio/src/fiber-reconstruction-kernel.generated.ts` est livré avec le code. Un build web ordinaire ne nécessite pas Rust. Pour reconstruire après modification de la source, utiliser Portly :

```sh
node scripts/build-fiber-reconstruction-kernel.mjs
```

Qualification : Rust 1.97.1 installé localement, cible `wasm32-unknown-unknown`, CPU MVP, Float64 strict. Le module fait 20 521 octets. La source SHA-256 est inscrite dans le fichier généré ; les intermédiaires restent dans `output/fiber-reconstruction-kernel/` sur Dev.

## Contrôles

- `tests/fiber-reconstruction.test.ts` : positions/normales/tangentes et bornes bit à bit, transformations non uniformes, sections inactives, arène agrandie puis réutilisée, géométrie vide, repli sans WebAssembly.
- Tests de contacts et de coiffage sur les neuf visages : densité inchangée, racines, UV, séparation des tubes, regroupement du mascara et historique.
- `scripts/fiber-interactions-proof.ts?lani` : pointeur réel du Studio, historique et archive, forme/style, compte des sommets et backend de reconstruction réellement utilisé. `&profile` limite le scénario aux sourcils pour les mesures.

Voir `benchmarks/2026-11-04-lani-reconstruction-rapport.md` pour les mesures et leurs limites.

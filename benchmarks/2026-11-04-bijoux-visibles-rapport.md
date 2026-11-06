# Bijoux : contacts sans masquage — 4 novembre 2026

## Changement

À la demande de l’utilisateur, `jewelry-contact-v2` remplace le repli masqué de `pendant-contact-v1`. Les corps des boucles restent présents dans le rendu, les ombres et le picking lorsqu’ils rencontrent le cou ou les cheveux. Aucun déplacement de l’attache, changement d’échelle automatique, transparence ou rendu au-dessus des cheveux n’est employé.

Les orientations libres de v1 restent prioritaires. Si elles échouent, une recherche sur trois axes ajoute la rotation qui permet de présenter la tranche d’une créole à une mèche. Une première sélection bornée est affinée sur toutes les sondes du corps. Le coût donne priorité à la peau, puis aux cartes couvertes de cheveux, puis à leur réserve de flexion. La pièce reste sous son attache (inclinaison limitée à 88°). La couverture alpha de l’atlas et son voisinage sont désormais consultés : un trou entièrement transparent n’est plus une paroi pleine.

`jewelry-pendulum-v3` conserve le pendule physique, son inertie, la gravité et son pas de 240 Hz. Le contact ajoute un amortissement multiplié par trois ; l’amplitude autorisée est déterminée par l’espace libre. Elle peut tomber à zéro dans une chevelure dense. Le mouvement reste borné dans l’enveloppe validée, sans parcours des triangles à chaque frame. Les pièces déclarées rigides ne sont pas animées.

La morphologie, la tête, la coupe, le modèle et la taille réévaluent la pose après mise à jour du visage et des cheveux. Le métal seul ne relance plus cette recherche. Les attaches UV0, les pivots locaux, les maillages métalliques et les matériaux de perle/cristal restent inchangés. Le look, les réserves et le format de projet ne changent pas.

Les messages distinguent maintenant un contact amorti d’un manque d’espace pour un anneau de lèvre. Le dispositif distinct `lip-ring-fit-v1`, qualifié dans le rapport précédent, reste inchangé.

## Limites du modèle

Les contacts utilisent des sphères enveloppant les triangles et une réserve pour toutes les flexions signées des cartes et le décollement des fibres. Les cheveux ne sont pas déplacés par le bijou. Lorsqu’aucune orientation ne libère cette enveloppe, la recherche retient le plus faible coût et conserve le corps affiché : ce cas est signalé par `constrained`, avec les résidus `maximumPenetration` et `maximumHairContact`. Le résidu mesure ces enveloppes, pas une intersection exacte entre deux maillages.

Une chevelure opaque peut naturellement occulter le bijou. Les coiffures très denses peuvent garder des contacts résiduels et une pose fortement inclinée ; ce lot ne prétend pas résoudre une simulation bidirectionnelle fibre par fibre, les collisions bijou/bijou ou chaque maillon indépendamment. Le raccord de 1,5 mm autour du pivot est toujours exclu des corps libres.

## Vérifications

Les 414 tests ciblés passent sur sept fichiers : attaches des neuf visages, extrêmes de morphologie, matériaux et tailles, physique à plusieurs fréquences, amortissement au contact, passage sur la tranche, trous transparents, visibilité et peau pendant trois secondes d’animation sur carré court / mi-long souple / long lisse, et régressions de lèvre. TypeScript et le build de production passent ; l’avertissement de taille de chunks demeure.

La preuve figée `scripts/build-jewelry-visible-contact-proof.mjs` utilise une étude synthétique sans IndexedDB. Elle contrôle les trois backends, la pause, l’historique de forme et l’intégrité bit pour bit des champs. Captures dans `output/jewelry-visible-contact-2026-11-03/` (essai commencé le 3 novembre).

Sur WebGPU compute, CPU sur WebGPU et CPU sur WebGL2, les 41 configurations de chaque parcours passent (123 au total ; `2026-11-04-bijoux-visibles-mesures.json`) : 64 corps de boucle affichés et neuf anneaux de lèvre, erreur d’attache **0**, résidu peau **0**, pause pixel-identique, historique de forme exact, look et champs/réserves inchangés au bit près. Les six coiffures sont contrôlées sur le neutre déformé ; les huit autres visages sans cheveux. Les nouvelles créoles et pendantes sont aussi vérifiées aux tailles 60 et 150 %.

| Coiffure sur le neutre déformé | Corps affichés / contrôlés | Résidu maximal des sondes contre les cartes couvertes |
| --- | ---: | ---: |
| Sans cheveux, pixie, chignon | 4 / 4 par coupe | 0 mm |
| Carré court | 4 / 4 | 1,50 mm |
| Mi-long souple | 4 / 4 | 1,54 mm |
| Long lisse | 4 / 4 | 1,82 mm |

Le résidu de l’enveloppe élargie (flexions + fibres comprises) atteint 5,76 mm. Ces résultats ne constituent donc **pas** une certification de collision nulle avec les cheveux. Le moteur conserve la pièce et minimise le contact, conformément à la demande de supprimer le masquage. Les captures montrent aussi l’occultation normale par les mèches opaques.

La recherche est exécutée lors des changements de pose, pas à chaque frame. Les essais Node préliminaires ont mesuré environ 0,72 / 0,74 / 1,18 s pour ajuster deux pièces sur carré / mi-long / long lisse ; il ne s’agit pas d’une garantie de fluidité des curseurs dans le studio. Le filtrage des candidats avant lecture de l’alpha réduit ce coût ; un changement du métal ne déclenche plus l’ajustement.

React Doctor 0.9.14, local `--no-score --json --no-parallel` : zéro erreur, treize avertissements du workspace. Les anciens harness de contact/collections/physique vérifient désormais la visibilité sans condition et la peau ; les rapports historiques restent inchangés.

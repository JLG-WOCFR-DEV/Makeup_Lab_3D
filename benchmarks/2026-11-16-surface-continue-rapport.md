# Couvrance progressive et surface continue — 16 novembre 2026

## Diagnostic reproductible

Le dépôt et le prélèvement étaient limités à la région du calque sélectionné.
Une empreinte dont le centre est à la frontière n’écrivait aucun champ sur son
voisin. Le noyau du kabuki v1 (exposant 0,6) et les rechargements fréquents du
pinceau illimité renforçaient les aplats et leurs bords. Un long geste à réserve
finie seule masquait ce phénomène par son épuisement ; ce n’était pas un témoin
suffisant des gestes du Studio.

`tests/continuous-skin.test.ts` reproduit un balayage en 25 segments rechargés,
avec le vrai produit `fond-teint-dore` : rayon UV 0,07, pression 0,65, charge 0,7,
débit 0,8 et contact kabuki. La mesure porte sur la loi optique de composition
`1 − exp(−pigment × absorption)`, et non sur l’épaisseur ni la rugosité.

Au centre du balayage, la couverture pigmentaire passe de **60,48 % en v1 à
19,67 % en v2**. La progression mesurée en v2 est :

| Balayages identiques | Couverture pigmentaire au centre |
|---|---:|
| 1 | 19,67 % |
| 3 | 48,17 % |
| 5 | 66,56 % |

Le test vérifie la réponse optique cumulative attendue, sans imposer un plafond
artificiel. Les passages supplémentaires restent visibles. La fraction relative
au bord diminue également. Le test vérifie la continuité des deux côtés
d’une frontière et la conservation de la matière, pas seulement l’exécution.
Avant correction, la région voisine restait strictement vide.

## Modification

MakeupLook v0.16 ajoute `continuous-skin-v1`, `finite-brush-v2` et
`brush-contact-v2`. Le contrat détaillé figure dans `CONTINUOUS_SKIN_MODEL.md`.
Les modèles v1 et leurs résultats historiques sont préservés. Le dépôt partage
un budget entre les grilles ; l’estompe partage poids, libération et budget sur
GPU. La continuation saute la première empreinte déjà prise en compte.

## Qualification

Premier lot : TypeScript et **61 tests réussis** sur surface continue,
finite-brush-v1, pickup historique, projets, cache et capacité. Un second lot réussit **40 tests** (dont des tests communs) couvrant aussi les
contacts historiques, densités, film et continuation. La fixture de
bilan additionnait initialement deux fois le film (`mass` l’inclut déjà) ; la
correction porte sur la mesure du test, pas sur le solveur. Le premier essai
navigateur avait aussi un `flowEvents: []` invalide, corrigé en événement initial
désactivé avant l’essai archivé.

La preuve `scripts/continuous-skin-proof.ts` utilise le masque canonique v5 et
l’atlas adaptatif v4 à **1024²**, à une vraie frontière joue/teint. Les champs de
joue sont à 768² et ceux du teint à 512². Le GPU est comparé à une référence CPU
qui exécute les mêmes gestes.

| Mesure | Résultat |
|---|---:|
| Écart maximal CPU/GPU après dépôt | 1,68 × 10⁻⁸ |
| Écart maximal CPU/GPU après estompe/rejeu | 1,86 × 10⁻⁸ |
| Erreur du bilan après quatre estompes | 8,30 × 10⁻¹² |
| Régions effectivement déposées | joue et teint |
| Saut optique joue/teint, calque isolé | 16,86 points |
| Même empreinte en surface continue | 0 point sur le couple de pixels mesuré |
| Continuation immobile dépôt + estompe | champs et outil exacts |
| Réouverture `.makeup` | champs et outil exacts |
| Erreurs navigateur / GPU | 0 |

Le contrôle de frontière compose la même empreinte v2 avec et sans le groupe de
calques, isolant l’effet de continuité du changement de débit. Les deux pixels
adjacents de la frontière réelle passent à 16,08 % chacun dans la composition
8 bits. Ce zéro est celui du couple mesuré à cette quantification, pas une promesse
de continuité parfaite sur toutes les frontières ou tous les avatars.

Rapport brut : `output/continuous-skin-results/webgpu.json`. Cette preuve qualifie
WebGPU compute et sa référence CPU. Elle ne prétend pas qualifier à elle seule
les trois rendus Studio ni la ressemblance des six styles ; leurs captures et
parcours intégrés sont distincts. L’étude courante n’est ni lue ni modifiée.

Reproduction via Portly : construire avec
`node scripts/build-continuous-skin-proof.mjs`, servir temporairement
`node scripts/perf-static-serve.mjs 5362 output/continuous-skin-harness apps/web-studio/public`,
puis lancer `node scripts/continuous-skin-drive.mjs webgpu`.
Le pilote refuse les modes CPU/WebGL pour ne pas annoncer un contrôle qu’il
n’effectue pas. Le serveur de preuve doit être arrêté après usage.

## Contrôle complémentaire du cache

La preuve GPU inclut maintenant un cycle rejeu → annulation → rétablissement →
annulation, avec séchage jusqu’au tick 60 et restauration de checkpoints aux
frontières 1 et 7. Les écarts du rétablissement et des deux annulations sont
**strictement nuls**, réserves comprises (`report.history`).

Un échec initial du harness Studio annonçait une annulation non répétable. Le
journal et `lastReplay.reason` ont montré que la première commande n’avait pas
été exécutée : la préparation de shaders rendait `canMutate()` faux. La vérification
disponibilité précédait une attente de 100 ms et n’était plus vraie au moment de
l’action. Ce constat ne justifie aucune modification du cache ou du solveur ;
le harness doit recontrôler la disponibilité juste avant chaque action.

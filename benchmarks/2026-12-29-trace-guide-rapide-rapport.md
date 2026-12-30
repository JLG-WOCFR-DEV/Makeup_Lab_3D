# Tracé guidé rapide : `kernel-queue-v1` (29 décembre 2026)

Partie d'OP-25 qui ne dépend pas d'un avis : « accélérer le tracé guidé, qui prend jusqu'à 2 s pour Félin ; moins de 0,5 s ».

## Cause et correction

Le temps ne passait pas dans le calcul, mais dans les envois : une commande ouverte et fermée par empreinte de pinceau et par zone, soit 37 670 pour « Félin ». Les empreintes d'un même geste partent maintenant ensemble (`kernel-queue.ts`, 512 par envoi au plus). Le programme de la carte graphique, son pipeline et ses réglages restent les mêmes : aucun modèle, aucun format et aucune constante ne changent. Si une version de Three change de forme interne, la file se met de côté et chaque empreinte repart seule.

## Mesures

Appel du tracé, même script, Mac chargé (44 avant, 48 après) : ordre de grandeur, pas une mesure qualifiée.

| Modèle | Avant | Après |
|---|---|---|
| Naturel | 0,65 s | 0,14 s |
| Classique | 1,11 s | 0,24 s |
| Félin | 2,05 s | 0,29 s (0,55 s avec la fin du calcul graphique) |

## Contrôles

| Contrôle | État |
|---|---|
| Six études témoins, ancien moteur contre nouveau (`gpu-field-fingerprint`) | validé : mêmes bits, mêmes programmes |
| 48 gestes de pinceau, envoyés ensemble ou un par un (`stroke-width-drive`, `PART=gpu`) | validé : 0 cellule différente |
| Carte graphique contre processeur : densité, contact, pinceau, film, pigment, étalement, prélèvement | validé |
| Gestes produits par le guide, trois modèles | validé : identiques |
| Guide de liner, symétrie et zones | validé |
| `tests/kernel-queue.test.ts` | validé |
| Recette complète (30 décembre, Mac très chargé), 56 contrôles | validé en trois passages : 43 verts au premier. Les tests lents, coupés par leur délai, sont verts à la reprise. Les 12 autres sont verts sur une copie propre de `4f458b8` avec ce seul lot |
| Causes des 13 rouges du premier passage | page rechargée en cours de contrôle (8, sans doute par des fichiers modifiés au même moment), délais de test (1), valeur fausse jamais revue, cause non établie (4) |
| Mesure sous une charge de 4, téléphone | non exécuté |

Le contrôle « ombres du visage » mesurait parfois avant l'arrivée du filtre d'ombre, chargé à la demande : il attend maintenant ce chargement (`face-shadow-drive.mjs`), seuils inchangés.

## Essais écartés

- **Une boucle d'empreintes dans le programme** : aussi rapide, mais le compilateur réordonne les calculs et les derniers bits changent. Un ancien geste ne se rejouerait plus à l'identique.
- **Premier essai de la file** : les dernières cellules de certaines empreintes manquaient (écart de 0,012 sur le gloss), car Three tient à part le nombre de cellules lancées. Trouvé par la comparaison au bit près, corrigé, gardé par un test.

## Retour arrière

Dans `gpu-paint.ts`, remplacer `this.queue.compute` par `this.renderer.compute`, ou poser `queue.enabled = false`.

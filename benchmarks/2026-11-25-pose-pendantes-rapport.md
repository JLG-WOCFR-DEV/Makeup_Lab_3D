# Pose des pendantes et barre de versions — 25 novembre 2026

## Constat
La lecture du modèle est négligeable : la pose était bloquée par la recherche de contact (peau, mèches), synchrone.

## Changements, à résultat identique au bit près
- `contact-tree.ts` : arbre à plat et point le plus proche de Three, opération par opération (test sur 40 000 cas).
- `jewelry-collision.ts` : candidats par case de 1,5 mm (peau et mèches) remplis à la demande ; sonde perdante essayée en premier ; essais perdants interrompus ; arbres et poses réutilisés si toutes leurs entrées sont égales (valeur par valeur).
- `hair-jewelry-contact.ts` : un contact nul dont les sommets n'ont pas été réécrits n'est pas remesuré ; normales des seuls sommets déplacés.
- « Save version » (DialKit) masqué, hors clavier.

## Mesures (Chrome sans écran, M-series, 36 poses : 9 modèles × 1 ou 2 oreilles × 2 coupes, deux passages alternés)
| Blocage à la pose | Avant | Après |
|---|---:|---:|
| Médiane | 779 à 840 ms | 191 à 195 ms |
| Pire (goutte importée, deux oreilles, carré) | 2,6 s | 0,56 à 0,61 s |
| Tout premier bijou (goutte, carré) | 0,62 à 0,68 s | 0,43 s |

Charge du Mac 5 à 31 : seul l'écart alterné compte.

## Preuves
54 cas (deux coupes et sans cheveux) : poses, balancement, corrections de mèches et normales identiques bit à bit, référence `6434cc4`. Suite : 1 833 réussis, `zz-probe-lips` en échec connu ; 431 tests de bijoux.
Le vent des mèches est exclu de l'empreinte : son horloge varie d'un essai à l'autre (1e-14 s), y compris entre deux versions.

## Limites
Essayé sur le visage par défaut et les coupes carré/ondulé ; ni Safari, ni téléphone. Le premier bijou garde la construction de l'arbre de peau (environ 0,24 s) et du picking (0,1 s). La recherche reste synchrone.

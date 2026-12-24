# Cinq carrés (24 décembre 2026)

Demande : « oui, vas-y » (carré droit, français, plongeant, italien, micro, après la nuque de la bixie). Ni poussé ni mis en ligne.

## Ce qui est livré

Cinq coupes en vraies mèches, dans Cheveux. Aucune donnée de coiffure Epic. Les anciens carrés restent disponibles.

| Coupe | Forme | Mèches | Triangles |
|---|---|---|---|
| Carré droit | une ligne nette au menton, raie presque au milieu | 19 517 | 526 530 |
| Carré français | bas des lèvres, frange souple, texture ondulée | 19 472 | 643 062 |
| Carré plongeant | nuque courte et bombée, pointes longues devant | 19 443 | 558 736 |
| Carré italien | sous le menton, plein, raie de côté, ondulations larges | 19 519 | 665 610 |
| Micro-carré | à hauteur des lèvres, trait net, nuque rase | 19 304 | 425 806 |

- Un seul générateur, `scripts/hair-groom/falls.mjs`, réglé cinq fois dans `bob.mjs`. Il servira au lob.
- Nuque de la bixie : elle suit maintenant le cou de chaque visage (`CLOSE_NAPES`, `HAIR_BACK_FIT.close`). Écart médian : 23 → 9,7 mm sur Vivian, 23 → 9,3 mm sur Zuri.

## Contrôles

| Contrôle | État | Résultat |
| --- | --- | --- |
| Mèches sous la peau, neuf visages × six coupes (carrés et bixie) | validé | 0 point |
| Galerie, rechargement, retour au carré court, cinq carrés | validé | aucune erreur, carré court identique au pixel |
| Même coupe à chaque préparation, racines, frange, hauteur du trait | validé | `tests/hair-groom.test.ts`, 18 sur 18 |
| Pinceau au-dessus de la raie | validé | `tests/avatar-surface.test.ts` ; voir ci-dessous |
| Temps par image | non exécuté | charge du Mac de 20 à 50, il faudrait moins de 4 |
| Téléphone | non exécuté | |

## Raie et pinceau

La suite complète a trouvé un défaut : sur le carré italien, le pinceau passait entre les cartes invisibles, le long de la raie, et touchait le crâne. Les cartes commencent maintenant 14 mm de l'autre côté. Rayons verticaux qui atteignent le crâne, sur 567 : italien 74 → 10, plongeant 35 → 1, droit 37 → 8, français 19 → 0, micro 41 → 0. Les mèches affichées ne changent pas.

## Tests

Les tests de coupes dépassaient leur délai de 5 s quand le Mac est chargé. Rien n'a été retiré ni assoupli :

- ils passent dans `tests/hair-groom.test.ts`, joué dans la file « lents » qui existait déjà ;
- chaque coupe a deux tests au lieu d'un (reproductibilité, port) ;
- Node charge le générateur tel quel (`server.deps.external`) : réécrit par Vite, il coûtait environ cinq fois plus ;
- deux fonctions chaudes n'allouent plus. Les dix coupes dessinées gardent la même empreinte SHA-256 avant et après.

Durée d'un test, à charge comparable : 5,3 à 8,3 s avant, moins de 2 s après.

## Limites

- Petit jour au bord gauche de la frange du carré français, légère bosse à l'oreille sur le micro-carré, quelques cheveux isolés.
- Sur Aoi, le carré italien recule de 37 mm pour dégager le dos (9 mm sur le visage neutre).
- Images regardées seulement sur tête grise neutre ; les autres visages sont contrôlés par la mesure.

## Retour arrière

Retirer les cinq `atelier-bob*` de `HAIR_STYLES`, `STYLE_MOTION` et `STYLE_TO_GROUP`, et leurs entrées du manifeste local `atelier.json`. Pour la bixie seule : vider `CLOSE_NAPES`.

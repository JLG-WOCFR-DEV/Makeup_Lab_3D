# OP-22 : duvet en vrais poils (27 décembre 2026)

Demande : partir de la peau MetaHuman et l'améliorer, avec des poils visibles, un peu de moustache compris. Le duvet n'était qu'un voile lumineux : de près, aucun poil n'existait. `skin-vellus-v1` en ajoute de vrais. **Éteint par défaut. Aucune image n'a été regardée.**

## Où et comment

Réglage : étape Rendu, mode Avancé, Peau, « Duvet du visage · % ». Il règle le nombre, la longueur et la teinte.

- Zones : lèvre supérieure (la plus fournie, moins au creux du milieu), tempes, joues, mâchoire, menton, front et naissance des cheveux. Rien sur le nez, les lèvres ni les paupières.
- 17 à 33 µm d'épaisseur sur le visage (jusqu'à ~50 µm sur la lèvre supérieure), 0,9 à 6,5 mm de long selon la zone (1,8 à 4 mm sur la moustache). Teinte tirée de celle des sourcils, plus claire sur le visage, plus marquée sur la moustache ; plus foncée sur peau foncée.
- La peau elle-même ne change pas : ni texture, ni attribut ajouté.
- De loin (plus de 0,3 mm de peau par pixel), les poils s'effacent et le voile existant reste.
- Le module n'est pas chargé tant que le réglage est à zéro.

Densités, longueurs et teintes sont des choix visuels, pas des mesures.

## Résultats

| Contrôle | Résultat |
|---|---|
| Neuf visages, 7 763 à 11 426 poils, prêts en 0,3 à 0,5 s | validé |
| Écart en gros plan de la bouche, à 50 %, deux lumières (après renforcement de la moustache) | 7 à 14 niveaux en moyenne, 23 à 38 au plus fort (avant : 5 à 6, 14 à 21) |
| Vue de face, visage entier | aucun écart |
| Réglage à zéro : image d'origine au bit près, aucun shader créé | validé, neuf visages |
| Racines sur la peau, expression forte (jusqu'à 6,2 mm de trajet) et visage reformé | validé, écart de 0,0001 mm |
| Préférence mémorisée, valeur abîmée, changement de visage, vue en fil de fer | validé |
| Tests (`tests/skin-vellus.test.ts`), types (`tsc --noEmit`), budget (`check:performance`) | validé (5/5, 679 Ko initiaux, 29 pipelines) |
| Coût à 100 %, 1080p (au plus 0,8 ms), charge du Mac de 6,1 à 4,8 (indicatif) | bouche +0,72 ms (bruit 0,01), face +0,36 ms (bruit 0,05), yeux +0,61 ms (bruit 0,40) |
| Série précédente avant renforcement (charge 3,9 à 2,3) | validé de face (+0,21 ms, bruit 0,05) et yeux (+0,33 ms, bruit 0,08) ; bouche +0,46 ms (bruit 1,33) |
| Recette, 15 contrôles liés (avant renforcement) | validé |
| Recette complète, téléphone réel | non exécuté |
| Avis sur l'image | retour 1 (« moustache trop discrète à 50 % ») appliqué ; nouvel avis attendu |

Retours corrigés :
- Sur les peaux foncées, les poils ressortaient plus clairs que la peau, donc cendrés. La teinte suit maintenant la clarté de la peau.
- La moustache jugée trop discrète à 50 % a été renforcée (densité, longueur, épaisseur et pigment sur la lèvre supérieure seulement ; les joues restent fines).

## Limites

- Le maquillage ne colore pas encore ces poils : une poudre ou un fond de teint ne s'y dépose pas.
- Ils ne projettent pas d'ombre sur la peau.
- Le contrôle des racines relit les données envoyées au shader, pas l'image.

## Refaire, revenir en arrière

`PART=vellus node scripts/skin-closeup-drive.mjs`, et `PART=cost COST=vellus` pour le coût, charge sous 4.

Retour arrière : réglage à 0 %. Pour retirer le lot : `skin-vellus.ts`, son test, `syncVellus()` dans `studio.ts` et le réglage associé.

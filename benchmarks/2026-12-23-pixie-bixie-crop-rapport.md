# Pixie, bixie et crop texturé (23 décembre 2026)

Demande : « oui, commence par bixie, pixie et crop texturé ». Rien n'est commité ni mis en ligne.

## Ce qui est livré

Trois coupes en vraies mèches, dans Cheveux, groupe Courts. Aucune donnée de coiffure Epic. Les anciennes coupes restent.

| Coupe | Forme | Mèches | Triangles | Fichier |
|---|---|---|---|---|
| Pixie balayée | raie de côté, frange longue vers la tempe, oreille dégagée, nuque effilée | 19 197 | 294 162 | 1,04 Mo |
| Bixie | dessus en volume, haut de l'oreille couvert, nuque au ras du cou | 19 620 | 410 180 | 1,39 Mo |
| Crop texturé, côtés fondus (mixte) | dessus haché vers l'avant, petite frange, dégradé | 19 480 | 214 290 | 0,80 Mo |

La coupe courte bouclée compte 764 848 triangles : les trois nouvelles sont plus légères.

Le générateur commun, `scripts/hair-groom/layers.mjs`, servira aux coupes étagées suivantes. `swept.mjs` règle la pixie et la bixie.

## Contrôles

| Contrôle | État | Résultat |
| --- | --- | --- |
| Mèches sous la peau, neuf visages × trois coupes | validé | 0 point |
| Mouvement puis repos, forme du visage puis retour | validé | 0 écart au retour |
| Galerie, rechargement, retour au carré court | validé | aucune erreur, carré court identique au pixel |
| Frange et yeux | validé | aucun point devant le milieu du visage sous le haut de l'œil |
| Coupe déterministe, racines sur le crâne | validé | `tests/hair-strands.test.ts`, 15 sur 15 |
| Types, lint, budget | validé | JS initial 796 962 / 800 000 o, total 1 937 964 / 1 940 000 o, 42/42 pipelines |
| Suite complète | validé avec réserve | voir ci-dessous |
| Temps par image | non exécuté | charge du Mac de 30 à 140 pendant ce lot, il faudrait moins de 4 |
| Téléphone | non exécuté | |

Suite complète, avec un délai de 60 s en ligne de commande (configuration inchangée) : onze parts sur douze passent. La première a été coupée à 8 min pendant les tests de bijoux et signalait déjà un fichier en échec, dont le nom n'est pas resté dans le journal. Rejoués à part, ses 17 autres fichiers (238 tests) et les 534 tests de bijoux passent tous. Cet échec isolé n'a pas été reproduit ; sa cause reste inconnue, la charge du Mac étant une piste.

## Limites

- Sur les visages au cou plus fin (Vivian, Zuri), les pointes de nuque de la bixie restent à 23 mm du cou en médiane, contre 7 mm sur le visage neutre.
- L'épi garde quelques petites boucles dressées en silhouette, surtout sur la bixie.
- Les images n'ont été regardées que sur la tête grise neutre ; les autres visages ne sont contrôlés que par la mesure.

## Retour arrière

Retirer les trois identifiants `atelier-pixie`, `atelier-bixie`, `atelier-textured-crop` de `HAIR_STYLES`, `STYLE_MOTION` et `STYLE_TO_GROUP`, et leurs entrées des manifestes locaux.

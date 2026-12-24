# Ombres des vraies mèches et coupe courte bouclée (23 décembre 2026)

Demande : « oui, corrige les blocs d'ombre puis fais la coupe courte / trouve moi une vingtaine de coupe, du classique au moderne. la plupart pour femme. » Rien n'est commité ni mis en ligne.

## Ce qui est livré

- **Blocs d'ombre** `strand-shadow-v1`. Ils venaient de l'ombre des cheveux sur eux-mêmes, pas de l'ombre de la tête comme l'annonçait le rapport précédent. La carte passe à 1024², sa lecture est continue, et l'ombre s'adoucit avec la distance. Elle est lue aux sommets des mèches : par pixel, elle coûtait trois fois plus et laissait encore voir des cases sur la nuque.
- **Coupure nette entre clair et noir** `hair-volume-cone-v1`. Elle venait de la lumière d'ambiance, mesurée sur une seule ligne par direction ; elle l'est maintenant sur neuf.
- **Coupe** « Courte bouclée, nuque dégradée » (Cheveux, groupe Courts) : `scripts/hair-groom/curly-crop.mjs`, 19 880 mèches, 2,45 Mo, 764 848 triangles. `scripts/prepare-atelier-hair.mjs <coupe> [--install]` prépare maintenant n'importe quelle coupe dessinée.
- **Liste** `CATALOGUE_COUPES.md` : 22 coupes à dessiner, dont 19 pour femme, avec sources, difficulté et ordre proposé.

Les coiffures en cartes gardent leur rendu : le carré court affiché après chaque coupe dessinée est identique au pixel.

## Contrôles

| Contrôle | État | Résultat |
|---|---|---|
| Mèches sous la peau, 9 visages, deux coupes | validé | 0 ; queue : 0 point dans le dos ou le t-shirt |
| Mouvement puis repos, forme du visage puis retour | validé | 0 pixel d'écart au retour |
| Galerie, rechargement, WebGPU et repli CPU | validé | aucune erreur |
| Types, lint, budget | validé | JS initial 796 881 / 800 000 o, total 1 937 815 / 1 940 000 o, 42/42 pipelines |
| Tests | validé avec délai allongé | voir ci-dessous |
| Coût de l'ombre en 1080p, M4 | à confirmer | +0,9 à +1,9 ms par image (18,4 → 20,3 ms au plus fort), charge du Mac de 7 à 8 ; il faudrait moins de 4 |
| Téléphone | non exécuté | |

Mes premières mesures de coût (+1,5 à +2,4 ms) étaient trop basses. Refaites à charge plus faible, elles donnaient +2 à +10 ms pour la lecture par pixel, d'où le passage aux sommets.

Suite complète : sous une charge de 20 à 30, 16 tests ont dépassé leurs 5 s et un tiers a été coupé par Portly, sans échec d'assertion. Les fichiers concernés et ce tiers ont été rejoués et passent, avec un délai de 60 s en ligne de commande ; la configuration n'a pas changé. La lecture aux sommets est arrivée après cette suite : les tests des cheveux, les types, le lint, le budget et les parcours du studio ont été refaits ensuite, pas la suite entière.

## Limites

- En 1080p, une coupe en vraies mèches prend 15 à 20 ms par image sur ce Mac chargé : elle peut passer sous 60 images par seconde.
- En très gros plan, des points de follicule restent visibles à côté des petites mèches de nuque.
- La mesure de lumière d'ambiance dure 0,3 à 0,9 s à l'ouverture d'une coupe, hors du fil principal.
- La lisière du front de la queue reste un peu régulière.

## Retour arrière

Ombres : passer `ribbons` à faux dans le matériau des mèches (`avatar-hair.ts`) et retirer `shadowSize`. Ambiance : retirer `STRAND_VOLUME.cone`. Coupe : retirer `atelier-curly-crop` de `HAIR_STYLES` et des manifestes locaux.

# Base de connaissances maquillage

Cette base sert à améliorer les maquillages par défaut du studio (les recettes de `apps/web-studio/src/data/look-templates.json`). Elle a été constituée le 23 novembre 2026 à partir de tutoriels de maquilleurs, de sites de marques, de la presse beauté et d'articles sur les tendances des réseaux. Elle rassemble aussi les leçons tirées des retours de l'utilisateur.

## Contenu

| Fichier | Contenu |
| --- | --- |
| `teint.md` | Préparation, fond de teint, correcteur, anticernes, poudre, contour, bronzer, blush, enlumineur |
| `yeux.md` | Carte des zones, dégradés, smoky, halo, cut crease, liner, ras inférieur, mascara, formes d'œil, œil ouvert ou fermé |
| `levres-sourcils.md` | Rouge plein, crayon, overline, couches, lèvres dégradées, lip combo, gloss ; repères et traits des sourcils |
| `styles-carnations.md` | Les six styles du studio, trois styles candidats, adaptation aux carnations et tableau des teintes |
| `lecons.md` | Défauts constatés dans le studio, leur cause et la règle qui en sort |
| `regles.json` | Les règles transformées en contrôles |
| `etalonnage.md`, `calibration-recettes.json` | Effet mesuré de chaque teinte sur quatre carnations, et les recettes d'une étape qui le produisent |

Chaque fiche donne ses sources (URL) et signale les points où elles se contredisent. Les chiffres marqués « déduit », « dérivé » ou ⚙ ne viennent pas des sources : ce sont des valeurs de départ, à calibrer.

## Utilisation

1. **Avant de modifier une recette**, relire `lecons.md` et la fiche de la zone concernée.
2. **Lancer le contrôle des recettes :** `npx vitest run tests/makeup-rules.test.ts`, via Portly. Il vérifie les règles marquées `auto` sur la géométrie des chemins, en coordonnées canoniques et sur le masque des nouvelles études :
   - couverture des lèvres et des commissures ;
   - gloss au centre et posé en dernier ;
   - crayon de lèvres posé avant le rouge ;
   - symétrie ;
   - départ et queue des sourcils ;
   - aile du liner tracée œil ouvert et bien orientée ;
   - ordre du teint et du mascara ;
   - placement du contour, du blush et du bronzer ;
   - règles propres à certains styles.

   Une règle `obligatoire` en écart fait échouer le test. `MAKEUP_RULES_REPORT=<fichier>` écrit le détail de chaque contrôle.
3. **Vérifier au rendu :** `scripts/look-templates-drive.mjs` mesure des sites précis sur les captures. Pour les lèvres, ce sont les commissures, l'arc et le bord inférieur. Les règles marquées `rendu` (teinte par rapport à la peau, gris sur peau foncée, dégradé sans palier) ne sont pas encore automatisées.
4. **Après un retour de l'utilisateur**, ajouter une leçon à `lecons.md`. Si elle se vérifie, ajouter aussi une règle à `regles.json`.

## Limites

- Le contrôle géométrique est une condition nécessaire, pas une preuve. Il ne tient compte ni de la réserve du pinceau, ni du prélèvement de l'estompeur, ni de la déformation du visage, ni de la couleur rendue.
- Les vidéos n'ont pas été regardées : la collecte s'appuie sur des pages écrites et sur des résumés de tutoriels et de tendances.
- Plusieurs sources de référence étaient inaccessibles (MasterClass, Net-a-Porter, Essence, Vogue SG). Il manque des citations directes de spécialistes des peaux foncées comme Sir John, Sam Fine ou Danessa Myricks.
- Ces règles sont des conventions de métier, pas des mesures. Le goût de l'utilisateur prime.

# Peau périphérique limitée au domaine affiché — 21 novembre 2026

Correction du défaut A2 relevé par la revue Astra (`BILAN_ROADMAP_2026-11-21.md`, § 6).

## Défaut

Le masque `p1-regions-v6` attribue à `outerSkin` tout le rectangle de l'îlot (1/8 × 1/8 de l'atlas). Le fragment de la peau n'y lit que les points natifs du domaine `outerSkinUV` : bande latérale `u < 0,30` ou `u > 0,70` avec `0,29 < v < 0,76`, puis mâchoire et cou. Le budget du pinceau, le dépôt, l'estompe et l'étalement suivent le masque : une empreinte posée près d'une limite déposait donc du pigment dans des cellules que rien n'affiche.

## Correction : `outer-skin-v2`, masque `p1-regions-v7`, MakeupLook v0.20

- `inOuterSkinDomain()` réunit la condition du domaine natif, partagée par `outerSkinUV()` et le fragment de `avatar-surface.ts`. `inOuterSkinIsland()` en est l'inverse sur l'îlot.
- Le masque `p1-regions-v7` reprend les régions de v6. Une cellule de l'îlot n'y appartient à `outerSkin` que si son centre est dans ce domaine. Cette règle est appliquée par le classificateur point par point et par la classification par lignes, avec les mêmes bits.
- Au 1024², aucune autre cellule ne change de région. Le masque v6 est inchangé.
- La tuile `outerSkin` à 2048 passe de 256 × 256 à 256 × 182 cellules : `OUTER_SKIN_V2_CELLS` donne 46 592 cellules, contrôlées contre `regionGrid`.
- Le premier contact périphérique d'une étude v0.16–v0.18 produit maintenant une v0.20 avec le masque v7 (`outerSkinLook`). Une étude v0.19 garde le masque v6 et son rejeu, sans aucune migration implicite. Le schéma `makeup-look.v0.20.schema.json` exige v7, et le parseur refuse les mélanges v0.20/v6 et v0.19/v7.
- Tous les promoteurs, contrôles de capacité, clés de cache (`boundaryKeys` inclut la version du masque) et limites d'archive acceptent v0.20 comme v0.19.
- Aucun shader, attribut, solveur ni constante versionnée n'est modifié. Les noyaux GPU lisent le même tampon `cells`, construit depuis le masque.

## Mesures

Le dépôt synthétique de la revue utilise un rayon de 0,007, centré au point natif (0,299 ; 0,528), au bord latéral. Il est fait sur le moteur CPU de référence.

| Format | Pigment total déposé | Part hors du domaine affiché | Pigment visible |
| --- | ---: | ---: | ---: |
| v0.19, masque v6 | 2,6403 | 45,4 % | 1,4411 |
| v0.20, masque v7 | 1,4410 | 0 % | 1,4410 |

La quantité visible est inchangée. Le pigment qui se perdait reste désormais sur le pinceau.

## Preuves

- `tests/outer-skin-domain.test.ts` contrôle quatre points.
  - Masque : v7 = v6 moins les cellules invisibles, aucune cellule v7 invisible, et la table de cellules correspond à la grille.
  - Pigment invisible : plus de 30 % en v0.19, 0 en v0.20.
  - Formats : refus des mélanges, et aucune promotion d'une v0.19.
  - Points témoins : aller-retour sur les deux lobes, le cou et la mâchoire.
- `tests/outer-skin.test.ts` construit maintenant son atlas avec la version de masque du look.
- `scripts/profile-paint-drive.mjs`, dans le vrai studio sur WebGPU avec un profil vierge servi par Portly, peint les deux lobes, le cou et le dessous du menton. Le pigment est visible à chaque angle (278 à 288 pixels modifiés). L'export est en v0.20, et l'import restitue les 16 gestes.

## Limites

- Le fragment donne aussi la priorité aux coordonnées du visage et du cou, qui dépendent de chaque avatar (`facePaintValid`, `neckPaintValid`). Les cellules de l'îlot dont le point natif est déjà couvert par ces coordonnées sur un avatar donné restent dans le masque, qui est indépendant de l'avatar. Ce cas n'a pas été mesuré.
- Une étude v0.19 enregistrée conserve le comportement v6 pour ses nouveaux gestes périphériques, conformément à la règle de non-migration.
- Le banc CPU/GPU `density-qualification` n'a pas été relancé sur v7.

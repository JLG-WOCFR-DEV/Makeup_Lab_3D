# Lot 5.2 — Qualité visuelle : règle automatique des bords durs — 28 novembre 2026

Demande : `ROADMAP_2026-11-28.md`, L5.2. Seul le premier élément est fait : une règle automatique de netteté et des règles mesurées pour le blush et les lèvres. Les nouveaux modèles de rendu (paillettes, mascara v2, ménisque, SSS, mapping bijectif) restent ouverts, faute de temps pour les versionner et les qualifier au pixel.

## Mesure `makeup-edges-v1` (`scripts/makeup-edges.mjs`)

- Entrée : les captures que `look-templates-drive.mjs` écrit déjà au même cadrage, `<style>…-<détail>-<pose>.png` (maquillé) et `<style>…-etapes/00-nu-<détail>-<pose>.png` (peau nue). Aucune nouvelle capture n'est nécessaire, et un décodeur PNG sans dépendance suffit.
- Calcul : passage en CIELAB, moyenne 3 × 3 pour que pores et fibres ne comptent pas comme des bords, puis carte ΔE76 entre les deux images.
  - `amplitude` : 99e centile de ΔE, c'est-à-dire l'intensité perçue du maquillage. Le 95e centile, essayé d'abord, diluait un maquillage localisé comme le contour.
  - `band` : pixels entre 25 % et 75 % de l'amplitude, soit les transitions.
  - `widthPx` : largeur médiane d'un passage de 50 % de l'amplitude.
  - `hard` : part de la bande dont la largeur locale est inférieure à 2 pixels.
- Sous 3 ΔE d'amplitude, aucune transition n'est jugée.

## Règles (`knowledge/maquillage/regles.json`, `scripts/makeup-color-rules.mjs`)

| Règle | Sévérité | Critère | Portée |
| --- | --- | --- | --- |
| `nettete.bords-fondus` | conseil | `hard` ≤ 8 % | yeux et joues ; lèvres et styles graphiques (`old-hollywood`) exclus |
| `joues.blush-perceptible` | conseil | ΔE99 ≥ 3 | joues, si la recette pose un `blush-` |
| `levres.couleur-perceptible` | conseil | ΔE99 ≥ 5 | lèvres, si la recette pose un `rouge-` ou un `lipstick-` |

Les seuils sont des conseils. Ils sont calibrés sur les captures existantes, pas sur un jugement d'expert.

## Calibration et résultats

Séries existantes : `look-templates-tous-v021-2026-11-21` (Neutre), `regles-couleur-2026-11-23/v11-{makeup-neutral, asha, zuri}`, balayage `contour-2026-11-23/sweep-*`.

| Cas | Bords durs | Transition médiane |
| --- | ---: | ---: |
| Yeux fondus (smoky, latte, soft glam, douyin), quatre visages | 0 à 5,6 % | 9 à 18 px |
| Liner graphique Old Hollywood (exclu, référence de bord net voulu) | 10,4 à 11,8 % | 18 à 21 px |
| Lèvres (contour net voulu, hors règle) | 0,3 à 8,8 % | 4 à 10 px |
| Contour des joues, balayage A à D, trois visages | 0 à 1,9 % | 5 à 7,5 px |
| Synthétique : disque à bord net / même disque fondu sur 24 px | > 50 % / < 8 % | rapport > 3 |

`makeup-color-rules.mjs` sur les quatre séries : 426 contrôles. Les nouvelles règles passent toutes. Les 7 écarts obligatoires restants sont antérieurs à ce lot et sont décrits dans `benchmarks/2026-11-23-regles-couleur-rapport.md`.

Constat : le blush du soft glam est à la limite (ΔE99 de 3,1 à 4,5 sur Neutre, 3,4 sur Asha, pour un seuil de 3). Celui du clean girl est à 3,5–5,6 ; celui du douyin, à 8,5–16. Le latte n'a pas de blush (bronzer seul) et ses joues ne changent que de 1,4 ΔE.

## Vérifications

- `tests/makeup-edges.test.ts` (3 tests) : relecture exacte d'un PNG écrit, bord net signalé et version fondue acceptée, absence de jugement sans maquillage.
- `tests/makeup-rules.test.ts` relancé et réussi. `look-templates.json` n'est pas modifié.

## Limites et laissé ouvert

- La mesure est en pixels de capture. Elle dépend du cadrage et de la densité du pilote, qui sont fixes aujourd'hui. Une conversion en millimètres de peau demanderait l'échelle du cadrage.
- Un léger décalage entre les deux captures (pose, mèches) créerait de faux bords. Le pilote fige pose et mouvements, mais rien ne le vérifie ici.
- Pas encore traités : règle pour l'enlumineur, paillettes et micro-nacres directionnelles (nouveau modèle de rendu versionné), mascara v2 racine-zigzag-pointes (nouveau modèle de contact versionné, voir `lecons.md`), adaptation des styles à la forme des yeux (classement seul aujourd'hui), ménisque lacrymal et SSS, prototype de mapping UV1 bijectif.

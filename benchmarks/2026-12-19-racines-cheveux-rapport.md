# Racines foncées réglables — `hair-root-v1` (19 décembre 2026)

Demande de l'utilisateur, d'après l'éditeur d'Humanoit (`2026-12-19-humanoit-cheveux-pistes.md`, piste 1). Trois réglages dans « Cheveux », désactivés par défaut :

| Réglage | Valeurs | Défaut | Mode |
|---|---|---|---|
| Racines · longueur en mm | 0 à 100 | 0 (aucune racine) | Simple |
| Racines · couleur | les sept teintes naturelles | Brun | Simple |
| Racines · fondu en mm | 4 à 60 | 20 | Avancé |

La racine n'est jamais colorée, même si les longueurs le sont. Elle reste quand on change de teinte ; « Valeurs des cheveux » la retire. C'est un réglage de rendu, hors look et hors projet. Il rejoint la préférence existante `makeup-lab.hair-color.v1`, et une préférence enregistrée avant ce lot se relit sans racine.

## Fonctionnement

- `hair-roots.ts` calcule la distance au cuir chevelu de chaque sommet, le long de la mèche. Elle est rangée dans le canal w de `hairLock`, libre jusqu'ici : aucun tampon de sommet ni texture en plus. Les fibres et les petits cheveux de lisière la reprennent au point exact de leur carte.
- La racine d'une carte est son côté « V minimal ». Le canal racine-pointe des atlas le confirme pour 99,5 % au moins des cartes lisibles sur 19 coupes ; pour le carré court, le contraste de l'atlas ne permet de juger que 288 cartes sur 1 145 (94 %).
- `long-messy` est faite de 37 178 fragments sans sens constant. La racine y est l'extrémité la plus proche du crâne, avec une longueur estimée à trois fois l'altitude. C'est une approximation.
- Le shader fond les deux pigments sur √σa. La limite varie de ± 16 % par mèche et de ± 7,5 % par brin. Ces amplitudes sont des choix visuels.
- Le réglage agit avec `hair-shading-v13` et suivants.

## Vérifications

Mesures sur deux bundles figés : `1d1cb8e`, puis `1d1cb8e` avec ce lot seul.

| Contrôle | Résultat |
|---|---|
| Longueur 0 identique à l'ancien rendu (5 coupes × 3 vues, 990 000 px par vue) | **14 vues à 0 pixel d'écart ; carré court de face : 1 pixel à 1/255** (plancher du banc : 0) |
| Racine activée puis remise à 0 | 0 pixel d'écart sur les 15 vues |
| Aucune peau modifiée (30 mm) | 0 pixel changé là où les cheveux n'ont aucun effet, sur les 15 vues |
| Effet, Platine avec racine brune de 30 mm | zone changée : luminance 91–181 → 48–89 |
| Réglages dans l'interface, bureau et mobile | validé : préférence ancienne relue, rechargement, changement de teinte, remise à zéro, cibles de 44 px, 0 erreur |
| Tests cheveux, sourcils et réglages (40 fichiers) | 333 / 333, après correction d'un contrôle faux de mon propre test |
| Types, format | validés sur le contenu exact du lot |
| JS initial / total gzip | 787 442 → 789 242 / 800 000 o ; 1 920 001 → 1 921 812 / 1 940 000 o |
| Pipelines au chargement | 41 / 42, inchangé |
| Préparation au chargement d'une coupe | 6 à 15 ms ; 61 ms pour `long-messy` |
| Image 1080p, carré court | 8,9 ms avant, 8,9 ms à 0 mm, 9,0 ms à 30 mm — **indicatif**, charge du Mac 5,0 au lieu de 4 au plus |

Le critère « longueur 0 identique au pixel » n'est donc pas strictement atteint, à un pixel près et d'un seul niveau.

## Limites

- La longueur est exacte le long de la géométrie, pas mesurée à l'écran. Aucun jugement visuel n'a été fait : les captures n'ont été lues que par un script.
- Une carte qui commence dans une couche du dessus compte son écart au crâne (médiane 2,5 à 7 mm, hors chignon), sans connaître son vrai trajet dessous.
- Le cuir chevelu garde la teinte des longueurs, conformément au critère « aucune peau modifiée ».
- Les touches de curseur très rapides (15 ms) en perdent quelques-unes ; c'est déjà le cas du curseur Mélanine.
- Non exécuté : téléphone physique, repli `?paint=cpu`, suite de tests complète.

## Retour arrière

Mettre la longueur à 0 suffit à l'usage. Pour retirer le code : annuler le commit du lot (`hair-roots.ts`, `hair-color.ts`, `hair-shading.ts`, `avatar-hair.ts`, `RenderDials.tsx`, `render-detail.ts`, `tests/hair-roots.test.ts`). Les préférences enregistrées restent lisibles par l'ancien code, qui ignore les trois champs.

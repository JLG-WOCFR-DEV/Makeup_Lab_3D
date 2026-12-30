# OP-36, étape 3 · Un sourire sans gencive (`open-smile-v2`)

**Résultat : au sourire plein, la gencive reste cachée sur les neuf visages.** Sur Zuri, elle passe de 62 % à 1 % de la surface d'émail visible. Rien ne change dans l'interface : même scène « Grand sourire », même curseur « Dents visibles ».

## Ce qui change

- Le premier sourire donnait le même réglage à tout le monde. Or la lèvre du haut découvre plus ou moins de gencive selon le visage : chacun a maintenant le sien (`OPEN_SMILE`, `scripts/face-motion/channels.mjs`).
- En général, la lèvre du haut monte moins et les coins sont un peu moins tirés. Sur quatre visages, la lèvre du bas descend un peu plus, pour garder autant d'émail.
- Le contrôle reconnaît la gencive à sa **couleur**, hors navigateur comme à l'écran. L'ancien la prenait pour de la dent.
- Fichiers `open-smile-v2.json`, 190 à 231 Ko. Les fichiers de la v1 restent sur le disque, inchangés.

## Mesures

Les bornes sont celles de la v1, jamais élargies : gencive et dents du bas à 4 % de l'émail au plus, 5,5 mm d'incisives au moins, aucune dent dans une lèvre. Les 5,5 mm ne comptent plus que l'émail, donc la borne est plus stricte qu'avant.

| Visage | Gencive à l'écran, v1 → v2 | Gencive calculée | Incisives | Largeur, v1 → v2 |
|---|---|---|---|---|
| Neutre | 10 % → 2,9 % | 3,4 % | 5,6 mm | 57 → 55 mm |
| Vivian | 17 % → 1,9 % | 3,0 % | 6,8 mm | 57 → 56 mm |
| Aoi | 21 % → 0,9 % | 3,4 % | 5,8 mm | 60 → 54 mm |
| Lani | 1 % → 1,5 % | 3,8 % | 5,8 mm | 54 → 54 mm |
| Zuri | **62 % → 1,0 %** | 2,8 % | 5,8 mm | 59 → 56 mm |
| Aera | 10 % → 2,1 % | 3,9 % | 6,4 mm | 52 → 51 mm |
| Asha | 9 % → 2,4 % | 3,7 % | 5,6 mm | 59 → 56 mm |
| Ada | 11 % → 2,4 % | 3,0 % | 5,6 mm | 55 → 54 mm |
| Tuya | 20 % → 1,2 % | 3,9 % | 5,6 mm | 57 → 52 mm |

Ce qui reste est surtout la pointe de gencive entre deux dents. La colonne « à l'écran » compte un peu différemment en v1 (gros plan 1080p) et en v2 (900p) ; le classement et l'ordre de grandeur sont les mêmes.

| Contrôle | Résultat |
|---|---|
| Dent qui traverse une lèvre, à 25, 50, 75 et 100 % | aucune ; le témoin est bien détecté |
| Peau retournée sur elle-même | aucun triangle, neuf visages |
| Dents du haut à l'écran | 10 649 à 15 953 pixels (borne : 10 000) |
| Repos comparé à un studio sans ce sourire | identique au bit près, neuf visages |
| Shaders ajoutés ; retour au repos | 0 ; 0/255 |
| Émail des dents rejoué sur Aoi, Zuri et Lani | validé |
| Curseur, scène, pinceau, relâchement, fichier absent | validé, bureau et mobile |
| Scènes et pose tenue ; plis d'expression (Neutre, Zuri) | validé |
| Rouge mat et gloss avec l'émail (Zuri) ; repli processeur (Neutre) | validé |
| Tests rapides et lents du projet | sans échec (24 et 5 fichiers repris, Mac chargé) |
| Budget | 695 036 o au démarrage, 1 859 566 o au total, 29 pipelines |

Une première version d'Aoi montrait 9 554 pixels de dents, sous la borne. Je l'ai refaite plutôt que d'abaisser la borne.

## Limites

- **Non exécuté** : avis d'une personne sur le naturel du sourire, vrai téléphone, durée d'ouverture (Mac trop chargé).
- Lani garde des dents du bas un peu visibles : 6,9 % de l'émail à l'écran, 3,5 % au calcul (3,1 % en v1).
- Le sourire de Tuya et d'Aoi est 5 à 6 mm moins large qu'avant.

Contrôles : `CHECK=1 node scripts/prepare-open-smile.mjs`, `scripts/open-smile-drive.mjs`, `tests/open-smile.test.ts`.

Retour arrière : annuler le commit ; le studio relit alors les fichiers v1, toujours présents.

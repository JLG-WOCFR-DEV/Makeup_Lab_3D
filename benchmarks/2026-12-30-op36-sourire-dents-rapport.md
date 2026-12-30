# OP-36, étape 1 · Un sourire à dents visibles (`open-smile-v1`)

**Résultat : le visage sait sourire en montrant ses dents du haut, sur les neuf visages.** Mode Shooting : nouvelle scène « Grand sourire » et curseur « Dents visibles » dans « Tenir une pose ». Rien ne change au repos ni pendant qu'on peint.

## Ce qui est nouveau

- Un 17e mouvement cuit depuis le rig d'Epic déjà sur le Mac : coins de la bouche tirés, lèvre du haut relevée, lèvre du bas au ras des dents, joues levées. Les seize mouvements existants et leurs fichiers ne changent pas.
- Un fichier par visage, `open-smile.json`, environ 230 Ko, lu avec les autres mouvements. S'il manque ou s'il est abîmé, le curseur et la scène disparaissent et le reste marche comme avant.
- À mesure que ce sourire monte, il efface le sourire lèvres closes, la parole et la moue, pour ne jamais tirer deux fois sur les lèvres. Les plis d'expression le comptent comme un sourire plein.
- Il ne se montre qu'en outil Rotation et cède au pinceau avant le premier dépôt, comme les autres scènes.
- La cuisson est partagée avec `prepare-face-motion.mjs` (`scripts/face-motion/bake-face.mjs`) ; recalculés, les neuf anciens fichiers sont identiques (`CHECK=1`).

## Mesures

| Contrôle | Résultat |
|---|---|
| Incisives découvertes, neuf visages (hors navigateur) | 6,0 à 7,4 mm |
| Largeur du sourire où une dent se voit | 52 à 60 mm |
| Dent qui traverse une lèvre, à 25, 50, 75 et 100 % | aucune ; le témoin (dents avancées de 15 mm) est bien détecté |
| Dents du bas | 3 % des dents du haut au plus (Lani) |
| Gencive | **corrigé après coup, voir plus bas** : elle se voit au sourire plein |
| Peau retournée sur elle-même | aucun triangle, neuf visages |
| Pixels de dents du haut à l'écran (gros plan 1600×900) | 14 600 à 17 769, contre 0 au repos |
| Repos comparé à un studio sans ce sourire | identique au bit près, neuf visages |
| Shaders ajoutés en souriant, retour au repos | 0 ; 0/255 |
| Curseur, scène, pinceau, relâchement, fichier absent | validé, bureau et mobile |
| Repli CPU | validé sur Neutre |

Rejoués sans échec : tests rapides et lents du projet, scènes et pose tenue (bureau), plis d’expression et duvet (Zuri). Budget tenu : 694 545 o au démarrage, 1 858 037 o au total, 29 pipelines.

Contrôles : `CHECK=1 node scripts/prepare-open-smile.mjs`, `scripts/open-smile-drive.mjs` (`PART=face,ui`), `tests/open-smile.test.ts`, `tests/face-scenes.test.ts`.

En ligne depuis le 30 décembre (`1798647292-246f`), présent sur les neuf visages avant l'envoi.

## Correction : la gencive se voit au sourire plein

Ce rapport annonçait 3 % de gencive au plus. C'était faux : le contrôle comptait comme « dent » toute la rangée du haut de l'atlas, qui contient aussi de la gencive peinte. Recomptée par sa couleur, à l'écran, en part de l'émail visible :

| Curseur « Dents visibles » | Huit visages | Zuri |
|---|---|---|
| 100 % (la scène « Grand sourire » y monte) | 1 à 21 % | 62 %, environ 2 mm au milieu, 4 mm par endroits |
| 75 % | 0 à 4 % | 17 % |
| 50 % | 0 % | 2 % |

Un peu de gencive est naturel dans un grand sourire ; sur Zuri, c'est beaucoup. Le modèle est versionné et ne change pas : une correction serait un `open-smile-v2`, avec une lèvre du haut réglée par visage et ce comptage par couleur dans le contrôle.

## Limites

- **Non exécuté** : effet sur la durée d'ouverture (Mac trop chargé), vrai téléphone, avis d'une personne sur le naturel du sourire.
- Le rig de ces visages n'a que ses articulations, sans les retouches fines d'Epic : les plis profonds du sourire viennent de l'option « Plis et rougeurs ».
- Le sourire est symétrique.

## Suite

L'émail est terminé sur ce sourire : [rapport](2026-12-30-op36-email-dents-rapport.md).

Retour arrière : supprimer les fichiers `open-smile.json` suffit à retirer le sourire ; sinon, annuler le commit.

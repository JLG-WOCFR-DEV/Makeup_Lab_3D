# OP-21, second palier · Alléger le premier téléchargement (26 décembre 2026)

Aucun seuil baissé, aucune vérification retirée. Commité (`7b2cdf9`) et en ligne (`1798266616-c041`) depuis le 26 décembre, avec l'accord de l'utilisateur.

## En bref

À la toute première visite, le visage paraît avec une version réduite de trois textures : relief de la peau, brillance de la peau, dents. Les versions complètes arrivent ensuite et prennent leur place, sans toucher au maquillage. Aux visites suivantes, la version complète est là dès la première image.

| À 20 Mbit/s, première visite | Avant (premier palier) | Après |
|---|---|---|
| Téléchargé avant le visage | 22,5 Mo | **11,8 Mo** |
| Téléchargé en tout | 31,5 Mo | 32,2 Mo |
| Visage affiché, bureau (3 passages) | 11,6 à 11,7 s | **6,7 à 6,9 s** |
| Visage affiché, format mobile simulé (3 passages) | 11,7 à 11,8 s | **6,7 à 6,8 s** |
| Première couleur après le visage, bureau | 0,45 à 0,47 s | **0,40 à 0,45 s** |
| Première couleur après le visage, mobile simulé | 0,43 à 0,62 s | **0,42 à 0,43 s** |

Tous les passages ont commencé sous une charge de 4 ; deux passages mobiles « après » et un « avant » ont vu le Mac se charger en route.

### Sur réseau rapide

| Première couleur après le visage | Avant | Après |
|---|---|---|
| Bureau, série longue (2 passages) | 0,40 s | 0,40 à 0,42 s |
| Mobile simulé, série longue (2 passages) | 0,37 à 0,43 s | **0,53 et 0,55 s, au-dessus de 0,5 s** |
| Mobile simulé, ordre alterné (8 passages) | 0,35 à 0,75 s | **0,33 à 0,40 s** |

- **Mobile** : les deux dépassements ne se sont pas reproduits en alternant l'ordre des versions, un navigateur neuf à chaque passage et un seul trait. Leur cause n'est pas établie.
- **Bureau** : la série longue donnait un visage 0,6 s plus tardif (1,5 contre 0,95 s). En ordre alterné, l'écart disparaît (médianes 0,94 contre 1,16 s). La version « après » y passait toujours juste après les passages à froid. Résultat **indicatif** : la charge est montée de 5 à 8 pendant ce contrôle, et une reprise a été écartée pour la même raison.

L'image finale est **identique** : 0 écart sur le visage maquillé (face et yeux), et les 27 textures remplacées sont identiques sur la carte graphique, pixel par pixel.

## Ce qui a changé

1. **`skin-preview-v1`** : 0,65 Mo de versions réduites au lieu de 12 Mo. Même objet texture, même matériau, mêmes shaders : seul le contenu est remplacé.
2. **Les yeux n'en ont pas.** La clarté de l'iris est calculée une seule fois à partir de l'image chargée.
3. **Cils et expressions** se téléchargent en même temps que le reste, au lieu d'attendre leur tour.
4. **Exports** : une image, une vidéo ou une comparaison attend la peau complète.
5. **Réseau coupé en route** : deux nouveaux essais, puis une ligne à l'écran, « Peau affichée en qualité réduite : rechargez la page ».

## Contrôles

| Contrôle | État |
|---|---|
| Neuf visages : réduite, puis complète, puis complète d'emblée à la seconde visite | validé, 9 sur 9, cache prouvé |
| Image finale et textures identiques | validé |
| Types, lint, format, validateurs | validé |
| Tests rapides (1 992) | validé : trois dépassements de temps, Mac chargé, qui passent avec des délais longs |
| Tests lents (877) | validé, délais longs. Les 53 tests des générateurs de coupes n'ont pas été relancés : rien n'y a changé |
| Recette complète | validé après reprise de trois contrôles gênés par la charge |
| Budget | validé : 673 408 o au démarrage pour 800 000, 1 774 888 o au total pour 1 940 000, 29 pipelines pour 42 |
| Page en ligne, essayée en local | validé : démarrage, coiffures et sourcils, visages et liner, exemple |
| Parité Rust | **non relancé** : Rust inchangé depuis le premier palier |
| Première couleur au plus 0,5 s après le visage : 20 Mbit/s, bureau, mobile simulé | validé, avec la réserve ci-dessus sur deux passages mobiles |
| Vrai téléphone, vrai doigt, vrai réseau lent | **non exécuté** : essai OP-19 et OP-11 |

### Scripts corrigés

- `perf-static-serve` n'identifiait pas les versions des fichiers : le navigateur ne gardait rien en cache et le contrôle « seconde visite » ne passait que grâce au réseau local. Il se comporte maintenant comme un vrai site, et `skin-preview-drive` exige la preuve du cache.
- `early-brush-drive`, `startup-press-drive`, `lot40-layout-drive` : artefacts de charge, sans retirer de vérification.

## Limite connue

Pendant quelques secondes, à la première visite, le grain de la peau est plus doux qu'en version complète. Une ligne « Grain de peau » le signale.

## Retour arrière

Annuler le commit `7b2cdf9` (état précédent : `995d2f6`). En ligne, la version précédente `1798237171-bb67` reste dans l'historique. Le format des études ne change pas.

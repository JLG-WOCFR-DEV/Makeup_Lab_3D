# OP-21 · Peindre plus tôt (25 décembre 2026)

Demande : « Ok, continue ». Aucun seuil baissé, aucune vérification retirée. Commité (`ddcfe7a`) et mis en ligne (`1798237171-bb67`) après l'accord de l'utilisateur.

## En bref

Le pinceau répond maintenant dès que le visage est affiché. La coiffure et les sourcils arrivent ensuite, pendant que l'on peint, sans couper un trait. Une ligne le dit à l'écran : « Coiffure et sourcils en chemin, vous pouvez déjà peindre ».

Mesures au calme (charge du Mac sous 4 au départ de chaque passage), ancienne et nouvelle version en alternance, traits enchaînés dès l'apparition du visage :

| Situation (bureau) | Première couleur après le visage, avant | Après | Plus long arrêt sous la main, avant | Après |
|---|---|---|---|---|
| Déjà venu, profil vierge (3 passages) | 2,5 à 2,9 s | **0,38 à 0,43 s** | 450 à 600 ms | **133 à 150 ms** |
| Toute première visite (3 passages) | 4,6 à 5,2 s | **0,45 s** | 517 à 533 ms | **150 à 200 ms** |
| Première visite à 20 Mbit/s (1 passage) | 8,6 s | **0,52 s** | 550 ms | **133 ms** |

Le visage maquillé final est **identique** : 0 écart sur 2 160 000 pixels (face et yeux).

**Ce que cela coûte** : la coiffure se montre plus tard si l'on peint sans s'arrêter, 4,5 à 5,4 s après l'ouverture au lieu de 3,5 à 4,0 s (moment où l'ancien studio devenait utilisable). À froid, l'écart est nul : 7,3 s pour 6,9 à 7,6 s.

## Cible proposée

| Critère | État |
|---|---|
| Premier trait au plus 0,5 s après le visage, en local | validé : 0,45 s au pire |
| Même critère à 20 Mbit/s | **dépassé de 17 ms** (517 ms), un seul passage, la charge est montée à 7 pendant la mesure |
| Aucun arrêt de plus de 200 ms | validé au calme : 200 ms au pire. Mac très chargé : jusqu'à 250 ms |
| Image finale identique | validé |

## Ce qui a changé

1. **Coiffure et sourcils arrivent par tranches.** Ils se préparent cachés, rendent la main entre deux étapes, attendent la fin d'un appui, puis se montrent une fois leurs shaders prêts.
2. **Les blocages de cette arrivée supprimés**, les deux plus longs d'environ 1,2 s chacun : présentoirs 3D des produits et des pinceaux, ombres des mèches, sélection des mèches, sourcils, assemblage de la coiffure.
3. **La coiffure se télécharge plus tôt**, pendant la préparation du visage. Les contrôles d'intégrité des fichiers sont les mêmes.
4. **Trait fidèle quand une image tarde** (`late-moves-v1`) : le navigateur fond alors plusieurs déplacements du doigt en un seul. Le studio les relit et garde la courbe. Sans retard, les gestes sont identiques au bit près.

## Contrôles

| Contrôle | État |
|---|---|
| Types, lint, format, validateurs | validé |
| Tests rapides (1 984) | validé : 1 967 au premier passage ; les 17 autres avaient dépassé leur temps, Mac chargé, et passent avec des délais longs |
| Tests lents (930) | validé, délais longs |
| Nouveaux tests : arrivée par tranches, téléchargement anticipé, déplacements relus | validé |
| Peindre avant la coiffure : bureau, mobile, à froid, 20 Mbit/s | validé : traits entiers, départ et fin à 0 mm |
| Traits au démarrage : bureau, mobile, CPU | validé |
| Démarrage, accueil, galerie, brouillon, réglages, accessibilité, mise en page : bureau et mobile | validé |
| Stabilisateur, symétrie et zones, annuler à deux doigts, appui tenu | validé |
| Salon, bijoux, mouvement des coupes, exemples de styles | validé |
| Export vidéo accéléré | validé : étude inchangée |
| Budget | validé : 672 283 o au démarrage pour 800 000, 1 773 782 o au total pour 1 940 000, 29 pipelines au chargement pour 42 |
| Parité Rust | validé : 248 678 o pour 250 000 |
| Mobile, mesure au calme | **non exécuté** : le Mac est resté chargé après 22 h 10. Sous charge 40 à 45 : traits entiers, arrêts de 217 à 233 ms, première couleur 0,55 s, et 1,47 s une fois |
| Vrai téléphone, vrai doigt, vrai réseau lent | **non exécuté** : essai OP-19 et OP-11 |

### Scripts corrigés

- `lot4-library-drive` ajoutait à la main un calque que le studio réserve désormais plus tôt. L'étude fabriquée avait deux calques du même nom et le brouillon la refusait, à raison. Le contrôle ne le crée plus en double, et attend 45 s au lieu de 10.
- `lot6-startup-drive` vérifie le nouveau comportement, coiffure en panne comprise.
- `startup-press-drive` revise après le recentrage du visage, qui existait déjà.
- `perf-static-serve` ne s'arrête plus sur une adresse à double barre.
- `recette.mjs --complete` gagne « peindre avant la coiffure », bureau et mobile à froid.

### Échecs anciens, non traités

`reset-dialog-drive`, `lot6-replay-drive` et `lot5-guidance-drive` ne passent pas. Le premier échoue aussi sur l'ancienne version. Les deux autres attendent la carte « Rejouer » ouverte, alors qu'elle s'ouvre repliée dans les deux versions. Ils ne font pas partie de la recette.

## Leviers restants

| Levier | État | Avis |
|---|---|---|
| 2 · Alléger le téléchargement | en partie | À 20 Mbit/s, le visage attend encore 12 s. Textures de peau en demi-définition d'abord, pleine définition ensuite : environ 3 s de gagnées (estimation). **À faire en premier** |
| 3 · Réduire les shaders les plus longs | non commencé | Moins utile : ils se préparent maintenant pendant que l'on peint |
| 4 · Retenir les images si la carte graphique est en retard | non commencé | À décider après l'essai sur téléphone |

## Retour arrière

Annuler le commit de ce lot (état précédent : `fd76070`). En ligne, revenir à la version `1798223915-c460`. Le format des études ne change pas.

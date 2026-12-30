# OP-25 · guide du blush (`blush-guide-v1`)

30 décembre 2026. Troisième et dernier guide d'OP-25, sur le même principe que les lèvres et le creux. En ligne (`1798636523-932e`).

## Ce qui est livré

- Étape Sculpter, bouton « Guide du blush » (aussi dans ⌘K). Quatre points par joue : début, hauteur, largeur, bout. Le bout se tire dans les deux sens (longueur et remontée). Les deux joues suivent le même réglage. Aperçu en pointillés ; rien n'est posé avant « Tracer ».
- Six formes : Classique, Remonté, Pomme, Droit, En U, Drapé. Si « Mon profil beauté » connaît la forme du visage, le guide s'ouvre sur la forme conseillée et le dit. Sources : `knowledge/maquillage/teint.md`, chapitre 8.
- Six curseurs, dont l'intensité, à 50 % au départ (45 % pour Drapé). Trois blushs poudre ; le rose n'est pas proposé aux peaux foncées. Un blush crème déjà en main est accepté.
- Cinq passes fines par joue. « Retracer » remplace le voile précédent ; un tracé = un seul Annuler.
- Une vue « Joues » s'ajoute au menu des vues, et le guide s'ouvre dessus.
- Gestes ordinaires : ni format, ni solveur, ni shader changés. Préférence `makeup-lab.blush-guide.v1`, hors look et hors projet.

## Ce que les mesures ont fait corriger

| Défaut | Cause | Correction |
|---|---|---|
| Aux bornes des curseurs, le voile montait jusqu'à 10 mm trop haut, parfois sur la paupière | La limite sous l'œil se mesurait à la verticale ; sur une pente, le bord avance vers l'œil | Le voile garde une demi-largeur dans toutes les directions |
| Sur téléphone, les points se recouvraient | De face, une joue n'y mesure que 50 px | Vue « Joues », plus serrée |

Le critère « sans trou » a changé pendant le lot. Il comparait chaque point au milieu et comptait le fondu voulu des bouts comme un défaut. Il cherche maintenant un creux entre deux zones plus chargées, avec un seuil relevé de 0,6 à 0,85. Un voile coupé exprès au milieu échoue bien (`HOLE=1`), sauf sur « Pomme » : le trou d'essai y est plus petit que le pinceau.

## Contrôles

Moteur : `scripts/blush-guide-drive.mjs`. Interface : `scripts/blush-guide-ui-drive.mjs` (`PROFILE=mobile`). Forme : `tests/blush-guide.test.ts`.

| Contrôle, neuf visages, six formes de départ et six aux bornes (`EXTREME=1`) | Résultat |
|---|---|
| Dépôt hors des joues et du teint | validé : 0 cellule |
| Distance au plafond (6 mm sous les cils du bas, puis sous la queue du sourcil) | validé : 2 mm sous la limite au moins |
| Distance à l'aile du nez | validé : 10,8 mm au moins (7 exigés) |
| Matière hors des pointillés | validé : 2,4 % au plus, aux bornes ; 0 % pour les formes de départ (3 % permis) |
| Bord contre celui d'une seule passe | validé : 0,95 à 1,51 fois (0,95 exigé) |
| Creux entre deux zones chargées | validé : 0,89 au moins (0,85 exigé) |
| Joue droite contre joue gauche, matière | validé : 0,89 à 1,06 (0,88 à 1,12 permis) |
| Aperçu entier, points visibles de face | validé |
| Un appui, une annulation, un retour exact | validé, 108 fois sur 108 |
| Durée du tracé | validé : 0,06 à 0,10 s, 0,20 s au plus aux bornes (0,5 exigé) |
| Repli CPU, Neutre et Zuri, formes de départ | validé pour le dépôt ; durée non exigée |
| Blush crème, Neutre et Zuri, formes de départ | validé |
| Interface au bureau et sur mobile simulé | validé : 28 et 23 contrôles |
| Mesure de durée à charge normale (moins de 4) | **non exécuté** |
| Téléphone réel, lecteur d'écran réel | **non exécuté** |
| Avis d'une personne | **non exécuté** |

Une annulation a échoué une fois, sur Zuri, pendant la mise au point. Elle ne s'est pas reproduite. Cause probable : le pilote annulait sans attendre que le studio soit libre, et le studio refuse alors en silence. Il attend maintenant.

## Limites

- Les deux joues se règlent ensemble.
- L'écart de couleur mesuré au centre, avec la peau nue, vaut 9 à 13 ΔE76 sur Neutre (rose) et 19 à 23 sur Zuri (prune) au réglage de départ. Seule une personne peut dire si c'est la bonne force.
- Le guide ne mesure pas l'os de la pommette : il compte en millimètres depuis l'aile du nez.

## Contrôles généraux

- Types, format : validés. Lint : aucune erreur, mêmes avertissements que les autres guides. Budget : 693 841 o au démarrage et 1 857 209 o au total, 29 pipelines au chargement, dans les limites.
- Guides du creux (neuf visages, bureau, mobile), des lèvres et de liner, profil beauté (neuf visages, bureau, mobile), symétrie et zones : validés.
- Tests rapides : validés ; 36 fichiers, trop lents sur un Mac chargé par un autre projet, repris avec des délais longs. Tests lents : validés, 4 fichiers repris de la même façon.
- Les pilotes des trois guides lançaient une commande ⌘K après une durée fixe ; un passage a échoué pour cela. Ils attendent maintenant que la commande soit listée.
- Recette complète : **non exécutée**. Quatre entrées y sont ajoutées. Essai du build en ligne (`PART=blush`) : validé, 10 gestes.

## Retour arrière

Retirer l'entrée `blush` de `GUIDES` et `BlushGuide` de `App.tsx`. Les voiles déjà posés restent des gestes ordinaires. La vue « Joues » est indépendante et peut rester.

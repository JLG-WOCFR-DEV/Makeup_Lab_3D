# OP-14 : vraies mèches contre cartes, et carré court (19 décembre 2026)

Banc isolé, aucun code du studio modifié. Page à manipuler, serveur du studio lancé :
<http://localhost:5194/@fs/Volumes/Dev/Code/Makeup_Lab_3D/scripts/hair-strands-proof.html>

## Résultat

Sur ce Mac, 20 000 mèches dessinées une par une coûtent autant que les cartes actuelles et gardent mieux les contours du groom reconstruit. Elles scintillent davantage en rotation. **Rien n'est intégré** : le jugement visuel revient à l'utilisateur, et ces grooms-là ne peuvent pas être livrés (licence).

Le carré court garde sa version actuelle (`hair-crown-density-v3`).

## Mèches : `hair-strands-v0`

Les fichiers `.hair` locaux (22 639 à 26 435 mèches) deviennent des rubans de 24 points tournés vers la caméra, avec le matériau de fibre `hair-shading-v17`, la même ombre profonde et le même filtre temporel que le produit. Largeur réelle 0,35 mm, 1,5 px au moins à l'écran ; en dessous, une part des mèches s'efface pour garder la même couverture. La racine descend sur la peau, car le groom commence 1,5 à 4,5 mm au-dessus.

« Cartes » désigne le rendu actuel de la même coupe : cartes et fibres. Image 1080p, blocs alternés, deux séries, charge du Mac 3,2 à 3,4.

| Coupe « Long portrait » | Cartes | 5 000 mèches | 10 000 | 20 000 |
|---|---|---|---|---|
| Image, trois quarts (médiane) | 19,6–19,7 ms | 10,8–11,1 | 13,2–16,8 | 20,1–20,3 |
| Image, gros plan (médiane) | 19,7–20,2 ms | 9,7–9,8 | 14,2–15,5 | 18,8–19,2 |
| Image, ombre refaite (médiane) | 20,6–21,2 ms | 8,8–9,9 | 12,9–15,6 | 19,8–19,9 |

Géométrie des mèches : 45,6 Mo et 0,27 s de construction. Les mesures bornent une image complète (soumission puis fin de file GPU) ; ce n'est pas une durée GPU isolée.

| Couverture, 20 000 mèches | Cartes | Mèches |
|---|---|---|
| Cuir chevelu visible, face | 2,9 % | 12,2 % |
| Cuir chevelu visible, dessus à 75° | 11,4 % | 14,7 % |
| Cuir chevelu visible, dos | 1,9 % | 0,3 % |
| Visage et cou visibles, face | 71,7 % | 77,6 % |
| Recouvrement des deux silhouettes, selon l'angle | 0,83 à 0,97 | |

Les cartes débordent : elles cachent plus de visage que le groom dont elles sont tirées. Les mèches montrent davantage de cuir chevelu à l'implantation, de face. Les quatre autres coupes vont dans le même sens, avec une exception : « Long lisse » vu de dessus, où les mèches couvrent mieux (17,0 contre 19,5 %).

| Scintillement (différence seconde de luminance, rotation de 0,15° par image) | Cartes | Mèches |
|---|---|---|
| Trois quarts, réglage retenu | 9,7 | 15,2 |
| Gros plan, réglage retenu | 9,7 | 26,2 |
| Trois quarts, premier réglage (0,3 mm ; 0,75 px) | 9,7 | 19,4 |
| Même réglage, image suréchantillonnée 3× | 6,0 | 12,0 |

La dernière ligne est le vrai mouvement du détail. Au premier réglage, le rendu l'amplifie dans la même proportion dans les deux cas (× 1,6) : l'écart vient surtout du détail plus fin. Retirer l'ombre, élargir les reflets ou changer la teinte n'y change presque rien ; élargir à 1,5 px le réduit.

## Carré court

Sous-couche du dessus retirée, puis affichée. Les trous comptent comme transparents ; « dessus » : à moins de 0,75 rad du sommet.

| Transmittance moyenne vers le dessus du crâne | Neutre, sans → avec | Aera, sans → avec |
|---|---|---|
| Vue à 50° | 4,3 → 2,6 % | 4,4 → 2,6 % |
| Vue à 75° | 5,5 → 3,9 % | 5,7 → 4,0 % |
| Profil | 0,3 → 0,2 % | 0,3 → 0,3 % |
| Peau visible de face | 92,4 → 90,5 % | 90,9 → 88,7 % |
| Recouvrement du contour, face / profil / dos | 0,94 / 0,99 / 1,00 | 0,93 / 0,99 / 1,00 |
| Image 1080p, ombre refaite | 17,1 → 17,7 ms | 14,0 → 16,3 ms |

Les deux flexions extrêmes donnent les mêmes valeurs à 0,1 point près sur le dessus. Géométrie complète de la coupe : 66 807 sommets de 108 octets, soit 7,2 Mo hors index. La zone diffère de celle du 9 décembre : ne pas comparer les pourcentages absolus.

La version actuelle est conservée. Pas de nouvelle constante.

## Non exécuté

- Jugement visuel : aucune image lue ni enregistrée.
- Mouvement des mèches : elles sont fixes dans le banc (ni physique, ni bijoux, ni pinceau).
- Autres visages pour les mèches, mobile, téléphone physique.
- Intersections du carré court : non remesurées, dernier relevé le 9 décembre (0 triangle sous la peau).

## Suite possible

Les grooms SAFE-Hair sont réservés à la recherche non commerciale (rappel ajouté dans `pipeline/safehair/README.md`). Pour le produit, la source serait les coiffures Epic déjà installées : leurs fichiers contiennent les mèches (33 Mo pour le carré court), mais l'éditeur n'offre aucun export automatique. Il faudrait un petit outil C++ dans Unreal, et vérifier les conditions Epic pour les mèches comme pour les cartes.

## Rejouer et revenir en arrière

`node scripts/hair-strands-drive.mjs` (`PART=coverage|timing|flicker|floor|causes|sweep|bob|page`, `STYLE=`, `FACE=`), via Portly, serveur du studio démarré. Retour arrière : supprimer `scripts/hair-strands*` et les deux lignes de `tsconfig.json`. Le studio n'en dépend pas.

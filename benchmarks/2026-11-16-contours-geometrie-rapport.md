# Contours des yeux et des lèvres — 16 novembre 2026

## Conclusion

Le ras de cils inférieur du smoky ne nécessitait pas de nouveau masque.
L'ancien repérage `paintWorldPoint()` ne lisait que `uv1` pour la peau alors que
le rendu et le picking utilisent déjà le prolongement `lidUV`. Le point
`(0.312, 0.602)`, absent des triangles UV1 historiques, possède un triangle
valide dans `lidUV`. Le repérage corrigé utilise cet attribut et les sommets
déformés. Les assets et les versions de masque restent inchangés.

Les points de lèvres du pilote sont accessibles sur Neutre. Les coins laissés
nus ne démontrent pas une restriction du moteur : les chemins s'arrêtaient à
`u=0.44/0.56`, tandis que les commissures externes sont à environ
`u=0.382/0.618`. Le masque ne doit pas être élargi pour compenser ces chemins.

## Protocole indépendant du rendu

`tests/surface-contours.test.ts` charge les vrais GLB locaux et les binaires
`face-motion` puis installe `lidUV` et les morphs de peau. Une projection de
diagnostic indépendante parcourt les triangles valides de `lidUV`; un rayon
frontal physique sur la peau vérifie la coordonnée et la région réellement
touchées. La fermeture utilise les quatre canaux de clignement à 1.

Les rayons de cette preuve ne traversent que la peau. Ils isolent le mapping et
ses auto-occultations; ils ne qualifient pas l'occlusion par les cils, l'œil ou
les cheveux, ni un résultat cosmétique en image. Aucun shader, champ de peinture,
asset Epic, préférence ou enregistrement utilisateur n'est modifié.

## Contre-exemples et résultats

- Neutre, ancien smoky : `(0.405,0.600)` et `(0.360,0.594)` reviennent exactement
  dans `faceSkin`. Après correction du repérage, `(0.312,0.602)` est projetable
  et le rayon rencontre `faceSkin` à `(0.3118468,0.6002565)`. L'écart
  `0.00175017` UV vient du pli visible devant le triangle projeté : la projection
  n'est pas bijective sur une surface repliée.
- Neutre, lèvres : les quatre points `(0.44/0.56,0.333/0.302)` reviennent dans
  leur région attendue avec une erreur inférieure à `2e-14` UV.
- Neutre, recherche locale : `(0.42,0.30)` est à `0.00022702` UV du triangle
  `lidUV` valide le plus proche. Cette petite lacune n'est pas l'un des points
  de la recette initiale et ne justifie pas une modification d'asset ou de masque
  sans défaut visuel démontré.
- Neutre, paupière fermée : 27 points dérivés du bord supérieur, aux offsets
  verticaux UV `+0.005`, `+0.015` et `+0.030`, reviennent exactement dans
  `rightEyelid`, erreur maximale inférieure à `2e-14` UV.
- Aoi : les points `(0.44,0.30)` et `(0.56,0.30)` appartiennent au masque
  `lowerLip`, mais le rayon frontal rencontre réellement `upperLip` devant eux,
  respectivement vers `(0.44204,0.31539)` et `(0.55841,0.31835)`. La ligne plus
  basse à `v=0.284` reste accessible. Ce contre-exemple est conservé dans les tests.
- Aoi et Lani : certains coins d'œil reviennent à un autre UV du même pli,
  tout en restant dans la bonne région. Il serait incorrect d'affirmer que toute
  coordonnée d'un contour conserve un aller-retour exact sur tous les avatars.

## Coordonnées fournies au pilote

Ras inférieur : repères `33,7,163,144,145,153,154,155,133`, décalés de
`v−0.008`. Ras supérieur : repères `33,246,161,160,159,158,157,173,133`,
décalés de `v+0.005`. Deux lignes mobiles sont disponibles à `v+0.015` et
`v+0.030`. Le miroir emploie `u→1−u`. Ces lignes sont des bases anatomiques
pour la recette, pas une validation de son esthétique.

Les commissures externes canoniques sont `61=(0.381974,0.305289)` et
`291=(0.618026,0.305289)`; les coins internes sont
`78=(0.403629,0.306047)` et `308=(0.596371,0.306047)`.
Les approches intérieures `(0.40/0.60,0.32)` pour le haut et
`(0.40/0.60,0.30)` pour le bas sont accessibles sur les cinq visages testés.
Les sommets exacts du polygone sont des frontières, pas des centres de pinceau
à imposer sans tenir compte du rayon.

## Vérification

Commande exécutée via le CLI Portly fourni avec l'application :

```sh
npm test -- tests/surface-contours.test.ts --maxWorkers=1
```

**6 tests réussis**, environ 8 secondes de Vitest. Neutre, Vivian, Aoi, Lani et
Zuri : 80 rayons de contrôle par visage (18 sous les yeux, 8 sur les lèvres,
54 sur les paupières fermées), plus les deux occultations explicites d'Aoi.
Le premier test ajoute le diagnostic détaillé Neutre et produit
`output/surface-contours/probe.json`.

Cette preuve qualifie l'accessibilité des régions par la peau réelle. Elle ne
prouve pas la couverture d'un contour par un pinceau donné, un contour rouge
visuellement complet, ni le rendu final des six recettes.

## Trajectoire joue / peau pour la preuve intégrée

Sur Neutre immobile, la ligne de 18 centres `(u=0.24+i×0.01, v=0.40)`,
`i=0…17`, traverse `rightCheek` (u 0.24 à 0.36) puis `faceSkin` (u 0.37 à 0.41).
Les 18 centres et 288 points de couronne (16 directions au rayon UV 0.045
autour de chaque centre) se projettent sur la peau et reviennent par un rayon
frontal dans ces deux seules régions. Écart maximal de retour : `1.69e-15` UV.
Cette couronne échantillonnée fournit une marge vérifiée pour le pinceau; elle
ne constitue pas un test exhaustif de chaque point du disque.

Preuve : `output/surface-contours/cheek-line.json`. Contrôle ciblé ajouté au
premier test et réussi via Portly (`-t diagnostique`, environ 4 secondes Vitest).

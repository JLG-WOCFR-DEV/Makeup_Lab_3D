# Réglages indépendants des cils du haut et du bas — 4 novembre 2026

## Changement

Dans **Le rendu → Cils**, le style est suivi de deux groupes DialKit : **Cils du haut** et **Cils du bas**. Chacun propose longueur 60–150 %, épaisseur 60–160 %, densité 50–180 % et courbure 0–200 %, avec un pas de 5 %. Le style commun et « Proportions du style » remettent les huit valeurs à 100 %.

`eyelash-styles-v3` conserve les coefficients et algorithmes de v2 ; seule leur sélection devient propre à chaque rangée. Les options normalisées portent `upper` et `lower`. Les préférences historiques à quatre champs communs sont reprises dans les deux rangées à l’identique. La lecture ne réécrit rien ; l’édition mémorise les huit valeurs sous `makeup-lab.eyelashes.v1`. Le look, le projet et l’étude enregistrée restent indépendants de ces réglages.

## Géométrie

La rangée est déterminée par le guide source neutre avant toute courbure. Elle choisit la densité, la longueur, le rayon et le multiplicateur de flexion. Chaque rangée garde son propre chemin numérique : modifier le haut ne force pas le bas à passer dans un autre calcul, et réciproquement. Les brins sont reconstruits depuis les guides immuables, puis la morphologie et le coiffage sont rejoués par le contrôleur existant.

Une étiquette anatomique par brin est conservée dans `geometry.userData.eyelashRows` (un octet par brin, sans attribut GPU). Le premier test classait la rangée depuis la pointe du tube rendu ; certains cils supérieurs recourbés repassent sous leur racine. Cette classification de test était fausse. La comparaison utilise désormais l’étiquette du guide source, indépendante du réglage. Aucun défaut géométrique n’a été masqué par une tolérance.

## Validation

- Dix tests nouveaux : lecture des préférences anciennes, bornage, mémorisation séparée et indépendance des huit réglages sur les neuf visages.
- Les brins de la rangée opposée sont comparés par signature de leurs positions, normales et trois jeux d’UV. Ils restent identiques bit pour bit, y compris quand la densité de l’autre rangée décale les indices. Le réglage ciblé doit également produire un changement effectif.
- Les 39 tests existants de styles, courbure et fibres passent : sources préservées, géométrie finie, densité, diamètres, racines, UV, morphologie et coiffage.
- TypeScript et build de production réussis. React Doctor local : aucune erreur et 13 avertissements, dont la complexité existante de RenderDials. Pas d’envoi à l’API de score. Un premier contrôle TypeScript a rencontré des fichiers cheveux en cours d’édition par un autre chat ; le contrôle final passe après leur mise à jour, sans intervention sur ces fichiers.

La preuve navigateur réutilise `scripts/eyelash-curl-proof.tsx` avec `?rows`, construite par `scripts/build-eyelash-curl-proof.mjs`. Elle capture le neutre, le haut renforcé seul, le bas atténué seul et une combinaison indépendante. Une étude synthétique avec mascara vérifie ensuite champs inchangés, styles, morphologie, annuler/rétablir et projet exacts après stabilisation des contacts. Aucun accès IndexedDB ni modification de l’étude principale. Les résultats navigateur et de l’interface sont consignés dans `2026-11-04-cils-haut-bas-mesures.json` ; captures et logs dans `output/eyelash-rows/`.

Les trois parcours passent : WebGPU compute, CPU sur WebGPU et CPU sur WebGL2, sans erreur de rendu ni de contacts. Dans le panneau réel, les quatre curseurs du haut ont été portés à leur maximum au clavier, puis ceux du bas à leur minimum : l’autre rangée conserve chaque fois ses quatre valeurs. Un rechargement conserve les huit valeurs ; « Proportions du style » restaure les huit à 100 %. Les huit cibles mesurent 345 × 44 px et aucun geste n’est ajouté par ces manipulations.

Les réglages restent des proportions artistiques. La répartition gauche/droite demeure symétrique et le style reste commun ; aucune simulation de pose de faux cils ni calibration physique n’est ajoutée.

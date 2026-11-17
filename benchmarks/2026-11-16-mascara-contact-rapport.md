# Mascara : contact du goupillon — 16 novembre 2026

## Défaut reproduit

Le goupillon utilisait le même rayon ponctuel que la peau. Les fibres mesurent
moins de 0,15 mm de diamètre : un rayon très légèrement décalé pouvait passer
entre elles et atteindre la peau. Avec une copie `skin-application-v1`, cette
peau était une surface autorisée du produit. Ce comportement rendait le mascara
difficile à appliquer près de la racine et fragile après déplacement des brins.

Le test `tests/mascara-picking.test.ts`, exécuté avant correction sur les vrais
assets Neutre, échouait sur ses trois contrôles. Pour des cibles proches de la
racine décalées de 0,25 mm, seuls 36,1 % des rayons de l'œil droit atteignaient
des cils, contre un seuil de qualification de 90 %. Les contrôles de refus de
peau et de vue arrière échouaient également, car l'ancien chemin retournait la
surface ordinaire plutôt qu'un refus du goupillon.

Les trois ancres non projetables du pilote de styles avaient une autre cause :
l'arrondi de leurs coordonnées UV fines. Leur correction dans le pilote est
distincte du contact physique décrit ici.

## Correction

`mascara-picking.ts` est appelé dans `Studio.hit()` uniquement pour le couple
mascara / goupillon. Un rayon qui touche directement un cil garde son résultat.
Sinon, le contact cherche les segments des fibres actuelles dans une tolérance
de **6 pixels CSS**, plafonnée à **1,2 mm avant normalisation de l'avatar**.
Ce plafond reste fixe lorsque la caméra recule. Les coordonnées sont lues par
`getVertexPosition()` : coiffage, morphologie et morphs du visage sont pris en
compte sans conserver une géométrie périmée dans un cache.

La distance latérale au rayon classe les candidats. Le point retourné appartient
à un vrai triangle de cil, avec les indices nécessaires au même calcul UV que
le picking direct. Une limite de profondeur, puis un second rayon vers la fibre
décalée, refusent les brins masqués par la peau, le globe, un accessoire ou le
crâne. Sans cil visible assez proche, le goupillon retourne un refus : il ne se
rabat jamais sur la peau. L'ancien picking reste utilisé dans les autres cas.

Cette règle d'interaction ne change aucun asset, UV, masque, format de projet,
coefficient de dépôt, modèle de coiffage ou geste déjà enregistré. Les produits
restent inchangés, y compris leurs anciennes régions d'application. Le rendu
conserve le modèle d'enduction et de coiffage existant ; aucun effet de volume
supplémentaire ou allongement artificiel n'a été ajouté.

## Qualification

Les **10 tests** de `mascara-picking.test.ts` et `mobile-performance.test.ts`
passent. Ils contrôlent les deux yeux, un écart supérieur au diamètre réel du
brin, le coiffage réel suivi d'une fermeture partielle, le refus de la peau,
le refus à travers le crâne et la conservation du picking habituel.

Le harness `mascara-contact-proof.ts` instancie le vrai Studio, sans IndexedDB.
Il effectue deux passages de 12 appuis sur les quatre rangées (haute et basse
de chaque œil), avec un décalage écran de 1 pixel. Le deuxième passage suit le
coiffage et une fermeture partielle. Chaque étape attend la fin des travaux
d'allocation et du solveur de contacts de fibres. Les champs sont capturés
en mémoire et doivent être positifs dans les deux seuls calques de cils.
Les quatre essais négatifs ciblent une joue, le front et les deux globes ; un
dernier contrôle place la caméra derrière le crâne.

Les captures avant/après montrent une enduction brune et un coiffage discrets.
Elles ne constituent pas une démonstration de mascara volumateur ni une mesure
de réalisme photographique. Le coût ci-dessous est celui de l'appel CPU du
picking, pas une durée GPU ni une cadence de rendu globale.

Résultats détaillés et captures : `output/mascara-contact-results/`.

| Contrôle | WebGPU compute | CPU / WebGPU | CPU / WebGL2 |
|---|---:|---:|---:|
| Contacts conservés, passage 1 | 144/144 | 144/144 | 144/144 |
| Contacts conservés après coiffage et fermeture partielle | 144/144 | 144/144 | 144/144 |
| Appuis enregistrés / calques enduits | 24 / 2 cils | 24 / 2 cils | 24 / 2 cils |
| Refus peau et globes / refus arrière | 4 / oui | 4 / oui | 4 / oui |
| Contacts de fibres résiduels après résolution | 0 | 0 | 0 |
| Erreurs navigateur / solveur | 0 / 0 | 0 / 0 | 0 / 0 |
| Picking CPU médian / p95, 596 sondes (ms) | 3,1 / 15,4 | 3,8 / 15,4 | 2,3 / 6,8 |

La comparaison de coût traverse des charges machine différentes : ce tableau
ne prouve pas que WebGL2 soit intrinsèquement plus rapide. Aucun profil mobile
ni cadence de peinture globale n'est revendiqué par ce test.

## Reproduction

Toutes les commandes sont exécutées via le CLI fourni avec Portly, sous forme
de jobs temporaires supervisés, suivis de `portly wait` :

```sh
npm test -- tests/mascara-picking.test.ts tests/mobile-performance.test.ts --maxWorkers=1
node scripts/build-mascara-contact-proof.mjs
node scripts/perf-static-serve.mjs 5365 output/mascara-contact-harness apps/web-studio/public
node scripts/mascara-contact-drive.mjs webgpu
node scripts/mascara-contact-drive.mjs webgpu-cpu
node scripts/mascara-contact-drive.mjs webgl
```

Un essai intermédiaire a rencontré un import dynamique absent parce que le
bundle avait été reconstruit pendant son exécution. Il ne qualifie pas le
moteur. Les résultats finaux utilisent le même bundle figé entre les trois
parcours ; le serveur de preuve est arrêté après usage.

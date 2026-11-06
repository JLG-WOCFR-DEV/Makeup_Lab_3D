# Dégagement des bijoux près des racines — 5 novembre 2026

## Comportement

`jewelry-contact-v3` donne la priorité aux zones ancrées des cheveux lors du choix de l’orientation du métal. Il cherche une pose sur les trois axes autour du pivot existant, sans déplacer le perçage, les racines ou le maillage du bijou. Les corps et les mèches restent visibles avec leur profondeur, leurs ombres et leur picking normaux. Le changement de visage, de coupe, de modèle ou de taille recalcule la pose ; le métal seul conserve le chemin existant.

`jewelry-pendulum-v4` ajoute un passage angulaire directionnel, éventuellement asymétrique. Une pendante peut ainsi osciller dans la direction disponible même lorsque l’ancienne enveloppe sphérique l’immobilisait. L’axe et les deux butées sont préparés sur les triangles de repos : les intervalles balayés sont vérifiés par des sphères englobant leurs arcs, avec subdivision bornée. La physique projette ensuite l’angle et la vitesse sur cet axe à chaque pas de 1/240 s, et absorbe la vitesse dirigée vers une butée. L’amplitude reste limitée à 0,044 rad (2,52°). Le pendule libre conserve ses constantes. Les modèles déclarés rigides, notamment la fleur, restent rigides.

Une modification de forme en pause projette seulement la pose affichée sur le nouveau passage. Elle ne fait pas avancer la phase du pendule ; le retour à la forme précédente retrouve la pose exacte. Les attaches UV0 suivent toujours la morphologie du visage.

`hair-jewelry-contact-v2` protège aussi le contact à la pose exacte de repos pendant la déviation des mèches. Les sondes couvrant l’arc entier restent conservatrices, mais pouvaient déplacer un petit résidu d’une sonde à une autre. Les nouvelles sondes de garde retirent une correction qui aggrave le maximum de repos ; elles n’ajoutent pas de force. Les coefficients v1 restent inchangés : 2,7 mm de déviation, 10 % de réserve de ressort, racines fixes, restauration depuis la référence immuable. Les fibres suivent leur liaison aux cartes et aucun attribut GPU n’est ajouté.

## Mesures

Le contact de racine est la profondeur d’une sonde pondérée par la part barycentrique des sommets ancrés du triangle de cheveux. Ce n’est ni un pourcentage de mèches en collision, ni une mesure d’intersection exacte du métal. Les racines sont identifiées par les déplacements nuls des morphs de flexion, comme dans le solveur de réaction des mèches. Les comparaisons utilisent les mêmes cartes au repos, après adaptation au crâne, avec l’orientation historique v2 recalculée explicitement.

Fleur rigide à droite, taille 110 %, coiffure longue droite sur MakeupNeutral :

| Forme | Contact pondéré de racine v2 → v3 | Réduction | Contact maximal des cartes v2 → v3, avant réaction |
| --- | --- | --- | --- |
| Neutre | 0,82945 → 0,14121 mm | 83,0 % | 1,81841 → 1,97995 mm |
| Visage extrême | 0,88248 → 0,09616 mm | 89,1 % | 1,81892 → 1,94482 mm |

Le choix privilégie les racines immobiles et peut reporter une partie du contact sur les longueurs souples, dans leur réserve de 2,7 mm. Il ne réduit donc pas nécessairement tous les indicateurs à la fois. Les autres pièces des six configurations Node gardent un contact pondéré de racine nul. La pendante à perles longue dispose d’un passage de −0,63° à 0° au neutre, et de 0° à 0,315° sur le visage extrême ; la coupe carrée permet davantage de mouvement.

## Vérification

Les nouveaux tests couvrent les coupes carré, ondulée et longue droite, au neutre et avec les proportions du visage/tête modifiées. Ils comparent v2/v3, échantillonnent le passage angulaire, animent pendant trois secondes, vérifient les racines au bit près, les pivots fixes, la visibilité et la restauration exacte au retrait. Un corridor synthétique étroit vérifie qu’un balancement directionnel reste possible là où l’enveloppe isotrope ne passe pas. La physique vérifie les butées, la projection de vitesse, la pause et la restauration de pose.

Deux assertions historiques ont changé de sens avec le nouveau modèle :

- Le test général de bijoux vérifie les poses du passage directionnel, plutôt qu’une sphère libre déduite du gain. Il compare la phase interne pendant les éditions, car la pose affichée s’adapte désormais à chaque passage.
- Le test de réaction des mèches demande une réduction effective du coût, au lieu de 20 % du résidu historique. La préorientation et le nombre de sondes d’arc changent ce résidu. Le contrôle indépendant de profondeur maximale conserve sa borne de non-aggravation de 10 µm, ainsi que les contrôles de racines, attaches, déplacement et restauration.

La preuve isolée utilise une étude synthétique sans accès à IndexedDB. Construction : `node scripts/build-jewelry-roots-proof.mjs`. Les pilotes `node scripts/jewelry-roots-proof-drive.mjs gpu`, `gpu-cpu` et `webgl` utilisent Chrome for Testing sans écran, le serveur local 5230 et le récepteur de captures 5231, gérés par Portly. La cadence de cette preuve est plafonnée à 20 Hz, sans changer celle du studio.

**437 tests distincts ciblés passent**, en plusieurs commandes Portly `--maxWorkers=1` : 24 cas de contact/réaction/physique, 128 cas d’imports, lèvres, physique historique et adaptation au crâne (dont six communs au premier lot), puis les 291 cas de bijoux sur neuf visages. Le premier passage du dernier fichier échouait sur l’ancienne enveloppe isotrope et laissait ses fixtures partagées dans un état intermédiaire ; sa reprise complète passe après adaptation des contrôles au corridor. Aucun délai n’a été relevé. TypeScript et le build de production final passent. React Doctor local 0.9.14 (`--no-score --json --no-parallel`) : 0 erreur, 14 avertissements dans le studio partagé ; aucun appel à l’API de score. Vite conserve son avertissement de taille des chunks.

La preuve WebGPU finale (Chrome 156.0.8078.4, 10:28 UTC) passe ses **41 configurations**, sans erreur de console ou de chargement : neuf visages, six choix de coiffure sur MakeupNeutral (dont Sans cheveux), tailles extrêmes et placements de lèvre. La pause est pixel-identique, les attaches et racines restent fixes, le look et les champs sont identiques avant/après. Sur les six cas de coiffures denses, la seule réaction des mèches prend 223 à 452 ms lors du recalcul ; ce chiffre exclut la recherche d’orientation du bijou et ne mesure pas le temps d’une image.

Les moteurs de repli passent **13 configurations chacun** : peinture CPU sur WebGPU à 10:29 UTC, puis CPU sur WebGL2 à 10:31 UTC. Les trois coiffures denses, deux modèles, quatre tailles extrêmes et trois placements de lèvre sont couverts. Les mêmes contrôles de racines, pivots, pause, look et champs passent, sans erreur de console ou de chargement. Cela représente **67 configurations navigateur au total** ; aucune identité de couleur entre moteurs n’est revendiquée.

Résultats finaux et empreintes : [2026-11-05-bijoux-racines-mesures.json](2026-11-05-bijoux-racines-mesures.json). Les journaux et images locaux sont dans `output/jewelry-roots-2026-11-05/`.

## Limites

Des résidus subsistent près des zones ancrées. Les cheveux peuvent naturellement occulter un bijou ; aucune transparence ou désactivation de profondeur ne force sa visibilité. Le solveur utilise les cartes avec leur couverture alpha et des marges de fibres, pas un groom complet ni une simulation maillon par maillon. La recherche de pose s’exécute aux changements de configuration, sans parcours des triangles à chaque pas de pendule ; sa latence et les performances du studio à 1080p ne sont pas qualifiées par ces tests.

Le suivi des modifications morphologiques est testé. Le chemin de translation `face-motion-v1` reste inchangé : cette preuve ne qualifie pas de nouvelles collisions pendant toutes les expressions animées. Les assets, UV, indices de peau, champs de maquillage, formats de projet et préférences de taille/métal ne changent pas.

# Pose pendant le maquillage et premier affichage de la v38

## Pointeur et pose

Le studio conserve la projection du pointeur sur la peau et le verrou qui attend la fermeture de la paupière. `PaintingFaceMotion` commande le regard, le retour de la tête et le mouvement des lèvres à partir de l’horloge du visage. `PendingPointerStroke` conserve les échantillons horodatés pendant la transition de pose et les 80 ms d’arbitrage tactile.

La recette eyeliner a parcouru le même segment de 11 points avant et après extraction sur Chrome et WebGPU. Elle mesure 0 px de dérive pendant le trait, 236 cellules de matière et des échantillons identiques. Les empreintes SHA-256 du champ scalaire et du champ matériel coïncident sur les deux versions, y compris après rejeu. Les 48 tests ciblés passent. Sur Chromium tactile émulé, deux doigts ramènent le journal de 48 à 47 gestes, trois doigts restaurent les 48 et la rotation le conserve. Journaux Portly `tmp_a11e868e`, `tmp_9b4d59ea` et `tmp_3a830ee5`.

## Démarrage à froid

La première préparation GPU compile le visage avec son éclairage courant. La préparation qui précède l’activation du pinceau prend en charge son applicateur, la variante d’occlusion du mode Auto et le préchauffage des intersections. Le banc distingue le visage visible de l’acceptation des gestes.

| Passage sur Mac M4 | Premier visage | Peinture disponible | Charge en fin de passage |
| --- | ---: | ---: | ---: |
| v37, référence | 3,807 s | 7,872 s | 5,5 |
| v38 | 3,553 s | 7,720 s | 5,8 |
| v38 | 3,673 s | 7,796 s | 5,2 |
| v37, référence | 3,782 s | 7,878 s | 5,3 |

Chaque passage ouvre un profil vierge avec un sel WGSL distinct. Les quatre passages créent 46 pipelines, dont quatre inutilisés et aucun doublon. Le pilote ne relève aucune erreur GPU ou de page. Cette série sous charge mesure un gain de 109 à 254 ms sur la première image dans les paires adjacentes. Le seuil absolu de 4 s demande une confirmation au calme. Serveurs sur la boucle locale, bundle instrumenté et mesure `tmp_3a830ee5`.

## Regard et version publique

Le banc du visage vivant a rejoué neuf gestes. Un dépôt d’eyeliner déclenche exactement un regard après retrait. L’estompe, la gomme, l’annulation, l’interruption du geste et le changement d’outil en déclenchent zéro. Le doigt conserve la paupière fermée entre deux contacts. La sortie de l’étape libère la pose. Journal `tmp_fae78a8d`.

Le contrôle de compatibilité de la v38 retrouve les 763 routes de la v37 hors document d’entrée, dont 314 ressources incorporées vérifiées par SHA-256 et 449 objets R2 accessibles. Le parcours public vérifie le tutoriel, la bibliothèque, les réglages de rendu et l’essayage photo. Journal `tmp_1ce72a58`.

## Comparaison des images

Sur le style Soft glam avec le carré court et la phase des mèches fixée à 3 s, les vues Face et Yeux de la v38 présentent chacune un écart maximal de 0/255 sur 495 444 pixels par rapport à la v37. La référence répétée présente le même écart nul. Journal `tmp_6bbf02ab`.

Le pilote versionné `scripts/load-shaders-drive.mjs` accepte deux seuils optionnels. `MAX_START_LOAD=4` attend avant chaque passage compté que la moyenne sur une minute soit inférieure à 4 et consigne la charge de départ. Après quatre minutes continues au-dessus du seuil, il sort en erreur en signalant la mesure différée. `FIRST_FACE_BEFORE_MS=4000` exige que le visage apparaisse strictement avant 4 000 ms et que le studio devienne interactif sans erreur. Le délai du pinceau figure séparément dans le résultat.

Un second contrôle capture la toute première image conservée dès son insertion dans la page. Écart maximal de 0/255 sur 495 444 pixels entre les deux v37 puis entre v37 et v38, avant la finition du personnage. Journal `tmp_4bf483a3`.

Les 147 fichiers Vitest versionnés contiennent 1 923 tests. Le passage complet a réussi 1 911 cas et signalé 12 échecs dans le banc de capacité. Ses studios de test contournaient le constructeur et omettaient le nouveau tampon d’appui. Après initialisation de ce tampon dans le banc, ses 14 tests et le contrôle TypeScript passent. Journaux `tmp_9f0be7ae` et `tmp_5b43bc78`.

La recette eyeliner passe également sur CPU avec rendu WebGPU puis WebGL2. Les deux parcours ont une dérive nulle à la souris et au doigt, et un rejeu exact des champs sur leur moteur. Journal `tmp_6735ba16`.

Deux fenêtres de quatre minutes sont restées au-dessus de la charge de départ exigée. La seconde se termine à 5,32 et le pilote refuse la qualification comme prévu. Le contrôle fonctionnel du seuil sur cache système existant accepte 1 586 ms pour un plafond de 15 000 ms et refuse 1 519 ms pour un plafond de 1 ms. Journaux `tmp_e4b27296`, `tmp_994efac7` et `tmp_959004b6`.

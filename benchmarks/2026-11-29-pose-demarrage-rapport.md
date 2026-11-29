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

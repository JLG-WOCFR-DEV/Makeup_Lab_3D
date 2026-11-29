# Réservation des calques après réouverture d’une étude

La v39 mémorisait les zones demandées au survol pendant toute la vie du studio. Une étude restaurée pouvait donc retrouver ses calques vides et hériter du souvenir d’une réservation déjà réussie. Dans ce cas, le premier appui devait réserver lui-même les zones que le survol aurait pu préparer.

En v40, `HoverReservations` limite les tentatives répétées à la liste de calques ouverte. Un import ou un changement de trousse avec une autre liste permet de préparer de nouveau la même zone. L’empreinte et son miroir ont priorité. Les régions habituelles du produit sont ajoutées quand elles tiennent dans la première moitié de la capacité disponible pour l’étude. La table de cellules du masque à réserver est commune au survol et au contact.

## Vérification

Le parcours traverse une joue au fond de teint, estompe la matière, annule, rétablit et réimporte l’archive. Il rouvre ensuite deux fois la même étude vide et survole la joue avec la symétrie activée. Sur la v39, le contrôle échoue dès que la réservation attendue des deux joues manque. Journal Portly `tmp_ee7fdcb5`.

Sur la v40, les deux restaurations donnent les mêmes cinq régions dans les trois moteurs. Les deux joues, les deux paupières et la peau du visage sont prêtes avant l’appui. L’archive et l’historique restent exacts. L’écart maximal du champ matériel au rejeu CPU vaut 4,85 × 10⁻⁸ sur WebGPU compute et zéro sur CPU avec rendu WebGPU ou WebGL2. Journal `tmp_45d4bb1c`.

Le build et les 23 tests ciblés passent. Les tests de capacité vérifient notamment le cas où il reste une seule place. Le survol d’une paire en miroir est refusé et celui d’une zone seule reste possible. Avec deux places, la paire est réservée. Journaux `tmp_45d4bb1c` et `tmp_4d328024`.

Le Site v40 sert les 799 routes de la v39 hors document d’entrée. Le parcours sur l’URL publique charge le style de 156 gestes, le tutoriel, la bibliothèque et l’essayage photo avec adaptation réversible de la lumière. Journal `tmp_8640a9ee`.

## Démarrage à froid sur Mac M4

Les deux passages ont démarré sous le seuil de charge fixé à 4. Chaque passage utilise un profil Chrome vierge et un sel WGSL distinct sur le bundle v40 servi en boucle locale.

| Passage | Charge au départ | Premier visage | Peinture disponible | Charge à la fin |
| --- | ---: | ---: | ---: | ---: |
| 1 | 3,86 | 4,809 s | 10,237 s | 5,3 |
| 2 | 3,93 | 3,600 s | 7,582 s | 5,1 |

Le contrôle du premier visage sous 4 s échoue sur le premier passage. Les deux créent 46 pipelines, dont quatre inutilisés et aucun doublon. Le pilote ne relève aucune erreur de page ou de GPU. Journal Portly `tmp_bde7050a`.

# Traits perdus au démarrage (OP-17) — 25 décembre 2026

Un trait tracé pendant le chargement, ou juste après « pinceau prêt », pouvait être perdu, coupé, posé ailleurs ou pris pour une rotation. Le visage est visible plusieurs secondes avant que le pinceau soit prêt : l'utilisateur commence souvent là.

## Défauts trouvés

| Défaut | Correction |
|---|---|
| L'app cherchait l'étude enregistrée juste **après** avoir déclaré le pinceau prêt : l'appui en cours était coupé, et une étude rouverte remplaçait le trait déjà posé | Le pinceau n'est prêt qu'une fois l'étude ouverte (`expectStudy()` / `studyOpened()`). Les appuis reçus avant se posent sur elle |
| À une étape de maquillage, le studio démarrait en Rotation avec le blush ; le bon produit n'arrivait qu'à la fin | `openingEquipment()` connaît l'étape, son produit et son outil avant le chargement |
| Le visage glissait de 220 px à la fin du chargement, quand le tiroir était pris en compte | Il apparaît directement à sa place. Un appui retenu garde le cadrage sous lequel il a été tracé |
| De deux traits tracés pendant l'attente, seul le dernier survivait | Huit appuis au plus attendent, dans l'ordre ; un refus est annoncé |
| Un trait lent perdait sa fin au-delà de 256 points | Limite portée à 2 048 |
| Au doigt, une page figée un instant déclenchait la pipette (appui long) sur un doigt déjà parti | Seul le temps où la page répond compte dans l'appui long |
| Au doigt, pendant le chargement, le navigateur pouvait prendre le trait pour un défilement | `touch-action: none` sur la scène |
| Une teinte choisie pendant l'attente était remplacée par la teinte par défaut de l'étape (caramel choisi, beige doré équipé) | L'équipement automatique lui laisse la place |

Après dix secondes d'attente, un appui reste annulé, et le message le dit. C'est un choix : un trait qui surgit si tard surprendrait.

Aucun format, solveur, préférence ni shader ne change.

## Contrôles

`scripts/startup-press-drive.mjs` ouvre un profil vierge à chaque passage et mesure le trait en mm sur la peau.

| Contrôle | Résultat |
|---|---|
| Bureau, GPU : huit moments, du chargement à la préparation du produit | validé, 8 sur 8 ; départ et fin à 0 mm |
| Bureau, repli CPU : cinq moments | validé, 5 sur 5 |
| Mobile, GPU et CPU | validé, chaque moment au moins une fois ; l'appui posé pinceau prêt, 6 sur 6 après la correction de la pipette |
| Reproduction avant correction | trait perdu ou coupé à chaque passage, sauf attente de plus de dix secondes |
| Tests rapides | validé, 1 971 passés, 1 ignoré (délais allongés, Mac chargé) |
| `held-press`, `op04-draft`, `workflow-steps`, `op09-mobile`, `stabilizer` | validé |
| Ouverture sur Visage, Teint, Yeux, Lèvres et sur deux exemples | validé, même produit et même outil qu'avant ; au Teint, le rayon est maintenant toujours celui de l'étape (0,07), alors qu'il variait selon l'ordre d'arrivée |
| `op05`, import | validé ; le pilote visait pendant le recentrage du visage, il attend maintenant |
| Types, format, lint, budget | validé : 0 erreur, 669 279 o au démarrage (+370), 42 pipelines |

Échecs déjà présents avant ce lot, vérifiés sur la version précédente : `lot40-layout-drive` (étape FX, Miroir) et `lot6-startup-drive`. Ce dernier passe maintenant au bureau ; sa partie mobile cherche une barre d'onglets supprimée. `lot4-library-drive`, `style-examples-drive` et `lot6-welcome-drive` attendent un ancien format, un ancien nombre de styles et un bouton déplacé ; non comparés à la version précédente. Tous relèvent d'OP-18.

## Trouvé au passage, non corrigé

Avec trois studios ouverts ensemble sur la même carte graphique, un exemple de style ne finit pas de s'ouvrir. L'animation du visage continue d'envoyer des images, la file de la carte prend 4 à 5 s de retard, et chaque tranche du rejeu attend cette file. La version précédente se comporte de la même façon. Seul, le même exemple s'ouvre en 2 à 4 s. Une carte lente, un téléphone par exemple, pourrait montrer ce défaut : à traiter dans OP-21, en retenant les images tant que la file est en retard. En attendant, `probe.mjs PART=example` se lance seul.

**Non exécuté** : tests lents (code non touché), vrai téléphone, vraie main. Aucune image n'a été regardée.

## Retour arrière

Annuler le commit suffit : aucune donnée enregistrée n'en dépend.

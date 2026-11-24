# Eyeliner au zoom maximal et chaîne à perle articulée

Sur un MetaHuman, choisir **Pendante · chaîne et perle** sur un lobe dégagé. Activer **Visage vivant** et **Physique des bijoux**, laisser les yeux en automatique, puis appliquer **Eyeliner crème · noir**. Au retrait du pinceau, les yeux se rouvrent, le regard part sur le côté et la tête suit. Les préférences existantes pilotent le prototype, indépendamment du look et du projet.

## Pose de travail

Le survol retient la tête. Aux coins externes des yeux, une marge projetée tient compte du zoom et du rayon de l’applicateur. L’appui fige la pose affichée dès le premier événement, y compris pendant l’arbitrage tactile ou l’allocation de calques. Une tenue supplémentaire de 350 ms permet d’enchaîner des touches. Les délais suivent l’horloge du visage.

Au retrait après un dépôt, le réalisateur attend la fin de la pose fonctionnelle des yeux et leur réouverture avant de proposer un regard latéral. La tête suit ce regard après 120 ms, autour d’un pivot situé sous le visage. L’amplitude maximale de rotation horizontale est de 0,65°. Les yeux forcés et la réduction de mouvement conservent leurs priorités.

## Articulation

L’attache reste sur le lobe. Le pendule supérieur conserve la masse et les sondes du bijou entier. Le second pendule porte la tige, la calotte et la perle, avec un pivot à 23,4 mm sous l’attache mobile. Il reçoit le mouvement de ce pivot en mètres et conserve sa direction inertielle lorsque le dernier maillon change d’orientation. Les sondes autour de la perle couvrent aussi son débattement relatif. La pose de la caméra n’intervient dans aucune de ces forces.

Cette approximation à deux pivots est propre au modèle de chaîne à perle. Les maillons du haut forment une seule pièce et le mouvement de la perle ne renvoie pas de couple vers elle.

## Vérification du 23 novembre

Le banc `scripts/eyeliner-poise-proof.mjs` utilise un contexte Chromium vierge, le vrai Studio, MakeupNeutral, un lobe dégagé et la distance minimale des contrôles de caméra (14). Le repère écran est un sommet de peau déformé du premier triangle touché. Le parcours enregistre onze échantillons sur la paupière, avec les mêmes coordonnées écran, pressions et temps pour les deux passages. Un appui tactile synthétique distinct démarre sans survol.

| Rendu et peinture | Dérive souris / tactile (pixels CSS) | Cellules ayant reçu du pigment | Départ du regard / de la tête après retrait (s) |
| --- | --- | ---: | --- |
| WebGPU et calcul GPU | 0 / 0 | 236 | 1,78 / 1,92 |
| WebGPU et peinture CPU | 0 / 0 | 236 | 1,75 / 1,88 |
| WebGL2 et peinture CPU | 0 / 0 | 236 | 1,73 / 1,87 |

Sur chaque moteur, le second passage depuis la pose initiale a enregistré les mêmes échantillons UV. Les empreintes SHA-256 des champs scalaire et matériel coïncident après le premier passage, après la reprise du mouvement, après le rejeu du journal et après le second passage. Les deux articulations ont tourné dans chacun des trois parcours. Les mesures de mouvement portent sur la géométrie projetée et le tactile a été testé dans Chromium sur Mac.

Le banc se lance sur le serveur Vite du studio avec `node scripts/eyeliner-poise-proof.mjs` via Portly. Les variantes utilisent `PROOF_QUERY=paint=cpu` et `PROOF_QUERY=backend=webgl`.

La compilation de production et les 464 tests sélectionnés dans 15 fichiers passent. Neuf contrôles de contact ont d’abord dépassé le délai par défaut de 5 s sous charge. Ils ont ensuite réussi avec un délai de 30 s fourni en ligne de commande.

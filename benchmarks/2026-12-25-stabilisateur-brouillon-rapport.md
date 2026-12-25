# Stabilisateur « Précis » et traits perdus — 25 décembre 2026

L'essai simulé d'OP-15 montrait que « Précis » coupait la fin des traits de plus de 3 mm. En le corrigeant, un second défaut est apparu, sans rapport avec le stabilisateur : le brouillon automatique coupait ou perdait des traits.

## Stabilisateur

| Défaut | Correction |
|---|---|
| Le trait lissé suit le pointeur avec du retard, et ce retard était abandonné au relâchement | Au relâchement et à la sortie de la peau, le trait est mené jusqu'à la dernière position du pointeur, au rythme du geste (`settle()`) |
| Le lissage repartait de zéro à chaque ouverture de geste : après le premier point, puis à chaque recharge automatique du pinceau, avec un recalage brusque | Il suit l'appui entier ; il repart à neuf à l'appui suivant ou quand le pointeur quitte la peau |
| Au-delà de 0,045 UV de retard (geste rapide), le trait sautait sur le pointeur | Le retard est borné à cette valeur, sans saut ; seul un vrai saut du pointeur fait repartir le trait |
| Les points reçus pendant l'ajout d'un calque n'étaient pas lissés, puis le trait repartait de l'ancienne position | Ils sont lissés dès leur réception |

Une touche reste une touche (moins de 4 px au total), et un appui annulé n'est pas prolongé. Aucun format, solveur ni préférence ne change : seuls les nouveaux gestes en « Doux » ou « Précis » sont concernés.

### Mesures (main synthétique, quatre tirages, 160 px/s)

Écart entre le bout du trait et l'arrivée voulue, en mm :

| Trait | Direct | Doux avant → après | Précis avant → après |
|---|---|---|---|
| Aile, souris | 0,12 | 1,01 → 0,19 | 3,26 → 0,19 |
| Aile, doigt | 0,33 | 1,12 → 0,33 | 3,34 → 0,33 |
| Paupière, souris | 0,35 | 0,97 → 0,34 | 2,95 → 0,34 |
| Paupière, doigt | 0,68 | 1,14 → 0,68 | 2,98 → 0,68 |

L'écart moyen au trait voulu reste de 0,16 à 0,35 mm. Sur l'aile, « Précis » ne fait pas mieux que « Direct » face à ce tremblement (0,26 contre 0,19 mm à la souris) ; « Doux » est un peu meilleur. L'avance de « Précis » sur une vraie main n'est donc pas démontrée.

## Traits perdus pendant le brouillon

Deux secondes après la dernière modification, le brouillon lit l'étude sous le verrou du studio. Si l'utilisateur reprenait le pinceau à cet instant, son trait était coupé au premier point ou ignoré en entier, quel que soit le stabilisateur. Reproduit trois fois sur 67 traits, sur un Mac très chargé.

- `Studio.captureDraft()` renonce si un appui est en cours ; le brouillon attend le calme suivant, sans message d'échec.
- Un appui commencé pendant la lecture est retenu puis rejoué à ses heures d'arrivée, par le mécanisme qui sert déjà au démarrage (`DeferredStartupPress`). Enregistrer et Exporter gardent leur comportement.

## Contrôles

| Contrôle | Résultat |
|---|---|
| `scripts/stabilizer-drive.mjs` : fin de trait, une seule annulation, geste rapide, recharges, calque en attente, symétrie, sortie de la peau, brouillon, touche, appui annulé | validé sur bureau et mobile, GPU et CPU, 0 échec |
| Brouillon pendant un trait, lecture ralentie (150 et 1 500 ms) | validé, trait entier dans les deux cas |
| Boucle de traits avec le vrai brouillon | 24 traits, 0 perdu ; la coïncidence n'est pas garantie sur une série aussi courte |
| `op04-draft-drive.mjs`, `held-press-drive.mjs` | validé |
| Tests rapides | validé, 1 965 passés, 1 ignoré ; délais allongés en ligne de commande, le Mac étant chargé à plus de 40 par une autre session (avec les délais normaux, dépassements de 5 s et un seuil de vitesse manqué) |
| Tests lents | non exécuté, code non touché |
| `lot24-brush-startup.mjs` (appui au démarrage) | non exécuté : il demande deux bundles servis à part. L'appui au démarrage est contrôlé dans [le rapport OP-17](2026-12-25-op17-appuis-demarrage-rapport.md) |
| Types, format, lint, budget | validé : 0 erreur, 668 909 o au démarrage, 42 pipelines |

`missed` de `op15-liner-trial.mjs` est la plus grande distance d'un point voulu au tracé obtenu : 0,5 à 1,3 mm, contre 2,95 à 3,34 mm avant avec « Précis ».

**Non exécuté** : vraie main, vrai téléphone, stylet. Aucune image n'a été regardée.

## Retour arrière

Annuler le commit de ce rapport suffit : aucune donnée enregistrée n'en dépend.

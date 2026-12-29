# OP-28, suite · Le regard et la tête suivent la caméra (`head-follow-v1`) — 29 décembre 2026

## En bref

- **Le regard suit la caméra d'office.** Un « non » déjà enregistré est gardé. Un réglage du visage vivant enregistré sans jamais toucher au regard compte comme « jamais choisi » : il s'allume.
- **La tête accompagne les yeux.** Ils partent seuls ; à partir de 12° elle prend le relais, de 10° au plus sur le côté et 3° en hauteur. De profil, elle revient au centre avec le regard.
- **Seulement en outil Rotation.** Pinceau en main, les yeux suivent mais la tête reste droite. Un trait posé trop tôt attend qu'elle soit au centre.

Réglage : **Rendu › Visage vivant › Suivre la caméra du regard**. Rien n'est écrit dans le look ni dans le projet. Mouvement réduit : ni les yeux ni la tête ne bougent.

## Mesures dans le vrai studio, neuf visages

Angles lus sur les globes déformés et sur la tête, pas sur les valeurs demandées.

| Contrôle | Résultat |
| --- | --- |
| Caméra à 24° de chaque côté : écart du regard | validé : 0,1 à 1,0° (critère 2°) ; tête 8,6 à 9,4° |
| Caméra à 38° | validé : tête et yeux chacun à sa limite |
| De profil : tête revenue | validé |
| Vrai glisser à la souris : la tête suit pendant le geste | validé : 9,8 à 10,4° pour une caméra à 35° |
| Pinceau en main : la tête ne suit pas | validé |
| Pinceau repris et trait posé aussitôt : tête à 0° pendant tous les dépôts | validé |
| « Non » enregistré, mouvement réduit | validé (makeup-neutral) |
| Option coupée : tête identique au bit près à celle d'avant | validé, `tests/head-follow.test.ts` |
| Recette complète 55 verts sur 56. Seul rouge : double tap en portrait mobile, défaut ancien corrigé depuis (voir plus bas). Après la correction, 30 contrôles touchés (gestes, mobile, démarrage, tests rapides, budget) relancés : 30 verts. Les 26 autres n'ont pas été rejoués après elle |
| Coût par image pendant une rotation | non exécuté : Mac trop chargé (il faut moins de 4) |
| Téléphone réel | non exécuté |
| Avis sur l'image | attendu |

## À savoir

- La tête tourne vers la caméra : en Rotation, on voit donc le côté du visage avec 10° de moins qu'avant, entre 25 et 45° environ. De profil, rien ne change.
- Le défilé du mode Shooting part maintenant en douceur de la position de la tête, au lieu de la remettre droite d'un coup.

## Défaut ancien trouvé et corrigé

Au doigt, un double tap près de l'œil **pendant un clignement** recadrait et laissait aussi deux points de maquillage. Reproduit à chaque essai, avec ou sans le suivi du regard : ce lot n'en est pas la cause. Ces tapes attendent maintenant comme les autres, et la paupière finit sa course juste avant le dépôt. Un doigt immobile ne dépose plus non plus si la pose tarde trop. Tests ajoutés, et un cas permanent dans `lot40-layout-drive.mjs`.

## Retour arrière

Pour soi : couper le réglage. Pour tous : retirer `eyeContact: true` de `withEyeContact()` (`face-motion.ts`). Pour la tête seule : ne plus passer `towards` dans `stepFace()` (`studio.ts`).

Contrôle : `FACES=makeup-neutral,zuri node scripts/head-follow-drive.mjs`.

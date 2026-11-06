# Coiffage réel au goupillon — 3 novembre 2026

Les nouveaux gestes au goupillon orientent maintenant les mèches de sourcils et de cils selon le sens du glisser et la pression. Les racines restent fixes. Le gel et le mascara continuent à se déposer ; une réserve vide permet de coiffer sans matière. Les indications du studio et de la palette expliquent ce comportement. Aucune surbrillance colorée n’a été réintroduite.

## Modèle et compatibilité

Voir [FIBER_GROOM_MODEL.md](../FIBER_GROOM_MODEL.md). `fiber-groom-v1` est enregistré par geste dans MakeupLook v0.11. Le passage depuis v0.9/v0.10 conserve le masque, la densité, les champs et les anciens gestes. Aucun ancien dépôt n’est transformé en coiffage. Le format de checkpoint et le conteneur `.makeup` restent inchangés.

Le calcul déforme les petites cartes des assets de sourcils/cils, avec une courbure croissante vers la pointe, bornée à ±64,8° et ±39,6° respectivement. Normales, tangentes et bornes suivent la géométrie. Le neutre de morphologie est figé avant le premier coiffage ; après modification de forme, le coiffage est reconstruit depuis la nouvelle forme. La peinture GPU reste autoritaire et indépendante de ce cache géométrique CPU.

## Qualification

Le banc `scripts/build-fiber-groom-proof.mjs` produit une page figée sans HMR. Elle charge une étude synthétique, émet de vrais événements de pointeur dans le Studio, utilise d’abord des réserves nulles, puis recharge du gel pour contrôler le dépôt combiné. Elle ne lit ni n’écrit IndexedDB et ne touche pas l’étude principale. Les résultats bruts sont dans [2026-11-03-coiffage-mesures.json](2026-11-03-coiffage-mesures.json).

| Contrôle | Résultat |
| --- | --- |
| WebGPU compute, CPU sur WebGPU, CPU sur WebGL2 | Parcours de coiffage réussis sur les trois moteurs |
| Géométrie sur MakeupNeutral | 601 mèches de sourcils et 67 mèches de cils orientées |
| Déplacement maximal des racines | Exactement zéro |
| Coiffage à réserve vide | Tous les champs cosmétiques restent exactement nuls |
| Coiffage et dépôt de gel après recharge | Réussis sur les trois moteurs |
| Avant/après, rejeu JSON, annuler/rétablir, archive `.makeup` | Positions et normales identiques bit à bit |
| Modification de morphologie puis retour neutre | Géométrie modifiée, puis coiffage initial retrouvé exactement |
| Style Naturels → Fournis → Naturels | Nouveau style coiffé et retour exact |
| Tests `fiber-groom.test.ts` | 11 réussites, dont les neuf profils du catalogue |
| TypeScript et build de production | Réussis |
| React Doctor local sur `App.tsx` | Aucune erreur ; une alerte de complexité existante |

Les tests géométriques vérifient aussi deux sens opposés du glisser, la pression, le clic immobile, les restrictions de zone, un calque masqué, l’absence d’effet sur les gestes historiques et l’égalité entre livraison incrémentale et rejeu complet. Les neuf profils sont issus de `METAHUMAN_FACES`, sans liste réduite codée en dur.

La suite globale, exécutée avec un seul worker, donne **689 réussites et 17 échecs sur 706 tests**. Parmi les échecs, six étaient déjà documentés dans le [rapport des surfaces](2026-11-02-surfaces-rapport.md) : deux mesures extrêmes Aoi, deux contrôles Lani, une mesure de symétrie des lèvres Zuri et la sonde `zz-probe-lips` sans `PROBE_OUT`. Onze autres ont dépassé cinq secondes. La relance isolée de `avatar-surface.test.ts` et `hair-fibres-dense.test.ts` passe intégralement, **38/38**, sans changer les délais ; elle couvre dix de ces dépassements. Le test de creux de dépôt à une frontière reste au-delà de cinq secondes en isolation (6,344 s). Aucun seuil n’a été relevé ni test masqué ; la suite globale n’est donc pas déclarée verte.

## Limites

La déformation porte sur les mèches des cartes existantes, qui peuvent représenter plusieurs poils ensemble. Elle ne simule ni collisions entre poils, ni ressorts, ni tenue mécanique du gel. Les limites de couverture et du mapping existants demeurent. Le temps de rejeu du plus grand journal autorisé n’est pas qualifié. Ce lot ne constitue pas une validation du P0 complet.

La comparaison avant/après est conservée localement dans `output/fiber-groom/comparaison.jpg`. Les assets Epic et les captures restent ignorés par Git. Aucun commit ni push n’a été effectué.

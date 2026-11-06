# Courbure des cils et continuité des brins — 3 novembre 2026

## Résultat

DialKit **Le rendu → Cils → Courbure · %** complète longueur, épaisseur et densité pour les six styles. Plage 0–200 %, pas de 5 %, valeur neutre 100 %. Zéro produit des brins droits ; 200 % renforce la courbure du style. Le choix est mémorisé sur l’appareil. Les anciennes préférences sans `curl` se lisent à 100 %. Le format du look et du projet ne change pas.

## Cause des zigzags

Le défaut de la capture a été reproduit sans maquillage ni goupillon : sept angles supérieurs à 70° sur le naturel neutre, maximum 105,951°. Les hypothèses étaient, dans l’ordre : assemblage des rangées de guides, interpolation cubique, puis coiffage. L’inspection des cartes a confirmé la première.

Trois cartes avaient des sommets gauche/droit presque au même V, mais de part et d’autre d’une frontière d’arrondi à cinq décimales. Les cartes 58, 71 et 134 formaient alors deux rangées à un seul sommet. Le trajet sautait d’un bord à l’autre. Ce n’était pas un problème de diamètre ou d’anticrénelage.

`fiberGuideRows()` trie désormais les sommets par V et regroupe ceux à moins de 1e-5 du premier sommet de la rangée, puis trie U dans la rangée. La correction est partagée par `eyelash-fibres-v4` et `brow-fibres-v2`. V2/V3 des cils restent disponibles pour comparaison avec leur assemblage historique. Les sources Epic, diamètres, effilement et résolution des tubes sont inchangés. L’instrumentation temporaire du diagnostic a été retirée.

## Courbure indépendante de la longueur

`eyelash-styles-v2` multiplie la flexion de chaque segment relativement à la première direction, puis reconstruit les 19 centres de section avec leurs longueurs initiales. Une première application aux seuls points de contrôle a échoué au test de conservation (jusqu’à 22,5 % d’écart sur un segment après interpolation) ; l’application aux centres effectivement rendus corrige ce défaut.

Les racines restent fixes ; les `makeupUV` sont identiques bit pour bit quand seule la courbure change. Le contrôleur conserve l’ordre reconstruction depuis le neutre → morphologie → coiffage/contacts. Les preuves attendent la stabilisation des contacts et de la lecture de matière avant toute comparaison exacte.

## Qualification

- Test rouge initial : sept cassures retrouvées avant correction, puis disparition après correction.
- `tests/eyelash-curvature.test.ts` : dix tests, neuf visages × six styles × trois courbures, soit 162 configurations sans angle entre segments supérieur à 70°. Racines et rectitude à zéro à moins de 0,2 µm ; erreur relative de longueur par segment inférieure à 0,1 % ; UV de mascara identiques bit pour bit.
- Suite ciblée de neuf fichiers : 88 tests réussis, couvrant styles, géométrie des cils/sourcils, coiffage et contacts/worker. Après le dernier ajustement de longueur, les dix tests de courbure sont repassés.
- Contacts sur assets réels : trois tests supplémentaires réussis pour MakeupNeutral, styles naturel, fourni et volume dense ; 24 autres cas de cette matrice volontairement non exécutés.
- TypeScript et build de production réussis. React Doctor local : aucune erreur, 13 avertissements sur l’ensemble du studio, dont la complexité de RenderDials et le chargement séquentiel des cils. Aucun appel à son API de score. Le build a aussi nécessité de typer un niveau de mip de cheveux avec `float()`, sans changement de sa valeur.

La preuve `scripts/eyelash-curl-proof.tsx`, construite avec `scripts/build-eyelash-curl-proof.mjs`, utilise une étude synthétique sans IndexedDB. Elle compare les courbures 0/100/200 %, l’ancien guide, un dépôt au pointeur et les retours exacts après changement de style, morphologie, annuler/rétablir et archive `.makeup`. Résultats détaillés et contrôles de l’interface dans `2026-11-03-courbure-cils-mesures.json` ; captures dans `output/eyelash-curl/`.

Les trois parcours passent : WebGPU compute, CPU sur WebGPU et CPU sur WebGL2, sans erreur GPU ou de contacts. Le curseur réel a été testé au clavier : Fin donne 200 % et une géométrie à `curl: 2`, le rechargement conserve 200 %, Début donne 0 %, puis « Proportions du style » retrouve 100 %. Cible mesurée à 345 × 44 px. Aucun geste de maquillage n’est ajouté par ces actions.

Ces réglages restent artistiques, sans calibration de recourbe-cils réel. Le contrôle de continuité au repos ne garantit pas l’absence de toute intersection après une combinaison arbitraire de brossage, morphologie et contacts. Les temps du parcours avec contacts comprennent les attentes de stabilisation et ne sont pas des mesures de latence d’interaction ou de FPS.

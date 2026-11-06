# Poils individuels, courbure et tenue — 3 novembre 2026

Les nouveaux passages de goupillon fléchissent séparément les brins des sourcils et des cils. La racine reste fixe ; les sections suivantes forment une courbe progressive dans le sens du geste. Le liant effectivement déposé par le gel ou le mascara ralentit le retour vers la forme initiale, selon la couverture et le séchage. La réserve vide permet toujours de coiffer sans dépôt.

Dans le studio, choisir le goupillon et un gel sourcils ou un mascara, puis glisser sur les poils. Le bouton **Lire** ou **+30 s** dans le temps de matière permet d'observer la tenue. En pause, le coiffage et son retour restent figés. Aucune surbrillance de région n'est ajoutée.

## Modèle

Voir [STRAND_GROOM_MODEL.md](../STRAND_GROOM_MODEL.md). `fiber-groom-v2` est enregistré dans MakeupLook v0.12. Les anciens gestes v1 gardent leurs coefficients et leur interprétation. Masques, densités, réserves, solveurs de dépôt et checkpoint `paint-f32-v2` ne changent pas.

Les sourcils utilisent des tubes procéduraux guidés par les cartes Epic ajustées : 12 segments par brin, 4 sommets par section. Le style Naturels fournit de 2 414 à 2 515 brins selon les neuf visages. Les cils réutilisent leurs tubes existants, y compris le contrôleur de styles ajouté par un autre chantier. Les UV et les indices restent immuables. La longueur des segments est conservée ; positions, normales, tangentes et bornes suivent la courbe.

Les champs matière CPU ou GPU sont lus aux coordonnées de chaque section, avec la conversion V canonique vers les lignes d'atlas. Le quatrième canal matériel n'est jamais interprété comme du liant. Sur GPU, les relectures de diagnostic existantes alimentent la tenue à cadence limitée ; le transfert de matière reste décidé sur GPU. Une pression nulle n'a aucun effet et une retouche légère renouvelle progressivement le contact, sans réactiver instantanément toute la courbure passée.

## Qualification

Le banc `scripts/build-strand-groom-proof.mjs` compile une page isolée, sans HMR ni accès à IndexedDB. Des événements de pointeur traversent le Studio réel. Il compare le même journal à réserve vide puis avec dépôt, vérifie l'historique et archive/restaure le résultat après 12 secondes. L'étude courante reste intacte.

Les mesures finales sont regroupées dans [2026-11-03-poils-individuels-mesures.json](2026-11-03-poils-individuels-mesures.json). La capture locale est `output/strand-groom/comparison.jpg`.

| Contrôle | Résultat |
| --- | --- |
| WebGPU compute, CPU sur WebGPU, CPU sur WebGL2 | Trois parcours réussis, aucune erreur de rendu capturée |
| Brins orientés par les gestes synthétiques | 2 337 brins de sourcils et 120 cils |
| Déplacement des racines | Exactement nul |
| Réserve vide | Tous les champs de produit restent nuls |
| Avant/après, JSON, annuler/rétablir, `.makeup` | Positions et normales identiques bit à bit |
| Morphologie puis retour neutre | Forme changée, coiffage retrouvé exactement |
| Naturels → Fournis → Naturels | Nouveau style coiffé, retour exact |
| Tenue après 12 secondes | Courbure conservée avec produit, retour presque complet sans produit |
| Lecteur de couverture/humidité GPU contre référence CPU | Écart maximal 5,056 × 10⁻⁶ sur le même journal ; 0 sur les chemins CPU |
| Projet sauvegardé à 12 secondes puis rouvert | Géométrie tenue retrouvée bit à bit |
| Recharge et passage combinant coiffage + dépôt | Réussis sur les trois moteurs |

Le parcours WebGPU conserve 57,8 % de la somme initiale des distances au carré à la géométrie au repos avec produit, contre 0,046 % sans produit. Il s'agit d'un indicateur géométrique du scénario, pas d'une mesure de tenue cosmétique. Les dépôts des trois parcours dépendent de leurs temps de pointeur réels ; leurs amplitudes ne constituent pas une comparaison de solveurs. Le contrôle CPU/GPU utilise bien le même journal.

Les appels de pointeur prennent en médiane / p95 **32,1 / 55,7 ms** sur WebGPU compute, **32,4 / 48,9 ms** en CPU sur WebGPU et **16,6 / 36,3 ms** en CPU sur WebGL2 (48 appels chacun, Mac utilisé par d'autres chantiers). Ce coût comprend le traitement du Studio et le coiffage ; ce n'est pas une mesure GPU ou une garantie de fréquence.

Les tests spécifiques vérifient les neuf profils du catalogue et six styles de sourcils, l'indépendance des brins, les fibres hors empreinte, les racines, la longueur des segments, la pression nulle, la retouche légère, la tenue gel/mascara, le séchage, les UV immuables et la compatibilité v1. TypeScript et build de production réussissent. React Doctor local sur `App.tsx` ne trouve aucune erreur et conserve une alerte de complexité existante ; aucune API de score n'est utilisée.

La suite globale donne **1 246 réussites et 11 échecs sur 1 257 tests**, sans dépassement de délai. Cinq échecs de `extended-mapping.test.ts` révélaient que les cils historiques, chargés hors du nouveau contrôleur, étaient exclus de la morphologie générale. La correction ne retire de cette morphologie que les maillages effectivement détenus par `EyelashController` ; les cils historiques suivent à nouveau les yeux et retrouvent exactement leur neutre.

Après cette correction, **85 tests ciblés sur neuf fichiers passent**, dont les cinq cas de mapping, les styles de cils, les fibres de sourcils, les deux versions de coiffage, le contrôleur des sourcils, le cache d'historique et les archives de projet. Le build de production est à nouveau réussi. Les six autres échecs globaux étaient déjà documentés : deux extrêmes Aoi, deux contrôles anatomiques Lani, la symétrie des lèvres Zuri et la sonde `zz-probe-lips` sans `PROBE_OUT`. Aucun seuil ni délai n'a été assoupli. La suite globale n'a pas été relancée après la correction ciblée et n'est pas déclarée entièrement verte.

## Limites

La tenue est un modèle géométrique amorti, normalisé, calculé depuis le contact et les champs matière courants. Elle ne simule pas les forces ni les collisions entre poils, les paquets de mascara ou l'adhérence entre fibres. Un changement tardif de couverture recalcule la tenue depuis l'état matière courant ; il ne reconstruit pas une histoire mécanique complète des dépôts. La flexion conserve la profondeur par rapport à l'œil. Les fibres sont procédurales, pas les courbes originales du groom Epic.

Les durées de pointeur mesurent la soumission CPU du parcours testé, sans garantir la latence visuelle ni 60 images/s dans le studio complet. Le temps maximal de rejeu d'un journal plein reste à qualifier. Aucun commit ni push n'a été effectué.

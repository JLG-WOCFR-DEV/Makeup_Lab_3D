# Makeup Lab 3D — publication v29 et correctif public v31

La v29 du 29 novembre 2026 livre le profil de dépôt du mascara (MakeupLook v0.22), l’adaptation du maquillage à la lumière du portrait et le placement du pli Douyin sur paupière couverte. La source applicative est `b628e61`. [Ouvrir le studio](https://makeup-lab-3d.jewoc.chatgpt.site)

## Construction et compatibilité

La source Sites `6337d475d523b8cb1ca7c70b4c9577f0e847bd7e` produit le point d’entrée `/assets/index-C5yCXaKZ.js`. Le manifeste de conservation est réparti entre la base v27 et un complément de 43 entrées. Cela permet de respecter la limite de 32 Mio par objet Git de l’hébergeur. Le déploiement public `appgdep_6b0c170161a88191ae8f83855eaf75cc` a abouti. Le SHA-256 de l’archive locale compressée est `4dc0ef3041c8050aa0f51aeadca1b461eb174c3eecacd2c8cdc824a06af4d432`.

Les 607 routes conservées de la v28 répondent en production. Les 158 ressources embarquées ont été téléchargées et vérifiées par SHA-256, dont les huit fichiers d’essayage photo. Les 449 routes R2 répondent à HEAD. Les 368 tailles annoncées concordent. Un GLB et une texture WebP R2 ont aussi été téléchargés et vérifiés par SHA-256.

## Recette publique

Chrome headless, profil neuf, 1 440 × 900, WebGPU. Les 13 étapes sont accessibles, le tutoriel Teint avance puis rend le focus, la galerie s’ouvre, Soft glam charge ses 156 gestes et les trois options de rendu s’activent. L’essayage pose le maquillage sur un portrait synthétique. Aucun échec de requête, de page ou de validation GPU dans ce parcours. Les résultats détaillés sont dans `output/gpt-sites/2026-11-29-v29/`.

TypeScript et les 20 tests ciblés du profil mascara, de l’essayage, de la forme des yeux, des aperçus d’éclairage et des préférences passent.

## Correctif v31 et vérification en production

Sur la v29, l’option d’adaptation modifiait le calcul et le libellé, mais les pixels restaient figés quand la vue maquillée était déjà affichée. Le banc précédent passait par « Avant », ce qui masquait le défaut. Le commit applicatif `d7cd4a3` déclenche le rafraîchissement du canevas à chaque changement de modèle. Le banc vérifie aussi la transition depuis la vue maquillée.

La v30 a dépassé la limite de taille du Worker à la publication. La v31 compresse les anciens bundles JavaScript dans le Worker et les restitue à la lecture. Le Worker passe de 66 à 41 Mio. Déploiement public réussi `appgdep_6b0c1846b7cc8191824c9db81f0c6a18`, source Sites `7da6ad1d5a943d8355ea255a88412daa1cce661a`.

Les 633 routes historiques de la v29 répondent. Les 184 ressources embarquées ont le même SHA-256 et les 449 routes R2 répondent à HEAD. Sur un portrait synthétique et le look Soft glam, la case est cochée à l’ouverture. La décocher change les pixels du canevas, la recocher rétablit exactement la première image. Le parcours complet passe sur le Site public. React Doctor en mode local ne signale aucun nouveau diagnostic.

## Limites

Le profil mascara module la quantité de matière ; son volume visuel sur les brins reste à qualifier. La réparation UV1 demeure un prototype hors ligne. La charge à une minute du Mac a atteint 6,84 avant le lancement de la recette et dépassait le seuil de 4 fixé pour le banc à froid. L’objectif de quatre secondes reste à démontrer.

## Suite du dépôt

Sur les 1 910 tests du dépôt, 1 890 réussissent au premier passage et 20 dépassent le délai de 5 s. Les 20 cas concernés réussissent en relance ciblée avec un délai de diagnostic de 20 ou 30 s. La configuration Vitest est inchangée. Le fichier d’essai local non suivi `tests/zz-probe-lips.test.ts` est exclu de ce décompte. La charge à une minute a dépassé 100 pendant la campagne. Un bundle de référence pour la prochaine mesure est disponible dans `output/2026-11-29-cold/dist`.

# Lot 6 — intégration des quatre branches (1er décembre 2026)

Le lot 6 est publié en v55. La branche d’intégration est partie de `b7b3c4e`. La révision applicative fusionnée sur `main` est `6064e92` et la révision du dépôt Sites est `0b665f0`. [Ouvrir le Studio](https://makeup-lab-3d.jewoc.chatgpt.site)

## Publication et corrections du 1er décembre

Sur ordinateur, une autorisation caméra accordée après le masquage de l’onglet laissait une piste active. Le pilote reproduit le défaut avec une autorisation différée. Le Studio libère désormais la piste tardive. Une déconnexion ou une erreur pendant le traitement d’une image arrête la caméra et propose de réessayer. Les contrôles utilisent une caméra simulée et ne sollicitent pas la caméra de l’utilisateur.

La composition photo et vidéo réutilise les valeurs sRGB lorsque les deux bornes d’un intervalle s’arrondissent au même octet. Près des seuils, elle emploie la formule d’origine. Un test couvre les 255 seuils. Sur un jeu déterministe de 640 × 480 pixels avec les deux modèles de pigments, avec et sans adaptation de lumière, l’image et les compteurs restent identiques à la référence.

Après intégration du formatage et des mises à jour de `main`, la suite compte 1 976 réussites et une sonde facultative ignorée (délai de diagnostic de 120 s). Le parcours combiné de peinture, remplacement de teinte, historique et réouverture de projet passe sur les trois moteurs. Le build et le contrôle de format passent. React Doctor relève 18 avertissements et aucune erreur sur le diff analysé.

Sur le Site public, les deux points d’entrée JavaScript ont les empreintes du build. Les 18 fichiers de correction de peau ont été téléchargés et comparés aux empreintes attendues. Une étude neuve exportée porte le format v0.24 et le mapping corrigé. Le suivi du visage fonctionne avec une caméra simulée et sa piste se termine à la fermeture du dialogue.

## 1. Fusions

| Ordre | Branche | Conflits | Résolution |
|---|---|---|---|
| 1 | `claude/lot6-interface` (accueil, Simple/Avancé, nuancier, attente du pinceau, accessibilité) | aucun | fusion directe |
| 2 | `claude/lot6-camera-exemples` (camera-tryon-v1, exemples draft17) | `AGENTS.md`, `App.tsx`, `guidance.css` | union : imports `House` + `Camera`, `WelcomeCard` et `CameraTryOn` en `React.lazy`, styles du rejeu compact et de la caméra |
| 3 | `claude/lot6-teinte-historique` (shade-swap-v1, frise) | `AGENTS.md`, `App.tsx` | union : icône `History`, `HistoryTimeline` en `React.lazy` |
| 4 | `claude/lot6-uv1-replis` (skin-uv1-repair-v1) | 10 fichiers du domaine, du moteur et de l'archive | linéarisation des versions (ci-dessous) |

## 2. Linéarisation des versions

Les deux branches avaient défini indépendamment v0.23 (`shadeSwaps`) et v0.24 (`paintMapping`) à partir de v0.22. Après fusion :

- **v0.23 = v0.22 + `shadeSwaps`** (inchangé).
- **v0.24 = v0.23 + `paintMapping`** : type `MakeupLook` et schéma `makeup-look.v0.24.schema.json` reconstruit depuis le schéma v0.23 (`shadeSwaps` exigé, éventuellement vide) plus le marqueur. Une v0.24 sans `shadeSwaps` est refusée ; une v0.23 qui porterait le marqueur aussi.
- `hasShadeSwaps()` et `canSwapShade()` couvrent v0.23 et v0.24 ; `shadeSwapLook()` laisse une v0.24 en v0.24. Un remplacement de teinte sur une étude neuve garde donc v0.24 et son mapping.
- Une étude peinte v0.21/v0.22 passe en v0.23 au premier remplacement, jamais en v0.24 : `paintMappingLook()` ne promeut qu'une étude vide, v0.21 (journal de teintes vide créé) ou v0.23 sans geste ni nettoyage (ses remplacements sont gardés).
- Toutes les listes de versions (parseur, `hasPickup`, `hasRegionsV2`, capacité, `canAllocateLayers`, peau périphérique, surface continue, profil mascara, garde-fous de coiffage, contrôle de capacité, `pointer-stroke`) contiennent v0.23 **et** v0.24. `boundaryKeys()` : v0.24 et v0.23 partagent la version de solveur v0.14 ; le marqueur entre dans la clé seulement s'il est présent. `projectByteLimit` : 96 Mio pour les deux. `style-replay.ts` (`lookPrefix`) accepte les deux formats.
- Tests : `tests/lot6-integration.test.ts` (6 cas : création v0.24, remplacement sur v0.24 contre v0.21→v0.23, promotion d'une v0.23 vide, rejeu indépendant du mapping au bit près, annuler/rétablir exacts, retour groupé de la frise, clés de cache, archive `.makeup`, préfixe de rejeu, effacement de calque, exemples restés en v0.21/v0.22). `tests/mascara-profile.test.ts` vérifie le profil en v0.23 et v0.24 ; `tests/paint-uv-repair.test.ts` et `scripts/paint-uv-repair-drive.mjs` construisent leurs v0.24 avec `shadeSwaps: []` et acceptent le smoky régénéré en v0.22.

## 3. Autres corrections

- `mobile-studio.css` : la frise d'historique passe devant la carte de coaching sur mobile (`z-index` 7 contre 6) ; le bouton « Coaching » masquait son titre.
- `scripts/lot6-startup-drive.mjs` : l'étape coiffure s'affiche par son détail (« coiffure carré court · sourcils naturels… », en minuscules) ; la recherche du libellé ne tient plus compte de la casse. Le pilote échouait sur ce seul contrôle.
- `AGENTS.md` : sections Lot 6 des quatre branches réunies, phrase dupliquée sur les liens de worktree retirée, section « Lot 6 — intégration ».
- Nouveaux pilotes : `scripts/lot6-integration-drive.mjs` (parcours combiné) et `scripts/lot6-layout-drive.mjs` (chevauchements des commandes, `BASELINE=` pour séparer le préexistant).

## 4. Vérifications

Charge du Mac entre 70 et 100 pendant toute la campagne (autres sessions) : les durées ne qualifient rien.

- `npx tsc --noEmit` : réussi.
- Suite complète : **1 975 tests réussis, 1 ignoré (163 fichiers)** avec `--maxWorkers=2 --testTimeout 600000` en ligne de commande. Le premier passage sans `--testTimeout` donnait 59 dépassements du délai de 5 s (bijoux, calques…), sans échec d'assertion.
- `npm run build` : réussi.
- Taille du bundle : `npm run build`, chunk `index` 839,92 → 854,80 kB (+14,9 kB), chunk `studio` 1 348,10 → 1 355,66 kB (+7,6 kB). Bundle de qualification (un seul chunk principal) 1 955,39 → 1 977,59 kB (+22,2 kB, gzip 618,01 → 625,24 kB). `HistoryTimeline` (4,7 kB), `CameraTryOn` (10,8 kB) et `WelcomeCard` (2,7 kB) restent des chunks séparés ; le pilote de disposition confirme qu'aucun n'est chargé avant le clic.
- Pilotes interface sur le bundle fusionné (bureau 1440 × 900 et mobile 390 × 844) : accueil, Simple/Avancé, favoris et récents, attente du pinceau (après correction de la casse), accessibilité (0 contraste, 0 cible trop petite), rejeu compact : tous OK.
- `lot6-shade-swap-drive.mjs` (étude v0.21 → v0.23) et `lot6-history-drive.mjs` : trois moteurs, réussis.
- `paint-uv-repair-drive.mjs` : WebGPU, CPU et WebGL2 réussis ; étude neuve v0.24, 801 → 0 triangle fautif, retour au bit près, historique et projet exacts.
- `camera-tryon-drive.mjs` avec fausse caméra : réussi, médiane 17,2 images/s au bureau, 15,4 en mobile (640 × 480), pistes arrêtées, aucune requête externe.
- `density-qualification` (composition 0/255, peau 0, paillettes 0, champs 1,2e-6) et `pigment-qualification` (0/255) : réussis.
- Exemples rejouables : `perf-made-up-pixels.mjs` entre le bundle de la branche caméra et le bundle fusionné, six styles, vues face et yeux : **0/255** partout. Ils restent en v0.21/v0.22, sans mapping (test).
- Parcours combiné `lot6-integration-drive.mjs` : étude neuve v0.24 → deux glissers de blush à la souris → remplacement par la pêche (v0.24 et mapping gardés) → annuler/rétablir au bit près → frise (2 points, vignettes, étude intacte) → archive `.makeup` (3,0 Mo) → rechargement de la page → réouverture au bit près, rejeu complet identique, annulation du remplacement après réouverture exacte. **Réussi sur WebGPU, CPU sur WebGPU et WebGL2.**
- `lot6-layout-drive.mjs` : aucun chevauchement de commandes visibles, sur la base comme sur la fusion (accueil, étape Lèvres, frise, dialogue caméra, Rendu).

## 5. Défauts restants

- Préexistant sur `main` : sur mobile 390 × 844, la barre Graphismes / Yeux / Annuler / Rétablir / Tout effacer, et désormais le bouton « Historique visuel », est sous la ligne d'aide et la navigation basse ; il faut faire défiler la section de la scène pour l'atteindre.
- Les fichiers `paint-uv-repair` sont des assets non versionnés : sans eux, les nouvelles études restent en v0.24 mais le studio replie sur l'UV historique (`snapshot.paintMapping = 'fallback'`).
- Les durées et cadences de cette campagne sont mesurées sous une charge de 70 à 100.

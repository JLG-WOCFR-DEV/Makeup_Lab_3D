# Publication Sites — 16 novembre 2026

À la demande de l’utilisateur, le site existant https://makeup-lab-3d.jewoc.chatgpt.site a été mis à jour, version 4. Le service Sites confirme le déploiement réussi. Son audience publique est conservée.

## Contenu publié

- Correction de capacité décrite dans `2026-11-16-capacite-styles-rapport.md` : allocation au premier contact, jusqu’à 64 calques / 4 millions de cellules pour les études v0.15.
- Étape Styles avec les six recettes et préparation de leurs produits.
- Interface mobile, détection et réglage Auto déjà qualifiés dans `2026-11-15-mobile-auto-rapport.md`.

Les améliorations de couvrance, d’estompe et de raccords entre zones restent à réaliser. Cette publication ne change pas les modèles physiques.

## Sources et assets

Le checkout de publication reste `output/gpt-sites/makeup-lab-3d`, distinct du dépôt de développement. Le commit Sites est `1be40757da0080c7e673c8302e1859cdc95d4ff6`. Aucun commit ni push du dépôt de développement n’a été effectué.

Les 342 références d’assets d’avatars déjà publiés sont identiques ; aucun nouvel asset Epic n’a été envoyé. Le chargeur spécifique aux atlas de cheveux WebP est conservé. `sites-deploy/build.mjs` reconstruit le code sans copier le dossier public et assemble les références R2 existantes avec les nouveaux modules. Les anciens modules restent accessibles aux onglets déjà ouverts. Le Worker conserve ses accès en lecture seule et la liaison R2 `FILES`.

## Vérification

- TypeScript et build de production réussis ; avertissement connu sur la taille du module principal.
- Navigateur isolé, véritable WebGPU : six styles visibles et 12/12 produits Soft glam disponibles après préparation, sans refus de capacité.
- 17 choix de coiffure, chargement de la coiffure Afro compressée réussi.
- Vue mobile 390 × 844 : quatre accès, panneau Styles accessible.
- Aucune erreur de page ni réponse HTTP en échec relevée par le pilote local. Ce contrôle mobile est une émulation de viewport sur Mac, pas un essai de téléphone physique.
- Capture de bureau et mobile inspectées. Aucun enregistrement de l’étude utilisateur.
- Déploiement natif Sites confirmé `succeeded` ; l’ouverture dans le panneau Codex a été demandée et mise en attente par l’application. Les preuves de navigateur portent sur le build local exact envoyé, pas sur un second parcours navigateur en production.

Les preuves, captures, archive et identifiants de publication sont dans `output/gpt-sites/2026-11-16-capacite/`. Le serveur temporaire de vérification a été arrêté.

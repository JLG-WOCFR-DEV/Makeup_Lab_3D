# Aides pour débuter et illustrations des styles — 16 novembre 2026

Le parcours propose une explication courte de chaque étape, de chaque collection de l’étagère et de tous les types de produits du catalogue. Le texte précise à quoi le produit sert et où le poser. Il reste indépendant des recettes, des modèles de matière et du look enregistré.

## Interface

- `HelpTooltip.tsx` : bulle native `popover`, accessible au survol et au focus, avec nom et description reliés au contrôle. Les boutons « ? » distincts s’ouvrent aussi au clic/toucher sans sélectionner un produit ni changer d’étape. Échap ferme la bulle sans parvenir aux raccourcis du Studio ; le clic extérieur la ferme également.
- Rail : explication au survol/focus de chaque étape. En-têtes desktop et mobile : bouton d’aide de l’étape courante. Les options natives du sélecteur mobile restent simples ; leur explication est disponible à côté du sélecteur.
- Collections et étagère : aide de la catégorie, puis aide du type de produit près de son nom. La microcopie obsolète annonçant du mascara sur la peau a été remplacée par l’application au goupillon sur les cils.
- `novice-help.ts` centralise les textes ; le test vérifie qu’aucune étape, catégorie ou entrée du catalogue n’est oubliée.

## Six références illustrées

`style-references.ts` associe chaque identifiant de style à son import WebP et à son texte alternatif pédagogique : Clean girl, Smoky, Old Hollywood, Latte, Soft glam et Douyin. Les six fichiers fournis sont en 864 × 648. Le rapport de génération et les prompts sont dans `apps/web-studio/src/assets/styles/generation-prompts.json`.

Les images sont affichées en entier au format 4:3, avec la légende « Illustration de référence ». Une mention discrète indique leur génération par IA. Elles illustrent une intention de maquillage, pas un résultat obtenu sur l’avatar du Studio. Les descriptions existantes et les boutons de préparation des produits sont conservés.

Le clic sur une image ouvre un dialogue natif : image agrandie, nom, résumé, bouton Fermer de 44 px. Le focus initial et Tab restent sur Fermer ; Échap, le bouton et le clic sur le fond ferment le dialogue et rendent le focus à l’image d’origine.

## Vérification

Tous les travaux bornés et le serveur de preuve ont utilisé le CLI Portly fourni avec l’application. Dernier lot `tmp_f2ef003c` :

- `npm run typecheck` : réussi.
- `tests/novice-help.test.ts` : 2 tests réussis, couverture du catalogue et correspondance des six styles.
- Build de production isolé `scripts/build-novice-help-proof.mjs` : réussi. Le banc monte les vrais composants React, sans moteur 3D, sans lire ni écrire d’étude utilisateur.
- Parcours Chrome desktop 1440 × 900 et mobile tactile 390 × 844 : survol, focus, Échap, clic/tap, absence d’action métier, clic extérieur, zoom, confinement et retour du focus, six images chargées à leur taille intrinsèque, cibles d’aide de 44 px et absence de débordement horizontal. Vérification supplémentaire à 320 px : aucun débordement.
- Un écouteur global de preuve confirme qu’aucun Échap de fermeture n’atteint les raccourcis de l’application.
- Aucun `pageerror`. Captures desktop/mobile inspectées dans `output/playwright/novice-help/`, résultats dans `report.json`.
- Contrôle mécanique Impeccable sur les huit composants/styles modifiés : aucune observation. Les deux alertes React Doctor initiales du dialogue ont été corrigées ; le contrôle global final est coordonné par l’agent principal.

Le parcours de publication et la QA dans le Studio complet sont pris en charge séparément par l’agent principal. Cette preuve UI n’est pas une nouvelle qualification du moteur ni des résultats des six recettes.

## Retour en haut après navigation

L’intégration a révélé que le panneau gardait son défilement après avoir quitté une longue liste de styles : le titre de Teint pouvait alors rester hors vue. `StudioInspector` remet désormais son propre `scrollTop` à zéro dans un `useLayoutEffect` dépendant uniquement de l’étape et du passage aux calques. Il ne déplace pas le document, la scène ou le focus. L’alternance Outils/Teintes d’une même étape conserve sa position, comme l’ouverture d’une aide ou d’une image.

Vérification dans l’App réelle servie sur 5194, profils de navigateur vierges, sans sauvegarde : desktop 1440 × 900, défilement Styles **2633 → 0** après Teint ; mobile tactile 390 × 844, **3550 → 0**. L’ouverture/fermeture des aides et du zoom conserve exactement le défilement. TypeScript passe, aucune erreur de page. Les captures et valeurs sont dans `output/playwright/novice-help/*navigation-scroll*` ; lot Portly `tmp_aede3a21`. Cette vérification porte sur le DOM du Studio, sans attendre le chargement du visage 3D.

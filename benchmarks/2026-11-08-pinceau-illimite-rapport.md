# Pinceau illimité — 8 novembre 2026

Demande : « mets un pinceau avec un mode illimité pour ne pas avoir à recharger (par défaut, tu coches activé) ».

## Comportement

- Case « Pinceau illimité » dans « Réserve du pinceau » (`BrushSupply.tsx`), cochée par défaut. Préférence locale `makeup-lab.brush-unlimited.v1` (`brush-preferences.ts`), hors MakeupLook et projet ; stockage indisponible = activé.
- Cochée : chaque nouveau geste de dépôt part avec la charge réglée (« Charge à chaque geste »). C'est exactement l'effet d'un clic sur « Recharger » juste avant le geste : la réserve du look est remise à la charge, puis le geste enregistre cette charge dans `load` comme d'habitude. Le bouton Recharger est masqué, le curseur ne passe jamais à l'orange « pinceau vide ».
- Décochée : comportement fini historique, bouton Recharger visible.
- Option `StudioOptions.brushUnlimited` absente = réserve finie : les anciens harness gardent leur comportement.

## Ce qui ne change pas

- `finite-brush-v1`, ses constantes et le format du look : pas de nouveau modèle versionné. Le rejeu, l'historique et les projets lisent la charge de chaque geste, inchangée dans sa signification.
- Pendant un même geste, la réserve s'épuise toujours selon `finite-brush-v1` : un très long geste faiblit encore. Relever le pinceau suffit à repartir à pleine charge.
- Estomper et coiffage au goupillon ne sont pas concernés.

## Vérification

`scripts/brush-unlimited-drive.mjs` (Playwright, Chrome for Testing sans écran, profil vierge, studio Portly 5194, sans Enregistrer) :

| Contrôle | Résultat |
|---|---|
| Case cochée au premier lancement | oui |
| Bouton Recharger visible en illimité / en fini | non / oui |
| 4 gestes en illimité (10 strokes, régions traversées) | charge 0,60 pour chacun, réserve affichée 60 % après coup |
| 4 gestes après décochage | charges 0,163 → 0,0118, réserve affichée 0 % |
| Choix mémorisé après rechargement | oui |
| Erreurs de page | aucune |

`tests/brush-preferences.test.ts` : défaut activé, mémorisation, stockage bloqué. Typecheck propre.

## Limite

Un mode « jamais d'épuisement, même dans un geste » demanderait soit de découper le geste en plusieurs strokes rechargés (annuler retirerait alors un morceau de geste), soit un nouveau modèle de transfert versionné. Non fait.

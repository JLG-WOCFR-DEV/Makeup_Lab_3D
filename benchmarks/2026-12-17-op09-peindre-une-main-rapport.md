# OP-09 — Peindre d’une main (17 décembre 2026)

Lot `OP-09` (`D01–D08`, `N02`) : ergonomie mobile à une main sans nouveau panneau permanent, sans changement de format `MakeupLook` / `.makeup` ni de pipeline WebGPU.

## 1. Changements livrés

- **Préférences dédiées** (`apps/web-studio/src/mobile-paint.ts`, clé `makeup-lab.mobile-paint.v1` enregistrée dans `storage-keys.ts`, toutes désactivées par défaut) :
  - **Accès direct aux pinceaux (`brushes`)** : ajoute un bouton `.quick-brush` dans la capsule mobile pour ouvrir le dialogue `Pinceaux 3D` en un appui (au lieu de 3 appuis) via un portail `BrushPalette.tsx` et rendre le focus à `.quick-brush` à la fermeture.
  - **Main gauche (`left`)** : inverse l’ordre horizontal de la capsule (`[data-left]`, `flex-direction: row-reverse`) et décale la loupe du côté droit libre.
  - **Loupe au doigt ×2 (`loupe`)** : canevas `.touch-loupe` (`104×104 px`, `pointer-events: none`) qui recopie localement le canevas WebGPU dans la même trame (`drawLoupe`, sans lecture CPU des pixels), toujours hors du doigt et dans le viewport.
- **Pipette & actions tactiles unifiées** (`App.tsx`, `MobileMoreMenu.tsx`, `immersive-mobile.css`) :
  - `touchActions` partagées entre le menu « Plus » (groupe *Vues & Comparer*) et la palette de commandes : **Pipette** (dialog modal transparent `.mobile-pipette` qui capte exactement le prochain toucher sans créer de trait, puis rend le focus sur `.more-toggle`), **Recadrer la vue** et **Essayer une variante**.
- **Confort de la feuille du bas** (`StudioInspector.tsx`, `ImmersiveChrome.tsx`) : mémorisation du cran et de la position de défilement (`scrollTop`) par onglet lors des fermetures/réouvertures en mode mobile plein écran.

## 2. Vérifications exécutées

- **Formatage, typage, lint** (via Portly) :
  - `npx oxfmt --check` sur les 10 fichiers OP-09 : **OK** (`10/10`).
  - `npm run typecheck` (`tsc --noEmit`) : **0 erreur**.
  - `npx oxlint` sur les 8 fichiers TS/MJS OP-09 : **0 avertissement, 0 erreur**.
- **Tests unitaires Vitest** (`6/6` fichiers, **`32/32` tests réussis** en `444 ms`) :
  - `tests/op09-mobile-paint.test.ts` (6), `tests/storage-keys.test.ts` (2), `tests/preference-store.test.ts` (4), `tests/mobile-menu-refactor.test.ts` (4), `tests/lot40e-touch-hold.test.ts` (8), `tests/lot40-immersive-layout.test.ts` (8).
- **Pilote navigateur headless** (`scripts/op09-mobile-drive.mjs` sur `http://localhost:5194/`, zéro capture du visage, `0` erreur de page) :

| Profil | Capsule (`>= 44 px`, visible) | Raccourci pinceau & feuille | Loupe & dépôt | Pipette & 10 transitions 2 doigts | Teinte récente & variante OP-08 |
| --- | --- | --- | --- | --- | --- |
| Mobile WebGPU (`390×844`, `320×568`, `844×390`, opaque + `125 %`) | `0` défaut (`6–7` contrôles) | `deposit`, `scrollTop 100 -> 100` | `colors: 918`, `alpha: 255`, `top: 328`, `1` dépôt | `0` geste parasite, loupe masquée | OK |
| Mobile CPU (`&paint=cpu`) | `0` défaut (`6–7` contrôles) | `deposit`, `scrollTop 100 -> 100` | `colors: 918`, `alpha: 255`, `top: 328`, `1` dépôt | `0` geste parasite, loupe masquée | OK |
| Bureau WebGPU (`1440×900`) | `0` défaut (`6` contrôles), `0` `.quick-brush`/`.touch-loupe` | — | — | — | — |

- **Coût bundle isolé** (mesuré avant le relais dans un worktree isolé) : `+463 o` gzip sur le JS initial, sous les plafonds du projet.

## 3. Procédure de retour arrière (fichiers OP-09 uniquement)

1. Supprimer les nouveaux fichiers OP-09 : `apps/web-studio/src/mobile-paint.ts`, `scripts/op09-mobile-drive.mjs`, `tests/op09-mobile-paint.test.ts` et ce rapport.
2. Restaurer les fichiers exclusivement OP-09 : `apps/web-studio/src/BrushPalette.tsx`, `apps/web-studio/src/ImmersiveChrome.tsx`, `apps/web-studio/src/MobileMoreMenu.tsx`, `apps/web-studio/src/immersive-mobile.css`.
3. Retirer de manière sélective les seuls hunks OP-09 dans `apps/web-studio/src/App.tsx`, `apps/web-studio/src/StudioInspector.tsx` (en conservant `hairProbe`), `apps/web-studio/src/storage-keys.ts` (en conservant `makeup-lab.hair-ai.v1`) et la puce OP-09 de `AGENTS.md`.

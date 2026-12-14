# OP-05 · Traverser une interruption sans perdre l’étude (passes 1 & 2)

13 décembre 2026. Suite de `draft-status-v1` (OP-04). Clôture des pistes **A06, A07, A08, C08**. Rien n’est commité.

## Ce qui change

### Passe 1 (rappel)
| Avant | Après |
| --- | --- |
| Après une perte du GPU, le brouillon continuait de tenter des captures sur un appareil mort, puis passait en « échec ». | `StudyRecovery.halt()` arrête le brouillon. La capture en cours est abandonnée et rien n’est plus écrit. L’heure reste celle du dernier brouillon validé. |
| La carte « Le rendu est interrompu » ne proposait que Recharger. | La carte indique le dernier état certain et propose Recharger le studio, Exporter les gestes (`downloadLookJSON`, sans GPU ni IndexedDB) et Exporter le diagnostic. |
| — | Nouvel état `interrupted` de l’indicateur (`Dernier brouillon à HH:MM`, `Aucun brouillon de cette séance` ou `Étude inchangée`). |

### Passe 2 (A06, A07, A08, C08)
- **Diagnostic local expurgé (`makeup-diagnostic-v1`, A08)** : `apps/web-studio/src/diagnostic-report.ts` construit le rapport par **liste blanche stricte** (`format`, `exportedAt`, `versions`, `capabilities`, `session`, `performance`, `errors`). `sanitizeDiagnosticText` masque URL, chemins locaux POSIX/Windows et réduit les doubles points (`Device was destroyed..` → `Device was destroyed.`). Aucun portrait, `faceProfile`, repère facial, titre de look, produit, calque, contenu de geste ni chaîne navigateur n’est exporté. Disponible sur la carte d’erreur (démarrage ou perte GPU) et depuis `StudioDiagnostics`.
- **Gardes perte GPU sur import, export et rejeu (A07)** : `apps/web-studio/src/studio.ts` interrompt le rejeu (`replaceFlowJournal` passe `() => this.disposed || !!this.snapshot.error` à `replaySuffix`), rejette après lectureback GPU dans `captureProject` et avant bascule dans `loadProject` si `this.snapshot.error` est posé, et expose `checkProjectCompatibility(project)` en lecture seule.
- **Résumé avant import & refus propre (`import-preview-v1`, C08 / OP-04 passe 2)** : `apps/web-studio/src/import-summary.ts` + `ImportPreviewDialog.tsx` (`React.lazy`) + `ProjectFiles.tsx` décodent et vérifient l’archive (taille 96 Mio, ZIP, SHA-256, masque, checkpoint) en lecture seule, affichent format, version, nombre de gestes/produits/calques, champs exacts, visage personnalisé et avertissements (remplacement de l’étude active, rejeu JSON sans champs, format historique) avant toute mutation. Un refus ou une annulation laisse l’étude, l’historique et le brouillon intacts.

## Preuves

### Tests unitaires (`vitest run`)
- `tests/study-recovery.test.ts` : 12/12
- `tests/diagnostic-report.test.ts` : 2/2 (liste blanche `makeup-diagnostic-v1`, masquage des chemins/URLs/doubles points, absence garantie de champs sensibles)
- `tests/import-summary.test.ts` : 4/4 (`.makeup` valide avec avertissement, `.look.json`, archive corrompue / > 96 Mio, masque incompatible)
- `tests/lot41d-unified-liquid-glass.test.ts` + `tests/mobile-menu-refactor.test.ts` : 10/10
- **Total ciblé : 28/28 réussis.**
- Validateurs, typage et lint (`npm run check:validators && npm run typecheck && npm run lint`) : **0 erreur `tsc`**, **0 erreur `oxlint`** (58 avertissements préexistants).

### Pilote navigateur (`PROOF_URL=http://localhost:5194/ node scripts/op05-interruption-drive.mjs`)
Chrome headless sur serveur de dev Vite, IndexedDB réel, contexte jetable, `reducedMotion: 'reduce'`, 0 erreur de page :

| Cas | Résultat |
| --- | --- |
| `navigator.gpu` absent / adaptateur nul (A06) | Message `WEBGPU_REQUIRED`, boutons Recharger + Exporter le diagnostic, `ready = false`, `pageErrors: 0` |
| Modèle incomplet / réseau coupé (`**/assets/avatars/**/*.glb` avorté, A06 + A08) | Carte d’erreur avec Recharger + Exporter le diagnostic ; JSON `makeup-diagnostic-v1` téléchargé et expurgé, `pageErrors: 0` |
| `device.destroy()` pendant un appui + export gestes & diagnostic (A07 + A08) | Brouillon figé (`interrupted`, `savedAt` inchangé 4 s après), gestes JSON (4 gestes) et diagnostic expurgé téléchargés, réouverture du brouillon validé identique au bit près (`b32c2457018827dc` / `4b61c8322fc59e89`), `pageErrors: 0` |
| `device.destroy()` pendant export `.makeup`, import `.makeup` et rejeu `undo()` (A07) | Les 3 opérations rejettent proprement sans corrompre `exportLook()` ni avancer le brouillon (`savedAt` inchangé), `pageErrors: 0` |
| Résumé avant import & refus propre (C08) | Archive corrompue refusée puis annulée sur archive valide : champs (`b32c2457018827dc` / `cd10a8705985fff5`) et brouillon intacts ; confirmation charge l’archive (`b32c2457018827dc` / `65303af00d175159`), `pageErrors: 0` |
| 20 gestes, 5 annulations, 5 rétablissements, export `.makeup` (7,36 Mo) puis réimport | Champs identiques après rétablissements et réimport, `pageErrors: 0` |

### Budget (`npm run check:performance`)
- JS initial : **`779 742 / 800 000 o`** gzip (`2 600 602 o` minifié) — **vert**.
- JS total : **`1 907 658 / 1 940 000 o`** gzip (`7 892 405 o` minifié) — **vert**.
- Coût exact des 3 nouveaux chunks chargés à la demande : `diagnostic-report` (`0,84 Ko` gzip), `import-summary` (`0,86 Ko` gzip), `ImportPreviewDialog` (`1,56 Ko` gzip) = **`3,26 Ko` gzip total**, `0 o` en initial, `+0` pipeline WebGPU.
- Note sur `load-shaders-drive.mjs` dans le checkout partagé : le banc relève `44` pipelines (plafond `42`) en raison du travail non commité d’une autre session sur `avatar-tshirt-v1` (objet supplémentaire dans la scène de l’avatar).

## Limites restantes
- Aucun essai sur appareil réel où le pilote GPU réinitialise le périphérique ; les pertes sont simulées par `device.destroy()` et coupure de route Playwright.
- Le serveur de dev `:5194` sert aussi les travaux non commités des autres sessions (`avatar-tshirt-v1`, sondes de cheveux, ASTC).
- Sur mobile plein écran, l’indicateur de brouillon de `.statusbar` reste masqué visuellement (annoncé aux lecteurs d’écran).

## Retour arrière
Supprimer `diagnostic-report.ts`, `import-summary.ts`, `ImportPreviewDialog.tsx`, `tests/diagnostic-report.test.ts`, `tests/import-summary.test.ts` et revenir sur les éditions dans `App.tsx`, `ProjectFiles.tsx`, `studio.ts`, `draft-indicator.css`, `DraftIndicator.tsx`, `study-recovery.ts`, `use-study-recovery.ts`, `tests/study-recovery.test.ts`, `scripts/op05-interruption-drive.mjs` et `scripts/profile-paint-drive.mjs`. Aucune donnée persistée ni schéma de look/projet n’a changé de format.

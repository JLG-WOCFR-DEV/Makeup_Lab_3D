# OP-23 (clôture), précompilation shaders et implantation frontale (29 décembre 2026)

Trois lots isolables livrés et vérifiés sur WebGPU (charge Mac `1,8` au relevé `check:performance`).

## 1 · Clôture d'OP-23 : export / import de coiffures dessinées (`hair-salon-file-v1`)

- **Modules** : `apps/web-studio/src/hair-salon-file.ts` (chargé à la demande via `import()`), `hair-salon-store.ts` (`importHairstyleRecord`, `loadHairstyleRecord`), `hair-salon-session.ts` (`exportFile`), `HairGallery.tsx`, `HairSalonPanel.tsx`, `hair-salon.css`.
- **Format `.mlhair` (`MLH1`, v1)** : en-tête 16 octets + métadonnées UTF-8 JSON (`name`, `base`, `savedAt`, `thumbnail`) + tampon `MTS2` exact tel que stocké dans IndexedDB. Réimport sans requantification : **identique au bit près** (`sameBits` sur `starts`, `points`, `widths` et `MTS2`).
- **Garde-fou licence Epic** : `canExportHairstyle(base)` autorise uniquement nos coupes dessinées (`atelier-*`) ; les coupes Epic sont refusées à l'encodage, au décodage et dans l'interface (« Local seul »).

## 2 · Précompilation anticipée des shaders WebGPU (`shader-prewarm-v1`)

- **Modules** : `apps/web-studio/src/shader-prewarm.ts` (chargé à la demande via `import()`, adapté de `Cookiebubba/Overclock.js` `engine/src/render/shader-library.js`, licence MIT), `studio.ts`, `storage-keys.ts` (`makeup-lab-shader-cache`).
- **Fonctionnement** : cache IndexedDB auto-apprenant indexé par la clé du build courant (`bundle src + format WebGPU + DPR`). À la première visite d'un build, enregistre uniquement les pipelines effectivement passés à `setPipeline()` avant le premier visage (reconstruits depuis leur JSON figé pour éviter la réutilisation des descripteurs Three.js). Aux visites suivantes du même build, lance `create*PipelineAsync` dès `renderer.init()` en parallèle du téléchargement des assets. Un nouveau build invalide automatiquement le cache. `?prewarm=0` le désactive.
- **Mesuré (4 visites consécutives, 1440×900, 0 erreur)** :
  - Visite 1 (enregistrement) : `recorded: 32`, `errs: []`.
  - Visites 2 et 3 (rejeu) : **`28` pipelines déjà prêts avant l'appel Three.js (`ready: 28, waited: 0, failed: 0, skipped: 4, throughMs: 468–483 ms`)**, `errs: []`.

## 3 · Implantation frontale et recul des tempes (`hairline-recession-v1`)

- **Modules** : `apps/web-studio/src/hairline-recession.ts`, `hair-strands.ts`, `avatar-hair.ts`, `studio.ts`, `studio-types.ts`, `render-preferences.ts`, `storage-keys.ts` (`makeup-lab.hairline.v1`), `App.tsx`, `RenderDials.tsx`, `HairGallery.tsx`, `hair-salon.css`.
- **Principe** : repère la ligne frontale propre à chaque coupe (98ᵉ centile d'angle polaire sur 32 secteurs d'azimut), puis masque les mèches en recul par triangles dégénérés `(0, 0, 0)` dans `geometry.index` (0 attribut ajouté, 0 texture ajoutée, 0 recompilation de shader ; la passe d'ombre et `scalpRibbons` suivent automatiquement). Hors look et hors projet.
- **Réglages** : 3 préréglages (`Origine`, `En M`, `Front haut`) + 5 curseurs 44 px (`Front` 0–25 mm, `Tempe gauche` 0–30 mm, `Tempe droite` 0–30 mm, `Lisière douce` 0–15 mm, `Densité` 25–100 %). Déplacer un curseur sur une coupe en cartes la bascule automatiquement en vraies mèches.
- **Mesuré sur `atelier-pixie` (WebGPU, vue `hairline` 700×700, 0 erreur)** :
  - `En M` (`4 / 18 / 18 mm`, lisière `6 mm`) : **27 040 pixels** modifiés (`max 221/255`), mise à jour `3,8 ms`.
  - `Front haut` (`16 / 12 / 12 mm`, lisière `6 mm`) : **32 199 pixels** modifiés (`max 221/255`), mise à jour `1,1 ms`.
  - Retour `Origine` : **`0` pixel différent (`max 0/255`)**.

## Contrôles

- **Validé** :
  - 7 suites unitaires (**44/44 verts**) : `hair-salon-file`, `shader-prewarm`, `hairline-recession`, `hair-strands`, `hair-dynamics`, `hair-salon`, `storage-keys`.
  - `npm run typecheck`, `npm run lint` (0 erreur), `npm run format:check`.
  - `npm run check:performance` (charge `1,8`, qualifié) : JS initial `682 213 o` gzip (`<= 800 000`), total `1 812 361 o` gzip (`<= 1 940 000`), `29` pipelines au démarrage (`<= 42`), `3` inutilisés (`<= 4`), `0` doublon.
  - Contrôle WebGPU 4 visites pour `shader-prewarm-v1` (0 erreur) et contrôle WebGPU `hairline-recession-v1` sur `atelier-pixie` (retour `0/255`, 0 erreur).
- **Non exécuté** :
  - Recette complète (`node scripts/recette.mjs --complete`), gain de `shader-prewarm-v1` en cache Metal froid sur bundle de production minifié, essai téléphone physique, jugement visuel humain.

## Retour arrière

Revenir au commit `bfa99bb` (qui contient `hair-strand-coverage-v1`) et supprimer `hair-salon-file.ts`, `shader-prewarm.ts`, `hairline-recession.ts`, leurs tests et ce rapport.

# Rapport · `wet-film-v1` (filtrage clearcoat gloss) et `hair-salon-parametric-v1` (longueur, boucles et aperçu mouvement)

**Date :** 29 décembre 2026 · **Base :** `4c75b31`

## Ce qui a été ajouté

### 1. Filtrage anti-scintillement du gloss et des finis humides (`wet-film-v1`)

- Adapté d'[`Overclock.js`](https://github.com/Cookiebubba/Overclock.js) (`engine/src/wet-film.js`, licence MIT).
- Nouveau module [`apps/web-studio/src/wet-film.ts`](../apps/web-studio/src/wet-film.ts), branché dans [`apps/web-studio/src/skin-shading.ts`](../apps/web-studio/src/skin-shading.ts) (`clearcoatRoughnessNode` et `clearcoatNormalNode`, avec interrupteur `material.setWetFilm(boolean)`).
- **Zéro texture ajoutée, zéro attribut de sommet ajouté, zéro pipeline ajouté au démarrage.**
- Sur la peau nue et les produits mats (`gloss === 0`), l'effet s'éteint exactement (`0/255`). Sur un gloss (`gloss > 0`), la variance dérivée écran de la normale élargit localement la rugosité GGX du vernis clearcoat et lisse doucement sa normale vers la géométrie, ce qui calme les micro-reflets trop secs sur les plis des lèvres.

### 2. Salon paramétrique et essai de mouvement (`hair-salon-parametric-v1`)

- Moteur dans [`apps/web-studio/src/hair-salon.ts`](../apps/web-studio/src/hair-salon.ts) : `setZoneLength(zone, { lengthMm, tipVariation })` et `shapeZoneCurls(zone, { curl, turnMm, startMm, spiral, gather })`, avec trois préréglages (`waves`, `ringlets`, `reset`). Chaque opération s'exécute entre `begin()` et `end()` pour rester annulable en un seul `⌘Z`.
- Session dans [`apps/web-studio/src/hair-salon-session.ts`](../apps/web-studio/src/hair-salon-session.ts) et pont dans [`apps/web-studio/src/studio.ts`](../apps/web-studio/src/studio.ts) :
  - `applyLength(...)` et `applyCurls(...)` (avec `prepare({ tool: 'curl' })` automatique avant bouclage).
  - `testMotion('shake' | 'orbit')` : **Secouer « Non »** (relâche temporairement la physique des mèches et secoue doucement la tête sur 1,65 s puis revient exactement au repos) et **Tour 360°** (orbite fluide de 2,4 s autour de la tête, annulable au clic ou à la fermeture).
- Interface dans [`apps/web-studio/src/HairSalonPanel.tsx`](../apps/web-studio/src/HairSalonPanel.tsx) et [`apps/web-studio/src/hair-salon.css`](../apps/web-studio/src/hair-salon.css) (chargées à la demande, 0 octet au JS initial, cibles ≥ 44 px).

## Contrôles exécutés

| Contrôle | État | Résultat chiffré |
|---|---|---|
| Formatage, types et lint (`format:check`, `typecheck`, `lint`) | **Validé** | 0 erreur (1 054 fichiers formatés, 0 erreur TS/oxlint) |
| Unitaires `tests/wet-film.test.ts` | **Validé** | 2/2 (identité à `gloss = 0`, monotonie rugosité/lissage selon pente) |
| Unitaires `tests/hair-salon.test.ts`, `hair-strands.test.ts`, `hair-salon-file.test.ts` | **Validé** | 28/28 (longueur par zone, variation pointes, ondulations/anglaises/lissage, annulation au bit près) |
| WebGPU `wet-film-v1` sur `makeup-neutral` | **Validé** | Peau nue **0/255**, rouge mat **0/255**, gloss **14 577 px** filtrés (`mean 3,41`, `max 45/255`), 0 pipeline ajouté, 0 erreur |
| WebGPU `wet-film-v1` sur `zuri` | **Validé** | Peau nue **0/255**, rouge mat **0/255**, gloss **18 923 px** filtrés (`mean 3,62`, `max 50/255`), 0 pipeline ajouté, 0 erreur |
| WebGPU `PART=tools STYLE=atelier-bob node scripts/hair-salon-drive.mjs` | **Validé** | 12/12 vérifications vertes, 0 cible < 44 px, 0 erreur |
| WebGPU `hair-salon-parametric-v1` sur `atelier-bob` | **Validé** | Cibles ≥ 44 px (`[]`), longueur `144 → 248 mm` + annulation au bit près (`hash 3135436581`), préréglages Anglaises/Lisser + double annulation, Secouer « Non » (`headYaw 0,1516 rad` → retour `0`), Tour 360° + arrêt au clic, 0 erreur |
| Budget (`npm run check:performance`) | **Validé** | JS initial **682 635 o** (plafond 800 000), total **1 814 524 o** (plafond 1 940 000), **29** pipelines au démarrage (plafond 42, 3 jamais utilisés, 0 doublon), 0 erreur |
| Recette complète (`scripts/recette.mjs --complete`), repli CPU (`?paint=cpu`) et téléphone | **Non exécuté** | À lancer avant mise en ligne ou sur demande |

## Retour arrière

- **`wet-film-v1`** : appeler `material.setWetFilm(false)` (désactive instantanément le filtrage clearcoat sans recompiler) ou retirer l'appel `wetFilmClearcoatNodes` dans `apps/web-studio/src/skin-shading.ts` et supprimer `apps/web-studio/src/wet-film.ts` + `tests/wet-film.test.ts`.
- **`hair-salon-parametric-v1`** : retirer `setZoneLength` / `shapeZoneCurls` dans `apps/web-studio/src/hair-salon.ts`, `applyLength` / `applyCurls` / `testMotion` dans `apps/web-studio/src/hair-salon-session.ts`, le bloc « Longueur et boucles » + boutons mouvement dans `apps/web-studio/src/HairSalonPanel.tsx` et le pont `salonPreview` dans `apps/web-studio/src/studio.ts`.

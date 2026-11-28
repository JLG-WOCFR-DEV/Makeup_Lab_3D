# Lot 5.4 — Lecture partagée des préférences et suite du découpage de `studio.ts` — 28 novembre 2026

Demande : « continue sur les points ouverts du lot 5 », point 6. Ce rapport fait suite à `2026-11-28-lot5-consolidation-rapport.md` et à `2026-11-28-lot5-decoupage-rapport.md`.

## Fait

### Lecture partagée des préférences (`preference-store.ts`)

- Quatre fonctions tolérantes :
  - `readPreference(clé)` ;
  - `readChoice(clé, valide, repli)` ;
  - `readJSONPreference(clé, normaliser, repli)` ;
  - `writePreference` / `writeJSONPreference`.
- Un stockage bloqué ou une valeur corrompue ne lève jamais d'erreur. `readJSONPreference` garde exactement la sémantique des anciens blocs `try … catch` : toute exception du stockage, du JSON ou de la normalisation rend `repli()`, et pas la normalisation de `null`.
- `render-preferences.ts` passe entièrement par ces fonctions : 42 accès directs à `localStorage` retirés, comportement inchangé. Sont concernés les cils, les taches, le vitiligo, les pigments, les paillettes, la SSS, le ménisque, la peau, les yeux, la couleur d'iris, toute la chaîne de migration `hair-shading` v1 → v11, la teinte et la couleur des cheveux, les fibres et l'apparence.
- Les clés restent déclarées dans leur module : le registre `storage-keys.ts` et son test ne changent pas. Aucune valeur ni aucune clé n'est renommée.
- Les seize autres modules qui lisent encore `localStorage` en direct (`brush-preferences`, `lighting`, `jewelry`, `kit`, `panel-widths`, etc.) restent à migrer. Ils sont déjà couverts par leurs tests de préférence ; la migration se fera module par module, avec le même contrôle d'équivalence.

### Découpage de `studio.ts`

- Trois aides sortent de `captureLightingPreviews` vers `lighting-previews.ts` :
  - `waitWhileLoading()` : attente bornée de la coiffure et des sourcils, même message ;
  - `previewFraming()` : position des yeux et des lèvres dans le portrait ;
  - `nextPreviewFrame()` + type `PreviewFrameSlot` : créneau d'image exécuté par `frame()`, abandon et rejet compris.
- `studio.ts` : 2 010 → 1 992 lignes. Les réexportations de `./studio` sont inchangées.

## Vérifié

- `tsc --noEmit` réussi.
- `tests/preference-store.test.ts` (3 cas : lecture, normalisation, corruption, stockage bloqué, anciennes entrées de migration), puis `storage-keys`, `hair-preferences`, `freckles`, `eye-color`, `hair-appearance`, `hair-color`, `eyelash-color`, `portrait-appearance` : 54/54.
- `perf-made-up-pixels.mjs`, soft glam, bundle figé de référence (`output/lot5-qualif/dist`, commit `3dae0ed`) contre ce lot : **0/255** sur 495 444 pixels, vues Face et Yeux. Plancher référence/référence : 0.
- Nouveau banc `scripts/lighting-previews-pixels.mjs` : il appelle `Studio.captureLightingPreviews()` sur les deux bundles (ring light, Rembrandt, heure dorée, portraits 384 × 480) et compare les images et le cadrage. Résultat : **0/255** sur les trois aperçus, cadrage identique, plancher 0. Les aperçus extraits au lot précédent n'avaient pas été rejoués dans un navigateur : c'est maintenant fait.
- Charge du Mac : 10 à 17.

## Laissé ouvert

- Seize modules de préférences à migrer vers `preference-store.ts`.
- `stepFace` (55 lignes) et le pointeur (`paintPointer`, `hover`, `prewarmZones`, `applyMirrorStroke`) restent dans la classe. Ils lisent et écrivent une vingtaine de champs du geste et de la pose : il faut d'abord une interface explicite d'état. Le pilote de pixels fige la pose, il ne couvrirait donc pas ce déplacement ; il faudrait un banc dédié au visage vivant.
- `renderLookImages` dépend de l'état du matériau et des contours ; à extraire avec le banc `lot3` des captures.

# Cheveux v2 : adaptation anatomique `hair-skull-fit-v2` et optique soyeuse `hair-shading-v16` — 4 décembre 2026

## Résumé

- **`hair-skull-fit-v2`** complète la cage radiale `48 × 25` avec un recalage anatomique (ligne frontale, tempes, zone péri-auriculaire, nuque), quatre enveloppes d'exclusion locales vivantes (oreilles gauche/droite, pommettes gauche/droite) extraites de la peau neutre, une conservation du volume radial des coupes bouclées et le plaquage individuel des sections de fibres dans `hair-skull-kernel.ts`.
- **`hair-shading-v16`** (« Fibres · optique soyeuse ») ajoute de façon strictement additive (au-dessus de `v13`–`v15` déjà présents sur `main` depuis le commit `e820e72`, afin de préserver intégralement `v11`–`v15`) : fondu racine doux (`Tangent.a`), lobe `TT` contre-jour sur les pointes fines, micro-variation décorrélée d'albedo/rugosité par mèche (`Attribute.b`) et anti-aliasing de couverture en espace écran (`fwidth`). Zéro texture, zéro attribut de peau et zéro pipeline ajoutés.
- **Budget performance** : l'extraction sans perte (Float64 bit à bit) des rayons scalps dans `hair-scalp-radii.ts` retire `hair-profile.json` (57 Ko) du bundle initial et du worker de fibres, ramenant le JS initial et le JS total sous les budgets critiques avec une marge confortable.

## Mesures avant / après (`hair-skull-fit-v1` → `hair-skull-fit-v2`)

Coupe `long-straight` avec 40 fibres denses par carte, au neutre et sous édition combinée (`templeWidth = +1`, `faceWidth = +1`, `cheekVolume = +1`) :

| Avatar | Scénario | Pénétrations cartes (avant → après) | Pénétrations oreilles (avant → après) | Pénétration max (avant → après) | Pénétrations fibres (avant → après) | Jour temporal moyen (avant → après) |
|---|---|---:|---:|---:|---:|---:|
| Neutre | Neutre | 7 → **0** | 7 → **0** | 5,23 mm → **0,00 mm** | 6 → **0** | 2,85 mm → **2,06 mm** (−27,7 %) |
| Neutre | Large + pommettes | 7 → **0** | 7 → **0** | 5,23 mm → **0,00 mm** | 3 → **0** | 4,20 mm → **3,43 mm** (−18,3 %) |
| Vivian | Neutre | 21 → **0** | 1 → **0** | 3,36 mm → **0,00 mm** | 3 → **0** | 3,11 mm → **2,17 mm** (−30,2 %) |
| Vivian | Large + pommettes | 21 → **0** | 1 → **0** | 3,36 mm → **0,00 mm** | 3 → **0** | 4,37 mm → **3,46 mm** (−20,8 %) |
| Aoi | Neutre | 11 → **0** | 6 → **0** | 4,17 mm → **0,00 mm** | 0 → **0** | 2,84 mm → **2,10 mm** (−26,1 %) |
| Lani | Neutre | 9 → **0** | 9 → **0** | 2,83 mm → **0,00 mm** | 0 → **0** | 2,64 mm → **1,94 mm** (−26,5 %) |

- Retour au neutre bit à bit vérifié sur les **9 avatars locaux** (`tests/hair-skull-fit.test.ts`), UV / indices / morph targets intacts, erreur de repère `< 0,001`.
- Conservation du volume externe et zéro pénétration cartes/fibres vérifiés sur `long-straight`, `bob-curly`, `pixie` et `bun` (`tests/hair-skull-fit-v2.test.ts`).

## Qualification, tests et budgets

| Vérification | Résultat |
|---|---|
| `oxfmt --check` (14 fichiers modifiés) | Réussi |
| `oxlint` (fichiers modifiés) | 0 erreur, 0 avertissement |
| `npm run typecheck` | Réussi |
| `npm run build` | Réussi |
| Suite Vitest cheveux + préférences + clés (`30` fichiers) | **229 / 229 tests réussis** (dont 9 nouveaux tests dans `tests/hair-skull-fit-v2.test.ts`) |
| `check:performance` — JS initial gzip | **795 872 / 800 000 o** (marge +4 128 o ; `main` : 799 516 o) |
| `check:performance` — JS total gzip | **1 929 934 / 1 940 000 o** (marge +10 066 o ; `main` : 1 939 841 o) |
| `check:performance` — Pipelines WebGPU au chargement | **39 / 42** (3 inutilisés / 4 max, 0 doublon, 0 erreur WebGPU) |

## Corrections suite à la revue indépendante (Gemini 4 Neon)

- **Bloquant 1 — Inversion de rampe de couverture `hair-shading-v16`** : remplacement du seuil `halfRamp` par `edge = 0.5 / ramp` et branche médiane `0.5 + (fraction - 0.5) * ramp` dans `hair-shading.ts`, garantissant une inversion `C¹`-continue et non biaisée pour `ramp > 1` (identique pour `ramp = 1` sur `v11`–`v15`).
- **Bloquant 2 — Ellipsoïdes d’exclusion** : résolution de l’intersection exacte du rayon `l + t·g` avec l’ellipsoïde dans `hair-skull-kernel.ts`, prise en charge du centre exact (`d2 < 1e-12`), et plafond global de norme `guard.maximumPush`.
- **Moyens & mineurs** : tampon temporaire `nextExclusions` avant court-circuit `difference < 1e-7` et garde `safeRadius` dans `hair-skull-fit.ts` ; alignement de la borne `rz < 0.008` pour la détection des oreilles ; élargissement de `skullMargins` dans `avatar-hair.ts` ; décodage little-endian explicite via `DataView` dans `hair-scalp-radii.ts` ; tests de régression ajoutés (intersection ellipsoïde centre/interne, retour neutre bit à bit, `sample(centre)`).

# Lot 41b — Looks & recettes inspirés d’Euphoria (6 décembre 2026)

## Résumé

Ajout de quatre looks complets inspirés de la série *Euphoria* dans la bibliothèque de styles du Studio 3D (`LOOK_STYLES`, `STYLE_EXAMPLES`, `STYLE_REFERENCES`, `apps/web-studio/src/data/look-templates.json` et `StylesPanel.tsx`), accompagnés de quatre journaux 3D rejouables au format `MakeupLook v0.25.0` (Atelier FX `makeup-fx-v1` + strass/perles 3D `face-gems-v1`), de quatre vignettes éditoriales `864×648` WebP et d’une suite de tests dédiée.

## Looks livrés

| Identifiant | Libellé | Inspiration | Gestes | Échantillons | Produits / Calques | Gemmes 3D (`face-gems-v1`) | Finis FX (`makeup-fx-v1`) | Cils (`eyelash-styles-v4`) | Taille `.look.json` |
| --- | --- | --- | ---: | ---: | ---: | ---: | --- | --- | ---: |
| `euphoria-glitter-tears` | Euphoria · Larmes pailletées | Rue | 86 | 1 284 | 12 / 23 | 16 (cristaux + étoiles dorées) | Paillettes (`glitter-brdf-v2`) | Naturels | 173 164 o |
| `euphoria-neon-liner` | Euphoria · Liner graphique | Jules | 106 | 1 940 | 14 / 23 | 10 (étoiles + cristaux) | Fluo UV + Duochrome | `full` (`d 1.05`, `l 1.15`, `c 1.1`) | 242 083 o |
| `euphoria-rhinestone-cat` | Euphoria · Cat-eye & éclats | Maddy | 149 | 2 208 | 17 / 33 | 20 (arche cristal + arcade) | Paillettes + Duochrome | `cat-eye` (`d 1.15`, `l 1.2`, `c 1.15`) | 294 301 o |
| `euphoria-chrome-pearls` | Euphoria · Nuit nacrée | Cassie | 108 | 1 770 | 14 / 26 | 18 (collier de perles nacrées) | Duochrome + Paillettes | `wispy` (`d 0.9`, `l 1.15`, `c 1.25`) | 230 928 o |

### Architecture et compatibilité

- **Synchronisation stricte** : les 4 recettes dans `apps/web-studio/src/data/look-templates.json` (7 nouvelles zones canoniques `euphoria_*` sur `p1-regions-v8`) n’utilisent que des produits du catalogue principal (`makeup-catalog.v2.json`), ce qui garantit la parité bit à bit exigée par `tests/lot32-shooting-inspire.test.ts`, `tests/zone-outlines.test.ts`, `tests/study-capacity.test.ts` et `tests/makeup-rules.test.ts`, ainsi que la préparation de trousse (`onPrepare`) et l’adaptation automatique aux quatre carnations (`claire`, `moyenne`, `foncee`, `tres-foncee`).
- **Rendu 3D Atelier FX v0.25.0** : le script reproductible `scripts/generate-euphoria-examples.ts` rejoue chaque recette sur le maillage canonique, puis ajoute les produits créatifs de `makeup-catalog-fx.v1.json` (`paillettes-festival-or`, `paillettes-galaxie`, `fard-neon-rose-uv`, `eyeliner-neon-uv`, `fard-duochrome-emeraude`, `highlighter-multichrome-aurore`) et les gemmes 3D symétriques (`crystal`, `pearl`, `star`) vérifiées sur peau valide (jamais dans les sourcils ni hors maillage).
- **Interface `StylesPanel.tsx`** : affichage d’un sous-titre `Série Euphoria · inspiration <personnage>` via le champ optionnel `tag` sur `LookStyle` et quatre aperçus WebP `864×648` (`16–18 Ko` chacun) dans `apps/web-studio/src/assets/styles/euphoria-*.webp`. Aucune modification de `App.tsx`, `workflow-steps.ts`, `studio.ts`, `immersive.css`, `liquid-glass.css` ni `crates/`.

## Vérifications exécutées

- **Formatage & lint** :
  - `npx oxfmt --check` sur l’ensemble des fichiers TS/TSX modifiés ou créés : **0 écart** (le seul écart global préexistant sur le dépôt concerne `packages/paint-engine/src/flow-kernel.generated.ts`, hors périmètre).
  - `npx oxlint` sur les 7 fichiers TS/TSX du lot : **0 erreur, 0 avertissement** (la seule erreur globale préexistante sur `main` concerne `apps/web-studio/src/studio-glass.ts:112`, hors périmètre).
  - `npm run typecheck` (`tsc --noEmit`) : **vert**.
  - `npm run check:validators` : **vert**.
- **Tests unitaires (`npx vitest run`)** : **12 fichiers / 134 tests passés (100 %)** :
  - `tests/lot41b-euphoria-styles.test.ts` (6 tests, incluant rejeu `PaintAtlas` 1024² + composition `pigment-km-v1` + contrôle pixels FX + strass + roulette « Surprends-moi »)
  - `tests/lot32-shooting-inspire.test.ts` (10 tests)
  - `tests/novice-help.test.ts` (4 tests, mis à jour de 6 à 10 styles)
  - `tests/zone-outlines.test.ts` (11 tests)
  - `tests/carnation-advice.test.ts` (15 tests, couvrant les 10 exemples `STYLE_EXAMPLES`)
  - `tests/makeup-rules.test.ts` (4 tests, toutes règles métier obligatoires respectées)
  - `tests/study-capacity.test.ts` (22 tests, capacité calques/cellules vérifiée sur les 10 recettes)
  - `tests/eye-shape-adapt.test.ts` (2 tests)
  - `tests/lot30-atelier-fx.test.ts` (13 tests)
  - `tests/lot6-integration.test.ts` (5 tests)
  - `tests/look-validators.test.ts` (25 tests)
  - `tests/challenge-score.test.ts` (17 tests)
- **Build & budget JS gzip (`scripts/perf-qualification.vite.config.mjs`)** :
  - `npm run build` : **vert** (`420 ms`).
  - JS initial minifié : **`2 556 840 o`** (seuil `≤ 2 700 000 o`).
  - JS initial gzip : **`760 758 o`** (seuil `≤ 800 000 o`, marge **`39 242 o`**).
  - JS total minifié : **`8 074 816 o`**.
  - JS total gzip : **`1 927 723 o`** (seuil `≤ 1 940 000 o`, marge **`12 277 o`**).

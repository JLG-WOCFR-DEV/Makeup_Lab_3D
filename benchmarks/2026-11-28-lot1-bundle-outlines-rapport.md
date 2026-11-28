# Lot 1 — Découpage du bundle, contours pointillés accélérés et conforts — 28 novembre 2026

Base de référence : `f3006d8` (Site v25). Voir la feuille de route complète dans [ROADMAP_2026-11-28.md](/Volumes/Dev/Code/Makeup_Lab_3D/ROADMAP_2026-11-28.md).

## Changements

1. **L1.1 — Découpage du bundle à la demande (`React.lazy`)**
   - `LightingPreview.tsx` extrait de `LightingGuide.tsx` ; `LightingGuide` (guide, comparateur, schémas, exports et CSS) est chargé à la demande depuis `RenderDials.tsx`.
   - `tutorial-preferences.ts` extrait de `step-tutorials.ts` et `TutorialDialog.tsx` extrait de `StepTutorial.tsx` ; les 17 Ko de textes des tutoriels ne sont chargés qu’à l’ouverture d’un tutoriel.
   - `STYLE_EXAMPLES` dans `style-examples.ts` découple le démarrage de `look-styles.ts` / `look-templates.json` (71 Ko) ; `StylesPanel` (et `StyleReferenceDialog`), `ShelfPanel`, `KitEditor` et `StudioDiagnostics` sont chargés en `React.lazy`.
   - Les exports nommés existants (`LightingGuide`, `LightingPreview`, `StylesPanel`, `ShelfPanel`, `KitEditor`, `StudioDiagnostics`, `seenTutorials`, `rememberTutorial`) sont conservés pour la compatibilité des tests et bancs.

2. **L1.2 — Contours pointillés (`zone-outlines-v1`) accélérés à bits identiques**
   - `apps/web-studio/src/zone-outlines.ts` :
     - `zoneFields()` remplace `.map()` / `.includes()` par des boucles typées sur `Int8Array` sans callback ;
     - `signedZoneField()` remplace la dilatation par balayage complet (8 passes × ~700 000 allocations de tableaux/closures à 1024²) par un parcours BFS exact par vagues sur la frontière active, en conservant strictement l’ordre des voisins `(gauche, droite, haut, bas)` et la mise à jour synchrone par vague ;
     - `ZoneOutlines` ajoute un cache LRU borné (`ZONE_OUTLINES_CACHE_LIMIT = 12` entrées, vidé dans `dispose()`, 0 octet si l’option reste désactivée).
   - Aucune constante versionnée, aucun shader, aucun masque ni format modifié.

3. **L1.3 — Conforts d’usage**
   - Raccourci clavier **`Z`** (sans modificateur ; `⌘Z` / `Ctrl+Z` restent réservés à Annuler/Rétablir) dans `shortcuts.ts`, `App.tsx` et `ToolOverlay.tsx` (`aria-keyshortcuts="Z"`, infobulle) pour basculer les contours pointillés (`off` ↔ `product`).
   - Pastille couleur (`.layer-swatch`, 10 × 10 px) par groupe de produit dans `LayersPanel.tsx` / `StudioInspector.tsx` / `style.css`.

## Mesures avant / après

### Bundle de production (`npm run build`, Vite 8.3.6)

Mesures sur `apps/web-studio/dist/index.html` (avant : build `tmp_d2862abc` ; après : build `tmp_9c55166e`, vérifié en octets et gzip) :

| Métrique | Avant (`f3006d8`) | Après (Lot 1) | Écart |
| --- | ---: | ---: | ---: |
| Chunk principal `index-*.js` (Vite kB / gzip) | 2 590,87 kB / 762,71 kB | 1 909,54 kB / 602,89 kB | −681,33 kB / −159,82 kB |
| Total JS préchargé au démarrage (`index.html`, KiB / gzip) | 2 783,91 KiB / 810,35 KiB | 2 699,04 KiB / 781,56 KiB | −84,87 KiB / −28,79 KiB |
| CSS initial `index-*.css` (Vite kB / gzip) | 75,67 kB / 13,64 kB | 55,71 KiB / 10,62 KiB | −19,96 kB / −3,02 kB |

Chunks désormais chargés uniquement à la demande : `StylesPanel` (46,64 kB), `LightingGuide` (20,53 kB + 11,69 kB CSS), `TutorialDialog` (16,72 kB), `ShelfPanel` (6,00 kB + 6,93 kB CSS), `KitEditor` (5,12 kB), `StudioDiagnostics` (3,46 kB), `StyleReferenceDialog` (1,44 kB).

### Contours pointillés 1024² (masque `p1-regions-v8`, charge Mac 2,35)

Médianes sur 5 passages alternés après préchauffage (Node v26.12.1 via Vite SSR loader) :

| Opération (1024 × 1024) | Référence | Après | Gain |
| --- | ---: | ---: | ---: |
| `signedZoneField` (« Toutes les zones ») | 39,50 ms | 10,23 ms | ×3,86 |
| `zoneFields` (« Produit », 2 champs) | 66,54 ms | 19,87 ms | ×3,35 |
| `ZoneOutlines.update()` premier calcul (+ RG16F) | ~80–100 ms (rapport 27 nov.) | 33,74 ms | ~×2,5–3 |
| `ZoneOutlines.update()` retour produit en cache LRU | ~80–100 ms | 0,11 ms | > ×300 |
| Égalité bit à bit sur 1 048 576 texels (`sameBits`) | — | **exacte (`true`)** | 0 écart |

## Vérifications

- **Types et build** : `npm run build` (`tsc --noEmit` + Vite) passe sans erreur (Portly `tmp_9c55166e`).
- **Tests unitaires ciblés** :
  - `tests/zone-outlines.test.ts` (11 tests) : bit-identité (`sameBits`) de `signedZoneField()` et `zoneFields()` contre la référence sur `p0-polygons-v1` et `p1-regions-v8`, cache LRU de `ZoneOutlines` (hit sans recalcul, éviction, `dispose()`), synchronisation `STYLE_EXAMPLES` ↔ `LOOK_STYLES`.
  - `tests/ergonomics.test.ts` : raccourci `z`/`Z` → `{ type: 'outlines' }`, `⌘Z`/`Ctrl+Z` préservés (`null`).
  - `tests/step-tutorials.test.ts`, `tests/novice-help.test.ts` : inchangés et verts.
- **Suite complète** : `npx vitest run --exclude tests/zz-probe-lips.test.ts --maxWorkers=2` via Portly (`tmp_9c55166e`) — **132 fichiers sur 132, 1 853 tests sur 1 853 au vert** (0 échec).

## Limites

- Le gain de temps d’ouverture réseau du découpage n’est pas mesuré sur un navigateur distant ou mobile (seules les tailles de build et le graphe de préchargement sont mesurés ici).
- Un premier calcul de `ZoneOutlines.update()` (produit jamais consulté dans la session) reste synchrone sur le fil principal (~34 ms en Node, contre 0,11 ms dès le second passage). Un déport en Web Worker reste possible si besoin.
- Aucune nouvelle capture navigateur ni publication Sites dans ce lot.

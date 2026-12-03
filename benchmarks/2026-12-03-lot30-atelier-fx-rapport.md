# Lot 30 — Atelier FX & Créatif (3 décembre 2026)

Feuille de route : `ROADMAP_2026-12-02_OPUS_CHATGPT.md`, lot 30. Branche `t3/lot30-atelier-fx`, depuis `main` (`fff7ef9`).

## Ce qui est livré

| Élément | Fichiers | Rôle |
| --- | --- | --- |
| MakeupLook v0.25 | `packages/domain/src/makeup-fx.ts`, `types.ts`, `schemas/makeup-look.v0.25.schema.json`, validateurs régénérés | v0.24 + `faceGems` (toujours présent, éventuellement vide) + `paintMapping` facultatif + produits `fx` + gestes `brush-contact-v3`. Seule une étude v0.21 à v0.24 passe en v0.25, au premier usage d'un ajout (`makeupFxLook()`). |
| `makeup-fx-v1` | `packages/paint-engine/src/makeup-fx.ts`, `atlas.ts`, `gpu-paint.ts`, `cpu-fx-textures.ts`, `makeup-fx-overlay.ts` | Duochrome (rotation de teinte OKLab, poids de Fresnel `pow(1 − N·V, p)`), paillettes `glitter-brdf-v2`, fluorescence. Composés par texel comme `makeup-sparkle-v1`, rendus par une surimpression enfant de la peau. |
| Club UV | `lighting.ts`, `lighting-guide.ts` | Ambiance `clubuv` « Club UV · lumière noire » (`ultraviolet: 1`), en fin de `LIGHTING_ORDER`. Seule ambiance qui allume la fluorescence. |
| `face-gems-v1` | `face-gems.ts`, `makeup-fx-scene.ts`, `surface-picking.ts` (`surfacePaintAnchor`, `anchorPoint`), `studio.ts` | Strass cristal, perle, étoile dorée, cœur ; S/M/L = 1,8 / 2,8 / 4,2 mm. Un `InstancedMesh` par forme, enfant de la peau ; étoile et cœur extrudés à la main (sans `ExtrudeGeometry`). Annuler/rétablir, symétrie miroir (M), rejeu, frise et `lookPrefix`. |
| Pochoirs | `packages/domain/src/brush-stencil.ts`, `brush-contact.ts`, `paint-engine/src/contact.ts`, `gpu-stencil.ts`, `gpu-contact.ts`, `pointer-stroke.ts` | `brush-stencil-v1` : étoile, cœur, croissant, constellation, aile d'eyeliner, goutte. Distances signées identiques CPU/GPU dans `brush-contact-v3`, forme retournée par le geste miroir. |
| Catalogue créatif | `packages/domain/catalog/makeup-catalog-fx.v1.json`, `schemas/makeup-catalog-fx.v1.schema.json`, `creative-catalog.ts`, `creative-validators.generated.mjs` | `makeup-catalog-fx-v1` : sept produits hors trousse par défaut (fard duochrome émeraude-violet, highlighter multichrome aurore, rouge duochrome prisme, paillettes galaxie, paillettes festival or, eyeliner néon UV citron, fard néon rose UV), dans un fichier séparé chargé avec l'Atelier. Le catalogue principal, son schéma et les étapes restent ceux de `main`. |
| Interface | `AtelierFxPanel.tsx` (`React.lazy`), `atelier-fx.css`, `ToolOverlay.tsx`, `App.tsx` (`addProduct` accepte une entrée du catalogue créatif) | Carte non modale « Atelier FX » (bouton flottant ✦ et `⌘K`) : strass et taille, pochoirs, produits FX, bascule Club UV. Cibles ≥ 44 px, Échap ferme et rend le focus. |
| Budget | `scripts/generate-domain-validators.mjs`, `catalog.ts`, `routine.ts`, `index.ts` (`@__PURE__`) | Voir « Budget de performance ». |
| Preuves | `tests/lot30-atelier-fx.test.ts` (12 tests), `scripts/lot30-fx-drive.mjs` | Voir ci-dessous. |

## Invariants

- **Anciens looks à 0/255.** Sans produit FX ni strass, `syncMakeupFx()` ne charge aucun module, n'ajoute aucun objet à la
  scène et ne change aucun pipeline. `PaintAtlas.compose()` ne renvoie la clé `fx` que si un calque porte un fini FX
  (bits historiques identiques, test « compose les finis FX sur CPU sans toucher aux sorties historiques »).
- **Peau.** Aucun attribut de sommet ni texture ajouté au matériau de peau. Le FX passe par une surimpression qui
  partage géométrie et morphs, sur le modèle de `zone-outlines-v1` / `challenge-heatmap-v1`. Sur GPU, elle lit
  `surfaceNodes().fx()` (4 lignes supplémentaires de la table de calques) ; sur CPU, quatre textures RGBA8 qui lui
  appartiennent. Les strass sont des `InstancedMesh` enfants de la peau, sans picking ni ombre portée.
- **Solveurs.** Les finis FX ne pilotent ni champ, ni transfert, ni contact. Les strass n'entrent pas dans le solveur.
  Seul le pochoir agit sur le dépôt, dans un nouveau modèle de contact `brush-contact-v3`. Les gestes v1/v2 gardent leurs bits.

## Mesures (pilote `scripts/lot30-fx-drive.mjs`, Chrome for Testing sans écran, serveurs via Portly)

Trois profils, chacun dans un Chrome sans écran ; serveur Vite du worktree (5383) et deux bundles figés (`main` en
5381, lot 30 en 5382), tous via Portly. `passed: true`, aucune erreur de console.

| | WebGPU compute | CPU sur WebGPU | WebGL2 |
| --- | --- | --- | --- |
| Étude v0.24 sans FX, `main` contre lot 30 (face, yeux) | 0/255 (875 596 px) | 0/255 | 0/255 |
| Plancher (deux rendus `main`) | 0/255 | 0/255 | 0/255 |
| Paillettes allumées 0° / 5° (gros plan) | 6 / 6 | 10 / 9 | 10 / 9 |
| Paillettes changées à 5° | 66,7 % | 41,7 % | 41,7 % |
| Variation d'éclat à 5° (témoin sans rotation : 0) | 81,2 % | 69,4 % | 69,8 % |
| Néon UV, luminance ajoutée sous ring light / Club UV | 0 / 160,7 | 0 / 164,6 | 0 / 164,6 |
| Écart dos du strass ↔ peau, maximum | 0,05 mm | 0,05 mm | 0,05 mm |
| Poses contrôlées | repos, expression, clignement, morphologie, 9 visages | repos, expression, clignement, morphologie | idem |
| Strass visibles (pixels changés au clic) | 30 | 32 | 34 |
| Annuler / Rétablir / Recharger (gemmes) | 4 / 6 / 6 | 4 / 6 / 6 | 4 / 6 / 6 |

L'écart de 0,05 mm est le décollement voulu (`FACE_GEM_RENDER.lift`) : le dos du strass suit la peau affichée à moins
de 0,3 mm dans toutes les poses. Le pilote final utilise les paillettes galaxie ; le balayage ci-dessous a été fait
avec les paillettes festival or. Le pilote place un strass par un vrai clic de souris, puis les autres par l'API,
dont une paire en miroir (même groupe d'annulation).

### glitter-brdf-v2 : réglage

Premier réglage (α = 0,045, gain 0,18, inclinaison 0,6 rad) : le pic du lobe GGX, très au-dessus du blanc, saturait
sur une dizaine de degrés. Entre deux caméras à 5° autour du centre des paillettes (le demi-vecteur ne tourne que de
2,5°), les mêmes paillettes restaient allumées : 29 % changées, éclat −49 %. Balayage en rendu réel (gros plan
≈ 0,04 mm/pixel, chaque tache lumineuse ramenée à sa cellule de Voronoï par le picking) :

| α | gain | inclinaison | paillettes allumées 0° / 5° | changées | variation d'éclat |
| --- | --- | --- | --- | --- | --- |
| 0,045 | 0,18 | 0,6 | 7 / 5 | 29 % | 49 % |
| 0,03 | 0,05 | 0,6 | 3 / 1 | 67 % | 78 % |
| 0,03 | 0,03 | 0,8 | 7 / 5 | 29 % | 59 % |
| 0,02 | 0,004 | 0,45 | 0 / 0 | — | — |
| **0,025** | **0,03** | **0,7** | **3 / 2** | **75 %** | **91 %** |

Le réglage retenu est en gras. Sur la référence CPU (`glitterResponse`, 160 000 cellules, test unitaire),
95,6 % des paillettes allumées changent à 5°. Le nombre de paillettes allumées en même temps reste faible : seule la
lumière clé produit un reflet, pas l'environnement. Remplacer une constante exige un nouveau modèle versionné.

## Budget de performance

Première mesure de `npm run check:performance` : JS initial gzip 806 658 o (plafond 800 000), total 1 965 973 o
(plafond 1 940 000) ; `main` est à 792 754 / 1 928 072. Corrections, toutes sans effet sur la validation ni le rendu :

| Cause | Correction | Effet (gzip) |
| --- | --- | --- |
| `ExtrudeGeometry`, `Shape` et la triangulation de Three entraient dans `three.core` (chunk de démarrage) pour l'étoile et le cœur | Extrusion biseautée écrite à la main (`extrudeOutline`, contour étoilé autour d'un centre) | initial −4,6 k |
| Produit et geste v0.25 recopiés en entier par le générateur Ajv, dans `parse-look` et dans le worker d'encodage | Le générateur partage aussi par contenu les sous-schémas de plus de 40 caractères : seuls `fx`, le contact v3 et leurs parents sont nouveaux. `instancePath` et les messages sont inchangés | look 48,0 k → 38,8 k par copie (`main` : 40,3 k) |
| Le worker d'encodage évaluait le catalogue et ses validateurs sans s'en servir | `CATALOG`, `PRODUCTS` et `ROUTINE` marqués `/* @__PURE__ */` | total −10,6 k |
| Fini FX dans le schéma et les données du catalogue principal, validés au démarrage | Catalogue créatif séparé (`makeup-catalog-fx-v1`), chargé avec l'Atelier | initial −2,1 k |
| Code de scène FX et de validation dans le chunk principal | `makeup-fx-scene.ts` (surimpression, strass, textures CPU, diagnostics) chargé à la demande ; `validateMakeupFx` dans `makeup-fx-validation.ts`, importé par `parseLook` seul ; libellés dans le panneau | initial −0,9 k |

Mesure finale : voir « Vérifications ».

## Vérifications

Toutes lancées via Portly sur le worktree (charge du Mac 4,8 à 6,8 pendant la mesure de démarrage).

- `vitest run` complet : 168 fichiers (1 ignoré), 2 289 tests passés (1 ignoré).
- `npm run check:performance` : JS initial gzip **798 838 o** / 800 000, total **1 930 985 o** / 1 940 000,
  39 pipelines au chargement dont 3 jamais utilisés (plafond 42), aucune erreur.
- `tsc --noEmit`, `npm run build`, `npm run check:validators` : verts. `oxlint` : 0 erreur, 44 avertissements
  préexistants (`App.tsx`). `oxfmt --check` : seul `packages/paint-engine/src/flow-kernel.generated.ts` est signalé,
  comme sur `main` (`fff7ef9`) ; fichier non modifié par ce lot.

## Défauts trouvés et corrigés pendant la preuve

- **Strass sur l'ancien maillage après un changement de visage.** `syncMakeupFx()` ne résolvait les gemmes de nouveau
  que si le tableau du look changeait : après `switchAvatar()`, elles restaient enfants de l'ancienne peau, retirée de
  la scène, donc invisibles, et la mesure d'écart portait sur cet ancien maillage. La résolution suit maintenant la peau
  affichée (`gemsSkin`), et `faceGemDiagnostics().onShownSkin` le vérifie.
- **Unités de la peau.** La peau MetaHuman est en centimètres sous un nœud d'échelle 0,01 (100 unités locales par
  mètre, mesuré). `FaceGems.set()` reçoit ce rapport ; tailles, décollement et écarts sont en mètres.
- **Mesures du pilote.** Le studio rend à la demande : une image identique n'est pas présentée de nouveau sans
  `renderRequested`. Les boîtes de mesure sont en coordonnées client et se ramènent au coin du canevas.

## Limites

- Les vignettes de la frise d'historique ne montrent pas les strass (scène séparée du cadre `timelapse.html`).
- La fluorescence n'est qu'une émission sous `ultraviolet > 0` ; aucune autre ambiance n'a d'UV.
- Un pochoir ne s'applique qu'aux nouveaux gestes continus avec applicateur (`brush-contact-v3`), pas à l'estompeur ni
  aux produits de sourcils, cils ou mascara.
- Les deux néons s'écartent de 8 à 9/255 de l'alpha historique en Kubelka-Munk (borne explicite `NEON_FX` = 10/255 dans
  `tests/pigments.test.ts`) : teintes très saturées hors de l'ajustement `KM_FIT`.
- La bascule Club UV de l'Atelier n'est pas mémorisée à part : c'est l'ambiance d'éclairage, avec sa préférence existante.
- Rendu des paillettes, duochrome et fluorescence non calibré ; aucun équivalent Unreal revendiqué.

## Corrections suite à la revue indépendante (Codex Sol)

- **Effacement d'un calque avec strass** : `withoutLayerPaint()` (`layer-edits.ts`) réancre les `faceGems` sur le dernier geste survivant (ou `null`), préservant la validité `.makeup` et de la frise.
- **Historique d'une étude ne contenant que des strass** : `hasHistory()` inclut `faceGems.length > 0`, et `emit()` actualise `canUndo`, `canRedo` et `faceGems` ; Annuler, Rétablir et Tout effacer s'activent immédiatement.
- **Validation chronologique v0.25** : `validateMakeupFx()` impose l'ordre commun entre gestes, nettoyages, `shadeSwaps` et `faceGems`, ainsi qu'un ancrage identique au sein d'un groupe de strass, et refuse `brush-contact-v3` sur `mode: 'smudge'` (aligné avec `pointer-stroke.ts`).
- **Captures avant/après, cache UV, parité paillettes et mémoire** : `composePaintDisplay(before)` appelle `syncMakeupFx(before)` ; `setPaintUVRepair()` incrémente `paintUVVersion` pour invalider le cache de `FaceGems` ; le CPU écrit la taille de paillettes pondérée par la densité et `cpuFxInputs()` divise par `max(glow.a, 1e-4)` comme le GPU ; `MakeupFxScene` libère les textures CPU (16 Mio) et les instances de strass hors usage.
- **Ergonomie Atelier FX** : `AtelierFxPanel` stabilise `onClose` par `useRef` (plus de perte de focus), ferme sur `Échap` globalement, et le bouton flottant coupe `faceGem` à la fermeture.

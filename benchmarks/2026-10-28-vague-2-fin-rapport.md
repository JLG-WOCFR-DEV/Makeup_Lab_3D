# Fin de la vague 2 — 28 octobre 2026

Deux points restaient dans la vague 2 de `BILAN_PROPOSITIONS_2026-10-24.md` : découper `studio.ts` (point 11) et compléter les yeux (ménisque, caroncule, ombre des paupières, point 8 et limites du rapport yeux du 26 octobre).

## Découpage de `studio.ts`

`studio.ts` passe de 993 à 829 lignes. La classe `Studio` reste l’orchestrateur et garde son API publique : App, harness et tests sont inchangés. `studio.ts` réexporte les types.

| Module | Rôle |
|---|---|
| `studio-types.ts` | `StudioOptions`, `StudioSnapshot`, `INITIAL_SNAPSHOT`, `ReplayReport` |
| `region-masks.ts` | `RegionMasks` : masques et grilles de régions par version, construits une fois ; `regionDebugPixels` |
| `atlas-preview.ts` | aperçus CPU et GPU de l’atlas et contours des régions (boucle auparavant dupliquée) |
| `face-history.ts` | `FaceProfileHistory` : annuler/rétablir la morphologie, prévisualisations validées à la fin |
| `paint-material.ts` | `bindPaintMaterial` : nœuds du maquillage sur la surface (GPU ou superposition CPU), vues de diagnostic, surbrillance |
| `replay-scheduler.ts` | `yieldForReplay` : cadence du rejeu (`adaptive`, `task`, `timeout`) |
| `frame-stats.ts` | `FrameStats` : médiane FPS et p95 des images visibles |

Le comportement est inchangé : mêmes expressions, mêmes constantes, même arithmétique. `tests/studio-modules.test.ts` couvre l’historique de forme et les statistiques d’images. Studio réel : peinture GPU et CPU, geste, annuler et rétablir, aperçu de l’atlas avec les mêmes 4 462 pixels de contour sur les deux chemins, vue des régions, sans erreur applicative.

## Yeux : `eye-surround-v1`

L’export LOD0 de la tête MetaHuman conserve les sections auxiliaires d’Epic, que `prepare-metahuman-geometry.py` retirait (`M_Hide`). Rendus isolés à l’appui, la section 5 est la coque d’occlusion de l’œil (*eyeshell*, 980 triangles), la section 7 le liquide lacrymal le long des paupières et dans le coin interne (*eyeEdge*, 386 triangles). La section 6 contient les cartes de cils et la section 8 le liseré des paupières ; elles ne sont pas utilisées.

- `scripts/prepare-eye-details.py -- <racine> [Nom]` exporte les sections 5 et 7 avec la transformation de la tête dans un GLB séparé, `eye-details.<hash>.glb`, et ajoute `eyeDetails` au manifeste de l’avatar. Le GLB de la peau, ses UV0/UV1 et le mapping canonique ne changent pas. Fait pour les cinq visages, avec les mêmes nombres de triangles.
- `eye-surround.ts` :
  - **Coque** : ombre noire semi-transparente dont l’opacité décroît depuis le bord de la coque sur 2,8 mm. Elle est calculée sur les positions soudées à 1 µm, par œil, en mètres dans l’espace du GLB. Elle est pondérée vers la paupière supérieure (0,45 en bas, 1 en haut, intensité 0,6).
  - **Bande humide** : film d’eau (n = 1,336) vu par ses seuls reflets, avec une couleur diffuse noire et un mélange additif. Une première version opaque et blanche faisait un liseré plastique ; elle a été écartée.
  - Les deux pièces suivent l’éditeur de morphologie, n’interceptent jamais le pinceau, ne projettent pas d’ombre, et s’effacent avec le réglage « Yeux · Cornée et larmes ».
- Quand ces pièces sont chargées, `eye-shading-v1` abandonne son ombre fixe de paupière supérieure (`fixedLid = false`), remplacée par la coque. Sans `eye-details`, le rendu `eye-shading-v1` reste identique.

Vérifications : `tests/eye-surround.test.ts` (bord sombre, centre clair, couture UV non prise pour un bord, symétrie des deux yeux, largeur mesurée en mètres). En gros plan dans le studio, avec le réglage activé puis désactivé : le haut de l’œil est assombri sous la paupière et le coin interne a des reflets humides. Zuri charge ses propres pièces. L’agrandissement des yeux déplace la bande humide, et le retour au neutre la remet exactement en place.

## Vérifications globales

`npm run build` et `npm test -- --maxWorkers=1` via Portly : 26 fichiers, 186 tests réussis.

## Limites

- Les matériaux Unreal de ces sections ne sont pas exportés ; les constantes sont choisies à l’œil, sans mesure.
- La caroncule elle-même reste la peau Epic (UV0) ; seule la bande humide qui la recouvre lui donne son aspect mouillé.
- Les cils Epic (section 6) ne sont pas encore rendus ; ils demandent leur texture d’opacité.
- Le coût GPU des deux pièces transparentes n’est pas mesuré.

# Cheveux : fibres, mélanine et ombres volumiques — 26 octobre 2026

Point 10 / §3.7 de `BILAN_PROPOSITIONS_2026-10-24.md`, pistes 1 à 3 (BSDF capillaire, ombres volumiques, silhouette).
Les cartes Epic LOD0 (`epic-hair-cards-v1`) et leurs atlas sont inchangés ; seul le rendu change. Le nouveau modèle
versionné `hair-shading-v1` est le réglage par défaut ; l’ancien matériau reste disponible pour comparaison.

C’est une approximation web temps réel. Aucune équivalence avec le shading Hair d’Unreal, le groom à fibres ou un
rendu Path Tracer n’est revendiquée. Les constantes sont des choix visuels versionnés, pas des mesures.

## Ce qui change à l’écran

- **Reflets de fibre** au lieu d’un reflet anisotrope unique : reflet primaire blanc (R), reflet secondaire teinté
  décalé vers la pointe (TRT) et transmission en contre-jour (TT). Les reflets se fragmentent mèche par mèche
  (décalage, rugosité et mélanine varient avec le canal B de l’atlas). En contre-jour (« Soirée tamisée »), les
  mèches s’éclairent sur leur bord, ce que le matériau historique rendait en brun-bleu sombre.
- **Couleur par absorption** : concentrations d’eumélanine et de phéomélanine. La teinte par défaut « Brun » est
  ajustée pour retrouver la teinte et le niveau du brun historique (`#493025`, r:g:b ≈ 1 : 0,44 : 0,28 en linéaire).
  Cinq teintes : Brun, Noir, Châtain clair, Auburn, Blond. Racines plus sombres sur le premier tiers de carte (A du
  Tangent).
- **Ombres volumiques** : une carte d’opacité profonde remplace le masque binaire des cartes dans l’ombre. La masse
  s’auto-ombre progressivement et les mèches posent une ombre douce, proportionnelle à l’épaisseur traversée, sur
  le front, les tempes, les joues, le cou et les épaules. Le visage garde l’ombre PCF de la tête elle-même.
- **Silhouette** : la couverture est affûtée à environ un pixel en gros plan et reste une couverture partielle au
  loin, puis tramée par pixel et par mèche avant l’alpha-to-coverage MSAA 4×, pour que les cartes empilées ne
  choisissent pas les mêmes échantillons.

## Modèle `hair-shading-v1` (`apps/web-studio/src/hair-shading.ts`)

1. **BSDF de fibre** — formes de lobes de Marschner et al. (2003) dans leur version temps réel de Karis (2016) :
   termes longitudinaux gaussiens en sin θ avec décalage de cuticule (−2α, α, 4α ; α = 0,035 ± 50 %), largeurs
   r², r²/2, 2r² (r = 0,3 ± 15 %), termes azimutaux en cos φ, Fresnel à n = 1,55. Absorption σa = cₑ·(0,419 ; 0,697 ;
   1,37) + cₚ·(0,187 ; 0,4 ; 1,05) par rayon de fibre (spectres de d’Eon 2011 / Chiang 2016), le long des chemins
   internes de TT et TRT.
2. **Diffusion multiple** — version légère du dual scattering (Zinke 2008) : la carte d’opacité donne la couverture
   déjà traversée vers la lumière. La part non bloquée garde la BSDF complète ; la part diffusée vers l’avant par ces
   fibres arrive teintée et étalée (enveloppe autour de la normale face à la vue, mélangée à Kajiya-Kay), puis
   rétrodiffusée par le volume local (albédo = 0,3 × passage² + 0,015).
3. **Lumière d’environnement** — irradiance × albédo du volume, plus un reflet d’environnement lu dans le cône
   spéculaire de la fibre (la normale transmise à Three est la bissectrice entre la vue et la direction miroir de
   la fibre), affaibli par l’occlusion de profondeur (G de l’atlas) et le GTAO.
4. **Carte d’opacité profonde** (Yuksel & Keyser 2008), 1024², depuis la caméra d’ombre de la lumière clé :
   - avant : `1/(1+s)` de la première fibre de couverture > 0,35, par **mélange MAX** et non par test de profondeur ;
   - couches : couverture cumulée à 0,2 / 0,6 / 1,5 unité derrière l’avant, puis totale (additif, RGBA half float) ;
   - extinction 0,8 par unité de couverture ; récepteurs : 4 échantillons sur un disque de Vogel tourné par bruit
     de gradient entrelacé (déterministe) ; cartes : un échantillon bilinéaire, décalage propre de 0,18 unité.
   Le filtre d’ombre de la lumière clé (`shadow.filterNode`) multiplie le PCF de la tête par cette transmittance pour
   la peau, les yeux et les dents ; les cartes appliquent leurs propres termes. Les cartes `hair-shading-v1` ne
   projettent plus dans la carte d’ombre de Three.

La direction de fibre reste celle de l’atlas Tangent Epic avec la même convention (composante bitangente inversée
une seule fois, `flipY=false`, textures linéaires). La bitangente géométrique est utilisée (pas celle retournée sur
la face arrière) pour que les deux faces d’une carte voient la même fibre.

## Intégration

- `avatar-hair.ts` : `AvatarHair` construit les deux matériaux, `setShading(model)` bascule le matériau et
  `castShadow`. Picking par couverture, exclusion des cheveux du maquillage, morph targets de `hair-motion.ts`,
  géométrie et assets inchangés. `HAIR_STYLES` et le chargement de la bibliothèque ne sont pas modifiés.
- `avatar-surface.ts` applique le modèle à la coiffure visible et à chaque coiffure affichée ensuite.
- `studio.ts` rend la carte d’opacité avant chaque image (`frame()` et `screenshot()`), options `hairShading` et
  `hairTint`. Réglage de rendu, hors MakeupLook et hors projet.
- `RenderDials.tsx` : « Cheveux · Qualité » (Fibres · Marschner / Cartes · historique) et « Cheveux · Teinte »
  (visible avec les fibres). Mémorisés sous `makeup-lab.hair-shading.v1` et `makeup-lab.hair-tint.v1` dans
  `render-preferences.ts`. Cibles mesurées : 52 px et 44 px ; pas de `persist`, pas de nouvel import de styles.

## Corrections trouvées en route

- **Plantage existant sur main** : Carré court → Sans cheveux → Carré court arrêtait le studio
  (« Cannot read properties of null (reading 'depthTexture') ») : en repassant `castShadow` à vrai, des matériaux
  compilés gardaient un `ShadowNode` libéré par Three 0.186. Reproduit sur une copie de `00a1602`. Sans cheveux,
  l’ombre est maintenant éteinte par `shadow.intensity = 0` (rendu identique) au lieu de `castShadow = false`.
  Le harness vérifie ce retour.
- **Rendu non déterministe** : avec un test de profondeur, la passe « avant » donnait quelques texels différents
  d’une image à l’autre sur GPU Apple (cartes alpha-testées) et cassait la pause pixel-identique ; le mélange MAX
  est exact et indépendant de l’ordre.
- **MRT hérité** : le pipeline peut laisser son MRT de normales sur le renderer ; les passes de la carte le
  neutralisent (sinon WGSL invalide : « structures must have at least one member »).

## Vérifications

- Build TypeScript/Vite réussi ; **137 tests / 20 fichiers** via Portly (`npm test -- --maxWorkers=1`), dont
  `tests/hair-shading.test.ts` : spectres et Fresnel, calibration de la teinte par défaut sur le brun historique,
  ordre des teintes, bascule de matériau sans changer géométrie ni picking.
- Harness `scripts/hair-shading-proof.html` (studio réel isolé, aucune lecture/écriture d’IndexedDB, simulation de
  matière suspendue) : 3 coupes × 3 ambiances (Studio doux, Soirée tamisée, Lumière rasante) × 2 vues (face,
  trois-quarts droit) × 2 matériaux, sur **WebGPU** et **WebGL2**. Rapports `2026-10-26-hair-shading-webgpu.json`
  et `-webgl.json`. Planches dans `output/hair-shading/` (non versionné : contient des rendus d’assets Epic),
  plus des gros plans `*-zoom.png` (WebGPU, Studio doux et Soirée tamisée).
- **Pause** : 0 pixel différent entre deux images à 0,5 s, pour les 3 coupes × 2 matériaux × 2 backends.
- **Effet de la carte d’opacité** (« Bureau, néons », lumière haute ; carte active contre carte ignorée) : 32 267 /
  37 601 / 28 130 pixels changés en WebGPU, 25 263 / 25 668 / 21 913 en WebGL2, tous plus sombres.
- Look JSON et SHA256 des deux buffers Float32 identiques avant/après dans chaque backend ; aucune erreur GPU non
  capturée (WebGPU). Studio réel : les deux réglages s’affichent, la teinte Auburn s’applique et se mémorise.

## Coût

Coût structurel : deux passes supplémentaires de la coiffure visible (30 à 38 k triangles) dans des cibles 1024²
half float RGBA (2 × 8 Mio de VRAM), 8 lectures de texture de plus par fragment de peau ombrée et 2 par
fragment de carte, plus la BSDF.

Mesures (soumission + attente de la file, image 960 × 800, DPR 1, MSAA 4×, Chrome 152 intégré, Apple Metal) :
- WebGL2 (`readPixels` d’un pixel) : 4,2 à 6,7 ms médiane avec `hair-shading-v1` contre 0,5 à 1,2 ms avec le matériau
  historique et 0,7 ms sans cheveux.
- WebGPU : non qualifié. Le panneau du navigateur était masqué (images cadencées par minuterie) et
  `onSubmittedWorkDone` a donné des valeurs instables pour une même configuration (0,5 à 20 ms). Une première
  version (5 échantillons pour les cartes) coûtait nettement plus ; la réduction à 1 échantillon bilinéaire a ramené
  le surcoût mesuré de ≈ 12 ms à ≈ 3 ms dans une série, sans valeur absolue fiable.
Ces chiffres ne remplacent ni des requêtes de timestamp GPU ni un profilage 1080p ; les profils Éco / Standard /
Ultra restent à faire.

## Limites

- Approximation : pas de groom Unreal ni de fibres réelles, pas d’intégration exacte de la diffusion multiple,
  lobes et albédos calés à l’œil sur trois ambiances. Teintes non calibrées (pas de mesure de cheveux réels).
- La carte d’opacité ne concerne que la lumière clé ; l’environnement n’a qu’une occlusion approchée. Elle est
  recalculée à chaque image, sans tenir compte d’un objet autre que les cheveux.
- Silhouette : alpha-to-coverage amélioré et tramé, sans accumulation temporelle ni transparence indépendante de
  l’ordre (incompatibles avec la pause pixel-identique telle qu’elle est vérifiée aujourd’hui). Petits cheveux de
  silhouette et duvet non ajoutés.
- Vérifié avec le panneau masqué et une cadence par minuterie (`?timerFrames`), canvas 960 × 800 ; pas de
  vérification sur matériel moins puissant. Les nouvelles coupes d’une session parallèle utiliseront le même
  matériau (même layout d’atlas) mais n’ont pas été vues ici.

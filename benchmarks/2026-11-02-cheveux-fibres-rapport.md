# Fibres géométriques sur la lisière et les mèches isolées

## Résultat

`hair-fibres-v1` ajoute des fibres réellement géométriques aux quinze coiffures. Dans DialKit, **Cheveux → Fibres de lisière · %** règle leur quantité entre 0 et 100 %, avec 100 % par défaut. La commande apparaît avec `hair-shading-v3`. À zéro, les cartes seules retrouvent leur rendu ; les trois modes de comparaison antérieurs masquent les nouvelles fibres.

Il s’agit d’un complément guidé par les cartes Epic locales, pas d’un export des courbes du groom Unreal. Le volume principal reste rendu par les cartes. Aucun asset Epic, UV existant, coefficient historique, format de look ou de projet n’est modifié.

## Construction et intégration

- `hair-fibres.ts` sépare les cartes par connexité, puis les coupe longitudinalement dans leur rectangle UV. L’interpolation barycentrique suit leurs positions et leurs quatre flexions. Deux cartes partageant un rectangle d’atlas restent distinctes.
- Les candidats près du front et des tempes donnent des cheveux courts de lisière ; les autres suivent les bords des mèches. L’extrémité ancrée est déterminée d’abord par les flexions existantes, puis par la distance au crâne. Les fragments UV incomplets ou comportant un saut de plus de 35 mm sont exclus.
- Chaque fibre est un tube triangulaire de 25 sections, avec rayon de référence entre 40 et 70 µm, racine amincie et pointe effilée. Son léger décollement radial est lisse et nul à la racine. Ces dimensions sont des choix visuels versionnés, pas une mesure capillaire.
- Budget maximal : 1 200 fibres, soit 172 800 triangles supplémentaires par coupe. Un curseur ne reconstruit pas les buffers : il change la plage dessinée. Les buffers restent attachés à la coupe dans le cache LRU de trois coupes et sont libérés avec elle.
- Le matériau partage absorption, teinte, lobes R/TT/TRT et rugosité avec les cartes. Sa tangente vient de la courbe géométrique ; ses UV donnent la progression racine/pointe et une variation propre à chaque fibre. L’opacité vient de la section géométrique, sans lecture de l’atlas de couverture.
- La carte d’opacité profonde utilise `hairStrand` pour distinguer les tubes des cartes. Le mélange MAX et l’isolation du MRT restent inchangés. Les fibres reçoivent et participent aux ombres.
- `face-hair-fit-v1` ajuste aussi les tubes. Les boîtes de raycast sont recalculées après cet ajustement, avec l’enveloppe de toutes les flexions signées. Le pinceau filtre d’abord par boîte de fibre, puis utilise le raycast natif déformé de Three sur les triangles retenus. Une fibre masquée ou hors de la plage dessinée n’intercepte pas le pinceau.
- Préférence locale séparée : `makeup-lab.hair-fibres.v1`. Aucun accès au stockage de l’étude dans les preuves. Les fibres ne sont pas une surface maquillable.

## Vérification

Les preuves reproductibles sont `tests/hair-fibres.test.ts`, `scripts/hair-fibres-proof.html` et `scripts/build-hair-fibres-proof.mjs`. Un contrôle de rendu sans moteur de peinture est disponible dans `scripts/hair-fibres-render.html`. Le banc de densité précédent fixe désormais explicitement `hairFibres: 0` afin de conserver sa comparaison des seules cartes.

- Build complet `npm run build` réussi ; React Doctor local : zéro erreur, huit avertissements existants (complexité des panneaux, chargements séquentiels et assertions), sans API de score.
- 77 contrôles ciblés réussis sur plusieurs exécutions : 16 contrôles de fibres, 19 contrôles de surfaces/picking, 42 contrôles de coiffures, animation, couverture, matériau, cuir chevelu et ajustement. Les quinze GLB ont été utilisés. Aucun UV ni tableau de position source modifié ; positions, normales et tangentes finies ; pointes effilées ; déplacements sous 3 mm et bornes conservatrices. Le filtrage du raycast retrouve exactement les intersections natives testées.
- Deux lancements groupés avaient dépassé la limite de cinq secondes pour quelques tests de surfaces sous charge. Le rejeu isolé réussit ses 19 tests en 11,12 s, sans modification des délais.
- WebGPU / Apple Metal 3 et WebGL2 : carré, boucles serrées, chignon ; deux lumières (studio doux, soirée), face et trois-quarts. Les douze comparaisons par backend montrent un effet des fibres. Sur les deux backends, pause et retour 100 % → 0 % → 100 % donnent **zéro pixel modifié**. L'animation change bien l'image.
- Look et hashes des buffers de peinture inchangés après les réglages, changements de coupe et animation. Passage sans cheveux puis retour à une coupe fonctionnel. Aoi également contrôlé sur WebGPU.
- WebGPU avec peinture CPU : carré, deux lumières et deux angles également réussis ; pause et restauration exactes, look et buffers inchangés.
- Un premier essai WebGL2 a dépassé le délai de dix secondes du worker de cuir chevelu ; le rejeu isolé passe avec ce délai inchangé.
- DialKit : clavier 100 → 95 %, rechargement conservant 95 %, rétablissement à 100 %, cible de 44 px. Essai sur une origine distincte de l'étude courante.

Les traces JSON sont `2026-11-02-cheveux-fibres-webgpu.json`, `2026-11-02-cheveux-fibres-webgl.json`, `2026-11-02-cheveux-fibres-webgpu-cpu.json` et `2026-11-02-cheveux-fibres-controles.json`. Les captures comparatives restent locales sous `output/hair-fibres-2026-11-02/` (non versionné).

## Limites

Les tubes suivent la forme des cartes ; ils ne restituent pas les courbes originales des brins Epic. La masse de la coiffure reste une approximation par cartes et ombres profondes. Les fibres très fines restent sensibles à l’échantillonnage sous-pixel pendant un déplacement de caméra ; cette version utilise la géométrie et le MSAA existant, sans nouvelle accumulation temporelle. La flexion reprend l’animation actuelle, sans nouvelle simulation de collisions.

Le surcoût augmente la géométrie et les deux passes d’ombre. Aucun FPS garanti ni profilage GPU 1080p complet n’est revendiqué. Le nombre d’octets des fichiers source ne représente toujours pas la VRAM.

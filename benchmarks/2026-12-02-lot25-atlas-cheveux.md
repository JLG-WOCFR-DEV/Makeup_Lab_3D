# Lot 25 · Atlas compressé du carré bob

Le paramètre de rendu `?hairTextures=ktx2` active la compression de l’atlas Attribute 4096² du carré bob sur GPU compatible ASTC. Les trois canaux de cet atlas pilotent la couverture, la profondeur et la variation des mèches. L’atlas Tangent et le masque CPU du picking conservent leurs données exactes. Seul le carré a été préparé et qualifié. Les autres coupes utilisent leurs textures habituelles. La compression des couleurs du visage garde son paramètre indépendant `?textures=ktx2`.

## Mémoire et qualité

Chrome headless sur Metal, backend WebGPU. Le banc relève dimensions, format et nombre de niveaux de la texture créée sur le GPU. Les octets ci-dessous représentent les texels ou les blocs des 13 niveaux, hors alignement, copies temporaires, mémoire du pilote et autres textures du Studio.

| Atlas GPU | Format observé | Dimensions | Chaîne de mipmaps |
|---|---|---|---:|
| Original | rgba8unorm | 4096 × 4096 | 85,33 Mio |
| Variante | astc-4x4-unorm | 4096 × 4096 | 21,33 Mio |

La variante économise **64 Mio** sur cet atlas. Les trois parcours (original, compression, fichier volontairement altéré) retrouvent le même SHA-256 du masque de couverture CPU. L’altération déclenche le retour au format rgba8unorm. La compression ajoute un transfert KTX2 de 7 854 598 octets lorsque la ressource est disponible. L’original WebP sans perte ou PNG reste lu pour extraire le masque exact.

Le banc de pixels fige Soft glam et la phase du carré à 0,5 s. Sur 875 596 pixels par vue, les deux exécutions de référence sont identiques. La comparaison utilise, pour chaque pixel, le plus grand écart absolu des trois canaux RGB.

| Vue | Écart moyen sur 255 | Pixels avec écart ≥ 8 | Écart maximal sur 255 |
|---|---:|---:|---:|
| Face | 0,174 | 3 797 (0,43 %) | 160 |
| Gros plan yeux | 0,434 | 7 949 (0,91 %) | 160 |

L’écart maximal et la hausse de la proportion de pixels affectés en gros plan motivent le maintien du rendu sans perte par défaut. Le réglage expérimental privilégie la mémoire. L’intérêt thermique et le comportement sur appareil mobile restent à mesurer.

## Reproduction

1. Générer l’atlas dans le dossier local ignoré de l’avatar avec `KTX=/chemin/ktx node scripts/prepare-ktx2-hair.mjs bob` (Khronos KTX-Software 4.4.2). Le générateur vérifie le hash et la taille de l’original, prépare un jumeau UASTC linéaire et indexe le fichier par son hash. Le chargement vérifie de nouveau le jumeau et la référence à la source.
2. Construire le studio avec `scripts/perf-qualification.vite.config.mjs`, puis le servir avec `scripts/perf-static-serve.mjs` et les assets locaux. Lancer `node scripts/lot25-hair-memory.mjs http://127.0.0.1:5523/` pour les formats et le masque.
3. Exécuter `scripts/perf-made-up-pixels.mjs` avec `OPTIONS='{"hairStyle":"bob"}'`, `HAIR_PHASE=0.5` et les variantes d’URL sans paramètre puis avec `?hairTextures=ktx2`. Les fichiers mesurés sont dans `output/lot25-atlas/`. Les jobs de génération, de build et de preuve passent par Portly.

# Lot 24 · Composition WebGL2 de la caméra

La composition du maquillage en direct passe dans un shader WebGL2. La rastérisation du visage, le calcul du gain d’éclairage et son lissage restent sur CPU. Le shader inverse V, interpole les deux textures du maquillage et applique les formules existantes en linéaire avant conversion en sRGB. Les textures du look sont chargées une fois par session. Les exports et le gel continuent d’utiliser les deux images de la même trame. Le dosage intermédiaire réutilise le mélange par octet de l’image figée.

Le chemin CPU prend le relais quand le contexte est indisponible ou perdu. La perte du contexte pendant l’essayage conserve la piste caméra et le suivi. L’arrêt, le gel ou la fermeture libèrent le contexte de composition.

## Mesure et parité

Chromium headless et GPU Apple sur le Mac local. Même bundle avec WebGL2 disponible ou forcé indisponible. Le flux synthétique est présenté à 30 images/s en répétant certaines trames du clip original à 12 images/s. Le tableau donne les médianes de dix relevés par session. Le suivi du visage tourne dans le worker lors des quatre passages.

| Passage | Charge sur 1 min | Temps de projection et composition | Cadence affichée |
| --- | ---: | ---: | ---: |
| CPU 1 | 70,0 | 17,5 ms | 13,2 i/s |
| WebGL2 1 | 76,1 | 11,9 ms | 16,1 i/s |
| WebGL2 2 | 70,4 | 12,7 ms | 15,4 i/s |
| CPU 2 | 67,4 | 16,5 ms | 15,1 i/s |

Les relevés WebGL2 sont environ 28 % plus courts en moyenne dans cette série. Ils incluent la projection et l’éclairage CPU, les transferts de textures et l’appel d’affichage. Ce sont des durées observées côté navigateur. Le pic de charge et le clip synthétique limitent la portée des mesures. La cible de 30 images/s reste à qualifier. Les essais sur téléphones physiques sont reportés.

Les deux modèles de pigments, avec et sans adaptation et à deux dimensions, ont donné trois écarts d’un niveau sur 255 sur 182 028 composantes RVB. Les pixels hors visage et l’alpha sont identiques. La recette caméra passe avec WebGL2 et MediaPipe dans un worker, puis sans WebGL2 et avec MediaPipe sur le fil principal. Elle vérifie douze PNG, le rideau et le gel au pixel près. Le gel à 0 % redonne la trame brute et conserve la possibilité de remonter à 100 %. La perte artificielle du contexte bascule vers le CPU en cours de direct.

## Reproduction locale

Construire le bundle avec `scripts/camera-tryon.vite.config.mjs`, puis le servir avec `scripts/perf-static-serve.mjs` sous Portly. Le pilote `scripts/camera-webgl-measure.mjs` lance quatre sessions et écrit les relevés dans `output/lot24-camera/measure.json`. Le pilote `scripts/camera-webgl-pixels.mjs` utilise le serveur Vite en local pour comparer le shader et la référence CPU. Le pilote `scripts/camera-comparison-drive.mjs` vérifie les parcours de production avec `EXPECT_COMPOSER=webgl2` et `EXPECT_COMPOSER=cpu`.

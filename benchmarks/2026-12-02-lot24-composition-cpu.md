# Lot 24 · Composition des textures en repli CPU

Sur le Mac, un glisser sur la joue envoie 31 appels au solveur et déclenche 32 compositions de l’atlas à 1 024². Le banc utilise Chrome sans fenêtre et un contexte jetable. Les mesures comparent le build v72 du lot 23 et la branche de travail. La charge du Mac a varié au cours des essais.

| Mesure sur le glisser | Référence | Lot 24 |
| --- | ---: | ---: |
| Composition des six textures, total | 5 054 ms | 490 ms |
| Composition des six textures, moyenne par appel | 158 ms | 15 ms |
| Composition, copie et aperçu, total | 5 320 ms | 761 ms |
| Appels au solveur | 31 | 31 |
| Mises à jour React pendant le glisser | 44 | 14 |

Le composeur retrouve les bornes des cellules occupées dans les champs courants. Il traite les zones vierges avec les valeurs de fond et réutilise ses tableaux de travail sur les zones peintes. Les bornes incluent les cellules que lisent le filtre bilinéaire et le raccord des tuiles. Le pigment historique, le liant, le véhicule et les modes de lecture directs restent pris en compte. Le canal du registre de matière ne détermine pas l’étendue visuelle. L’aperçu utilise une table RGBA8 pour reproduire exactement la conversion vers le sRGB sur fond gris.

Les tests comparent les six textures aux signatures relevées avant modification, sur atlas uniformes et adaptatifs, avec les deux modèles optiques, en rendu direct et en superposition. Ils couvrent les bords, le changement de visibilité, la gomme et la remise à zéro. Soft glam donne un écart maximal de 0/255 sur 875 596 pixels pour chacune des vues de face et des yeux en CPU sur WebGPU et en WebGL2. Le glisser WebGL2 confirme la réception des 31 échantillons.

La cadence, les réserves et le temps de simulation sont maintenant lus par les contrôles concernés. Les mesures détaillées restent disponibles dans Diagnostics. Les compteurs de gestes et d’historique continuent de piloter les fonctions qui en dépendent.

La caméra analyse une seule image à la fois dans un worker MediaPipe quand le navigateur le permet. L’original et l’image maquillée sont présentés ensemble après la détection. La fermeture, l’arrêt, le gel ou le masquage de l’onglet libèrent la session de suivi et la piste. Le worker hérite de la politique de connexion du document. La caméra garde un chemin de repli sur le fil principal.

Le rendu à la demande reste à mesurer pour une scène avec animations suspendues. Le composeur de la caméra travaille encore sur Canvas 2D. Le démarrage CPU a été mesuré sous une charge fluctuante. Ces relevés ne permettent pas d’établir une réduction du délai jusqu’au pinceau. La recette sur téléphones physiques est reportée.

Le build de production, le contrôle TypeScript et la recette d’accessibilité automatisée passent. Sur 176 tests ciblés, 173 ont réussi au premier passage. Trois tests d’allocation ont dépassé le délai de cinq secondes sous charge. Les douze tests du fichier passent en reprise isolée avec un délai de diagnostic de 30 secondes. React Doctor local relève les deux avertissements existants sur les dépendances du cache des calques.

En caméra synthétique, les chemins worker et fil principal passent chacun la recette du dosage, du rideau, du gel et des douze PNG. La recette worker sur le build de production ne relève aucune connexion sortante.

## Reproduire

- `npm test -- tests/cpu-composition.test.ts` vérifie les signatures des six textures.
- `scripts/lot23-paint.mjs` mesure le glisser. `PROOF_URL` choisit le build, `PAINT_OUTPUT` le fichier de mesure, et `?backend=webgl` force le rendu WebGL2.
- `scripts/perf-made-up-pixels.mjs` compare les images de Soft glam avec le paramètre `paint=cpu` dans les URL.
- `scripts/camera-comparison-drive.mjs` rejoue l’essayage avec une vidéo synthétique sur le build de production. `EXPECT_TRACKER=worker` ou `EXPECT_TRACKER=main` vérifie le chemin choisi. Le second mode rend le worker indisponible dans le navigateur de test.

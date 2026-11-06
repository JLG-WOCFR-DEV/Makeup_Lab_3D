# Trois bijoux Blender supplémentaires — 3 novembre 2026

Cette collection répond à la demande de nouvelles boucles créées dans Blender à partir de photos, avec taille/métal individuels, attaches fixes, suivi de morphologie et protection cou/cheveux. Trois choix s’ajoutent aux six lobes du catalogue ; aucun ancien modèle n’est remplacé.

## Modèles et références

| Choix DialKit | Référence photographique consultée | Triangles fixes + corps | Comportement |
| --- | --- | ---: | --- |
| Pendante · maillons ovales | [Missoma Molten Ovate Triple Link, chez Zalando](https://www.zalando.de/missoma-molten-ovate-triple-link-drop-ohrringe-gold-coloured-0mi51l00h-f11.html) | 476 + 4 320 = 4 796 | Trois ovales organiques entrelacés ; corps animé |
| Fleur · cristaux roses | [Swarovski Idyllia 5650563, chez Four Seasons Jewelry](https://fourseasonsjewelry.com/idyllia-stud-earrings-flower-pink-gold-tone-plated-5650563-swarovski/) | 420 + 2 406 = 2 826 | Cinq pétales facettés, dix griffes, cœur violet et éclat central ; corps rigide |
| Pendante · éventail | [Oliver Bonas Aida Fine Circle & Fan](https://www.oliverbonas.com/jewellery/aida-fine-circle-bar-fan-earrings) | 476 + 4 156 = 4 632 | Anneau fin et neuf franges plates aux arêtes polies ; corps animé |

Les photos ont été consultées visuellement avant la modélisation. Les proportions et les raccords sont adaptés au studio, sans marque ni prétention de reproduction exacte. Les photos ne servent pas de textures et ne sont pas incluses dans les fichiers livrés.

Blender **5.2.1 LTS** a exécuté `scripts/jewelry/create-photo-collection-02.py` sous Portly, en arrière-plan, scène vide et auto-exécution désactivée. Le connecteur Blender ne répondait pas ; le binaire installé a effectué la création, l’export GLB, les prévisualisations Cycles et la sauvegarde `.blend`.

Le premier générateur est importable : son exécution principale est protégée par `__name__`. L’export accepte une liste de groupes de matériaux et la caméra de prévisualisation un cadrage facultatif ; les valeurs par défaut sont conservées. Le deuxième lot choisit un repère de tube continu sur toute la courbe pour éviter une rupture de section dans les anneaux. Aucun ancien mesh n’est réexporté : les SHA-256 du premier manifeste restent identiques.

Sources `.blend`/`.glb` : `assets-source/jewelry/blender-photo-02-v1/`. JSON web : `apps/web-studio/src/data/atelier-links.json`, `atelier-blossom.json`, `atelier-fan.json`. Provenance, références, nombres de triangles et SHA-256 : `pipeline/jewelry/blender-photo-02-v1.json`. Les fichiers source restent sur `/Volumes/Dev`, ignorés par git ; le script et les dérivés JSON ne contiennent aucun asset Epic. Même périmètre de droits que les créations précédentes : créations locales livrées au projet, aucun mesh tiers, aucune licence ouverte de marque ou de photographie attribuée. Voir `pipeline/jewelry/README.md`.

## Intégration

`jewelry-import.ts` résout les modèles depuis un registre et lit leur champ `animated`. La fleur conserve donc une pose rigide, comme la créole croisée ; les maillons et l’éventail réutilisent `pendant-sway-v1`. Le balancement porte sur le corps assemblé : les maillons et les franges ne possèdent pas chacun une simulation d’articulation.

Deux accents PBR, `rose-crystal` et `amethyst`, complètent le cristal clair. La couleur des pierres est indépendante du métal. Les matériaux partagés sont libérés avec l’avatar. Les quatre métaux historiques et la taille individuelle **60–150 %** restent disponibles ; même préférence v2, même lecture v1, hors look et projet.

Les attaches UV0 historiques ne changent pas. Le pivot des pendantes est `(0, −0,0015, 0,0026)` m ; celui de la fleur est `(0, 0, 0,0034)` m, avec une tige adaptée. La morphologie déplace/oriente rigidement les pièces, sans déformer le métal ni les cristaux. Les deux parties gardent le picking et les ombres natifs.

Tous les corps utilisent `pendant-contact-v1` ; amplitude de balancement nulle pour la fleur. Les enveloppes des cartes de cheveux comprennent leurs flexions signées et la marge des fibres. La protection reste conservatrice : elle ajuste la pose ou masque le corps lorsque l’espace manque ; les attaches et le choix mémorisé restent présents, et le raycast du corps masqué est exclu. Pas de simulation des forces, ni de collision entre bijoux.

## Vérifications locales

**317 tests réussis**, quatre fichiers de bijoux, `--maxWorkers=1`, 40,08 s sur les géométries finales. Le parcours de styles couvre tous les nouveaux choix sur les six lobes des neuf avatars. Les contrôles comprennent validité des positions/indices/normales, facettes, groupes de matériaux, réglages indépendants, libération des ressources, rigidité/animation et attaches morphologiques historiques.

Le parcours DialKit sur l’origine isolée `127.0.0.1:5222` sélectionne les trois modèles, puis recharge la page :

- lobe gauche 1 : maillons, or jaune, 100 % ;
- lobe gauche 2 : éventail, or rose, 95 % ;
- lobe droit 1 : fleur, argenté, 95 %.

Les choix et valeurs sont restaurés indépendamment. Les trois curseurs de taille mesurent **44 px** de haut. La notice de création locale est visible pour tous les modèles d’atelier. L’étude principale n’est ni ouverte ni remplacée par cette preuve.

Build complet (`npm run build`) et TypeScript réussis. React Doctor **0.9.14**, local `--no-score --json --no-parallel` : **0 erreur, 13 avertissements** sur le workspace, aucun dans les modules de bijoux ; avertissement de complexité de `RenderDials.tsx` préexistant. L’avertissement Vite de gros chunks reste visible.

Le nouveau harness `scripts/jewelry-collection-proof.ts`, figé par `scripts/build-jewelry-collection-proof.mjs`, vérifie les trois corps dans le vrai Studio, sans accès à l’étude enregistrée. Il mesure deux paires maillons/fleur et éventail/fleur sur neuf visages, avec cinq coiffures sur le neutre, puis les trois modèles aux tailles 60 % et 150 % : **34 configurations par backend**. Il contrôle attaches, collisions, fleur rigide, balancement, pause, undo/redo de forme et conservation du look/champs. Le contrôle de la fleur identifie son lobe par son nom : un premier essai avait utilisé l’ordre des meshes, qui change lorsqu’un style est remplacé, et observait par erreur une pendante.

Les résultats de rendu définitifs sont consignés dans `2026-11-03-bijoux-collection-02-mesures.json`. Captures et journaux : `output/jewelry-blender-02-2026-11-03/`, `output/jewelry-blender-02-*.log`. Prévisualisations Blender : `atelier-*-blender.png`. Captures du studio : `gpu-maillons-or.png`, `gpu-fleur-rose.png`, `gpu-atelier-fan-none.png`, puis les variantes à 150 % et celles des autres backends.

| Rendu / peinture | Configurations | Résultat | Dérive maximale d’attache/pivot | Pause et champs |
| --- | ---: | --- | ---: | --- |
| WebGPU / WebGPU compute | 34 | Réussi | 0 | Pause pixel-identique ; look et champs inchangés au bit près |
| WebGPU / CPU reference | 34 | Réussi | 0 | Pause pixel-identique ; look et champs inchangés au bit près |
| WebGL2 / CPU reference | 34 | Réussi | 0 | Pause pixel-identique ; look et champs inchangés au bit près |

Aucune erreur ni alerte de console dans les trois preuves finales. La fleur garde sa pose pendant l’animation. Les deux corps de chaque paire restent visibles sans cheveux sur les neuf visages, ainsi qu’avec Pixie au neutre. Le chignon laisse la pendante visible mais masque la fleur ; Carré court, Ondulations et Longs lisses masquent les deux corps. L’inclinaison corrective maximale observée est de **40°**. Les trois modèles restent visibles aux tailles 60 % et 150 % sur les deux premiers lobes du neutre. Ces mesures qualifient la protection conservatrice existante, sans garantir la visibilité sous toutes les coiffures ni simuler les contacts entre bijoux.

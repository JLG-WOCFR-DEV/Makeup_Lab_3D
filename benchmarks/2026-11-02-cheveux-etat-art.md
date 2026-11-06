# Cheveux temps réel : état de l’art et choix pour Makeup Lab

Recherche du 2 novembre 2026, sources primaires. Le réalisme dépend autant de la géométrie et de la visibilité des fibres que de leur matériau. Rendre une carte plus brillante ou plus opaque ne suffit pas.

## Ce que font les meilleures solutions

| Sujet | État de l’art documenté | Conséquence pour notre studio |
| --- | --- | --- |
| Lumière dans une fibre | Réflexion sur la cuticule, transmission, réflexions internes, absorption pigmentaire ; rugosité longitudinale et azimutale. Le modèle de Chiang et al. conserve l’énergie et regroupe les réflexions d’ordre élevé. | Garder des lobes capillaires, des teintes par absorption et des contrôles distincts de densité et de reflet. Notre approximation R/TT/TRT n’est pas le modèle de production complet. |
| Masse et ombres | Les grooms Unreal utilisent une représentation de densité voxelisée ou des ombres profondes pour estimer transmission et ombres. | Une chevelure densifiée doit aussi intercepter plus de lumière, y compris sur le cuir chevelu. |
| Transparence | La visibilité des mèches fines exige des échantillons sous-pixel et une composition adaptée. Epic propose MSAA et PPLL ; cette dernière solution est coûteuse. | Préserver la fraction couverte lors de la réduction des textures, puis décorréler les couches. Éviter le seuil alpha qui transforme chaque fibre en trait épais. |
| Fibres géométriques en production | MachineGames présente à SIGGRAPH 2025 un pipeline de fibres pour *Indiana Jones and the Great Circle*, structuré en rastérisation, éclairage et composition. | La prochaine vraie avancée en silhouette serait un rendu de fibres, avec un budget et un pipeline dédiés. Ce n’est pas un simple remplacement de matériau Three.js. |
| Niveau de détail | Huang et al. regroupent les cheveux en fibres elliptiques épaisses avec un modèle de diffusion adapté, pour garder l’apparence lors des transitions. | Réduire la géométrie sans tenir compte de la densité optique fait varier l’apparence. La distance caméra doit entrer dans les futurs niveaux de détail. |
| Recherche récente | Lipp et al. (publication 2026) proposent une rastérisation logicielle différée, une représentation compacte, un nombre de fibres adaptatif et une reconstruction d’opacité. | Piste pour une future passe compute WebGPU. Les résultats publiés sur leur matériel ne sont pas des performances promises sur notre Mac ou sur WebGL2. |

Sources des constats, dans l’ordre : [Chiang et al., Eurographics 2016](https://media.disneyanimation.com/uploads/production/publication_asset/152/asset/eurographics2016Fur_Smaller.pdf) et [PBRT, Scattering from Hair](https://www.pbr-book.org/4ed/Reflection_Models/Scattering_from_Hair) ; [Epic, Groom Scalability and Performance](https://dev.epicgames.com/documentation/en-us/unreal-engine/groom-scalability-and-performance-with-unreal-engine) ; [MachineGames, SIGGRAPH 2025](https://advances.realtimerendering.com/s2025/content/Strand%20Hair%20in%20IJGC%20-%20Final%20Slides%20%28Post-Conference%29.pdf) ; [Huang et al., Real-time Level-of-Detail Strand-based Hair Rendering](https://arxiv.org/abs/2405.10565) ; [Lipp et al., arXiv:2607.04230](https://arxiv.org/abs/2607.04230), [texte intégral](https://arxiv.org/html/2607.04230v1). Le titre du texte HTML de ce dernier diffère de celui de sa notice ; les auteurs et le DOI 10.1145/3820015 correspondent.

## Diagnostic local

Le studio principal utilisait encore `hair-shading-v1`. La branche locale `claude/cheveux-v2` contenait le commit `950753f` : silhouette sous-pixel et cuir chevelu calculé depuis les cartes, déjà documentés dans le rapport du 31 octobre. Ces changements ont été repris dans les fichiers de travail sans commit ni modification du worktree source. Les ajouts simultanés aux yeux, aux taches de rousseur et à la trousse ont été conservés.

La preuve initiale `hair-shading-proof.html?quick&lights=softbox&timerFrames&keep` a passé ses contrôles WebGPU, avec pause identique et champs inchangés. Elle montre néanmoins des contours de fibres épaissis et des plages de reflets donnant un aspect humide. Il s’agit ici d’une amélioration visuelle, pas d’un défaut que le simple succès des anciens tests pouvait exclure.

## Réponse implémentée

`hair-shading-v3` ajoute à la base v2 :

- **Densité apparente 65–200 %**, défaut 135 %. Pour une fraction couverte `c`, la couverture devient `1 − (1 − c)^d`. Zéro reste vide et un reste opaque ; aucun rectangle de carte vide n’est rempli. Ce nombre représente une densité optique, pas un comptage de cheveux.
- **Ombres cohérentes** : la profondeur optique accumulée est multipliée par `d` à la lecture de la carte profonde. La même loi de transmittance agit sur les racines et l’occlusion du cuir chevelu. La géométrie et les textures restent inchangées.
- **Douceur des reflets 22–55**, défaut 36 : largeur longitudinale des lobes et flou de l’environnement pilotés ensemble. Une valeur plus grande élargit les reflets. Les variations par fibre et l’absorption de mélanine sont conservées.
- **Pointes sous-pixel** et implantation progressive reprises de v2. Le rejet des très faibles couvertures passe à 1/255 uniquement en v3.
- **Picking cohérent avec la densité** : les interstices transparents restent traversables, les fibres visibles protègent le visage du pinceau. Pas de modification des UV, des morph targets ou de la bibliothèque LRU.

DialKit : `Le rendu → Cheveux → Qualité → Fibres · densité réglable`, puis `Densité · %`, `Douceur des reflets`, `Valeurs des cheveux`. Préférence séparée `makeup-lab.hair-appearance.v1`, bornée à la lecture. Aucun changement du look, du projet ou de l’étude sauvegardée. Les modèles historiques restent disponibles ; un choix déjà mémorisé n’est pas remplacé silencieusement.

Les constantes de `hair-shading-v1`, `hair-shading-v2`, `hair-scalp-v1` et les teintes historiques restent présentes. L’extension est nommée `hair-appearance-v1` et réservée au rendu v3. La carte du cuir chevelu est calculée dans un worker et appartient à la coupe.

## Ce qui limite encore le réalisme

Cette étape densifie les **cartes existantes**. Elle ne crée ni nouvelles courbes, ni cheveux isolés, ni volume supplémentaire à la silhouette. Un grain fixe demeure sur les fibres très fines ; en mouvement, ce grain peut se déplacer. La lumière d’environnement et la diffusion multiple restent approchées et non calibrées.

La suite recommandée, par ordre de gain attendu, est :

1. Ajouter de véritables fibres de lisière depuis les grooms autorisés, avec implantation et tangentes continues ; qualifier face, profil, sommet et mouvement.
2. Introduire une visibilité dédiée aux fibres avec composition et antialiasing adaptés, et garder un rendu stable à l’arrêt.
3. Étendre l’occlusion volumique à l’environnement et aux lumières secondaires ; comparer brun/noir/blond sous les mêmes éclairages.
4. Qualifier les niveaux de détail, le coût GPU à 1080p et la mémoire réelle avant toute option « Ultra ».

Ces étapes sont des recommandations issues de la recherche, pas des fonctionnalités déclarées intégrées. Les cartes restent une solution compatible avec WebGPU et WebGL2 ; aucune équivalence avec le groom Unreal ou un rendu path traced n’est revendiquée.

Les mesures et limites de validation sont consignées dans `2026-11-02-cheveux-densite-rapport.md`.

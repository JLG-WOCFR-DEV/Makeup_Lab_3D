# Cheveux longs et gros plans — 3 novembre 2026

## Rendu livré

`hair-shading-v5`, **Cheveux → Qualité → Fibres · gros plans**, affine la v4. Il devient le défaut sans préférence enregistrée ; les choix explicites précédents restent disponibles et mémorisés. Aucun réglage du look, du projet ou de l’étude courante n’est modifié.

Le diamètre, les positions, les flexions, les tangentes, les indices et les budgets maximaux des fibres restent identiques. Les cheveux longs lisses, avec frange, désordonnés et afro ont été observés à trois cadrages : racines, longueurs et très gros plan. La qualification compare la v4 et la v5 à paramètres identiques, avec leurs nombres de fibres relevés.

## Ajustements

- `HAIR_ANTIALIAS_V5` : biais d’atlas de +0,65 niveau, soit une empreinte théorique ×1,57. Le sampler anisotrope existant reste utilisé ; aucun échantillon explicite ou écran supplémentaire. La couverture filtrée intervient à au moins 75 % dans le mélange avec la couverture affûtée, pour éviter de durcir les petits détails en forte magnification. Les coefficients v4 restent inchangés. Les atlas restent linéaires ; ni teinte ni diamètre géométrique ne changent.
- `hair-fibre-detail-v2` : deux transitions continues en taille projetée, 338,4–381,6 et 488,8–551,2 pixels de tête. Elles remplacent les sauts entre 1 200, 3 000 et 4 800 fibres. Les buffers restent fixes ; seule la plage dessinée change. Les gros plans conservent toute la capacité de la coupe.
- Ombre indépendante du détail caméra : la v5 représente la chevelure complète à la quantité choisie, par un échantillon stable d’environ 1 500 fibres et une compensation de couverture. Les plages de dessin sont restaurées après la passe. Un zoom seul n’invalide plus cette ombre ; animation, changement de quantité, coupe, ajustement du visage, transformation et lumière continuent à l’invalider. Cela évite une variation d’ombre aux changements de détail.
- Les sourcils conservent leur échantillonnage et leurs lobes indépendants. Les cartes invisibles restent traversables par le pinceau ; les fibres géométriques gardent leur picking natif et leurs bornes déformées.

Le biais utilise l’API documentée de [TextureNode](https://threejs.org/docs/pages/TextureNode.html). Le lien entre finesse sous-pixel, visibilité et niveau de détail est décrit dans [Strand-based Hair Rendering in Frostbite, 2019](https://www.advances.realtimerendering.com/s2019/hair_presentation_final.pdf). Ici, le traitement reste celui du studio hybride cartes/tubes ; il ne reproduit pas le pipeline Frostbite ou le groom Unreal.

## Mesures

`scripts/hair-closeup-proof.ts` et son build isolé utilisent un look synthétique sans IndexedDB. Les hashes du look et des deux champs sont comparés avant/après. La pause et le retour des cheveux après mouvement sont contrôlés pixel par pixel. Les captures attendent une nouvelle frame Three ; la dernière version vérifie aussi son identifiant interne. L’animation utilisateur est arrêtée pour ne pas laisser OrbitControls modifier les caméras du banc.

Zone fixe : x = 6–48 %, y = 12–88 % d’une image 960 × 800. Vingt déplacements de 1/8 pixel, vingt rotations de 0,05° et vingt poses de flexion sont comparés. Le RMS de la seconde différence mesure les variations rapides ; il inclut aussi le mouvement réel des contours. Ce n’est pas une mesure perceptuelle universelle.

Le gain supplémentaire par rapport à v4 est mesuré et modéré : sur les douze vues WebGPU, flexion −0,5 à −7,5 %. Le déplacement de caméra varie de +0,5 % sur une vue lisse à −8,1 % sur les longueurs afro ; la rotation de +0,7 % à −8,2 %. Aucun gain général n’est revendiqué pour les cheveux lisses. Les images conservent les mèches séparées et les pointes fines ; aucun flou plein écran n’est ajouté.

Au zoom, le saut maximal observé passe de 1 800 à 63 fibres par pixel de taille de tête. Les mêmes buffers sont conservés. Les nouvelles ombres profondes restent en cache pendant le zoom seul. Ce gain concerne les transitions de détail, pas une réduction de 96 % de tout scintillement.

## Coût du rendu 1080p

Médiane et p95 (entre parenthèses), en ms, sur trente mesures après dix échauffements ; attente de la fin GPU incluse. Comparaisons alternées pour les vues fixes/animées ; parcours de zoom continu par modèle pour respecter le cache d’ombre. Les chiffres absolus dépendent fortement de la charge des autres projets.

| Backend / coupe | État | v4 | v5 |
|---|---|---:|---:|
| WebGPU · lisse | immobile | 32.1 (45.1) | 34.3 (41.2) |
| WebGPU · lisse | animé | 42.6 (55.3) | 44.8 (52.8) |
| WebGPU · lisse | zoom | 11.2 (35.4) | 13.5 (19.5) |
| WebGPU · afro | immobile | 28.4 (37.7) | 26.0 (35.7) |
| WebGPU · afro | animé | 34.2 (38.0) | 30.9 (35.6) |
| WebGPU · afro | zoom | 8.7 (13.3) | 9.7 (11.8) |
| WebGL2 · lisse | immobile | 45.6 (56.7) | 47.8 (54.7) |
| WebGL2 · lisse | animé | 57.8 (64.8) | 55.2 (61.3) |
| WebGL2 · lisse | zoom | 24.7 (51.8) | 20.0 (23.8) |
| WebGL2 · afro | immobile | 40.8 (52.5) | 34.4 (47.0) |
| WebGL2 · afro | animé | 40.4 (58.5) | 36.3 (56.7) |
| WebGL2 · afro | zoom | 18.0 (22.8) | 17.7 (22.4) |

Les coûts restent du même ordre : la v5 ajoute jusqu’à 2,3 ms de médiane dans cette série WebGPU, et réduit certains pics au zoom. Les très gros plans remplis de cheveux restent coûteux dans les deux modèles : **60 FPS ne sont pas garantis dans ces conditions**. Aucune nouvelle passe n’a été introduite ; le zoom v5 ne redessine pas l’ombre profonde.

L’indicateur image autour de deux seuils de zoom ne démontre pas une baisse uniforme (sur WebGL2, +8,3 % au premier, environ identique au second). Il comprend le changement de perspective et de couverture. Les nombres de fibres et les passes d’ombre démontrent la continuité du détail et la réutilisation du cache, sans être présentés comme un gain perceptuel équivalent.

## Validation et limites

76 contrôles ciblés sont validés sur plusieurs exécutions, dont une série finale de 57/57 et les 19 contrôles de géométrie dense. Les tests vérifient la continuité et les limites de budget, le cache d’ombre, sa couverture compensée, la restauration des draw ranges, le picking, les flexions et les modèles historiques. Des contrôles lourds de géométrie ont dépassé cinq secondes sous charge ; ils ont été relancés séparément sans augmenter les délais. Les résultats détaillés sont conservés dans le fichier de contrôles. TypeScript et le build Vite sont vérifiés séparément ; un build partagé a rencontré une collision `ENOTEMPTY` avec une autre session, puis la sortie a été isolée. React Doctor local, sans API de score : zéro erreur, treize avertissements dans le dépôt partagé, dont les deux avertissements historiques de chargement des coiffures.

Le filtrage ne supprime pas toutes les variations de rasterisation des fibres sous-pixel. Le plafond reste 4 800 fibres, sans nouveau tampon de géométrie ni historique temporel. Les coûts sont ceux d’une scène synchronisée, hors attente de frame et hors actions de peinture ; ils ne constituent pas des FPS garantis. Le Mac exécute plusieurs projets en parallèle.

## Compatibilité et traces

WebGL2 valide les quatre coupes longues en longueurs et très gros plan (huit comparaisons). WebGPU avec peinture CPU valide l’afro en lumière rasante à DPR 1,5 (1 440 × 1 200) : variations caméra −2,4 à −7,7 %, flexion −1,4 à −6,8 %, rotation −0,8 à −10,3 %. Le retour après mouvement reste pixel-identique ; look et champs inchangés, aucune erreur GPU ou console. Sur ce dernier cas, le résidu aux seuils de zoom baisse d’environ 10 % ; cela ne généralise pas aux résultats WebGL2 du lisse ci-dessus.

Le parcours UI sur l’origine isolée 5210 conserve le choix ancien, permet v4 → v5, modifie la quantité 100 → 95 % au clavier, recharge en conservant ce choix, puis revient à 100 %. Sur écran de 390 px, Qualité mesure 51,94 px et le curseur 44 px. Aucun enregistrement de l’étude. Les onglets et serveurs temporaires sont fermés après usage.

Traces : `2026-11-03-cheveux-gros-plans-webgpu.json`, `-webgl.json`, `-webgpu-cpu.json`, `-performance.json`, `-controles.json`. Le fichier performance sert aux coûts ; son premier diagnostic image au zoom a été remplacé par les parcours isolés WebGL2/CPU, après arrêt de la boucle OrbitControls. Captures locales dans `output/hair-closeup-2026-11-03/`.

# Humanoit, cheveux — d'où vient la qualité et quoi reprendre

Suite de [la première note](2026-12-17-humanoit-pistes.md). Étude du code public au commit [`29ef3b4`](https://github.com/azakhary/humanoit/tree/29ef3b4d429ff6211194d36fe369158e784d0e1c) (19 décembre). Lecture seule : aucun code ni coiffure repris, rien de modifié dans le studio, aucun rendu mesuré côté Humanoit. La copie Windows de l'utilisateur (`I:\…\humanoit-main`) n'est pas accessible depuis le Mac et n'a pas été comparée.

## D'où vient la différence

| | Humanoit, mode « Detailed strands » | Makeup Lab, studio web |
| --- | --- | --- |
| Géométrie | jusqu'à 20 000 mèches de 24 points, 480 guides | cartes Epic (38 413 triangles pour le carré court avant densification) et 4 800 fibres au plus |
| Triangles affichés | 298 000 au plus à l'arrêt, 498 000 en mouvement (vue adaptative) | environ 63 000 pour les cartes du carré court densifié, plus les fibres |
| Bords des fibres | couverture calculée par pixel, rubans transparents triés par segment | couverture d'atlas, MSAA 4× et filtre temporel |
| Lumière dans la masse | grille de densité 3D, lue aussi par la peau et les vêtements | carte d'opacité profonde depuis la lumière clé, grille de volume |
| Racines | couleur propre, longueur en mm, variation par mèche, raccord peint au pinceau | assombrissement fixe de 12 % |

Notre modèle de fibre (R/TT/TRT, diffusion multiple) n'est pas en retard. L'écart vient surtout de la géométrie : vraies mèches contre cartes texturées. La frange, les pointes et les cheveux isolés de la capture en dépendent directement. Les racines foncées y ajoutent beaucoup de relief.

## Constat chez nous

Les cinq coupes « IA » partent de 22 639 à 26 435 vraies mèches, conservées dans `assets-source/safehair/`. La conversion n'en garde que **1 200 à 1 600, sous forme de cartes**, et les cinq coupes partagent **le même atlas générique** (empreintes identiques). Entre 93 et 95 % des mèches sont donc perdues avant le rendu. C'est la cause la plus probable de leur aspect encore expérimental.

## Pistes, par ordre conseillé

### 1. Racines foncées réglables — petit lot

Couleur de racine, longueur en millimètres et fondu, avec un léger décalage par mèche pour éviter une ligne nette. Mélanger les absorptions, pas les couleurs. Nouveau `hair-color-v2`, désactivé par défaut, dans les réglages Cheveux. Les cartes ne donnent qu'une position racine → pointe : il faut d'abord leur associer une longueur réelle, calculée au chargement, en restant sous huit tampons de sommets.

**Critère :** réglage à zéro identique au pixel, même longueur visible sur la frange et les longueurs, aucune peau modifiée.

### 2. Vraies mèches dans le studio web — essai isolé

Afficher `safehair-portrait` avec 20 000 mèches dans un banc WebGPU, hors du studio. Le rendu natif du lot 42a ([strand_pipeline.rs](../crates/makeup-render/src/strand_pipeline.rs)) dessine déjà des mèches et sert de base. Reprendre de Humanoit les principes, en réécriture : mèches en texture, ruban élargi dans le shader, largeur physique avec couverture partielle, budget de triangles selon la taille à l'écran.

Comparer deux solutions pour la transparence : notre MSAA actuel, sans tri, puis le tri par segment. Le tri coûte sur CPU et demande un worker ; ne l'ajouter que si l'écart est visible.

**Critère :** même coupe en cartes et en mèches, mêmes angles ; temps GPU en 1080p, scintillement en rotation, mémoire. Garder les cartes sur mobile et si l'objectif de cadence n'est pas tenu.

### 3. Ombre des cheveux sur la peau — à mesurer après 2

La grille de densité ombre aussi le front, les tempes et le cou sous toutes les lumières, pas seulement la clé. Notre fragment de peau est à 16 textures sur 16 dans certains chemins : lire la grille au sommet, comme Humanoit, ou y renoncer.

### 4. Éditeur de coiffure — seulement si 2 réussit

Dans l'ordre d'utilité pour un studio de maquillage : mèche de couleur au pinceau, ciseaux pour la frange, déplacement de la raie, sculpture d'une mèche. Les gestes s'enregistrent comme modifications sur les guides, donc annulables un par un. L'éditeur complet (simulation, calage sur photo, export) sort du périmètre du maquillage.

## Licences

- Le code original de Humanoit est sous MIT. Son outil de boucles vient de GroomLab (Apache 2.0).
- La coupe visible dans la capture, « Shadow Blonde · Layered Waves », est un téléchargement séparé, **exclu de la licence MIT**. Ne pas la reprendre ; en dessiner une originale.
- **SAFE-Hair est limité à la recherche non commerciale** (modèle en CC BY-NC 4.0, données USC-HairSalon non redistribuables). Cela concerne nos cinq coupes « IA ». Contrôle fait : aucune n'est dans l'application en ligne ni dans git, et l'artefact est privé. Les y laisser hors ligne. `pipeline/safehair/README.md` ne mentionne pas cette limite.
- Pour livrer des mèches, il faudra une source libre : mèches créées par nos soins, par exemple dans Blender, ou générées depuis des tracés originaux.

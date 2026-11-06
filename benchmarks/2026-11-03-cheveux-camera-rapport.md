# Cheveux longs : rotations et zooms — 3 novembre 2026

## Correction

`hair-shading-v7`, **Fibres · caméra stable**, prolonge la stabilisation v6 pendant les rotations et les zooms. La profondeur vue des cheveux permet de retrouver leur position dans l'image précédente. La caméra n'est pas décalée artificiellement. Les cartes, les tubes, leurs diamètres, les quantités visibles, le détail progressif et les ombres v6 sont conservés.

La sortie auxiliaire de la passe de couleur contient deux demi-flottants : couverture MSAA et profondeur pondérée. Diviser la profondeur par la couverture évite de mal positionner les fibres qui ne couvrent qu'un échantillon. Cette sortie RG16F occupe les mêmes quatre octets par pixel que le masque RGBA8 précédent. Les deux historiques restent RGBA16F, avec la profondeur dans l'alpha ; aucun tampon de vélocité ni passe géométrique supplémentaire n'est ajouté.

Le filtre saute les lectures d'histoire, la reprojection et le voisinage hors cheveux ou lorsque le poids historique est nul. Il rejette les coordonnées hors image, les différences de profondeur et les pixels qui ne contiennent plus de cheveux. La couleur passée reste bornée par le voisinage courant ; son poids diminue avec la vitesse à l'écran. À caméra fixe, les coordonnées de l'image restent exactes et le rejet de profondeur est désactivé : les petites flexions gardent le filtrage local v6. Le premier prototype, qui appliquait aussi ce rejet à caméra fixe, régressait de 1,38 à 2,25 dans ce contrôle ; il a été corrigé avant livraison. Il ne s'agit pas d'une reprojection exacte de chaque morph target.

`HairCameraState` laisse la caméra bouger lorsque les cheveux sont en pause. Une pause complète, une coupe de caméra, une reprise après interruption, un changement de coupe, forme, réglage ou résolution repartent de l'image courante. Le contrôle de la peau est indépendant du filtre.

## Diagnostic et méthode

Le banc `scripts/hair-camera-proof.ts` charge une étude synthétique isolée, sans IndexedDB ni préférence de l'étude courante. À partir du cadrage très rapproché du long lisse, il avance la rotation de 0,002 radian par image ou rapproche la caméra de 0,25 % de sa distance initiale par image. Les flexions suivent t = 2 + i/60 s, ou restent figées pour le contrôle sans animation. L'horloge du filtre est injectée à 60 Hz pour rendre les captures indépendantes du coût de leur enregistrement.

Le signal est la RMS de la différence seconde de luminance dans la même région de l'image 960 × 800, DPR 1. Il inclut le déplacement réel ; ce n'est ni une mesure perceptuelle universelle ni un suivi de chaque fibre. Comparer uniquement des trajectoires et poses identiques. Le premier contrôle v6 en rotation échouait avec 19,47/255 ; v7 est vérifié contre une baisse d'au moins 20 % dans les cas principaux.

La mesure de fluidité est séparée des captures. Le mode `timing` alterne v6/v7 puis v7/v6 sur quatre blocs à 1920 × 1080 : huit images de chauffe et seize mesures par variante et bloc, attente de fin GPU comprise. La charge concurrente du Mac provoque des écarts très importants ; les mesures séquentielles des captures ne suffisent pas à attribuer un changement de vitesse au filtre.

## Résultats

Les données détaillées sont dans `2026-11-03-cheveux-camera-mesures.json`.

| Cas | Images | Fibres v6 = v7 | Signal v6 → v7 | Baisse |
|---|---:|---:|---:|---:|
| Long lisse · rotation | 40 | 4108 | 20.90 → 15.18 | 27 % |
| Long lisse · zoom | 40 | 4108 | 17.21 → 12.45 | 28 % |
| Long lisse immobile · rotation | 16 | 4108 | 19.40 → 14.06 | 28 % |
| Long à frange · racines · rotation | 16 | 3595 | 25.57 → 17.63 | 31 % |
| Afro · rotation | 16 | 4800 | 12.36 → 8.13 | 34 % |
| Long flou · zoom · CPU sur WebGPU | 16 | 4799 | 35.76 → 26.65 | 25 % |
| Long lisse · zoom · WebGL2 | 16 | 4108 | 19.71 → 14.68 | 25 % |
| Long lisse animé · caméra fixe | 16 | 4108 | 1.38 → 1.38 | 0 % |

Le dernier contrôle alterné 1080p est stable : médianes des quatre blocs **21.25 ms en v6 et 21.10 ms en v7**, soit un coût comparable. Les blocs vont de 20.7 à 21.8 ms en v6 et de 20.1 à 21.6 ms en v7 ; les appels de dessin restent à 33 dans les deux modes. Chaque médiane représente seize images après huit images de chauffe. Cela ne garantit pas 60 images/s sur tous les appareils.

Le premier passage alterné sous forte charge, également conservé dans les mesures, variait de 40 à 204 ms selon le bloc ; il ne permettait pas d'attribuer ces écarts au filtre. Aucune autre tâche ni limite mémoire n'a été arrêtée ou modifiée pour obtenir la seconde mesure.

## Vérifications

- 137 tests ciblés réussis ; contrôle supplémentaire des transitions caméra, budgets et pauses après le dernier ajustement. TypeScript et build de production isolé réussis.
- React Doctor local : zéro erreur, treize avertissements existants, sans API de score.
- Interface du build vérifiée sur une origine isolée : « Fibres · caméra stable » sélectionné, studio prêt sur WebGPU, réduction de mouvement respectée, zéro geste ajouté et aucune erreur de console.
- Pause et coupe brusque de caméra : zéro pixel changé entre deux rendus identiques. Peau contrôlée sur le long lisse : zéro pixel touché par l'histoire. Look et champs inchangés, aucune erreur de shader dans les parcours WebGPU, CPU sur WebGPU et WebGL2.
- Le shader final a été rejoué sur les séquences longues de rotation/zoom, la caméra fixe et WebGL2 après l’optimisation des pixels sans cheveux.
- Le contrôle à caméra fixe garde exactement la même RMS et la même luminance moyenne que v6, après correction de la régression intermédiaire.
- Génération des fibres, budgets visibles, buffers et picking restent couverts par les tests de gros plans v5/v6/v7. Aucun asset Epic réexporté.

Reproduire : compiler `scripts/build-hair-camera-proof.mjs` avec Portly, servir `output/hair-camera-proof` sur 127.0.0.1 puis ouvrir `?timerFrames&variants=v6,v7&move=orbit&noTiming&assert`. `move=zoom`, `move=still`, `pausedHair`, `style=long-bangs&view=roots`, `style=long-afro`, `style=long-messy&paint=cpu` et `backend=webgl` couvrent les variantes. `timing` active le contrôle alterné ; `sink=<port>` enregistre les preuves localement. Le seuil de comparaison exige au moins 20 % de baisse pendant les mouvements et au plus 1 % de régression à caméra fixe.

La vidéo `output/hair-camera-2026-11-03/avant-apres-rotation-zoom.mp4` juxtapose les images capturées, avant à gauche et après à droite. Rotation puis zoom, à demi-vitesse (images simulées à 60 Hz, affichées à 30 Hz), répétés trois fois.


## Préférences et compatibilité

Le choix v6 enregistré sous `makeup-lab.hair-shading.v2` adopte v7. Les anciens modes v4/v5 sous v1 adoptent également la correction. Les comparaisons explicites choisies dans la nouvelle clé v3, y compris v6, sont respectées. Aucune ancienne clé n'est effacée. Les contrôles restent dans DialKit, hors MakeupLook et format de projet.

## Limites

La profondeur utilisée résume les échantillons de cheveux visibles dans un pixel : les couches qui se découvrent et les déplacements très rapides peuvent encore scintiller. La limite de voisinage et le rejet de profondeur privilégient l'absence de traînée. Une légère douceur temporelle pendant le mouvement reste possible ; à l'arrêt, la couleur courante est restituée exactement. Le nombre de fibres conservé ne constitue pas, à lui seul, une mesure perceptuelle de finesse.

## Références

La reprojection et le rejet d'historique suivent les principes de [Marco Salvi, Temporal Supersampling, GDC 2016](https://developer.download.nvidia.com/gameworks/events/GDC2016/msalvi_temporal_supersampling.pdf). La gestion des coordonnées de caméra a été confrontée à [VelocityNode de Three.js](https://threejs.org/docs/pages/VelocityNode.html) et au code local de TRAANode de la version 0.186. Le studio utilise ici une reprojection depuis la profondeur des seuls cheveux, sans accumulation sur la peau ni jitter de projection.

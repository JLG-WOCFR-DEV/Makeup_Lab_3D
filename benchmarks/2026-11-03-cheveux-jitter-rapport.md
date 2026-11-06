# Cheveux animés et très gros plans — 3 novembre 2026

## Résultat

`hair-shading-v6` ajoute un filtre temporel limité à la chevelure et allège ses ombres. Les cartes, les centres, les diamètres, les flexions et le nombre de fibres visibles restent ceux de v5. Le long lisse conserve 4 108 fibres, la frange 3 595, le long flou 4 799 et l’afro 4 800 dans les cadrages qualifiés.

Le réglage DialKit devient **Fibres · animation stable**. Les anciennes préférences v4/v5 adoptent la correction. Un choix explicite ultérieur, y compris le retour à v5, est conservé sous `makeup-lab.hair-shading.v2`. L’ancienne entrée v1 et l’étude courante restent préservées.

## Diagnostic

Le banc précédent observait surtout la montée progressive du mouvement. `hair-jitter-proof` commence à **t = 2 s**, après cette montée, et avance exactement de 1/60 s entre les images. Le premier test du long lisse mesurait 4,04 niveaux RMS de différence seconde, au-dessus du seuil de 2.

À animation identique, figer l’ombre abaissait ce signal de moins de 1 %. Retirer provisoirement les tubes réduisait une partie du jitter, mais les cartes scintillaient aussi. La transparence continue des cartes diminuait le signal d’environ 45 %, au prix d’un surcoût trop important. Cette variante et la prépasse de profondeur expérimentale ont été retirées du code de qualification.

## Correction

- `hair-temporal.ts` : deux images HDR échangées sur GPU, masque de présence issu de la passe de couleur, moyenne exponentielle et couleur passée bornée par les quatre voisins de l’image courante. Poids historique 0,85 à 60 Hz, adapté au pas temporel. Le masque sélectionne les pixels de cheveux ; la couleur contient déjà leur couverture MSAA. Cette distinction évite de sous-filtrer les mèches les plus fines.
- L’historique repart de l’image courante après pause, changement de caméra, coiffure, réglage, taille de rendu ou saut temporel. Aucun déplacement artificiel de caméra ni reprojection n’est ajouté. Le bénéfice temporel vise les petites flexions des cheveux à caméra fixe ; il n’est pas revendiqué pendant une rotation ou un zoom.
- L’ombre profonde v6 utilise 512² texels et environ 512 fibres échantillonnées, pondérées par la population représentée. La passe visible conserve toutes ses fibres. Les plages d’indices sont restaurées dans `finally` ; v5 conserve 1024² et environ 1 500 échantillons.
- `StudioShadowCache` évite de recalculer l’ombre de tête quand les objets qui la projettent restent identiques. Géométrie, morphs, matrices, visibilité, matériaux/masques et lumière l’invalident. Les déformations de shader non observables gardent une mise à jour conservatrice.

Le filtrage ajoute une passe de résolution et de la mémoire d’historique bornée à la taille de la vue. Il ne réduit pas la résolution de l’image, n’amincit pas la population visible et n’altère aucun champ de peinture. Les ressources sont libérées avec le studio.

## Mesures

| Cas | Images | Fibres v5 = v6 | Jitter v5 → v6 | Baisse | Médiane 1080p v5 → v6 |
|---|---:|---:|---:|---:|---:|
| Long lisse · WebGPU | 40 | 4108 | 4.04 → 1.51 | 63 % | 33.3 → 26.4 ms |
| Afro · WebGPU | 16 | 4800 | 1.94 → 0.82 | 58 % | 20.7 → 20.5 ms |
| Long à frange, racines · WebGPU | 16 | 3595 | 3.30 → 1.39 | 58 % | 33.9 → 31.3 ms |
| Long flou · CPU sur WebGPU | 16 | 4799 | 11.78 → 4.24 | 64 % | 35.7 → 32.5 ms |
| Long lisse · WebGL2 | 16 | 4108 | 3.45 → 1.38 | 60 % | 58.6 → 41.8 ms |

## Méthode et limites

Les données détaillées sont dans `2026-11-03-cheveux-jitter-mesures.json`. Le signal de jitter est la RMS de la différence seconde de luminance dans une région fixe de l’image 960 × 800, à DPR 1. Il comprend le mouvement réel ; ce n’est pas une mesure perceptuelle universelle. Chaque comparaison utilise exactement les mêmes poses et le même cadrage. La séquence longue contient 40 images ; les contrôles courts en contiennent 16.

Les temps concernent une image complète animée à 1920 × 1080, soumission et attente de fin GPU comprises : 10 images de chauffe puis 30 mesures, ou 10 pour les contrôles courts. Les chiffres varient avec la charge du Mac. Le premier seuil absolu de 25 ms oscillait autour de la limite ; le contrôle comparatif du long lisse exige donc un gain d’au moins 15 % dans le même essai et un signal inférieur à 2. Aucun engagement à 60 images/s sur tous les appareils n’est déduit de ces mesures. Les horodatages expérimentaux du backend Three ont été exclus : leur somme dépassait la durée observée de la file GPU.

Les petits mouvements sont amortis sur plusieurs images, ce qui peut légèrement adoucir leur détail temporel. Le rendu à l’arrêt garde sa finesse spatiale. Les ombres restent une approximation ; la comparaison avec toutes les fibres ne qualifie que la zone de peau du cadrage long lisse, pas toutes les incidences d’éclairage. Ce n’est pas le groom Unreal.

## Vérifications

- 88 tests ciblés réussis : cheveux, budgets, picking, mouvement, antialiasing, historiques, préférences, éclairage, yeux, sourcils et portraits. Les invalidations du cache d’ombre ont été revérifiées après son dernier ajustement.
- TypeScript et build de production isolé réussis. React Doctor local 0.9.18 : aucune erreur, 13 avertissements existants ; aucun appel à l’API de score.
- Bancs WebGPU, CPU sur WebGPU et WebGL2 : mêmes capacités visibles, champs et look conservés, pauses et changements de vue pixel-identiques, aucune erreur de shader. La zone de peau contrôlée ne change pas sous l’effet temporel.
- Interface du build vérifiée sur une origine isolée : v6 par défaut, retour à v5 mémorisé, puis v6 retrouvé au rechargement ; cible Qualité de 51,94 px, Quantité de fibres de 44 px, aucune erreur de console.
- Aucun accès du banc au stockage de l’étude ; aucun asset Epic réexporté ou ajouté au dépôt.

Reproduction : compiler `scripts/build-hair-jitter-proof.mjs` via Portly, servir `output/hair-jitter-proof` sur 127.0.0.1 puis ouvrir `?timerFrames&variants=v5,v6&assert`. `style=long-afro`, `style=long-bangs&view=roots`, `style=long-messy&paint=cpu`, `backend=webgl`, `quick` et `sink=<port>` couvrent les autres scénarios. Attendre une nouvelle frame Three avant chaque capture : les passes réutilisent autrement leur image précédente.

La vidéo locale `output/hair-jitter-2026-11-03/avant-apres-cheveux-animes.mp4` juxtapose les captures réelles du long lisse, avant à gauche, après à droite. La courte séquence est répétée en aller-retour pour faciliter la comparaison.

## Références de conception

L’accumulation de couleur et sa limitation au voisinage courant s’inspirent des principes présentés par [Marco Salvi, Temporal Supersampling, GDC 2016](https://developer.download.nvidia.com/gameworks/events/GDC2016/msalvi_temporal_supersampling.pdf). L’implémentation reste ici volontairement limitée aux petites flexions, sans reprojection. Les sorties multiples et la durée de vie des cibles suivent [la documentation Three.js de PassNode](https://threejs.org/docs/pages/PassNode.html).

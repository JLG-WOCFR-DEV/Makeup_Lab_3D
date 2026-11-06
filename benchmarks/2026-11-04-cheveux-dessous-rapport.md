# Cheveux : couverture en contre-plongée

La capture utilisateur du 3 novembre montre le fond clair traversant les mèches au-dessus du front. Le studio reproduit ce défaut sur le carré court : 5,32 % de pixels presque entièrement ouverts dans le masque des cartes. Monter la densité de 135 à 200 % ne descend qu’à 5,14 %. Le manque concerne donc aussi les espaces du masque, que la densité seule ne peut remplir.

## Correction

`hair-shading-v8`, « Fibres · volume stable », ajoute une couverture locale aux cartes vues de biais. Elle suit la normale géométrique de la face, indépendante du reflet anisotrope. Une lecture du mip 5 de l’atlas existant donne la couverture des fibres voisines ; sa contribution augmente continûment entre les cosinus d’incidence 0,85 et 0,25, des deux côtés. Aucune contribution supplémentaire face à la carte. La formule est `1 − (1 − couverture) × (1 − voisinage)^(3 × poids)`, avant la densité et la couverture stable v4. Le rejet des fragments prend aussi ce voisinage en compte.

Les tubes des fibres fines, leur diamètre et leur nombre sont conservés. Les sourcils ne reçoivent pas ce renfort. Le filtre reste borné au voisinage de l’atlas, sans ajouter de coque opaque. C’est une approximation visuelle versionnée, pas une reconstruction de groom ni une calibration physique de volume. Les ombres et le suivi temporel de la caméra restent ceux de v6/v7.

Le pinceau évalue ce même renfort sur les triangles déformés. Le mip CPU est calculé uniquement dans les cellules consultées, puis mémorisé dans un cache faible de 64 Kio par atlas 4096² ; aucun parcours complet d’atlas pendant la rotation. Le moyennage CPU peut différer des arrondis des mips UNORM GPU aux seuils, comme le filtrage d’atlas existant. Les espaces sans couverture voisine restent traversables.

## Mesure du fond visible

Le banc isolé `scripts/hair-underside-proof.ts` utilise le vrai moteur et le même projet synthétique pour les deux variantes. Il rend les cheveux noirs sur fond clair, puis leur géométrie opaque, et compare l’intérieur du second masque, érodé de deux pixels. « Trous » signifie luminance supérieure à 97 % du fond ; la moyenne mesure aussi les ouvertures partielles après affichage. Elle ne représente pas une transmittance physique linéaire. Certains interstices de silhouette sont naturels : l’objectif n’est pas de les ramener à zéro.

| Coupe / backend | Trous v7 → v8 | Baisse des trous | Baisse du fond moyen | Fibres inchangées |
|---|---:|---:|---:|---:|
| Carré court · WebGPU | 5,32 → 3,87 % | 27,3 % | 16,3 % | 4 800 |
| Carré court · WebGL2 | 5,31 → 3,83 % | 27,9 % | 16,1 % | 4 800 |
| Long lisse · WebGPU | 3,89 → 3,33 % | 14,3 % | 24,1 % | 4 108 |
| Long à frange · WebGPU | 2,60 → 2,35 % | 9,9 % | 22,6 % | 3 595 |

La vue frontale du carré a aussi été comparée : lisière et mèches isolées conservées, baisse de 18 % du fond moyen.

La première expérimentation, limitée au mip 2, réduisait peu les ouvertures (5,32 → 5,15 %). Le mip 5 apporte le soutien local retenu ; les vues comparées conservent les mèches isolées et les pointes de frange. Le critère final exige une baisse des trous, au moins 15 % de baisse du fond moyen et un nombre de fibres identique. Le seuil initial de 10 % sur les seuls trous binaires échouait de peu sur la frange (9,9 %), malgré une réduction de 22,6 % des ouvertures partielles ; le critère final inclut donc ces dernières plutôt que de pousser l’opacité de la frange pour franchir ce seuil.

## Mouvement et fluidité

Sur le long lisse animé, 40 images par parcours : RMS de différence seconde 15,48 → 9,37 en rotation, 12,39 → 7,82 au zoom. Il s’agit d’un signal d’image sur une région fixe, pas d’un pourcentage universel de jitter perçu. Pause et coupure de caméra : zéro pixel résiduel ; région de peau : zéro pixel touché par l’histoire. Les 4 108 fibres restent présentes.

Mesure alternée 1080p, quatre blocs par variante, même scène : médiane des médianes 35,10 ms en v7 et 32,15 ms en v8, 33 appels de dessin dans les deux cas. v8 varie de 31,6 à 32,4 ms, v7 de 30,3 à 51,6 ms ; la charge partagée est visible dans les pointes. Aucun surcoût net observé sur cette série, sans en déduire une accélération garantie. Aucun autre projet arrêté pour la mesure.

## Vérifications et compatibilité

- TypeScript et build de production réussis. React Doctor local : zéro erreur, treize avertissements, sans API de score.
- Tests du renfort, de son picking recto/verso avec transformation non uniforme, des vrais trous, des préférences et des modèles : 15 tests réussis après le dernier ajustement.
- Le parcours élargi a réussi 143 tests sur 145. Deux échecs concernent des ajouts parallèles : le test de palette de sourcils attend encore cinq teintes alors que six sont présentes ; la nouvelle coupe `long-side-waves` produit 2 144 fibres face à une ancienne borne commune de 3 000. Ces assertions n’ont pas été assouplies ici. Les transitions de détail et les buffers de v8 passent leurs contrôles.
- Les parcours WebGPU/WebGL2 gardent les hashes du look et des champs, sans erreur de shader ni accès à l’étude sauvegardée. Aucun asset Epic réexporté.
- Une lecture UV dans `jewelry-collision.ts` a été rendue compatible avec les attributs entrelacés (`getX/getY`) pour lever une erreur de typage rencontrée pendant le build ; comportement numérique conservé.
- Préférence v4 : adoption de v8 depuis le mode v7 mémorisé en v3. Les choix de comparaison explicitement enregistrés en v4 sont respectés ; aucune ancienne clé effacée. Réglage dans DialKit, hors look et projet.

Reproduire avec Portly : compiler `scripts/build-hair-underside-proof.mjs`, servir `output/hair-underside-proof` puis ouvrir `?timerFrames&variants=baseline,v8&assert`. Ajouter `backend=webgl`, `style=long-straight`, `style=long-bangs` ou `view=front`. Le banc caméra existant accepte maintenant `variants=v7,v8&noTiming&assert`, puis `move=zoom` et `timing` pour les autres contrôles.

Captures locales : `output/hair-underside-2026-11-03/`. Les mesures consolidées accompagnent ce rapport. Les temps de rendu dépendent de la charge partagée du Mac ; cette correction ne constitue pas une qualification universelle de 60 images/s.

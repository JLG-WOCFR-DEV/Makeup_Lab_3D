# Assets — exigences pour l'avatar et les références

## Avatar P0

- Format d'import prévu : glTF/GLB, échelle cohérente, vue frontale neutre.
- Géométrie : visage, yeux, lèvres et cils correctement orientés ; noms d'objets stables ; normales/tangentes propres.
- UV : masques anatomiques avec padding ; aucun chevauchement UV dans les zones maquillables sans stratégie explicite.
- Atlas : remap/correspondance vers l'OBJ `canonical_face_model` MediaPipe indépendant du maillage source.
- Textures : albedo peau contrôlé, micro-normal pores/lèvres, roughness, masques zones, HDRI/softbox. Distinguer images de couleur sRGB et cartes de données linéaires.
- Rig : neutre, sourire, ouverture bouche, clignement ; facultatif pour la première démonstration mais requis pour préparer l'AR.
- Licence : référencer propriétaire, achat, autorisations de redistribution et conditions de génération éventuelle. N'inclure aucun avatar propriétaire non transférable dans des ZIP publics.

## Références photographiques

- Photographier un patch peau avec produit connu, puis conditions studio fixes (exposition, balance des blancs, lumière diffuse/rasante).
- Photographier poudre blush, rouge crème et gloss en intensités faible/moyenne/forte, avec angles lumière différents.
- Préserver un échantillon de peau nue ; disposer d'une mire couleur et, idéalement, d'une charte gris neutre pour comparaison.
- Plus tard : au moins plusieurs carnations et microtextures réelles sous consentement et licence d'usage.
- Ne pas confondre photo esthétique retouchée avec référence physique de matière ; conserver RAW ou source non retouchée pour calibration.

## Sources officielles pour assets et compatibilité

- Licence MetaHuman : https://www.metahuman.com/license
- Three.js KTX2 : https://threejs.org/docs/pages/KTX2Loader.html
- MediaPipe canonical_face_model OBJ : https://github.com/google-ai-edge/mediapipe/blob/master/mediapipe/modules/face_geometry/data/canonical_face_model.obj

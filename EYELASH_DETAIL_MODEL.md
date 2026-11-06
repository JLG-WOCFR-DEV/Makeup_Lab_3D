# Cils fins en volume

Les styles naturels/faux cils et leurs quatre curseurs par rangée (haut et bas) sont décrits dans `EYELASH_STYLES_MODEL.md`. Le présent document conserve la qualification du naturel v3 qui leur sert de base.

`eyelash-fibres-v3` remplace à l’affichage les cartes `epic-eyelash-cards-v1` par des brins géométriques. Il ne change ni le MakeupLook, ni les champs de mascara, ni les constantes de `fiber-groom-v1`.

## Construction

`buildEyelashFibres()` utilise chaque composante connexe du GLB Epic comme guide. Les rangées UV donnent l’implantation et la courbure. Des courbes Catmull–Rom relient les centres, avec deux brins séparés pour une carte supérieure large de plus de 0,5 mm, un sinon. Ce sont des brins reconstruits depuis les cartes, pas les courbes du groom Unreal ni une extraction individuelle de sa texture.

Chaque brin possède 18 segments et une section triangulaire à normales lissées, des normales radiales et une pointe effilée. Le rayon nominal est de 65 µm en haut et 40 µm en bas, avec une variation déterministe de ±12 %. Le corps garde son diamètre jusqu’à 45 % de la longueur, puis la pointe finit à 3 % du rayon initial. Ces valeurs sont des choix visuels versionnés, sans calibration anatomique individuelle.

Sur les neuf profils actuels : 303 brins, dont 184 supérieurs et 119 inférieurs pour les deux yeux réunis ; 32 724 triangles. La géométrie est construite une seule fois au chargement, puis prise en charge par les chemins existants de morphologie et de coiffage. Les cartes sources sont libérées après dérivation. Aucun binaire Epic n’est réécrit.

## Rendu et peinture

La silhouette provient des triangles des brins, avec MSAA. La transparence de la texture des cartes ne découpe plus cette géométrie. La couleur native Epic reste échantillonnée via `lashAtlasUV` ; le mascara conserve sa composition CPU/GPU. L’alpha des cartes et ses 16 Mio de pixels CPU ne sont lus que dans le mode historique réservé à la comparaison.

`makeupUV` conserve les mêmes bornes neutres et îlots que les cartes d’origine. La section a une largeur UV non nulle, pour que la Jacobienne du goupillon reste définie. Le nouvel UV de guidage a V = 0 à la racine et V = 1 à la pointe. Le coiffage et la morphologie n’altèrent aucun de ces UV. Les racines restent fixes pendant le coiffage ; avant/après et l’historique doivent retrouver exactement les attributs.

Le picking emploie le raycast natif des tubes déformés, seulement quand le produit sélectionné est un mascara. Les espaces entre brins sont réellement vides ; aucune surface invisible ne capte le geste.

## Qualification

`tests/eyelash-fibres.test.ts` vérifie les neuf profils : déterminisme, source inchangée, diamètre, pointe, mapping, racines fixes, coiffage et morphologie réversibles. La morphologie unitaire évalue les cils avec les repères de la vraie tête ; le banc navigateur couvre la tête complète.

`scripts/build-eyelash-detail-proof.mjs` fige une comparaison avant/après, un gros plan oblique et un portrait. Une étude synthétique isolée vérifie le dépôt au pointeur, annuler/rétablir, l’archive `.makeup` et le retour neutre sur les trois moteurs. Le banc ne lit ni n’écrit IndexedDB. Aucun profilage global 1080p ou objectif de FPS n’est déduit de ces contrôles.


## Ajustement photographique du 3 novembre

La première proposition v2 a été jugée trop fine par l’utilisateur. `EYELASH_FIBRES_V2` conserve son rayon 43/28 µm et son effilement progressif dès la racine. V3 augmente modérément le rayon et préserve surtout le corps du brin avant d’effiler la pointe. Les longueurs et l’implantation des guides restent identiques.

Références visuelles consultées :

- [Maybelline Firework — photographies « bare » et mascara](https://www.maybelline.com/eye-makeup/mascara/lash-sensational-firework-washable-mascara). Les vues sans mascara servent de référence naturelle, les vues maquillées montrent une limite de volume.
- [Ardell Naked 420 — faux cils légers](https://ardellshop.com/products/naked-lashes-420-4-pairs). Référence de séparation, courbure et alternance de longueurs ; ce produit n’est ni reproduit ni intégré comme asset.
- [Kerbiriou, Avril et Marchal, 2024 — 3D Reconstruction and Semantic Modeling of Eyelashes](https://doi.org/10.1111/cgf.15040). La méthode ajuste conjointement épaisseur et albédo à des images réelles, en tenant compte du flou photographique. Elle ne donne pas un diamètre universel idéal.

Les paramètres v3 constituent un réglage visuel pour le studio, pas une mesure tirée des photos commerciales. Aucun faux cil synthétique supplémentaire n’est ajouté dans ce lot. La mécanique individuelle et la tenue du produit sont développées séparément par l’autre chat ; la présente modification concerne la géométrie au repos et sa silhouette.

## Continuité des guides — version 4

Le 3 novembre, les zigzags signalés ont été reproduits sur des cartes dont les deux côtés avaient des V presque identiques, séparés par la frontière de `Math.round(V × 100000)`. La courbe passait alors d’un bord à l’autre au lieu de suivre une section commune. `eyelash-fibres-v4` regroupe les sommets triés par V avec une tolérance de 1e-5 par rapport au premier sommet de la rangée. Diamètres, effilement, nombre de sections et sources Epic restent ceux de v3. `EYELASH_FIBRES_V3` conserve la construction historique pour les comparaisons. Le helper partagé est également utilisé par `brow-fibres-v2`.

Les 162 configurations (neuf visages, six styles, trois courbures) n’ont aucun angle supérieur à 70° entre deux segments consécutifs au repos, contre sept cassures sur le naturel neutre historique, jusqu’à 106°. Ce contrôle ne constitue pas une garantie sur tous les coiffages ou contacts possibles. Voir `benchmarks/2026-11-03-courbure-cils-rapport.md`.

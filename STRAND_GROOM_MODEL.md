# Poils individuels et tenue — fiber-groom-v2

Modèle historique conservé. Les nouveaux gestes utilisent désormais les contacts et paquets décrits dans [FIBER_CONTACT_MODEL.md](FIBER_CONTACT_MODEL.md), sans réinterprétation implicite des gestes v2.

Les nouveaux gestes de goupillon utilisent MakeupLook v0.12 et `grooming: { model: 'fiber-groom-v2' }`. Chaque brin géométrique possède sa chaîne de segments et sa réponse au contact. Les champs matière, réserves, séchage, prélèvement, masques et densités gardent leurs modèles précédents.

## Représentation

`brow-fibres-v1` construit des tubes effilés à partir des cartes ajustées au visage. Chaque carte guide un à quatre brins, selon sa largeur ; un brin possède douze segments et quatre sommets par section. La variation de diamètre et de longueur est déterministe. La correspondance `browCanonicalUV` est dérivée du mapping neutre, y compris sur la section du tube. Les cartes d’origine restent présentes pour les looks historiques et ne sont ni modifiées ni réexportées.

Les tubes s’affichent dès qu’un look contient un geste individuel sur les sourcils. Les styles et les couleurs conservent leurs préférences de rendu. Les cils réutilisent les tubes déjà fournis par `eyelash-fibres` ; la présente extension ne modifie pas leurs générateurs ni leurs dimensions. Ce sont des fibres procédurales guidées par les cartes, pas les courbes originales du groom Epic.

Depuis le 4 novembre, les transformations des sommets et le calcul des bornes sont regroupés dans `FiberReconstruction`, avec un noyau WebAssembly Float64 strict et un repli Three.js. Les centres, les angles et la tenue restent calculés comme auparavant ; positions, normales, tangentes et bornes sont identiques au bit près. Voir `packages/fiber-reconstruction-kernel/README.md` et `benchmarks/2026-11-04-lani-reconstruction-rapport.md`. Cette accélération ne réduit ni la densité ni le nombre de sections.

## Flexion

`StrandGroom` repère les sections de chaque brin. Chaque point évalue séparément l’empreinte du goupillon, la région, la restriction facultative, le déplacement UV et la pression. La Jacobienne locale convertit le sens UV vers le plan frontal de la tête. Les angles des segments sont bornés à ±57,6° pour un sourcil et ±41,4° pour un cil.

Trois passes de lissage des angles donnent une courbure progressive. Les directions de segments sont tournées puis réintégrées : leur longueur et leur composante de profondeur restent constantes. La racine et la première tangente sont ancrées. Les sections suivent la courbe par rotation, avec positions, normales, tangentes et bornes actualisées. Les racines et les fibres non touchées conservent leurs bits ; les UV et les indices restent immuables.

Le contact est indépendant de la quantité de produit : une réserve vide coiffe aussi. Un clic sans déplacement ne coiffe pas. Le gel et le mascara gardent leur dépôt habituel ; les effets géométriques sont distincts du budget de matière.

## Tenue par la matière présente

`groom-coating.ts` lit le liant, le véhicule et l’ancienne quantité scalaire aux coordonnées de chaque section. La conversion V look vers ligne d’atlas est `(1 − v)` sur CPU et GPU. Seuls les calques visibles de gel sourcils ou de mascara interviennent, avec leur opacité. Le pigment et le canal véhicule + matière libérée ne deviennent jamais du liant.

La couverture mécanique vaut `1 − exp(−24 × (quantité historique + liant))`. Cette sensibilité appartient au nouveau modèle de tenue ; elle ne change pas l’opacité optique du gel. Une pellicule mince peut ainsi tenir un poil avant d’avoir une couverture optique totale. L’humidité est le rapport entre le véhicule courant et le véhicule initial estimé depuis le liant et les fractions versionnées de `surface-film-v1`.

La relaxation utilise le temps de simulation à 30 Hz et un temps de contact effectif par section, renouvelé progressivement selon la force du passage. Un effleurement ne réactive donc pas brutalement un ancien coiffage ; une pression nulle ne fait rien. Le retour sans produit est rapide (constante 1,8 s). Le gel et le mascara ralentissent ce retour selon leur couverture ; le mascara a un fluage inférieur. L’intégrale exponentielle du fluage humide tient compte du séchage, sans faire réapparaître une courbure perdue pendant un séchage uniforme. Les coefficients normalisés sont dans `STRAND_GROOM`, et ne constituent pas des mesures de formulations réelles.

Les champs GPU restent autoritaires. Le rendu de tenue réutilise leurs relectures de diagnostic, limitées à une toutes les 250 ms, sans bloquer le geste et sans décider d’un transfert côté CPU. Le chemin CPU lit directement ses champs. Le retour géométrique est calculé au temps courant ; pause, import et historique figent donc également la relaxation. Une relecture GPU peut retarder de quelques images la prise en compte d’un dépôt récent. Les lecteurs sont remplacés après les changements de moteur ou de look.

## Historique, morphologie et limites

`GroomSystem` conserve le solveur `fiber-groom-v1`. Le préfixe de gestes historiques est appliqué avec ses coefficients inchangés, puis les gestes individuels agissent sur ce résultat. Le parseur refuse un geste v1 après un geste v2 : le studio ne crée que des gestes v2 à partir de cette activation. Les gestes sans marqueur ne sont jamais réinterprétés.

Le neutre de `FaceShape` est figé avant le premier coiffage. Après une modification de morphologie, la forme est restaurée depuis ce neutre, puis les deux étapes de coiffage sont reconstruites. Les nouveaux styles suivent le même ordre. Avant/après, visibilité, opacité, JSON, annuler/rétablir et `.makeup` reconstruisent la géométrie. Aucun sommet, asset ni état propre à un visage n’est ajouté au projet ; le checkpoint de peinture reste `paint-f32-v2`.

Ce modèle est une flexion géométrique amortie, pilotée par l’état matière courant et le journal de contact. Il ne résout pas les forces, l’inertie, les collisions entre poils, l’adhérence entre fibres ou les paquets de mascara. Le déplacement reste dans le plan frontal pour préserver la profondeur vis-à-vis de l’œil. Les quantités sont normalisées et non calibrées. Le temps maximal de rejeu d’un journal plein et le studio complet à 1080p restent à qualifier.

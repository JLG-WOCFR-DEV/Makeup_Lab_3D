# Coiffage au goupillon — fiber-groom-v1

Ce document conserve le modèle historique. Depuis le 3 novembre, les nouveaux gestes utilisent le modèle de [poils individuels et tenue](STRAND_GROOM_MODEL.md), dans MakeupLook v0.12. Les gestes v1 déjà enregistrés gardent le comportement ci-dessous.

Les nouveaux gestes de dépôt au goupillon orientent géométriquement les mèches de sourcils et de cils dans le sens du glisser. Le gel ou le mascara continue d’utiliser son solveur habituel. Une réserve vide autorise le coiffage sans matière ; un clic immobile n’oriente aucune mèche. La gomme et l’estompe gardent leur comportement de matière. Annuler le geste retire aussi son coiffage.

## Journal portable

MakeupLook v0.11 ajoute `grooming: { model: 'fiber-groom-v1' }` au geste. Seuls un contact `spoolie`, le mode `deposit` et un produit gel sourcils ou mascara sont autorisés ensemble. Le passage depuis v0.9/v0.10 conserve masque, densité, produits, champs et gestes antérieurs. Seuls les nouveaux gestes portent le marqueur : les anciens dépôts ne sont jamais réinterprétés.

Le masque reste `p1-regions-v3` avec `atlas-density-v2`, ou `p1-regions-v4` avec `atlas-density-v3`. Le validateur refuse une association croisée et les produits de surfaces étendues sans v4. Les checkpoints `paint-f32-v2` et le conteneur de projet sont inchangés. Les clés du cache comprennent déjà le contact et le geste entier, donc le marqueur de coiffage.

Les coordonnées UV, la pression et le rayon du journal suffisent au rejeu. Aucun sommet, asset Epic ou paramètre propre à un visage n’est enregistré dans le look. La position des mèches est un cache dérivé de l’avatar affiché, reconstruit lors de l’import, de l’historique et du remplacement des sourcils.

## Déformation

`apps/web-studio/src/fiber-groom.ts` extrait les composantes connexes des cartes Epic. Chaque carte conserve son indice et ses UV. Le bord de V natif minimal est sa racine ; il reste exactement à sa position initiale. Trois points de la ligne centrale évaluent le passage du contact elliptique du goupillon, avec intersection de la région et de la restriction facultative du geste.

La direction UV est convertie vers le plan frontal local de la tête par la Jacobienne des UV de maquillage de chaque carte. La réponse dépend de la distance parcourue, de la pression, de l’empreinte et de l’opacité du calque ; elle ne dépend pas du débit cosmétique ou de la réserve. La cible reste bornée à ±64,8° pour un sourcil et ±39,6° pour un cil par rapport à son repos. La courbure augmente quadratiquement vers la pointe. La profondeur dans le repère de la tête est conservée ; ce modèle n’effectue pas de traction vers le globe oculaire.

Les positions, normales et tangentes sont mises à jour avec les bornes du maillage. Les raycasts des cils utilisent donc leur géométrie déformée et conservent la vérification d’alpha. Le coiffage n’altère pas les UV, les indices, le masque ou les champs de maquillage. Les fibres non touchées et les racines gardent leurs données ; un retour sans coiffage restaure les attributs bit à bit.

`FaceShape.captureNeutral()` fige le neutre avant la première déformation du goupillon. Une modification de morphologie réapplique d’abord la forme depuis ce neutre, puis reconstruit le coiffage sur cette forme. Les sourcils chargés plus tard suivent le même ordre. Cela évite d’absorber le coiffage dans le neutre ou de cumuler deux déformations lors d’un changement de forme.

## Interaction et limites

Choisir Gel sourcils ou Mascara sélectionne le goupillon. Le mode Déposer coiffe pendant le glisser ; l’orientation des poils suit le déplacement, indépendamment de l’angle réglable de l’empreinte. Les racines restent fixes et le geste est annulable. Avant/après ainsi que visibilité et opacité des calques s’appliquent au coiffage. La surbrillance colorée reste désactivée.

Il s’agit d’une courbure géométrique des petites mèches portées par les cartes existantes. Ce n’est pas une simulation mécanique de chaque poil : pas de collisions entre fibres, de ressorts, de relaxation temporelle, de repousse ni de groom Unreal. Les cartes peuvent représenter plusieurs fibres ensemble. Le modèle ne remplace pas les limites de couverture des cartes et du mapping sourcils existants, ni la qualification anatomique du visage.

Les champs cosmétiques GPU restent autoritaires. Le coiffage est calculé sur CPU pour les géométries affichées, avec un cache incrémental des échantillons ; aucune lecture GPU n’est utilisée pour décider de leur orientation. Les importations ont les limites de journal existantes ; le temps maximal de rejeu de coiffage sur un journal plein n’est pas qualifié.

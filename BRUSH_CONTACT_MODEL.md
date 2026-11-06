# Contacts et sous-zones — version 1

Le modèle `brush-contact-v1` ajoute une empreinte orientable aux **nouveaux** gestes de MakeupLook v0.8. `contactLook()` conserve le masque, les résolutions, les produits, les gestes et les événements existants. Un geste sans `contact` garde exactement son solveur et son espacement historiques. Les extensions sourcils v0.9 et cou/duvet/cils v0.10 sont décrites dans `BROW_COSMETICS_MODEL.md` et `EXTENDED_SURFACES_MODEL.md`.

## Données enregistrées

`stroke.contact = { model: 'brush-contact-v1', brush, target }`. L’orientation en radians utilise `sample.angleRad`, déjà présent dans les formats précédents. Les schémas v0.1 à v0.7 refusent ce nouveau champ. Le schéma v0.8 refuse les identifiants inconnus ; `parseLook()` exige en plus qu’un geste avec contact porte le modèle matériel et qu’une estompe avec contact porte `brush-pickup-v1`.

La v0.8 accepte le masque historique **ou** `p1-regions-v2`. `atlasDensity` est facultatif et, lorsqu’il est présent, exige le masque v2. Une étude déjà peinte n’est jamais rééchantillonnée. Les checkpoints `paint-f32-v2` et le conteneur de projet restent inchangés. Les clés du cache couvrent masque, densité et totalité des nouveaux gestes de contact, y compris orientation et cible.

## Empreintes

La définition immuable est `packages/domain/src/brush-contact.ts`. Les coordonnées locales sont dans le plan UV canonique, axe vertical vers V croissant. Le rayon borne toutes les formes. Le profil scalaire contrôle dépôt, gomme et les trois passes de prélèvement/redépôt.

| Applicateur | Contact | Espacement, en rayons |
| --- | --- | --- |
| Poudre | ellipse douce, rapport profondeur/largeur de la tête | 0,16 |
| Kabuki | ellipse dense | 0,16 |
| Biseauté | ellipse cisaillée | 0,12 |
| Éventail | bande arquée fine, largeur déployée × 3,25 | 0,035 |
| Correcteur | ellipse plate | 0,08 |
| Plat paupière | ellipse plate, dépôt plus dense | 0,07 |
| Estompe yeux | ellipse très douce | 0,12 |
| Liner | pointe étroite | 0,045 |
| Lèvres | pointe plus large | 0,07 |
| Éponge | goutte, touches espacées | 1,2 |

L’espacement effectif est borné à un minimum de `1/4096` UV, comme pour les gestes historiques.

La pression module la quantité, pas la forme. L’orientation est réglable dans la palette et mémorisée par outil sous `makeup-lab.brush-orientation.v1`. La taille, pression, charge et débit gardent leur préférence v1. La rotation d’inspection à la souris reste indépendante de l’orientation de contact.

Le plan de réserve CPU intègre exactement l’empreinte et la cible avant de calculer le débit fini. Les constantes des modèles de matière, réserve, séchage et prélèvement ne changent pas. Le GPU conserve l’autorité sur les champs et la réserve de prélèvement. Aucun champ peint n’est relu pour décider du dépôt.

## Sous-zones

`face-subzones-v1` fige les polygones UV et leurs indices MediaPipe dans `packages/domain/catalog/face-subzones.v1.json` : front central, deux tempes, deux pommettes, deux creux de joue, arête et pointe du nez, deux ailes du nez, menton, deux mâchoires, peau de l’arc de Cupidon, deux dessous d’œil, deux paupières mobiles, deux creux de paupière et deux coins internes. Zone T et points de lumière sont des unions de ces 23 zones.

Ces guides peuvent se chevaucher. Ils ne remplacent **pas** les sept régions du masque v2. Le masque du look, la région autorisée par le produit et la cible sont intersectés. L’arc de Cupidon cible la peau, pas le rouge des lèvres. Les trous des yeux et de la bouche restent exclus. Depuis v0.10, trois îlots supplémentaires couvrent le cou et les cils ; le voile du duvet utilise les régions de peau du visage. Les 23 polygones historiques restent inchangés.

Un raster par lignes produit des bits de sous-zone par cellule, à la résolution réelle du calque. CPU et GPU utilisent cette même classification entière. La surbrillance colorée pendant la peinture a été retirée à la demande de l’utilisateur ; la vue diagnostique Régions anatomiques reste explicite. Le transport autonome ultérieur reste borné par les régions du solveur, pas par la sous-zone du geste : un film humide peut donc s’étaler au-delà de cette cible.

## Affichage et limites

L’aperçu de contact dessine le noyau réellement évalué. Le curseur utilise ce noyau et la Jacobienne UV du triangle touché pour suivre la taille et l’orientation du dépôt. Sa projection est locale : sur une forte courbure, le plan du curseur n’épouse pas toute la surface. Le mapping MetaHuman reste expérimental.

Ce modèle est une empreinte surfacique, pas une simulation de flexion de chaque poil ni une mesure physique calibrée. L’éponge produit une touche au clic et des touches espacées en glisser, sans pompage stationnaire automatique. Le goupillon est utilisable pour le gel sourcils depuis v0.9 et le mascara depuis v0.10, avec un contact elliptique orientable. Depuis v0.11, les nouveaux gestes portent aussi le modèle de coiffage [fiber-groom-v1](FIBER_GROOM_MODEL.md) : orientation géométrique des mèches, racines fixes. Le noyau de dépôt reste inchangé.

Les coefficients et les polygones font partie du modèle versionné. Toute modification future de leur effet sur le rejeu exige une nouvelle version.

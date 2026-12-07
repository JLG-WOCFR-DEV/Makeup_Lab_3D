# Finition des frontières — 16 novembre 2026

`MakeupLook` v0.17 ajoute deux marqueurs explicites aux nouveaux gestes. Les masques anatomiques, le maillage canonique, les fichiers GLB, UV0, UV1 et les formats de champs restent inchangés.

- `surface.boundary: "skin-boundary-v1"` active la finition du bord frontal/temporal et le raccord des poches alaires externes. Le rendu la déduit des gestes présents, donc undo, redo, chargement et archive restaurent également son activation.
- `pickup.model: "brush-pickup-v2"` autorise une retouche du film sec. Il exige une surface continue et le conteneur v0.17. Les gestes `brush-pickup-v1` conservent leurs coefficients et leur ordre de calcul.

Une étude v0.16 chargée garde son rendu exact jusqu’au premier nouveau geste de peau. La promotion du conteneur ne réécrit aucun ancien geste ni aucun champ. Un changement de rendu n’est pas une preuve de transfert : les preuves vérifient séparément les champs et le bilan de matière.

## Origine du bord polygonal

Le mapping MetaHuman historique exclut un triangle entier dès qu’un sommet n’est pas mappé. Les triangles voisins ne disposent alors d’aucune coordonnée utilisable par le picking. Le disque d’estompe ne pouvait pas être centré au-delà du bord et son rendu était découpé par le triangle, même lorsque les champs de matière étaient continus.

`skin-boundary.ts` prépare une marge de contact au repos du visage. Il soude les positions uniquement pour le calcul, recherche les frontières hautes du front et latérales des tempes, puis mesure la distance le long des arêtes de surface. La marge externe vaut 6,5 % de la hauteur du domaine facial ; la transition interne vaut 7,5 %. Ces valeurs appartiennent au modèle v1, pas aux anciens modèles.

Le prolongement des coordonnées utilise le différentiel local des voisins valides. Il ne remplace jamais un triangle déjà valide. `boundaryUV` est un attribut consulté uniquement par le picking et la projection du curseur : aucun tampon de sommet supplémentaire n’est lié au shader. La marge donne accès au contact de l’outil ; elle ne rend pas tout le crâne peignable. L’arrière de la tête reste exclu.

Le poids de transition est encodé dans `lidUV.z` sous la forme `1 + poids` pour les sommets valides, 0 pour les invalides. Un varying distinct calcule la validité binaire **au sommet**, avant interpolation : un triangle mixte de paupière garde ainsi son ancienne exclusion. L’uniforme d’activation distingue le poids nul d’un ancien sommet valide à z=1. `lidUV.xy/w`, UV0, UV1, indices et morphs restent intacts ; l’arrêt restaure z exactement.

La couleur, la rugosité, le vernis et l’influence du film sur le détail de peau rejoignent progressivement la peau native dans cette bande. Il n’y a ni suppression ni écrasement des champs archivés. Le raccord alaire est préparé séparément par `alar-mapping-v1`, puis activé et retiré avec la finition ; ses deux poches externes ne comprennent pas les cavités des narines.

## Estompe physique v2

Le prélèvement v2 augmente la mobilité du film sec et conserve la capacité finie de l’outil. Sa mobilité sèche vaut 0,65 ; le facteur de mobilité du produit est borné inférieurement à 0,6. Son taux de prélèvement vaut `(poudre ? 12 : 10) × (1 − 0,35 × adhésion)` ; le taux de retour vaut `9 × (0,5 + 0,5 × étalement) × (1 − 0,35 × viscosité)`.

Le retour de matière dépend de la fraction réelle de l’empreinte en contact. La partie de l’outil située hors du masque conserve sa charge au lieu de concentrer toute cette charge sur la dernière rangée valide. L’aire complète de l’empreinte est calculée sur une grille UV fixe de 1024, depuis la pose et le profil immuables ; aucun champ GPU n’est lu pour planifier ce dénominateur. Le GPU intègre les cellules réellement touchées et décide du budget porté/prélevé. Le CPU applique le même contrat.

Les quantités L/P/B/V portées et retirées, le pigment, le liant et le véhicule du visage se conservent. Le quatrième canal matériel continue de représenter véhicule + matière libérée. La finition ne réhydrate pas artificiellement le film et ne modifie pas l’horloge de séchage. Ces coefficients restent normalisés, sans revendication de calibration physique.

## Contrat Studio et persistance

Le Studio active l’accès au collier pour le produit de peau compatible ; il accepte un centre extérieur si le disque touche un masque autorisé. Il réserve les calques sur toute l’empreinte balayée avant la soumission, conserve un seul budget de matière et les mêmes continuations v0.16. Le premier nouveau geste porte le marqueur de finition ; l’estompe continue utilise v2. Le rendu synchronise `hasBoundaryFinish(look)` après chargement, historique, remise à zéro et changement d’avatar.

Les plafonds de calques v0.16, le checkpoint `paint-f32-v2`, la disposition de l’atlas et les huit Float32 de réserve par produit restent identiques en v0.17. Les clés de préfixe hachent le marqueur et le nouveau modèle de chaque geste. Les schémas et lecteurs historiques restent disponibles.

Preuves : `tests/skin-boundary.test.ts`, `tests/boundary-pickup.test.ts`, `scripts/skin-boundary-proof.ts`, rapport `benchmarks/2026-11-16-front-estompe-rapport.md`. Les essais de Studio sont isolés et n’écrivent pas l’étude courante.

## Teint jusqu’aux cheveux et couture du cou — 8 décembre 2026

À la demande de l’utilisateur (« le fond de teint ne pose pas sur le cou », « le haut du front aussi »). Rendu seulement : champs, masques, formats de look et de projet, marqueurs de gestes et nombre de tampons de sommet restent inchangés. Rapport : `benchmarks/2026-12-08-teint-cou-front-rapport.md`.

- **`skin-boundary-fade-v2`** (`SKIN_BOUNDARY_FADE_V2`, `FOREHEAD_COLLAR_V2`) : au front, le domaine du visage garde sa pleine couvrance jusqu’à son bord. Les sommets du collier extérieur (front seulement, avant du visage, hors domaine de la peau périphérique) deviennent valides dans `lidUV` : leurs coordonnées sont celles du sommet du bord le plus proche, et leur poids vaut 1 sur la première moitié de la portée (20 % de la hauteur du domaine), puis décroît jusqu’à 0. Aux tempes, la transition interne passe de 7,5 % à 2 %. `setSkinBoundary(g, false)` restaure `lidUV` au bit près. Le picking suit : `lidUV` reste le premier candidat.
- **`neck-seam-v2`** (`prepareNeckSeam`) : tout triangle mixte de la couture menton/cou qui touche le visage ou le cou rejoint l’îlot du cou, y compris dans le domaine de la peau périphérique, en deux passes. La peau périphérique, copie de tout l’UV0 réduite au 1/8, y rendait des marches d’escalier et des plaques. La validité du visage se lit au marqueur z de `lidUV`, comme dans le shader.

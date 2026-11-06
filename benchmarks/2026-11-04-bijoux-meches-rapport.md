# Réaction des mèches aux bijoux — 4 novembre 2026

## Comportement

`hair-jewelry-contact-v1` ajoute une déviation locale des cartes et des fibres autour des corps de boucles. Les bijoux conservent leur orientation ajustée, leurs attaches UV0 fixes et leur suivi du visage. Aucune nouvelle règle de masquage ou de transparence n’est introduite.

La déviation de repos est bornée à **2,7 mm** en mètres natifs de l’avatar. Un petit ressort amorti, entraîné par la vitesse angulaire réelle du bijou concerné, ajoute au plus 10 %, soit **2,97 mm**. Les zones de deux bijoux ont des ressorts séparés : une boucle mobile ne fait pas réagir les mèches d’une boucle rigide. Le ressort ne crée pas une oscillation périodique indépendante. Les racines et les sommets immobilisés par le modèle de mèches restent fixes. Le mouvement ambiant est atténué localement pour ne pas ramener les cartes dans le métal.

Le recalcul restaure d’abord les coordonnées de référence, puis traite le nouveau modèle, la taille, la coupe ou la forme. Il ne cumule pas les déviations. Retirer les bijoux ou changer de coupe restaure les positions et normales de référence au bit près. Le métal seul ne relance pas la recherche. Les champs de maquillage, les réserves et le format de projet restent inchangés.

## Mise en œuvre

- Projection itérative bornée (16 passages), sur les triangles proches des sondes enveloppant le métal et son balancement. Un arbre spatial réduit les candidats ; la couverture alpha et son voisinage restent pris en compte.
- Déplacement réparti entre les sommets libres selon les coordonnées barycentriques. Une correction qui aggrave le contact maximal initial est retirée localement. Une vérification de distance à la peau borne les déplacements, réserve du ressort comprise.
- Les fibres conservent une correspondance avec le triangle de leur carte source : trois indices et trois poids par section de tube. Cette donnée reste en mémoire CPU, est transférée avec les résultats du worker et n’ajoute aucun attribut GPU. Le budget de 30 Mio du test historique inclut maintenant ces correspondances.
- Les positions et normales de rendu sont mises à jour dans les buffers réels. Les raycasts natifs, les ombres et le rendu voient donc la même géométrie. Les bornes du picking sont réservées depuis le repos pour toutes les directions de déviation. `shadowRevision` est invalidé lors d’un changement effectif.
- La projection des triangles s’exécute lors des changements de configuration. Par frame, seuls les sommets concernés suivent le ressort et l’atténuation du mouvement ambiant. Les contrôles en pause ne font pas avancer le ressort.

Les sources GLB, les générateurs géométriques historiques des fibres, leurs diamètres, leur quantité, les textures et les coefficients de morphologie ne sont pas modifiés. Une déclaration TypeScript du look interactif a été distribuée en deux branches discriminées pour rétablir la compilation ; les versions et les données sérialisées restent identiques.

## Limites

Il s’agit d’une réaction locale et bornée, pas d’un solveur complet de groom ni d’une simulation de chaque maillon. La peau et les zones ancrées limitent les corrections. Un contact profond peut donc subsister ; les cheveux peuvent également occulter naturellement un bijou. La mesure cumulée est une somme de profondeurs au carré sur les paires de sondes et triangles, pas un pourcentage de cheveux en collision ni une mesure physique calibrée.

Les diagnostics `jewelryContactStats` exposent les profondeurs et coûts avant/après, le nombre de sommets corrigés, la déviation maximale et le temps du recalcul. Les premiers essais Node ont observé des recalculs de l’ordre de 0,2 s sur les coupes denses, en plus de la recherche de pose des bijoux. Cela ne garantit pas la fluidité de tous les curseurs ou 60 FPS pour le studio complet.

## Vérification

Le test de départ échouait sur les trois coupes : aucun sommet ne réagissait au contact. Les tests `jewelry-hair-response` vérifient maintenant la réduction du coût, une mesure indépendante de profondeur, les racines, les attaches, le transfert aux fibres, les trois secondes d’animation et la restauration exacte. `hair-jewelry-contact` contrôle le ressort, la pause et les cartes transparentes ou entièrement ancrées.

Les 420 cas ciblés de bijoux/physique sont validés avec leurs reprises ciblées : la mesure indépendante a révélé puis fait corriger un échantillonnage alpha trop étroit ; un dépassement de délai sous charge sur Vivian repasse isolément en 0,61 s, sans modifier le délai. La construction redondante de l’arbre de peau du nouveau test a été remplacée par son recalage. TypeScript et le build de production passent.

Les tests des fibres historiques et denses gardent un échec déjà documenté dans `2026-11-04-cheveux-dessous-rapport.md` : `long-side-waves` produit 2 144 fibres face à la borne commune de 3 000. Cette assertion n’a pas été assouplie. Les tests de budget mémoire, de transfert worker et de picking sont conservés.

La preuve navigateur figée est construite avec `scripts/build-jewelry-hair-reaction-proof.mjs`. Elle utilise une étude synthétique et n’accède pas à IndexedDB ; captures sous `output/jewelry-hair-reaction-2026-11-04/`.

### Rendu WebGPU complet

Le parcours du 4 novembre à 00:02 UTC passe **41 configurations** : neuf visages, six coiffures au neutre, deux nouveaux modèles avec une fleur rigide, tailles 60/150 % et anneaux de lèvre. Les attaches ne bougent pas, les corps restent visibles, aucune pénétration dans la peau n'est détectée par les sondes, la pause est pixel-identique. Les champs de maquillage et le look sont identiques avant/après. Les contrôles ne modifient pas l'étude enregistrée.

Mesures de la réaction au repos, dans la forme de visage extrême de la preuve, pour les deux oreilles ensemble :

| Coupe | Bijou gauche (fleur à droite) | Profondeur maximale avant → après | Réduction de la somme des profondeurs² |
| --- | --- | --- | --- |
| Carré | Pendante à perle | 1,797 → 1,122 mm | 92,3 % |
| Carré | Créole torsadée | 1,797 → 1,122 mm | 92,3 % |
| Ondulée | Pendante à perle | 1,842 → 1,788 mm | 49,1 % |
| Ondulée | Créole torsadée | 0,871 → < 0,001 mm | > 99,99 % |
| Longue droite | Pendante à perle | 2,119 → 2,119 mm | 33,0 % |
| Longue droite | Créole torsadée | 2,119 → 2,119 mm | 30,1 % |

La profondeur maximale peut rester identique près d'une zone contrainte alors que les autres contacts diminuent. Ces chiffres ne sont pas un pourcentage de mèches libérées. Les diagnostics `hairDepth` historiques décrivent les cartes de repos utilisées pour orienter le bijou ; les valeurs après déviation sont celles de `reaction`. Le test Node indépendant reconstruit aussi les collisions sur les cartes réellement déformées.

Sur ce parcours navigateur, la projection des coupes denses prend 226 à 328 ms lors du changement de configuration ; ce coût ne s'exécute pas à chaque image. Le petit ressort, l'application des positions et l'actualisation des ombres restent actifs par image. La cadence de la preuve est plafonnée à 20 Hz pour borner la charge du Mac partagé, sans modifier le studio.

Un premier passage a rencontré une erreur de limite de tampons WebGPU dans le mapping des paupières, modifié dans un autre chat. La reconstruction après son correctif passe ; les anciens fichiers `*-error.json` ne sont pas des résultats de la version finale.

React Doctor local (`--no-score --json --no-parallel`) : **0 erreur, 14 avertissements** sur le studio partagé. Aucun envoi à l'API de score.

### Moteurs de repli

Les deux parcours `&dense` passent **13 configurations chacun** : les trois coupes denses avec les deux bijoux, quatre tailles extrêmes et trois placements de lèvre au neutre. La peinture CPU sur WebGPU termine à 00:05 UTC, WebGL2 à 00:10 UTC. Les attaches restent fixes, la pause est pixel-identique, le look et les champs restent identiques. Les mesures de réaction correspondent à celles du parcours GPU (écart numérique maximal 1,36 × 10⁻²⁰ sur les grandeurs comparées, hors durée du calcul). Cela ne signifie pas une identité de couleur entre les deux moteurs.

Le premier chargement des cheveux sur WebGL2 a immobilisé le navigateur pendant plusieurs minutes, avec des délais de réponse de l'outil de contrôle, puis le parcours a terminé sans erreur signalée. Aucune limite de test n'a été relevée et aucun autre serveur n'a été interrompu pour accélérer la preuve. Le build de production final passe également après les corrections d'intégration du workspace partagé.

Résultats complets, mesures Node et empreintes des sources : [2026-11-04-bijoux-meches-mesures.json](2026-11-04-bijoux-meches-mesures.json). Capture représentative : `output/jewelry-hair-reaction-2026-11-04/gpu-atelier-pearl-chain-bob.png`.

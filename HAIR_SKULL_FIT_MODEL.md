# Adaptation des coiffures au crâne

`hair-skull-fit-v1` complète `face-hair-fit-v1` et la matrice globale de `local-face-shape-v3`. Les assets Epic, leurs UV, leurs indices et leurs quatre morph targets restent inchangés sur disque. L'adaptation modifie uniquement les attributs de travail des instances de coiffure.

## Attache au visage

`HairSkullSurface` capture la géométrie neutre de la peau avant la première édition morphologique, y compris si aucune coiffure n'est affichée. Une cage de 48 colonnes et 25 rangées échantillonne l'enveloppe extérieure du crâne jusqu'à un angle polaire de 1,85 radian. Ses 1 200 points conservent chacun un triangle de peau et trois poids barycentriques. La couture azimutale est périodique. Les neuf avatars locaux fournissent une cage complète ; une cage incomplète est refusée.

À chaque changement de forme, les positions courantes de ces triangles donnent le déplacement réel du crâne. La transformation globale de largeur/hauteur/profondeur est retirée de ce déplacement, puisqu'elle est déjà appliquée à la racine de la coiffure. On évite ainsi une double déformation. Le résidu est borné à 18 mm par nœud et interpolé sur les cartes.

Le déplacement se prolonge au-dessus du cuir chevelu : une boucle conserve son écart au crâne. Il s'atténue entre les angles polaires 1,6 et 1,85 ; les longueurs situées sous cette limite restent libres. Ce n'est pas une simulation de mèches ni un ajustement à l'épaule ou aux vêtements.

## Implantation et géométrie

Au chargement, les sommets qui pénètrent dans l'enveloppe radiale sont repoussés vers une marge de 1 mm, avec un déplacement borné à 10 mm et atténué près de la limite inférieure. Les sommets ancrés par les quatre morphs sont rapprochés de cette marge lorsqu'ils sont à moins de 6 mm du crâne. Le rapprochement est borné à 3 mm et s'atténue au-delà de 3 mm pour conserver le volume de la coupe. Les valeurs effectivement observées figurent dans le rapport de qualification.

Chaque édition repart d'une copie immuable de la géométrie ajustée à l'avatar par `face-hair-fit-v1`. Aucun déplacement n'est réappliqué à un résultat déjà déformé. Les normales géométriques avant/après déterminent une rotation appliquée aux normales et tangentes importées ; leur lissage d'origine est conservé. Les tangentes normalisées Int16 des fibres sont décodées par les accesseurs d'attribut avant rotation.

Les sections de fibres suivent le déplacement barycentrique de leur carte source et la rotation de son repère. Elles ne sont pas ajustées séparément au crâne. Les morphs de flexion restent immuables ; le rendu et les raycasts natifs continuent à les lire.

## Intégration

- `AvatarSurface.prepareShape()` capture le neutre ; `updateHairShape()` suit aussi les paramètres locaux, notamment les tempes et la largeur du visage.
- Une nouvelle coupe reçoit d'abord sa matrice monde avec le parent avatar, puis sa liaison. Une coupe en cache conserve sa liaison et réévalue le déplacement courant. La bibliothèque garde sa limite de trois coupes.
- Le contact avec les bijoux est restauré et sa référence effacée avant une nouvelle adaptation ; le contrôleur de bijoux recalcule ensuite ses contacts sur les mèches ajustées.
- Les boîtes de rendu et de picking réservent 28 mm dans l'espace natif, convertis dans l'espace de chaque maillage, en plus des flexions et de la marge de contact. La hiérarchie n'est pas reconstruite à chaque édition.
- Les cartes de couverture du crâne et les volumes d'éclairage portent une révision géométrique. Une réponse de worker périmée est écartée ; un seul calcul à la fois par carte/volume est suivi d'un recalcul de la dernière géométrie si nécessaire. Les anciennes textures restent disponibles jusqu'au remplacement.

La liaison appartient à la coiffure et la cage à l'avatar ; leurs ressources sont libérées avec ces objets. Aucun nouvel attribut n'est ajouté au shader de peau. L'adaptation n'entre ni dans `MakeupLook`, ni dans le format `.makeup`, ni dans les préférences. Le profil morphologique existant reste la seule donnée de projet nécessaire.

## Reflets

`hair-shading-v12` reprend les mèches et la lumière volumique de v11 et multiplie la largeur des lobes normalisés par 1,18. Les pics sont moins concentrés ; il n'y a pas d'écrêtage de la couleur ni de changement des constantes historiques. L'option existante « Fibres · reflets doux » se trouve dans les réglages de rendu DialKit.

La préférence courante devient `makeup-lab.hair-shading.v8`. Un ancien choix courant v11 adopte v12 sans réécriture de l'ancienne entrée. Les anciens modèles restent disponibles et un choix explicite dans la nouvelle préférence est respecté. Le matériau reste une approximation non calibrée, sans équivalence avec le groom Unreal.

## Vérification

Optimisation du 5 novembre : lire `benchmarks/2026-11-05-morphologie-fluide-rapport.md`. Les champs de morphologie sont préparés par tranches pendant le chargement MetaHuman. Le chemin numérique sur buffers conserve l'ordre des opérations et les mêmes positions/normales/tangentes. Les enveloppes des morphs sont mises en cache et réservent les poids réels du rig, y compris les gains des paupières. Les snapshots scalp/volume attendent 32 ms de stabilité ; leurs textures finales et leurs révisions restent inchangées. Les modèles et coefficients physiques ne changent pas.

Lire `benchmarks/2026-11-04-cheveux-crane-rapport.md`. Les preuves utilisent les données locales, un studio isolé et des gestes synthétiques ; elles ne lisent ni n'écrivent l'étude IndexedDB courante.

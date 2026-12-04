# Adaptation des coiffures au crâne

`hair-skull-fit-v2` étend `hair-skull-fit-v1`, `face-hair-fit-v1` et la matrice globale de `local-face-shape-v3`. Les assets Epic, leurs UV, leurs indices et leurs quatre morph targets restent inchangés sur disque. L'adaptation modifie uniquement les attributs de travail des instances de coiffure.

## Attache au visage et enveloppes anatomiques (`hair-skull-fit-v2`)

`HairSkullSurface` capture la géométrie neutre de la peau avant la première édition morphologique, y compris si aucune coiffure n'est affichée. Une cage de 48 colonnes et 25 rangées échantillonne l'enveloppe extérieure du crâne jusqu'à un angle polaire de 1,85 radian. Ses 1 200 points conservent chacun un triangle de peau et trois poids barycentriques. La couture azimutale est périodique. Les neuf avatars locaux fournissent une cage complète ; une cage incomplète est refusée.

En complément de la cage radiale, `hair-skull-fit-v2` extrait directement de la peau neutre quatre enveloppes d'exclusion locales (oreilles gauche/droite et pommettes gauche/droite), chacune ancrée sur son sommet proéminent pour suivre les éditions morphologiques (`templeWidth`, `faceWidth`, `cheekVolume`, `jawWidth`) dans le repère résiduel et revenir bit pour bit au neutre. Le recalage distingue les zones anatomiques réelles du crâne (ligne frontale, tempes, zone péri-auriculaire, nuque).

À chaque changement de forme, les positions courantes de ces triangles donnent le déplacement réel du crâne. La transformation globale de largeur/hauteur/profondeur est retirée de ce déplacement, puisqu'elle est déjà appliquée à la racine de la coiffure. On évite ainsi une double déformation. Le résidu est borné à 18 mm par nœud et interpolé sur les cartes.

## Implantation, volume et plaquage des fibres

- **Réduction des jours temporaux et ligne frontale** : les sommets ancrés dans les zones frontale, temporale et occipitale sont plaqués vers la marge de 1,2 mm sur une portée étendue jusqu'à 13 mm (plaquage borné à 8 mm aux tempes, 3 mm hors zones clés), avec atténuation douce pour ne jamais aplatir les couches libres.
- **Conservation du volume** : les expansions radiales du crâne se prolongent intégralement vers les couches externes ; les contractions radiales s'atténuent proportionnellement à la proximité au crâne (`4 mm → 32 mm`) afin que les coupes bouclées ou volumineuses conservent leur silhouette sans s'effondrer.
- **Exclusion oreilles/pommettes & crâne vivant** : chaque sommet de carte est vérifié contre l'enveloppe vivante du crâne (jusqu'à 2,05 rad) et les quatre ellipsoïdes d'exclusion oreilles/pommettes, poussé uniquement vers l'extérieur (borné à 14 mm).
- **Plaquage individuel des fibres** : `fitFibreBuffers` (`hair-skull-kernel.ts`) applique la même vérification d'exclusion crâne/oreilles/pommettes par section triangulaire de fibre (marge 0,6 mm pour les fibres, 0,12 mm pour les cheveux de lisière), sans modifier les morph targets d'origine.

Chaque édition repart d'une copie immuable de la géométrie ajustée à l'avatar par `face-hair-fit-v1`. Aucun déplacement n'est réappliqué à un résultat déjà déformé. Les normales géométriques avant/après déterminent une rotation appliquée aux normales et tangentes importées ; leur lissage d'origine est conservé. Les tangentes normalisées Int16 des fibres sont décodées par les accesseurs d'attribut avant rotation.

## Intégration

- `AvatarSurface.prepareShape()` capture le neutre ; `updateHairShape()` suit aussi les paramètres locaux, notamment les tempes, la largeur du visage et les pommettes.
- Une nouvelle coupe reçoit d'abord sa matrice monde avec le parent avatar, puis sa liaison. Une coupe en cache conserve sa liaison et réévalue le déplacement courant. La bibliothèque garde sa limite de trois coupes.
- Le contact avec les bijoux est restauré et sa référence effacée avant une nouvelle adaptation ; le contrôleur de bijoux recalcule ensuite ses contacts sur les mèches ajustées.
- Les boîtes de rendu et de picking réservent `max(maximumPush, maximumExclusionPush) + maximumResidual` (32 mm) dans l'espace natif, convertis dans l'espace de chaque maillage, en plus des flexions et de la marge de contact. La hiérarchie n'est pas reconstruite à chaque édition.
- Les cartes de couverture du crâne et les volumes d'éclairage portent une révision géométrique (`fitRevision`). Une réponse de worker périmée est écartée ; un seul calcul à la fois par carte/volume est suivi d'un recalcul de la dernière géométrie si nécessaire. Les anciennes textures restent disponibles jusqu'au remplacement.

La liaison appartient à la coiffure et la cage à l'avatar ; leurs ressources sont libérées avec ces objets. Aucun nouvel attribut n'est ajouté au shader de peau. L'adaptation n'entre ni dans `MakeupLook`, ni dans le format `.makeup`, ni dans les préférences. Le profil morphologique existant reste la seule donnée de projet nécessaire.

## Rendu optique (`hair-shading-v16`)

`hair-shading-v16` (« Fibres · optique soyeuse ») s'ajoute de manière strictement additive au-dessus de `v15` (qui conserve `v11`–`v15` intacts, `v13`–`v15` étant déjà présents sur `main` depuis le 9 novembre). Il n'ajoute aucune texture ni aucun pipeline WebGPU (commutation par uniforme sur le matériau volumétrique existant) :

1. **Fondu racine doux** : atténuation progressive de la couverture près des racines (`Tangent.a`, 0,38 → 1 sur les premiers 14 %) pour adoucir la ligne frontale et les tempes.
2. **Lobe de transmission contre-jour (`TT`) sur pointes fines** : raccourcissement effectif de la corde optique (`×0,78`) et renfort calibré du lobe `TT` (`+65 %`) vers les pointes (`Tangent.a ≥ 0,42`), produisant un halo lumineux chaud en trois-quarts/contre-jour.
3. **Micro-variation par mèche** : modulation décorrélée d'eumélanine (`±8 %`), phéomélanine (`±12 %`) et rugosité (`±10 %`) issue de `Attribute.b`.
4. **Anti-aliasing de couverture en espace écran (`fwidth`)** : élargissement adaptatif de la rampe de couverture sur les pointes fines (`Tangent.a ≥ 0,45`) pour réduire le scintillement en rotation.

La préférence courante passe à `makeup-lab.hair-shading.v12` (inscrite dans `storage-keys.ts`). Les anciens choix par défaut (jusqu'à `v15` sous `makeup-lab.hair-shading.v11`) adoptent `v16` sans réécriture ; tout choix explicite (`v11`, `v12`, `v13`, `v14`, `v15`, etc.) reste préservé.

## Vérification

Lire `benchmarks/2026-12-04-hair-v2-rapport.md`, `benchmarks/2026-11-05-morphologie-fluide-rapport.md` et `benchmarks/2026-11-04-cheveux-crane-rapport.md`. Les preuves utilisent les données locales et ne lisent ni n'écrivent l'étude IndexedDB courante.

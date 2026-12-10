# Makeup Lab 3D — prototype exécutable

Le studio possède maintenant une peinture WebGPU active : état matière et composition restent sur GPU. La référence CPU sert de repli et de comparaison. Le P0 complet décrit dans l’archive reste en cours.

« Le rendu → Modifier le visage » permet maintenant d’ajuster onze traits du
visage, des yeux, du nez et de la bouche. La forme est symétrique, locale et
réversible ; les UV et le maquillage suivent la peau. Annuler/Rétablir la forme
est distinct de l’historique de peinture. Enregistrer et Projet .makeup conservent
les paramètres ; l’export de gestes JSON reste indépendant du visage. Lire
`FACE_SHAPE_MODEL.md` et `benchmarks/2026-10-24-face-rapport.md` pour les preuves
et les limites : ce premier éditeur ne régénère pas le rig MetaHuman.

« Le rendu → Éclairage » propose huit ambiances éclairées par environnement (IBL),
avec température, exposition, rendu des couleurs et ombres de contact. Ces
réglages ne modifient ni le look ni le projet. Lire
`benchmarks/2026-10-24-lighting-rapport.md`.

Le clic droit, Espace maintenu ou deux doigts font tourner le visage sans changer
d’outil. Au survol, la zone autorisée pour le produit s’éclaire. Raccourcis : `?`
pour l’aide, F pour le mode focus. Lire `benchmarks/2026-10-25-ergonomie-rapport.md`.

« Composer la trousse » choisit de 1 à 6 produits génériques dans le catalogue
`makeup-catalog-v2` (17 produits : blushs, bronzer, rouges, gloss et baume, fonds
de teint, fards à paupières, highlighter), sur une étude vide. Une étude
enregistrée garde ses propres produits. Lire `benchmarks/2026-10-26-catalogue-rapport.md`.

Les produits superposés sur un même texel se mélangent désormais selon un
modèle Kubelka-Munk RGB non calibré (`pigment-km-v1`), indépendant de l’ordre
des calques ; « Le rendu → Pigments » permet de revenir à la superposition
historique. Lire `benchmarks/2026-10-26-pigments-rapport.md`.

« Peau vivante » (`skin-shading-v1`, MetaHuman) ajoute une diffusion
sous-cutanée approchée, la translucidité des parties fines, un double reflet,
des pores et le duvet ; crèmes et gloss comblent les pores, la poudre accroche
le duvet. Réglage de rendu non mesuré. Lire `benchmarks/2026-10-26-peau-rapport.md`.

« Cornée et larmes » (`eye-shading-v1`, MetaHuman) réfracte l’iris derrière la
cornée, ajoute l’anneau limbique, un film lacrymal humide et l’ombre de la
paupière supérieure. Lire `benchmarks/2026-10-26-yeux-rapport.md`. La coque
d’occlusion et la bande humide Epic (`eye-surround-v1`) remplacent cette ombre
fixe quand elles sont chargées ; lire `benchmarks/2026-10-28-vague-2-fin-rapport.md`.
Les cils et l’occlusion de la bouche restent à faire.

Cinq visages MetaHuman sont proposés dans la galerie de visages : Neutre
(MakeupNeutral), Vivian, Aoi, Lani et Zuri. Le même look s’y applique par le
transfert UV1 ; le choix est mémorisé hors du look et du projet. Le placement
anatomique sur les quatre nouveaux visages reste à qualifier. Lire
`benchmarks/2026-10-27-visages-rapport.md`.

Fonds de teint, fards à paupières et highlighter satiné se composent dans la
trousse. Une trousse qui en contient crée une étude v0.6 sur le masque
`p1-regions-v2` (paupières, teint) et un atlas adaptatif : lèvres et paupières
à 2048, joues à 1024, teint à 512 (MakeupLook v0.7, `atlas-density-v1`). Lire
`benchmarks/2026-10-26-regions-rapport.md` et `benchmarks/2026-10-26-densite-rapport.md`.

## Ouvrir le studio

Adresse locale : **http://127.0.0.1:5194/**.

Le serveur est enregistré dans Portly sous `Makeup Lab/studio` :

```sh
/Applications/Portly.app/Contents/Resources/portly-cli status
/Applications/Portly.app/Contents/Resources/portly-cli start 'Makeup Lab/studio'
/Applications/Portly.app/Contents/Resources/portly-cli logs 'Makeup Lab/studio' --tail 50
```

Pour réinstaller les dépendances, utiliser `npm ci --cache /Volumes/Dev/Caches/npm`. Les versions directes sont figées et `package-lock.json` conserve la résolution exacte. Le code applicatif est dans `apps/web-studio/src`, et les modules métier dans `packages`.

## Essayer

1. Choisir le blush et glisser sur une joue. La zone autorisée empêche de peindre le nez ou les yeux.
2. Choisir Rotation ou une vue ¾ : la trace reste sur la même zone de peau. La molette zoome.
3. Utiliser Rouge crème sur les lèvres, puis Gloss transparent. Changer l’éclairage pour voir le reflet.
4. Essayer Estomper, Effacer, Annuler et Rétablir. Les calques peuvent être masqués séparément.
5. Enregistrer conserve le projet complet dans IndexedDB. Exporter propose Projet .makeup (gestes et champs exacts) ou Gestes JSON (rejeu). Importer valide le fichier et restaure ses champs ou rejoue les gestes selon le format.
6. Le panneau Diagnostics expose le backend réel, la preuve compute, les durées mesurées et un export des mesures.
7. Le studio affiche uniquement le MetaHuman (depuis le 1er novembre ; le visage canonique n’est plus proposé). Dans « Le rendu », **Personnage** change de visage en gardant le look ; « Yeux · Couleur » change la couleur de l’iris (bleu par défaut). Voir `benchmarks/2026-11-01-yeux-couleur-rapport.md`.
8. Dans « La trousse », faire défiler jusqu’à « Réserve du pinceau ». La jauge diminue pendant le dépôt. Régler la charge souhaitée, puis Recharger ; ajuster le débit pour modifier la dose. Un mouvement lent dépose davantage. La réserve est partagée entre les régions d’un même produit, et distincte entre produits.
9. Avec le MetaHuman, choisir **Coiffure** dans « Le rendu » : la galerie propose 15 coupes en mèches texturées Epic (Courts, Mi-longs, Longs, Attachés), chargées à la demande, plus Sans cheveux. Le rendu `hair-shading-v1` ajoute reflets de fibre, teintes et ombres d’opacité. Le choix est mémorisé séparément du maquillage. Pas de simulation de groom. Voir `benchmarks/2026-10-26-hair-styles-rapport.md` et `benchmarks/2026-10-26-hair-shading-rapport.md`.
10. Dans « Temps de matière », **Étalement des films** permet aux films humides de se répartir pendant la lecture ou avec +30 s. La poudre reste en place. Une ancienne étude garde cette option désactivée jusqu’à son activation explicite ; ses champs ne changent pas au moment de cocher. Pause fige le transport et le séchage.
11. **Estomper** prélève désormais une partie de la matière et la redépose au fil des gestes. « Sur l’estompeur » montre la charge retenue pour le produit choisi. **Nettoyer l’estompeur** retire cette charge en conservant le maquillage déjà posé ; cette action est annulable. Les anciens gestes gardent leur calcul.

Gauche/droite sont celles du sujet. Sur une vue de face non miroir, la joue gauche du sujet est à droite de l’écran.

Les contrôles sont utilisables au clavier. `⌘Z`/`Ctrl+Z` annule ; `⇧⌘Z`/`Ctrl+Shift+Z` rétablit. Une vraie pression de stylet remplace la pression simulée à la souris.

## Ce qui est réellement implémenté

- `WebGPURenderer` Three.js 0.186.1, avec backend WebGPU ou WebGL2 identifié après initialisation.
- Preuve GPU indépendante de la peinture : shader sur 32 valeurs de buffer, puis shader sur une `StorageTexture` de 16², rendu et relecture des 256 texels.
- Peinture WebGPU effective : dépôt, accumulation, effacement et estompe dans un buffer GPU ; matériaux du visage composés directement depuis ce buffer. Les retours CPU servent aux diagnostics et à l’aperçu de l’atlas, à cadence limitée.
- Stockage GPU par rectangles de régions : 87 296 valeurs pour les six calques à 1024², au lieu de six atlas scalaires pleins. L’adressage canonique du look reste inchangé.
- OBJ MediaPipe officiel : 468 sommets/landmarks, 898 triangles ; correspondance UV réindexée à partir des indices OBJ.
- Masques anatomiques expérimentaux joues/lèvres, atlas de 1024², raycasting et gestes rééchantillonnés à distance UV fixe.
- Référence CPU conservée pour le dépôt, l’accumulation, l’estompe par échanges conservatifs et l’effacement. Poudre granuleuse, crème plus dense, gloss sans ajout de couleur avec rugosité/clearcoat variables. Le mode `?paint=cpu` force cette référence sur un renderer WebGPU ; `?backend=webgl` teste le repli sans compute.
- Journal de gestes, calques, undo/redo, import du schéma v0.1 de l’archive, format v0.2 pour les transferts finis, v0.3 pour les champs et le temps de matière, v0.4 pour l’étalement, v0.5 pour le prélèvement retenu et les nettoyages, v0.6 pour les paupières et le teint, v0.7 pour l’atlas adaptatif. Références, versions d’atlas, modèles, réserves et chronologies contrôlés avant import.
- Sauvegarde locale volontaire dans IndexedDB et archive .makeup avec checkpoints Float32, aperçu de l’atlas, vues de diagnostic UV/régions/maillage et huit ambiances d’éclairage.
- Une seule règle de disponibilité, `canMutate()` (`snapshot.interactive`) : aucune modification de l’étude pendant un rejeu, une IO ou après une erreur. Après une perte du GPU, seul l’export Gestes JSON reste permis. Message contrôlé pour un asset manquant. Lire `benchmarks/2026-10-28-b1-b3-rapport.md`.
- Avatar MetaHuman statique de 59 426 triangles, avec couleur peau/yeux/dents et rugosité de peau issues du DCC Epic. Les UV natifs de peau restent séparés des UV canoniques. Changement de visage sans modifier le JSON du look ni ses champs de peinture ; yeux/dents/crâne arrière exclus du raycasting maquillage.
- Sur CPU, un atlas de tintes prémultipliées et de transmittance compose la matière au-dessus de la texture native dans le shader. La peau n’est pas copiée dans l’atlas canonique. Sur WebGPU, le shader compose directement depuis les champs GPU.
- Réserve finie par produit, recharge manuelle, charge et débit réglables. Le dépôt dépend des timestamps rééchantillonnés, de la pression, de l’adhérence et du grain. Le budget scalaire d’outil est calculé depuis le masque immuable côté CPU, sans lire les champs peints ; le GPU applique les coefficients au buffer matière. Annulation/rétablissement restaure aussi la réserve.
- Étalement autonome conservatif par quatre faces pour les films humides, pas fixes à 30 Hz, mobilité liée à la viscosité et au véhicule restant. Le GPU lit l’ancien état et écrit un buffer de travail distinct. L’import JSON et les actions d’historique v0.4 cèdent la main entre tranches de calcul ; les archives exactes reprennent directement les champs.

## Limites actuelles

Le visage canonique reste un **maillage de travail**. Le MetaHuman possède ses textures de peau, sa normale neutre et son spéculaire natif. Diffusion sous-cutanée, duvet, cornée et film lacrymal sont des approximations web non mesurées (`skin-shading-v1`, `eye-shading-v1`). Rig facial, expressions, cils et grooms Unreal ne sont pas reproduits. Le placement UV1 provient d’une seule vue frontale et reste expérimental, notamment aux contours/profils. Le photoréalisme final reste à évaluer. Le dépôt et l’estompe tournent sur GPU ; le modèle cosmétique complet reste à développer.

Le rapport d’intégration de l’avatar est `benchmarks/2026-10-24-avatar-studio-rapport.md` ; ses chiffres datent du 24 octobre, avant les quatre visages supplémentaires et les quinze coupes. Les preuves `browser-skin-paint-{gpu,cpu,webgl}.json` portent sur la portabilité, le rejeu et les différences avant/après à 840 × 700, pas sur un benchmark de performance 1080p. Les cinq textures et le GLB représentent maintenant 26 102 360 octets de fichiers locaux ; ce nombre ne mesure pas la VRAM. Le GLTFLoader est chargé à la demande.

Le modèle matière est une référence simplifiée, non calibrée. La réserve de pinceau, les champs pigment/liant/véhicule, le séchage, l’étalement autonome et le prélèvement sont qualifiés. L’étalement utilise un nivellement diffusif normalisé en UV, sans gravité ni capillarité mesurée. L’estompeur conserve sa charge entre les gestes, séparément par produit ; sa matière ne sèche pas dans cette version. Le geste est interpolé dans l’atlas UV ; il ne prétend pas à une empreinte géodésique de rayon physique uniforme. Les masques sont dérivés de polygones de landmarks et restent à affiner. Voir `FLOW_MODEL.md` et `PICKUP_MODEL.md`.

Le modèle `finite-brush-v1` utilise des quantités normalisées dans l’aire UV, pas des grammes. La première touche est une impulsion de référence ; les suivantes utilisent des intervalles de 1/240 à 1/20 s. Il n’y a pas de dépôt automatique avec un pointeur immobile. Les strokes v0.1 gardent leur calcul d’origine. Le format v0.2 conserve le modèle de transfert fini ; les gestes matière utilisent `surface-film-v1` dans les conteneurs v0.3 ou v0.4. Les anciennes études restent sur leur solveur jusqu’à l’activation de l’étalement. Les trois schémas autonomes ajoutés sont dans `packages/domain/schemas/`.

L’estompe GPU conserve l’ordre d’échange de la référence CPU afin de rejouer les looks v0.1 existants. Elle utilise une invocation sérielle et coûte davantage avec une grande empreinte : jusqu’à environ 20 ms au P95 dans le petit benchmark isolé de cette étape. Il faut qualifier les gestes longs avant de promettre une cadence finale. Le dépôt et l’effacement sont parallélisés sur le rectangle actif du pinceau.

La caméra et le suivi MediaPipe en direct ne sont pas encore implémentés. Les checkpoints binaires de reprise, IndexedDB et les archives `.makeup` sont qualifiés ; le cache de checkpoints `replay-cache-v1` accélère undo/redo sans changer un bit des champs (`benchmarks/2026-10-25-historique-rapport.md`). Le pont vers une topologie indépendante est désormais vérifié sur le vrai MetaHuman, avec un mapping frontal expérimental ; le transfert vers une vidéo reste à développer.

Le serveur local n’est pas publié sur Internet. Le bundle final comporte un chunk principal important (1 956,71 kB minifié, ~558 kB gzip au 28 octobre, avec l’avertissement de taille Vite). Le GLTFLoader est séparé (~13,5 kB gzip) et chargé à la demande. Les textures PNG ne sont pas encore optimisées pour le réseau. React Doctor local : aucune erreur, huit avertissements (complexité d’App et de RenderDials, deux chargements séquentiels de coiffures volontaires) ; aucune règle n’est désactivée.

## Validation reproductible

Build et tests bornés via Portly :

```sh
/Applications/Portly.app/Contents/Resources/portly-cli temp 'npm run build && npm test -- --maxWorkers=1' --path /Volumes/Dev/Code/Makeup_Lab_3D --timeout 30m
# Puis : portly wait <identifiant-retourné>
```

Depuis le lot 26, `npm test` lance les deux projets Vitest. `npm run test:fast` lance la suite ordinaire et `npm run test:slow` lance les suites de géométrie les plus coûteuses avec un worker. Le délai par test reste celui de Vitest. Les fichiers générés de validation se régénèrent avec `npm run generate:validators`. `npm run check:validators` vérifie leur concordance avec les schémas sources et fait partie de `npm run check`.

Le contrôle local `npm run check:performance` utilise Portly pour construire un bundle isolé et le servir sur 5528. Il vérifie la taille du JavaScript, les ressources de code demandées avant le premier geste et les pipelines WebGPU sur Chrome sans fenêtre. Il libère son serveur en fin de parcours. `PORTLY_API_PORT` et `STUDIO_PERF_PORT` permettent de choisir les ports. Les budgets et la comparaison avant/après sont consignés dans [le rapport du lot 26](benchmarks/2026-12-02-lot26-dette.md).

Au 28 octobre : 188 tests dans 26 fichiers, aucun au-dessus de 0,3 s hors forte charge machine. Les grands tableaux se comparent au bit près avec `tests/same-bits.ts`. Ne pas augmenter les délais pour masquer un échec. Lire `benchmarks/2026-10-28-tests-react-rapport.md`.

Les anciens scripts `scripts/browser-*.js` décrivent les premiers parcours de test. Les contrôles actuels utilisent CUA et les pages de harness du projet ; réutiliser leurs rapports pour éviter les sélecteurs de fichier et téléchargements bloquants. Les tests destructifs ne détruisent que le device GPU de leur page de test.

Les captures sont dans `output/playwright`. Les résultats structurés, l’environnement et les limites des mesures sont dans `benchmarks`. Voir [le rapport GPU actuel](benchmarks/2026-10-23-gpu-rapport.md) et [le relevé initial CPU](benchmarks/2026-10-23-rapport.md).

`scripts/browser-gpu-qualification.js` compare les champs GPU au CPU sur 128², vérifie la composition, puis mesure des empreintes à 1024² avec `timestamp-query` dans un renderer détaché. `scripts/gpu-qualification.ts` est un outil de test, hors du code de production. Les zéros éventuellement retournés par l’horodatage GPU ne signifient pas un temps d’exécution nul : cette mesure est quantifiée.

## Suite du travail

Ordre repris du [bilan du 28 octobre](BILAN_CLAUDE_2026-10-28.md). Les transitions d’état (B1, B3) et les diagnostics de l’atlas adaptatif (B2) sont corrigés.

1. Recette anatomique : peindre paupières, teint, lèvres et joues sur les cinq visages, de face, de profil et en gros plan, avec des formes extrêmes, et vérifier les coutures et frontières de densité.
2. Qualification des performances : scène fixe en 1080p, séquence prolongée, FPS médiane et 1 % low, latence du pinceau au P95, mémoire et chargement. Puis profils Éco/Standard/Ultra et textures compressées.
3. Fonctions Must : applicateurs différenciés, ajout de calques et opacité ; matrice de conformité F-001 à F-010 et tests T-001 à T-020.
4. Réalisme : références de peau et de produits, calibration couleur, cils et occlusion de la bouche. Versionner toute évolution de solveur pour préserver les looks existants.
5. Pont image/clip autorisé, puis caméra live P1, avec le même look portable.

Le Launcher Epic 20.3.6 et Unreal 5.8.4/Core Data sont installés sur le NVMe.
DDC et Zen externes sont confirmés par les logs. Rig et sources de textures
Epic obtenus après accord explicite, export DCC réussi, géométrie post-rig
comparée et compatible. Lire `pipeline/metahuman/README.md` pour les commandes
et limites natives, et `benchmarks/2026-10-24-avatar-studio-rapport.md` pour
l’intégration web. La référence LPS sous CC BY 3.0 reste un essai distinct.

`scripts/avatar-paint-proof.html` teste le vrai Studio : ouvrir avec `?paint=cpu`
pour le repli CPU (WebGL2 n’est plus pris en charge depuis le 10 décembre 2026). Le rapport JSON visible inclut le manifest
d’avatar et ses hashes. Les rapports enregistrés ont le préfixe
`pipeline/metahuman/browser-skin-paint-`. Le build et les 43 tests passent ;
MediaPipe demeure une dépendance d’outillage, absente du bundle de production.

La réserve et le débit sont qualifiés dans `benchmarks/2026-10-24-brush-rapport.md`. Le harness `scripts/brush-qualification.html` compare les vrais buffers CPU/GPU ; `scripts/avatar-paint-proof.html?finite=1` teste le rejeu et les réserves sur les deux visages. Les variantes CPU et WebGL2 restent disponibles.

## Temps et champs matière

Le dépôt des gestes matière utilise surface-film-v1, dans les conteneurs v0.3 ou v0.4. Pigment, liant et véhicule sont stockés séparément ; l’épaisseur relative est leur somme. Le séchage retire du véhicule, pas du pigment. Le gloss reste transparent et sa rugosité/son clearcoat dépendent du film, de l’humidité et de son intensité spéculaire. L’estompe dépend de l’humidité, de la viscosité et du spread.

Dans La trousse, faire défiler jusqu’à « Temps de matière » : Lire/Pause et +30 s. L’avance manuelle et l’import figent la lecture pour inspection. L’horloge quantifiée à 30 Hz et les temps des échantillons sont sérialisés ; le séchage est intégré analytiquement pendant les intervalles sans étalement, et après chaque pas de transport actif. Les gestes v0.1/v0.2 restent inchangés. Le temps simulé est limité à une heure et ne rattrape pas une page masquée.

Les diagnostics exposent les quantités des nouveaux dépôts et la matière libérée par évaporation/gomme, en unités UV normalisées, sans calibration en grammes. Lire `benchmarks/2026-10-24-film-rapport.md` pour les limites et les preuves. Les parcours `scripts/avatar-paint-proof.html?finite=1&film=1`, avec `paint=cpu` ou `backend=webgl`, vérifient le vrai Studio. `scripts/film-qualification.html` compare les vrais buffers GPU et la référence CPU, y compris 18 000 avances et une réouverture à l’instant enregistré.

## Projets portables et sauvegarde

Le format .makeup actuel est décrit dans `PROJECT_FORMAT.md`. Il conserve les champs Float32, le budget du pinceau et le temps ; sa reprise ne rejoue pas les gestes. L’export JSON reste disponible dans le menu Exporter. Les fichiers sont bornés à 32 Mio, leur intégrité et leur masque sont vérifiés. Aucun portrait ni avatar n’est ajouté par défaut.

Enregistrer écrit une seule étude courante par origine de navigateur. Après rechargement, elle revient en pause. L’ancien JSON local reste préservé et lisible. La capture bloque brièvement les modifications pendant la copie de l’état. Le rendu continue.

**Mes looks** conserve des copies nommées avec vignettes. Le bouton **Ajouter le look ouvert** crée une copie. Chaque entrée peut être ouverte, renommée, dupliquée ou supprimée. Après une pause d’édition, un **Brouillon automatique** est accessible dans ce même panneau. Le bouton **Reprendre** l’ouvre après confirmation. Lire [PROJECT_FORMAT.md](PROJECT_FORMAT.md) pour le stockage.

## Relief et reflets natifs

Sur MetaHuman, « Détails de peau » active la normale neutre et le spéculaire SRMF, sans modifier le maquillage. Les PNG restent inchangés, linéaires sur UV0. Le signe tangent Y est qualifié et inversé dans le shader. Lire `benchmarks/2026-10-24-skin-rapport.md` pour les contrôles shader, les trois moteurs et les limites. Le bouton conserve le matériau précédent pour comparaison ; il ne prétend pas supprimer le coût des textures déjà chargées. Les réglages sont regroupés sur petits écrans. 58 tests et build passent, React Doctor est à 92.

## Étalement autonome

Les nouvelles études sont en v0.4 / surface-flow-v1. Les anciennes études
restent sur leur solveur jusqu’à ce que l’option soit cochée. La chronologie
des changements est exportée ; .makeup conserve les champs exacts. Import
JSON, annuler/rétablir et avance manuelle v0.4 sont asynchrones et découpés
en tranches. Le modèle reste normalisé, avec frontières de régions fermées.
Lire `FLOW_MODEL.md` et `benchmarks/2026-10-24-flow-rapport.md`.

Les parcours GPU/CPU/WebGL2, les commandes souris/clavier et les 71 tests passent.
Le build et les vingt hashes de l’archive d’origine sont conformes ; React
Doctor reste à 92. Les dix minutes simulées qualifient le calcul numérique,
sans remplacer un essai interactif long ou un profilage 1080p. Le P0 reste en cours.

## Mouvement des cheveux

Les coiffures MetaHuman ont un léger mouvement des pointes, avec racines
fixes et masses attachées maintenues. Les trois premières coupes (24 octobre) gardent
leurs morph targets d’origine ; les douze ajoutées le 26 octobre ont les leurs
(`benchmarks/2026-10-26-hair-styles-rapport.md`). Le texte qui suit décrit la
qualification du 24 octobre. Sous Coiffure, **Animer les mèches** permet de figer
ou reprendre la pose ; ce choix de rendu est mémorisé séparément de l’étude.
Sans choix explicite, la préférence système de réduction du mouvement est suivie.
L’horloge s’arrête lorsque la page est masquée, indépendamment du temps de matière.

Lire `benchmarks/2026-10-24-hair-motion-rapport.md` : build et 87 tests réussis,
contrôles WebGPU, CPU/WebGPU et CPU/WebGL2, pause pixel-identique, look et champs
préservés. Il s’agit d’une flexion procédurale des cartes Epic, sans simulation
du groom Unreal ni collisions entre cheveux. Aperçus : `output/playwright/hair-motion-preview.html`.

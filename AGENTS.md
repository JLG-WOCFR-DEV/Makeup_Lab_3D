# Makeup Lab 3D — consignes de travail

Index court : uniquement les règles **actives**. Le détail, l'historique et les chiffres sont dans [CONSIGNES_HISTORIQUE.md](CONSIGNES_HISTORIQUE.md) (copie intégrale de l'ancien fichier, à ouvrir au chapitre indiqué) et dans les rapports de `benchmarks/`. En cas d'écart entre les deux, cet index l'emporte.

## Avec l'utilisateur

- Communiquer et documenter en français, simplement.
- **Aucune capture du visage 3D**, aucune lecture d'image du dépôt (`output/`, `public/assets`, `src/assets`). Une capture d'interface se fait canevas masqué (`canvas { visibility: hidden !important }`). Seule exception accordée : les cheveux sur tête grise, sans maquillage ni texture de peau (`output/hair-groom/`).
- Navigateurs sans fenêtre uniquement. Vérifier par des nombres, pas par des images.
- Commit, push et mise à jour en ligne **sur demande seulement**. `git add` par chemins nommés, jamais `-u` : d'autres sessions travaillent dans ce dossier.
- En ligne : Claude Artifacts, jamais GPT Sites. 512 fichiers au plus : une petite fiche par visage s'ajoute à `BUNDLED_SHEETS`. Procédure : `scripts/claude-artifact/` et `benchmarks/2026-12-24-claude-artifact-rapport.md`.
- Feuille de route active : [ROADMAP_2026-12-25.md](ROADMAP_2026-12-25.md). Lire « Remarques examinées » avant de reproposer une idée.
- Un rapport court par lot dans `benchmarks/`, avec retour arrière. Distinguer validé, en échec, non exécuté, bloqué. Ne jamais baisser un seuil ni retirer une vérification pour obtenir un résultat vert.

## Serveurs, tests et budget

- Serveurs, builds et tests par **Portly** (`/Applications/Portly.app/Contents/Resources/portly-cli` : `status`, `temp`, `wait`). Le studio répond sur `http://127.0.0.1:5194`. Aucune CI distante.
- Contrôle rapide : `node scripts/recette.mjs`. Complet : `node scripts/recette.mjs --complete`. Les échecs connus se déclarent dans `KNOWN`, avec cause et lot. Un test en échec y est repris avec des délais longs (`PATIENT=1`) : seule une vraie erreur reste.
- Pilotes d'interface : passer par `scripts/studio-ui.mjs` (adresse, navigateur, étapes, menus). Un bouton déplacé se corrige là. Attendre un état lu dans la page, jamais une durée ; `interactive()` attend aussi la coiffure et les sourcils. **Deux studios ouverts au plus** : trois saturent la carte graphique.
- Mesure sur un vrai appareil : « Essai de dix minutes » dans l'app (`device-trial-v1`, `device-trial.ts`, chargé à la demande), jamais `mobile-lot4.html`, absent en ligne. Rien n'est envoyé ; le bilan ne nomme ni le look ni le navigateur. Contrôle : `scripts/device-trial-drive.mjs`.
- Image d'un banc : attendre deux prises de suite identiques avant de comparer. Pour lire une pupille, ôter les cils et choisir le regard au nombre de bords, jamais à la taille.
- Tableaux typés comparés avec `sameBits()` (`tests/same-bits.ts`). Sous forte charge, un dépassement de temps n'est pas un échec d'assertion.
- Mesure de performance : seulement si la charge du Mac est sous 4. Coût par image des effets : `scripts/effects-cost-drive.mjs` (`WAIT=` minutes d'attente ; code 3 si le Mac n'est jamais calme : ce n'est pas un résultat).
- Budget (`npm run check:performance`) : 800 000 o de JS initial, 1 940 000 o au total, 42 pipelines au démarrage. Tout ajout passe par `import()` ; DialKit et `motion` ne se chargent jamais au démarrage.
- Ne pas modifier un fichier importé par le studio pendant une campagne : la page se recharge.
- Dépendances : version publiée depuis deux semaines au moins, épinglée. Après une mise à jour de Three, relancer `scripts/load-shaders-drive.mjs`.

## Règles qui protègent les études

- **Un modèle versionné ne change jamais.** Modifier une constante, une formule, un motif ou un préréglage exige un nouveau modèle (`…-v2`). Les anciens gestes se rejouent au bit près.
- Une étude peinte garde son masque, sa densité, son mapping et sa version. Seule une étude vide passe au format courant ; jamais de conversion à l'ouverture.
- Format courant : MakeupLook v0.26 pour une étude neuve ; v0.24, ou v0.25 avec un produit FX ou un strass, pour une étude plus ancienne. Utiliser `hasFlow()`, `hasPickup()`, `hasOuterSkin()`, `hasShadeSwaps()`, `hasPaintMapping()`, `hasSkinWidth()`, jamais une comparaison de `schemaVersion`. Un nouveau format garde `shadeSwaps`, `paintMapping` et `faceGems`. → `PROJECT_FORMAT.md`
- GPU = CPU : toute modification de la composition se fait des deux côtés (`atlas.ts`, `gpu-paint.ts`), contrôlée par `density-qualification` et `pigment-qualification`. Un nouveau noyau qui écrit un champ marque ses lignes (`markRows`, `markStamp`, `writtenAll`), sinon l'annulation restaure un état faux.
- Empreintes envoyées ensemble (`kernel-queue-v1`, `kernel-queue.ts`) : même programme, une seule passe par geste. Ne jamais les fondre dans une boucle du shader : les derniers bits changent. Contrôle : `PART=gpu node scripts/stroke-width-drive.mjs` ; après une mise à jour de Three aussi, car la file lit ses champs internes.
- Largeur en millimètres (`brush-contact-v4`, `skin-width-v1`, OP-26) : chaque échantillon porte son ovale `footprint`, lu sur le visage au moment du geste et jamais au rejeu. Tout calcul qui prend `radiusUV` pour un rond (portée, aire, distance) passe par `footprintReach()`, `footprintArea()` ou `brushOffset()`. Contrôle : `scripts/stroke-width-drive.mjs` ; étude sans navigateur : `scripts/stroke-width-study.mjs`.
- Toute entrée du solveur entre dans `boundaryKeys()`, et dans `reach()` si elle dépend d'un produit.
- Rust `makeup-core` : relancer `scripts/verify-makeup-core-parity.mjs` après toute évolution des formats, du flux, du score ou de la géométrie. Plafond : 250 000 o compressés.
- Catalogue : ajouter une entrée, ne jamais modifier ni renommer un produit. Produits créatifs dans `creative-catalog.ts`.
- Réglages de rendu, coiffure, bijoux, cils, visage vivant : **hors look et hors projet**. Préférence par `preference-store.ts`, clé inscrite dans `storage-keys.ts`, jamais renommée.
- Dossiers `00_` à `04_`, `README.md`, manifeste et sommes de contrôle : archive reçue, à ne pas modifier.
- Jamais dans git ni en ligne : assets Epic/MetaHuman sources, mèches Epic, SAFE-Hair, `output/`.

## Moteur et rendu

- **WebGPU exigé**, sans repli WebGL2. Qualifier sur WebGPU compute et sur le repli CPU (`?paint=cpu`).
- Peau : 16 textures et 8 tampons de sommets sont des **maximums déjà atteints**. N'ajouter ni texture ni attribut ; passer par une surimpression enfant qui partage géométrie et morphs. `uv1`, UV0, indices et maillage canonique restent immuables.
- Table de calques du shader de peau (`LAYER_ROWS`) : aucune constante de calque, de tuile ou de produit en dur. Une seule boucle de calques.
- Le rendu se fait à la demande : après un changement hors geste, poser `renderRequested`. `dirty` est réservé à ce qui recompose le maquillage.
- Un matériau posé sur la peau lit la profondeur à `screenUV`, jamais par `prepass.getViewZNode()`. Tout réglage mis à jour dans `frame()` l'est aussi dans un rendu hors boucle.
- Compilation : `StudioLighting.prepare()` compile chaque passe à sa profondeur réelle, `HairDeepShadow.prepare()` les passes d'ombre d'une coupe. `compileAsync` ignore la profondeur de la cible et la déformation empruntée par un matériau de remplacement : un pipeline préparé sans elles ne sert jamais. Une texture provisoire garde le filtrage de la définitive.
- Près de l'œil, donner toute largeur en **millimètres lus sur la peau**, jamais en UV constante : l'atlas s'y étire jusqu'à 3 000 mm par unité.
- Peau UV0, maquillage UV1 ; Blender inverse V à l'export. Normales Epic : `normalScale = (1, -1)`, une seule fois.
- Lumière déplacée (`light-rig-v1`) : le panneau principal suit la lumière, dans **une seule** cible réutilisée. La boucle d'image passe par `renderPaced()` (reflets espacés de 40 ms, ils coûtent 10 ms) ; tout autre rendu appelle `render()`, toujours exact. Sans orientation choisie, l'environnement du préréglage n'est jamais recalculé.
- Ombres du visage (`face-shadow-v1`, `face-shadow.ts`, option éteinte par défaut) : la peau ne se fait aucune ombre sans elles. Elles remplacent `shadow.filterNode`, sans texture ajoutée. Dans un `filterNode`, nommer chaque champ reçu : Three passe un proxy, un `...input` donne des champs vides et une image noire. Douceur et Débouchage (`light-touch-v1`) sont passagers, comme l'orientation. Contrôle : `scripts/face-shadow-drive.mjs`.
- Paillettes dans l'ombre (`glint-shadow-v1`, `face-shadow.ts`) : suit les Ombres du visage, sans réglage propre. Seule la lampe principale s'atténue (paillettes, halo, duochrome, fards nacrés), jamais le décor. Le nœud d'ombre est celui de la peau, demandé à la lampe : la passe du halo ne voit aucune lampe de la scène, et un second nœud ferait une carte jamais remise à jour. Contrôle : `scripts/glint-shadow-drive.mjs`.
- Les préréglages d'éclairage existants ne changent jamais (empreinte dans `tests/light-rig.test.ts`) ; une nouvelle lumière s'ajoute, avec sa fiche `watch` dans `lighting-guide.ts`.
- Duvet en vrais poils (`skin-vellus-v1`, `skin-vellus.ts`, éteint par défaut) : surimpression enfant de la peau, chargée à la première demande et jamais pendant l'arrivée de la coiffure. Morphs lus à la racine dans sa propre texture ; rien n'est ajouté à la peau. Contrôle : `PART=vellus node scripts/skin-closeup-drive.mjs`.
- Plis et rougeurs d'expression (`skin-wrinkles-v1`, `skin-wrinkles.ts`, éteint par défaut, neuf visages préparés) : cartes Epic `CM1`/`CM3` et `WM1`/`WM3` composées hors écran en une seule passe MRT 2048×2048 (avec découpage par zone active et mipmaps complets) et permutées sur les mêmes `TextureNode` de peau (0 texture et 0 attribut ajoutés). Chargé à la demande ; au repos, les textures d'origine reviennent au bit près. Préparation : `scripts/prepare-skin-wrinkles.mjs`. Préparé avec la profondeur de sa cible et son propre code de sommets, dessiné par `renderer.render()` : `QuadMesh.render()` en pose un autre, que `compileAsync` ne voit pas. Contrôle : `PART=wrinkles FACES=makeup-neutral,zuri node scripts/skin-closeup-drive.mjs`.
- Caustiques de la cornée sur l'iris (`eye-caustics-v1`, `eye-caustics.ts`, éteint par défaut) : table 3D `64×64×16` (adaptée de `EddizEge/nobody`, MIT) calculée à la première activation et lue dans `EyeLightingModel.direct` (`eye-shading.ts`). 0/255 éteint, coût nul. Contrôle : `PART=caustics FACES=makeup-neutral,zuri node scripts/skin-closeup-drive.mjs`.
- Filtrage clearcoat du gloss (`wet-film-v1`, `wet-film.ts`, adapté d'`Overclock.js`, MIT) : élargit la rugosité GGX du vernis clearcoat et lisse sa normale selon la dérivée écran sur les zones `gloss > 0` (`skin-shading.ts`). 0 texture, 0 attribut, 0 pipeline ajouté ; `0/255` sur peau nue et produits mats.
- Poudre sur le grain de peau (`powder-grain-v1`, `POWDER_GRAIN` dans `skin-shading.ts`, éteint par défaut) : nœuds construits à part et échangés par `offerPowderGrain()`, car un simple uniforme changeait l'image même éteint. Le creux d'un pore ne dépasse jamais le reflet de la peau nue. Contrôle : `scripts/powder-grain-drive.mjs` (`BASE=` compare à des images prises avant un changement).
- Pupilles sensibles à la lumière (`eye-pupil-v1`, `eye-pupil.ts`, éteintes par défaut) : le diamètre vient de l'éclairage en lux (`SCENE_LUX`), **jamais de l'exposition**. Une nouvelle lumière y inscrit sa valeur, un nouveau visage son rayon dessiné (`drawnPupil`). Nœuds échangés, pas d'uniforme dormant ; `eyeIrisUVNode` reste celui de l'iris réel, les caustiques en dépendent. Contrôle : `FACES=makeup-neutral,zuri node scripts/eye-pupil-drive.mjs`.
- Oreilles à contre-jour (`ear-light-v1`, `ear-light.ts`, éteint par défaut) : épaisseur mesurée une fois par visage, rangée à la suite de la courbure dans **la même texture et la même valeur interpolée** ; la peau est à 15 entrées de fragment sur 16, ne pas en ajouter. Seule la différence s'ajoute à la translucidité d'origine, sous `select(trust > 0)`. Three ne regarde que les nœuds d'un matériau pour reconnaître un shader : un objet comme `skinThrough` n'y compte que présent ou absent. Contrôle : `scripts/ear-light-drive.mjs`.
- Émail des dents (`tooth-enamel-v1`, `tooth-enamel.ts`, éteint par défaut) : nœuds prêtés au matériau des dents, sans texture ; l'émail se reconnaît à sa **couleur**, car la rangée des dents de l'atlas contient aussi de la gencive. Contrôle : `scripts/tooth-enamel-drive.mjs`.
- Nacre des perles (`pearl-luster-v1`, `pearl-luster.ts`, éteinte par défaut) : une seule matière prêtée par le studio aux bijoux et aux perles de peau, chargée à la demande ; éteinte, la matière d'origine revient au bit près. Contrôle : `scripts/pearl-luster-drive.mjs`.
- → Historique : « Peau native », « Peau vivante », « Yeux », « Pigments », « Lot 30 », « Lot 33 ».

## Gestes, démarrage et brouillon

- **Réception des gestes : `press-intake.ts`, sans rendu ni solveur.** Qui bloque, qui retient, qui refuse : le tableau unique `GATE_RULES` (`studio-gate.ts`). Une nouvelle attente s'y ajoute en une ligne et finit par `intake.settle()` ; aucun autre calcul de « occupé » dans `studio.ts`. Essai sans navigateur : `tests/fake-press-host.ts` (réception seule) ou `tests/bare-studio.ts` (vrai studio sans rendu).
- Toute mutation passe par `canMutate()` ; sous `withProjectIO`, appeler `loadLook()`.
- Ouverture : `expectStudy()` avant `init()`, `studyOpened()` à la fin. L'étape, le produit et l'outil viennent de `openingEquipment()`.
- **Le pinceau est prêt avec le visage** (`startup-early-brush-v1`, OP-21) : coiffure et sourcils arrivent ensuite, masqués, par tranches (`arrival.pace()`, jamais pendant un appui), compilés avant d'être montrés. Ce qui a besoin d'eux attend `studio.dressed` ou lit `arriving` ; aucun travail d'un bloc ni pipeline synchrone pendant cette arrivée. Contrôle : `scripts/early-brush-drive.mjs` (`CACHE=cold` d'abord).
- Peau réduite au premier démarrage (`skin-preview-v1`, `skin-preview.ts`) : relief, brillance et dents, remplacés dans le **même objet Texture**. Rien ne calcule à partir de leurs pixels ; une texture qu'on lit au chargement (yeux) n'y entre pas. Une image exportée attend `surfaceLoading()`. Nouveau visage ou texture : `prepare-lossless-assets.mjs`, puis `scripts/skin-preview-drive.mjs`.
- Déplacements : passer par `movesOf()`, qui relit ceux que le navigateur a fondus quand une image a tardé.
- Une tâche de fond **retient** les appuis, elle ne les coupe pas. Le brouillon passe par `captureDraft()`, jamais par `captureProject()`. Pendant sa lecture, outil, taille et symétrie restent actifs (`canAdjust()`, `snapshot.adjustable`), sauf si un appui attend : il serait annulé. Contrôle : `scripts/draft-tools-drive.mjs`.
- Le stabilisateur suit l'appui, pas le geste : ne jamais le remettre à zéro dans `finishStroke()`. Fin d'appui : `intake.end()`.
- Durée d'une tape : lue sur l'événement (`eventAt`), pas à son traitement. Une tape posée pendant un clignement ou une paupière en route se gare comme les autres ; la pose s'achève juste avant son dépôt. Une entrée qui peut suivre une tape garée appelle `intake.releaseTap()`.
- Tout affichage du maquillage passe par `layerSession.display()` ; toute mutation appelle d'abord `endLayerPreview()`.
- Tout remplacement de moteur garde l'historique (`extendStudy()`), jamais `loadProject()`. **Un seul remplacement à la fois**, et rien ne se peint pendant qu'il se prépare : après un `finishStroke()`, relire `gate.layer` (le miroir a pu réserver sa zone). Ce qui se dépose clôt par `finishStroke(false, true)`, sinon l'appui suivant est effacé. Contrôle : `scripts/mirror-zone-drive.mjs`.
- → Historique : « Prochain développement » (OP-04 à OP-17), « Calques à la demande », « Sélection des teintes ».

## Interface

- Une seule mise en page, plein écran à îlots : l'Atelier classique et `?layout=classic` n'existent plus. `?step=` ouvre l'étape demandée.
- **Le canevas n'est jamais redimensionné** : un panneau qui couvre la scène appelle `setViewInset()`. La capsule d'outil reste visible partout, sauf en Mode Zen.
- Réglages de rendu dans `RenderDials.tsx` (DialKit), sans `persist` ni import de sa feuille de styles. Un réglage expert s'ajoute à `ADVANCED_DIALS`.
- Cibles de 44 px, contraste 4,5:1 **mesuré sur l'image** (scène, flou assombri et reflet du verre) par `scripts/lot6-a11y-drive.mjs`. Texte des îlots : 12 px au moins.
- Verre liquide réfractif : désactivé par défaut. Toute nouvelle carte de scène rejoint les listes de verre fumé de `liquid-glass.css`.
- Aucun remplissage coloré des zones sur le visage : pointillés seulement.
- Un libellé, un outil ou un produit renommé se reporte dans `step-tutorials.ts`.
- Reprendre en un geste (`quick-resume-v1`, `quick-resume.ts`, OP-24) : bascule entre les deux derniers réglages (`X` et capsule), « Mes pinceaux » (`makeup-lab.my-brushes.v1`, hors look/projet), recherche `⌘K` multi-mots sur fini/famille/sous-ton, et pastille discrète de zone au clic court en mode Rotation (bureau et mobile, jamais de bascule automatique). Contrôle : `scripts/quick-resume-drive.mjs`.
- Réinitialiser par défaut (`reset-defaults-v1`, `reset-defaults.ts`) : range d'abord les études dans Mes looks, efface ensuite toutes les préférences, puis recharge. Une nouvelle clé est donc effacée d'office ; si elle retient un **travail** de l'utilisateur, l'ajouter à `USER_CREATIONS` (`storage-keys.ts`). Contrôle : `scripts/reset-defaults-drive.mjs`.
- Guides sur la peau (`liner-guide-v1`, `lip-guide-v1`, `crease-guide-v1`, `blush-guide-v1`, OP-25) : un nouveau guide reprend `skin-grid.ts` (longueurs en mm), `guide-overlay.ts` et `guide-card.tsx`, s'ouvre par `openGuide()` et pose par `traceGuide()`. Un seul ouvert à la fois. Son aperçu suit le bord réel de la zone peinte, en segments ; aucun échantillon hors zone, sinon le geste se coupe. Le vrai repli de paupière est 7 à 10 mm sous la ligne « creux » canonique : le mesurer (`creaseSkin()`). Près de lui, tracer avec `onSkin` et lire l'empreinte par `guideReach()`. Un plafond (cils, sourcil) se tient en distance dans toutes les directions, pas à la verticale, et se contrôle aux bornes des curseurs (`EXTREME=1`). Un point de réglage se place par `gripSpot()` et se saisit au plus près du doigt ; près d'une limite ou d'un pli, il ne va jamais contre le geste (`CreasePull`, `unfoldRail()`). Tout contrôle d'interface se passe aussi sur Zuri, Ada et Aoi en mobile. La première teinte du creux doit assombrir la peau (`scripts/crease-shade-drive.mjs`). Les conseils d'œil de « Mon profil beauté » (`fold: true`) partent du même repli mesuré. Contrôles : `scripts/op15-guide*-drive.mjs`, `scripts/lip-guide*-drive.mjs`, `scripts/crease-guide*-drive.mjs`, `scripts/blush-guide*-drive.mjs`.
- Le verrou `layer` (zone en préparation) ne change pas `ready` : un ajout de produit attend `studio.preparingZone`, sinon rien ne le relance.
- → Historique : « Ergonomie », « Lot 6 », « Lot 40 ».

## Cheveux

- Trois rendus : cartes Epic (par défaut), vraies mèches (option `hairRender`), coupes dessinées `atelier-*` (toujours en mèches). Les cartes cachées servent encore au pinceau : `material.visible = false`, jamais `mesh.visible`.
- Anti-scintillement directionnel des mèches (`hair-strand-coverage-v1`, `hair-strand-coverage.ts`, adapté de `EddizEge/nobody` `kapsama.ts`, MIT) : plancher `1,7 × (|cx| + |cy|)` en caméra perspective uniquement (passe d'ombre orthographique à largeur physique exacte), avec rampe stochastique non biaisée (`0,30`) ; `HAIR_STRANDS` (`hair-strands-v1`) reste inchangé (`strandCoverageMode = 0` y revient).
- Courant d'air (`hair-breeze-v1`, `hair-breeze.ts`, éteint par défaut) : remplace la brise par `HAIR_AIR` dans `hair-dynamics.ts`, pour les cartes comme pour les mèches. Éteint, la formule d'origine reste au bit près (empreinte dans `tests/hair-breeze.test.ts`). Contrôle : `scripts/hair-breeze-drive.mjs`.
- Creux entre les mèches (`hair-depth-v1`, `hair-depth-map.ts`, **allumé d'origine**, vraies mèches seulement) : deux octets par point, calculés dans un worker à côté du cuir chevelu, jamais peints ni refaits par image. Une seule valeur interpolée. Le surplus des mèches isolées ne dépasse jamais la lumière retirée aux creux. Une option absente vaut « éteint » pour les bancs. Contrôle : `scripts/hair-depth-drive.mjs` (`PART=base` compare à une version servie à part).
- Grandes ondulations arrondies (`strand-curve-v1`, `hair-strand-curve.ts`) : au chargement, une courbe passe par les points du fichier, sans en déplacer aucun ; points ajoutés seulement où la mèche tourne et se voit. Coupes inscrites dans `ROUNDED` (Hollywood, queue de cheval) ; en ajouter une se mesure d'abord (environ +1 ms par image sur Hollywood). Contrôle : `tests/hair-strand-curve.test.ts`.
- Nuque (`hair-nape-fit-v1`, `hair-nape-clear-v1`, `hair-strands.ts`) : toute coupe dessinée suit la nuque du visage ouvert, **avant** les épaules ou le buste ; une pointe relevée sur l'épaule ressort ensuite du cou. `PART=nape` échoue dès qu'un point passe sous la peau : le lancer sur les neuf visages après une nouvelle coupe ou un nouveau visage.
- **Bijoux, mouvement et ombres suivent la coupe affichée**, coiffure sur mesure du salon comprise (`hairTailored()`).
- Nouvelle coupe : partir du générateur le plus proche dans `scripts/hair-groom/`, l'inscrire dans `CUTS`, `HAIR_STYLES`, `STYLE_MOTION`, `STYLE_TO_GROUP`, les tests, et `onShoulders`, `drape`, `TIED` ou `CLOSE_NAPES` selon le cas. Les options des générateurs sont facultatives : contrôler l'empreinte des autres coupes après chaque modification.
- Contrôles d'une coupe (`scripts/hair-strands-studio-drive.mjs`) : `PART=drawn`, `motion`, `jewels`, `back`, `faces`, et `nape` sur les neuf visages. Au plus 20 000 mèches. `tested: 0` n'est pas une réussite. Pour `jewels`, inscrire la coupe dans `CLEAR_LOBE` (rien ne touche) ou `BRUSHED_LOBE` (la créole frôle les pointes) seulement si son dessin le veut ; sinon corriger la coupe.
- Deux images d'une scène figée peuvent différer de 1 à 100 valeurs (bruit du GPU sur les rubans). Une égalité au bit près se compare entre plusieurs prises (`__takes`, `__apart`), jamais avec une tolérance.
- Salon : tout geste entre `begin()` et `end()` ; un nouvel outil a son test d'annulation. Export/import `.mlhair` (`hair-salon-file-v1`) réservé aux coupes dessinées (`atelier-*`, coupes Epic bloquées). Réglages paramétriques par zone (`hair-salon-parametric-v1` : longueur, variation pointes, boucles/pas/départ/spirale/regroupement) et aperçus « Secouer « Non » » / « Tour 360° » dans `HairSalonPanel.tsx`.
- Implantation et tempes (`hairline-recession-v1`, `hairline-recession.ts`) : hors look et hors projet (`makeup-lab.hairline.v1`) ; masque les mèches via `geometry.index` sans shader ni texture ajoutés (`0/255` aux valeurs d'origine).
- Précompilation anticipée des shaders (`shader-prewarm-v1`, `shader-prewarm.ts`, adapté d'`Overclock.js`, MIT) : cache IndexedDB auto-apprenant (`makeup-lab-shader-cache`, clé de build), désactivable par `?prewarm=0`.
- Une cassure nette entre clair et noir vient du volume de lumière, pas de la lumière principale.
- → Historique : « Prochain développement » (une ligne par coupe), « Coiffures en mèches », « Cheveux courants ».

## Visage, cils, sourcils, bijoux

- Morphologie locale symétrique (`local-face-shape-v3`), ce n'est pas l'éditeur DNA d'Epic. Les portraits enregistrent des valeurs, jamais un identifiant ; aucune ressemblance exacte n'est revendiquée.
- Après un nouvel export de visage, relancer : `prepare-face-motion`, `prepare-open-smile`, `prepare-brow-fit` (v1 et v3), `prepare-paint-uv-repair`, `prepare-lossless-assets`, `prepare-lid-fold.py` (puis `scripts/eye-contact-drive.mjs` et `scripts/lid-fold-drive.mjs`).
- Paupières dépliées (`lid-fold-v1`) : `lidUV.w` porte le masque d'origine ou le gain mesuré, jamais les deux. Asha, Vivian et Zuri sont laissés de côté (`LEFT_OUT`), faute de gain à l'écran.
- Coiffage : restaurer la forme, `rebase()`, puis rejouer. Ne jamais capturer un neutre déjà coiffé.
- Bijoux : ne pas masquer un corps gêné, exposer le résidu. Toute nouvelle entrée de la recherche de pose entre dans sa clé de cache. Après une modification de géométrie, `scripts/jewelry/pack-geometry.mjs`.
- Regard et tête vers la caméra (`eye-contact-v1`, puis `head-follow-v1` dans `head-poise.ts`) : allumés tant que `eyeContact` n'a pas été choisi ; un « non » enregistré est gardé. La tête relaie les yeux de 10° au plus, **en outil Rotation seulement** ; un trait attend son retour au centre (`paintingFace.turned`, `WorkPoseGate`). L'angle de la caméra se lit dans le repère du corps (`fromHead()`), jamais dans celui de la tête déjà tournée. Contrôle : `scripts/head-follow-drive.mjs`.
- Scènes et pose tenue (`face-scenes-v1`, `face-scenes.ts`, mode Shooting) : passent par `FaceMotionDirector.perform()`, jamais par `pinFaceMotion()`. Elles ne se montrent qu'en outil Rotation et cèdent au pinceau avant le premier dépôt. Une nouvelle scène s'ajoute, les existantes ne changent pas. Contrôle : `scripts/face-scenes-drive.mjs`.
- Sourire à dents visibles (`open-smile-v2`, `open-smile.ts`) : un 17e mouvement cuit à part (`open-smile-v2.json`, `scripts/prepare-open-smile.mjs`), **réglé visage par visage** pour cacher la gencive, lu avec les seize de `face-motion-v1`, qui ne changent pas. Facultatif : sans fichier, ni curseur ni scène. Il ne se montre que par une scène ou une pose tenue et efface les autres gestes des lèvres à mesure qu'il monte (`UNDER_OPEN_SMILE`) ; les listes de poids passent par `FACE_CHANNELS`, une pose à seize valeurs reste valable. L'ajouter après l'arrivée du visage recompilerait toute la peau. Contrôles : `CHECK=1 node scripts/prepare-open-smile.mjs` (dents, gencive et lèvres), `scripts/open-smile-drive.mjs`.
- → Historique : « Morphologie », « Visage vivant », « Cou, duvet et cils », « Sourcils 3D », « Bijoux », « Coiffage au goupillon ».

## Styles et maquillage

- Avant de modifier une recette : lire `knowledge/maquillage/lecons.md` et la fiche concernée, puis lancer `tests/makeup-rules.test.ts`. Ajouter chaque retour de l'utilisateur à `lecons.md`.
- Après une nouvelle version des recettes, régénérer les journaux d'exemples et lancer `scripts/style-examples-compare.mjs`, puis `scripts/style-examples-drive.mjs`.
- Les tables copiées pour alléger le démarrage (`carnation-advice.ts`, `eye-shape-advice.ts`, `coach-steps.ts`) sont comparées à leur source par des tests.
- « Mon profil beauté » (`beauty-profile-v1`) : hors look et hors projet. Un conseil a toujours une source, inscrite aussi dans `knowledge/maquillage/`, et un emplacement en pointillé ; un trait équilibré n'en reçoit pas. Contrôle : `scripts/beauty-profile-drive.mjs`. `studio.onPresented` n'a qu'une place : emplacement et guide de liner ne s'affichent jamais ensemble.
- → Historique : « Styles de maquillage », « Finition », « Réponse des matières », « Lot 5 ».

## Machines et volumes

- Unreal, ses caches et tout téléchargement lourd vont sur `/Volumes/Dev`. Export MetaHuman : `pipeline/metahuman/README.md`. Une nouvelle condition contractuelle Epic se valide avec l'utilisateur ; aucun identifiant dans un script.
- Studio natif (`apps/desktop-gpui`, `crates/makeup-render`) : en attente de la décision OP-16.

## Consignes périmées à ne plus suivre

| Ancienne consigne | Réalité |
|---|---|
| « Bijoux et physique lisent encore les cartes d'origine » d'une coupe sur mesure | Ils suivent la coupe affichée |
| « Trois moteurs », `?backend=webgl` | WebGPU seulement |
| Atelier classique, `?layout=classic`, `.mobile-nav`, `?step=` qui garde l'ancienne mise en page | Une seule mise en page |
| Verre liquide « activé par défaut » | Désactivé depuis le 7 décembre |
| Marges de JS annoncées au fil des lots | Lire `npm run check:performance` |
| GPT Sites | Claude Artifacts |

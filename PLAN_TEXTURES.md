# Plan d’implémentation des textures cosmétiques

24 octobre 2026 — proposition technique fondée sur le code et les contrats présents. Ce document prépare le développement ; les modèles et formats proposés ci-dessous ne sont pas encore implémentés. Il complète l’archive reçue sans la modifier.

Livrer d’abord quatre profils distincts : poudre mate, crème pigmentée, gloss transparent et rouge liquide longue tenue. Leur physique doit fonctionner sur WebGPU compute et dans la référence CPU, être enregistrable et rejouable, et coexister avec les looks v0.1–v0.3. La calibration sur des produits réels constitue une étape de validation distincte de la qualification numérique.

**1. Point de départ et décisions de compatibilité**

Le moteur dispose de `finite-brush-v1`, de `surface-film-v1`, d’une horloge à 30 Hz et de champs pigment/liant/véhicule. `.makeup` v1 restaure exactement un champ scalaire historique et un champ Float32 à quatre composantes. Le prélèvement, l’écoulement autonome et le cache d’undo restent à développer. Les résultats déjà obtenus sont décrits dans [le rapport film](benchmarks/2026-10-24-film-rapport.md) et [le rapport projet](benchmarks/2026-10-24-project-rapport.md).

Les points de couplage à traiter sont identifiés :

| Code actuel | Conséquence pour le développement |
| --- | --- |
| `packages/domain/src/index.ts` importe les types et le schéma de l’archive | Définir de nouveaux types dans `packages/domain`, sans élargir les contrats archivés. |
| `filmProfile()` déduit fractions et taux de `powder/cream/gloss` | Conserver cette fonction pour v1 ; introduire une résolution explicite du nouveau modèle. |
| `paintPointer()` marque tous les nouveaux gestes `surface-film-v1` | Choisir le modèle d’après le produit et le calque, jamais d’après la seule version globale du look. |
| Le parseur exige un préfixe de gestes historiques puis des gestes matière | Conserver cette règle pour v0.3 ; définir séparément l’ordonnancement mixte de v0.4. |
| `FiniteBrushPlan` calcule le dépôt depuis un masque immuable | Le prélèvement dépend des champs peints et nécessite un autre protocole d’échange. |
| Les compositions CPU/GPU traitent `gloss` comme transparent | Le nouveau rendu doit distinguer pigmentation, mécanique et fini. |
| `.makeup` v1 attend exactement quatre entrées et 20 octets par cellule | Ajouter des lecteurs/émetteurs versionnés ; ne pas détourner les canaux existants. |
| IndexedDB étiquette et vérifie les enregistrements `makeup-project-v1` | Adapter aussi l’enveloppe IndexedDB, pas seulement le ZIP. |

Règles à maintenir pendant tous les lots :

- Les équations, constantes, graines, rééchantillonnages et chemins optiques historiques restent associés à leurs versions. Un ancien look ouvert seul continue avec son comportement actuel.
- L’ouverture d’un fichier ne le convertit pas et n’écrit rien dans IndexedDB. Un ancien document sans nouveau contenu conserve son format à l’export.
- Ajouter un nouveau profil crée une nouvelle instance de produit et de nouveaux calques. Aucun calque déjà peint n’est réaffecté au nouveau solveur. Les anciennes valeurs et références de gestes restent intactes.
- Les champs historiques d’une archive sont copiés sans quantification ni rejeu lors de l’ajout de calques. Si leur disposition change, comparer les valeurs par calque et cellule ; l’offset physique n’est pas une identité métier.
- Dans une étude mixte, les anciens calques continuent à évoluer selon leur propre modèle lorsque le temps avance. Masquer les nouveaux calques doit retrouver la composition historique au même instant simulé.
- L’import et undo/redo restent en pause. Aucun temps de simulation ne dépend de la durée d’ouverture d’un fichier ou du temps passé en arrière-plan.
- Le format de look et sa physique restent indépendants de l’avatar. UV0 reste réservé à la peau ; la conversion de V glTF vers le canonique demeure inchangée.
- Les tests utilisent des études synthétiques et des clés `proof-<UUID>`, nettoyées. Ils ne lisent ni ne remplacent l’étude utilisateur `current` et ne touchent pas à l’ancien JSON localStorage.

La conservation exacte porte sur les données sauvegardées. Le rejeu de modèles différents ou sur des matériels différents sera comparé avec des tolérances explicites ; aucune identité universelle des pixels n’est promise.

**2. Quatre profils de référence**

Les identifiants ci-dessous sont proposés. Le suffixe du profil fige une calibration ; une modification ultérieure crée une nouvelle révision. Ces profils sont des démonstrateurs, sans correspondance commerciale revendiquée.

| Ordre / profil | Comportement initial | Évolution et interaction à qualifier | Preuve attendue |
| --- | --- | --- | --- |
| 1 — `reference-powder-matte@1` | Dépôt granulaire, réserve finie, couverture progressive ; aucun véhicule volatil | Redistribution sous l’outil et prélèvement ; absence d’étalement spontané au repos | Même graine → même distribution ; estompe conserve la matière ; pinceau propre récupère une quantité mesurée. |
| 2 — `reference-pigmented-cream@1` | Dépôt dense ; résistance au mouvement et assouplissement sous le geste | Reconstruction progressive de la structure, perte de véhicule éventuelle, maintien d’une phase non volatile | Une même trace s’étale différemment selon pression, vitesse et temps de repos ; le pigment ne disparaît pas au séchage. |
| 3 — `reference-clear-gloss@1` | Film transparent, glissant/visqueux, faible rugosité | Nivellement borné ; phase huileuse persistante ; transfert possible après repos | Épaisseur se régularise sans perte de matière ; reflet suit la lumière ; masquer le gloss restitue le rouge sous-jacent au même tick. |
| 4 — `reference-longwear-liquid-lip@1` | Dépôt pigmenté mobile contenant un véhicule volatil | Évaporation puis augmentation de la fraction de liant fixée ; baisse de mobilité et de prélèvement | Même essuyage standardisé avant/après fixation : moins de matière transférée après, avec pigment conservé hors essuyage. |

Le gloss de référence ne doit pas devenir mat uniquement parce que le temps passe. Le profil longue tenue n’est pas une crème dont on a seulement augmenté la vitesse de séchage : la fixation doit modifier ses échanges mécaniques. Le terme « longue tenue » décrit ici un comportement simulé, sans promesse de durée réelle ou de résistance à l’eau.

Portée de la première livraison : joues et lèvres existantes ; application, estompe, prélèvement et gomme sur le calque choisi ; superposition optique des calques. L’arrachement d’un mélange de plusieurs produits, la dissolution d’une couche par une autre, la contamination entre produits et les chutes de poudre en 3D sont reportés. Les anciens calques ne participent pas aux nouvelles interactions physiques entre couches.

**3. Contrats proposés**

| Élément | Version proposée | Responsabilité |
| --- | --- | --- |
| Document | `MakeupLook` v0.4 | Produits/calques de plusieurs générations, profils embarqués, événements d’outil et chronologie mixte. |
| Matière | `surface-film-v2` | Phases volatiles/non volatiles distinctes, structure, fixation et mobilité. |
| Échange outil/surface | `finite-brush-v2` | Réserve par composant, dépôt et prélèvement conservatifs, recharge et nettoyage rejouables. |
| Optique | `cosmetic-optics-v2` | Absorption RGB paramétrique, couverture, rugosité et reflet liés au film. |
| Checkpoint | `paint-f32-v2` | Blocs historiques et nouveaux, états d’outils, horloge, position dans le journal et signatures de compatibilité. |
| Archive | `makeup-project-v2` | Sérialisation et validation des nouveaux checkpoints ; lecture v1 conservée. |

Ces noms sont à figer au lot L1 avant la production de fixtures durables. Une révision de paramètres de produit ne change pas les équations ; une modification des équations demande un nouveau modèle.

Un produit nouveau embarque une fiche complète et immuable : identifiant/révision du profil, versions de modèles, fractions initiales, paramètres de dépôt, mobilité, seuil de mise en mouvement, reconstruction de structure, volatilité, fixation, transfert et optique. Chaque paramètre a une unité ou porte explicitement la mention « normalisé ». Le nom commercial, les sources INCI et le statut de calibration sont des métadonnées, pas une règle de simulation.

Le catalogue sert à créer cette fiche ; l’ouverture d’un look ne recharge jamais les paramètres depuis le catalogue courant. Modifier un produit déjà utilisé crée une nouvelle instance et un nouveau calque. Les graines et coefficients nécessaires au rejeu font partie des données enregistrées.

Conserver la séparation de trois axes : famille mécanique, fixation et fini optique. Un profil longue tenue peut appartenir à une base fluide ; une future poudre nacrée utilisera le solveur poudre avec une autre optique. Ne pas ajouter un simple quatrième cas à l’ancien enum `ProductFamily` pour représenter tous ces axes.

**4. État surfacique et conservation**

Base proposée : deux blocs de quatre Float32 pour chaque cellule des nouveaux calques. La disposition sera figée après le petit essai CPU/GPU de L1 ; les anciens blocs restent au format actuel.

| Canal | Sens proposé |
| --- | --- |
| `P` | Quantité de pigment. |
| `B` | Quantité totale de liant, fixée ou mobile. |
| `O` | Quantité de phase liquide non volatile. |
| `V` | Quantité de véhicule volatil. |
| `Bfixed` | Sous-ensemble de `B` fixé : `0 ≤ Bfixed ≤ B`, jamais une masse supplémentaire. |
| `structure` | État de structure normalisé entre 0 et 1 ; agit sur la mobilité, sans compter dans la masse. |
| `QV` | Bilan : véhicule présent + fraction volatile libérée. |
| `QN` | Bilan : `P+B+O` présents + fraction non volatile libérée. |

Le total présent est `P+B+O+V`. La matière libérée vaut `(QV−V)+(QN−P−B−O)`. Pendant un séchage seul, `V` diminue, `QV` reste constant, `P/B/O` ne diminuent pas. La fixation change `Bfixed`, pas `B`. Cette représentation évite d’accumuler à chaque frame de très petites pertes dans un compteur.

Transporter les quantités et les parts correspondantes de `QV/QN` avec des flux conservatifs ; transporter `Bfixed` avec le liant et combiner l’état de structure avec une pondération documentée. Une gomme retire la matière présente en conservant ses bilans ; un prélèvement transfère matière et bilans vers l’outil. L’évaporation et l’effacement sont regroupés dans la matière libérée pour ce premier modèle ; ne pas présenter ce total comme une mesure d’évaporation seule.

Invariant global : matière sur le visage + matière dans les outils + matière libérée = apports initiaux + recharges. Les unités restent des quantités normalisées par aire UV, sans prétention de grammes ni de micromètres.

Les huit canaux représentent 32 octets par cellule nouvelle, hors buffers de travail et outils. Avec `Nancien` et `Nnouveau` cellules, la charge utile proposée est `20×Nancien + 32×Nnouveau` octets, avant descripteurs et outils. Vérifier cette taille avant allocation et export. Ce calcul ne mesure pas la VRAM totale.

L’empreinte reste en coordonnées canoniques pour la première livraison. Une métrique de surface ou une empreinte géodésique éventuelle devra être versionnée et indépendante du choix d’avatar ; elle ne peut pas corriger silencieusement les anciens gestes.

**5. Temps, prélèvement et reprise**

Conserver une horloge logique de 30 ticks/s et une limite initiale d’une heure. Les nouveaux sous-pas de transport sont fixes et bornés, déterminés par le modèle et ses limites de paramètres, jamais par le nombre de frames affichées. Une avance de 30 s avec transport doit exécuter les mêmes étapes que le rejeu ; elle ne peut pas utiliser uniquement l’exponentielle de séchage actuelle. Découper le calcul pour laisser l’interface répondre et interdire les mutations concurrentes jusqu’à son terme.

Dans v0.4, prévoir un journal ordonné qui référence les gestes conservés et ajoute les événements recharge/nettoyage des nouveaux outils. Chaque événement possède un ordre stable ; chaque échantillon matière conserve son tick. L1 doit spécifier les égalités de ticks, les événements entre gestes et l’avancement jusqu’au tick final. Le préfixe historique est rejoué selon ses règles actuelles ; ensuite les gestes matière v1 et v2 peuvent alterner sur leurs calques respectifs. Aucun geste ancien n’est réétiqueté.

Le nouvel outil conserve `P/B/O/V` et l’état transporté nécessaire, avec capacité et identité de produit. Première livraison : un outil par produit ; un nettoyage libère sa charge dans le bilan, une recharge ajoute une dose enregistrée. Sa matière évolue au repos selon une règle déterministe à figer en L1, proposée identique à celle du profil de surface pour ce prototype. Cette simplification est documentée et calibrable ultérieurement.

Sur GPU, le prélèvement dépend des champs présents : calculer les demandes de transfert, réduire leur total, borner par la matière disponible et la capacité de l’outil, puis appliquer les flux. Les champs et réserves dynamiques sont autoritaires sur GPU ; la référence CPU suit le même ordre. Une lecture compacte des réserves peut alimenter l’UI et les frontières de gestes, sans lecture de l’atlas à chaque empreinte. Le geste suivant, la capture et undo attendent la fin des échanges nécessaires. Ne pas greffer ce comportement sur le planificateur historique à masque immuable.

Les nouveaux checkpoints doivent conserver tous les états qui influencent le futur : phases, fixation, structure, bilans, réserves d’outil, tick, curseur d’événements et versions/empreintes des profils, masques et solveurs. Reprise au milieu d’un geste exclue : finir le geste et figer les commandes comme aujourd’hui.

Undo/redo des nouveaux événements reconstruit à la fois la surface et l’outil ; la recharge et le nettoyage sont annulables. La suppression d’un geste invalide les caches ultérieurs. Un cache est indexé par le préfixe du journal et toutes les dépendances physiques ; un checkpoint incompatible ne doit jamais être utilisé comme approximation.

**6. Lots de réalisation et critères de sortie**

| Lot | Travaux et livrables | Critère de sortie |
| --- | --- | --- |
| L0 — Références historiques | Fixtures synthétiques non vides v0.1/v0.2/v0.3, archive v1, séquences mixtes déjà supportées, champs et images de référence ; manifeste des fichiers protégés. | Lecture, rejeu, reprise, continuation, undo/redo et réserves caractérisés avant modification ; aucune écriture dans `current`. |
| L1 — Contrats et essai minimal | Schéma v0.4, profils, registre des modèles, routage par calque, journal d’outils, canaux/bilans et validation. Petit essai CPU/GPU dépôt→prélèvement→capture avec le profil poudre. | Conservation, bornes et reprise démontrées ; choix de disposition et de sous-pas figés ; validation schéma et parseur cohérente ; versions inconnues refusées. |
| L2 — Noyau conservatif | Implémenter échange outil/surface, transport local, séchage, fixation, structure et ordonnanceur. Référence CPU puis équivalents TSL, même contrat. | Comparaisons CPU/GPU sur traces simples, bords, champ vide, outil plein/vide et longues séquences ; aucune matière hors masque ni valeur invalide. |
| L3a — Poudre mate | Premier profil complet : dépôt granulaire, estompe, prélèvement et rendu mat. | Contraste entre charge/pression/vitesse ; aucune diffusion au repos ; bilan et répétabilité validés sur les trois parcours moteur. |
| L3b — Crème pigmentée | Ajouter structure sous le geste, récupération au repos, mobilité et pigment opaque. | Étendue et stries répondent aux paramètres ; repos change le comportement selon le profil ; séchage conserve pigment et phase non volatile. |
| L3c — Gloss | Ajouter nivellement borné, reflet lié au film et phase huileuse persistante. | Couche transparente stable, redistribution conservative et superposition réversible ; aucune modification du calque rouge sous-jacent par le dépôt. |
| L3d — Rouge liquide longue tenue | Ajouter profil volatil/filmogène, passage du liant mobile à fixé, mobilité et prélèvement dépendant de la fixation. | Essuyage identique avant/après : transfert réduit après fixation ; conservation de pigment hors retrait, réouverture puis continuation identiques à tolérance définie. |
| L4 — Fichiers et récupération | Lecteurs/émetteurs v2, conservation des lecteurs v1, enveloppe IndexedDB, capture atomique, cache d’undo borné et reprise après perte du renderer. | Tous les états et blocs restaurés exactement ; continuation depuis checkpoint comparable au rejeu ; archives invalides refusées avant mutation. |
| L5 — Studio | Présenter les quatre profils, ajouter les calques à la demande, router les gestes, montrer réserve/temps/fixation utiles, intégrer recharge/nettoyage et undo/redo. | Parcours complet sur canonique et MetaHuman, clavier/stylet/souris ; ajout d’un nouveau profil dans une copie synthétique ancienne sans altération de ses calques. |
| L6 — Calibration et qualification finale | Comparaisons avec références réelles, rapport CPU/GPU/WebGL2, coût 1080p et séance interactive de dix minutes. | Quatre comportements distinguables, critères numériques passés, limites et mesures publiées ; aucune déclaration de P0 complet fondée sur ce seul jalon. |

Ordre conseillé : L0 → L1 → L2 → L3a → L3b → L3c → L3d. L4 commence dès que l’état de L2 est figé et doit être terminé avant L5 ; chaque profil passe sa boucle CPU/GPU avant d’entamer le suivant. L6 clôture la livraison. La collecte de références peut commencer dès L0, sans bloquer le travail technique sur des paramètres provisoires clairement identifiés.

Le cache d’undo est limité par un budget d’octets et peut être évincé sans perdre le journal. Il ne doit pas devenir une condition nécessaire pour relire un ancien fichier. Si la performance de rejeu bloque L5, réduire la portée ou terminer le cache avant activation des profils ; ne pas livrer un état sauvegardable mais impraticable à annuler.

**7. Chantiers dans le code**

| Zone | Évolution prévue |
| --- | --- |
| `packages/domain/src/types.ts`, `index.ts`, `schemas/` | Union historique/nouvelle, validation v0.4, profils embarqués, références de modèles et événements. Ajouter des modules dédiés plutôt que grossir l’ancien catalogue. |
| `packages/paint-engine/src/film.ts`, `brush-transfer.ts`, `stamps.ts` | Garder les calculs historiques ; nouveaux modules proposés `film-v2.ts`, `brush-transfer-v2.ts`, `timeline-v2.ts`, `profiles.ts`. |
| `packages/paint-engine/src/atlas.ts`, `layout.ts`, `checkpoint.ts` | Routage des calques, état nouveau, disposition et checkpoint versionnés. Isoler le solveur historique avant toute optimisation. |
| `apps/web-studio/src/gpu-paint.ts` | Séparer le calcul historique des noyaux v2, buffers de transport, réduction d’outil et composition optique par modèle. |
| `packages/project-io/src/archive.ts`, `zip.ts`, `zip-worker.ts` | Validation et dispatch des versions, tailles exactes des blocs, contraintes du worker préservées. |
| `apps/web-studio/src/project-storage.ts`, `ProjectFiles.tsx` | Lecture des enveloppes v1/v2, écriture volontaire du format adapté, messages de version et sauvegarde atomique. |
| `apps/web-studio/src/studio.ts`, `App.tsx`, contrôles | Routage du geste, orchestration du temps/outil, ajout de calques, undo et diagnostics. |
| `tests/`, `scripts/*-qualification.*`, `scripts/project-proof.*` | Nouvelles suites profils/compatibilité et harness synthétiques réutilisables ; conserver les tests historiques. |

Écrire de nouvelles notes de contrat pour v0.4/v2 et un rapport daté de résultats. Ne pas modifier les fichiers de `00_DEMARRAGE` à `04_ANNEXES`, le README reçu, le manifeste ou les sommes de contrôle de l’archive.

**8. Matrice de compatibilité et de validation**

| Entrée/action | Comportement attendu du nouveau Studio |
| --- | --- |
| JSON v0.1 ou v0.2 | Parseur et calcul historiques ; aucun ajout implicite de profil v2. |
| JSON v0.3 | `surface-film-v1` et `finite-brush-v1`, chronologie existante. |
| `.makeup` v1 | Restauration exacte des anciens champs, sans rejeu préalable. |
| Ancien document + nouveau produit | Enveloppe v0.4 pour le document modifié, nouveaux calques uniquement ; journal/paramètres anciens conservés. |
| Nouveau document ou document mixte | Archive v2, blocs identifiés par modèle, profils embarqués et outils persistés. |
| Export demandé vers un format ancien | Disponible uniquement si toutes les données y sont représentables ; aucune conversion avec perte silencieuse. |
| Modèle, profil ou disposition inconnus | Refus explicite, étude ouverte conservée. Aucune substitution par un profil « proche ». |
| Retour à une ancienne version du Studio | Les fichiers historiques restent lisibles ; les nouveaux formats ne sont pas rétrocompatibles avec l’ancien programme. Conserver une copie source indépendante. |

Maintenir les quatre entrées ZIP (`manifest.json`, `look.json`, `paint.json`, `paint.bin`) dans v2, avec une liste explicite de blocs dans le descripteur et des offsets/tailles vérifiés. Conserver les limites actuelles : archive et contenu décompressé 32 Mio, descripteurs 64 Kio, look 5 Mo, 32 calques, 2 000 gestes et 50 000 échantillons. Borner aussi les nouveaux événements et profils ; vérifier la taille mémoire réelle, car tous les maxima ne sont pas nécessairement utilisables simultanément. Aucun relèvement de plafond n’est implicite.

Vérifier avant mutation : hashes, masque, disposition recalculée, tailles sans recouvrement, noms de canaux, valeurs finies, quantités positives, `Bfixed≤B`, bornes de structure, bilans cohérents, profils/solveurs connus, références d’événements et chronologie. Garder le worker borné à dix secondes et le remplacement de ressources préparé avant destruction de l’état courant. Tester les erreurs d’allocation, de quota et d’initialisation des shaders.

Cibles numériques proposées pour la qualification nouvelle, à figer en L1 sur des jeux de données déclarés :

- Reprise d’archive : mêmes bits Float32 pour tous les champs et mêmes états d’outil ; même horloge et même position de journal.
- Comparaison CPU/GPU : par champ, erreur absolue ≤ `1e-5` + erreur relative ≤ `1e-4` appliquée comme borne combinée `|a−b| ≤ 1e-5 + 1e-4×max(|a|,|b|)`.
- Bilan global : dérive ≤ `1e-7 + 1e-4×apports` en quantités UV normalisées. Tester aussi des petites doses pour lesquelles le terme absolu ne doit pas masquer une perte systématique.
- Les tolérances historiques et les fixtures déjà qualifiées ne sont pas relâchées. Toute modification de seuil nouveau est motivée par une analyse, avant validation finale, pas pour faire passer un résultat défaillant.

Scénarios obligatoires : dépôt→repos→estompe→prélèvement→redépôt ; réserve vide/pleine ; recharge/nettoyage puis undo/redo ; interruption d’une commande ; plusieurs événements au même tick ; avances de temps groupées ou séparées ; dix minutes simulées puis limite d’une heure ; continuation après reprise ; import corrompu ; calques masqués ; région/couture/bord interdit ; ancien et nouveau modèle dans une même étude. Les jeux doivent inclure des gestes non vides et des champs non uniformes.

Exécuter sur WebGPU compute, CPU sur renderer WebGPU et CPU sur WebGL2. Contrôler la composition sous trois lumières sur le canonique et sur le MetaHuman, au même temps de simulation. Les comparaisons d’images avant/après reprise utilisent une scène locale fixe ; entre backends/machines, ajouter une inspection visuelle et des métriques de région plutôt qu’une promesse de pixels identiques.

Mesurer à 1920×1080 pixels réels, DPR 1, atlas 1024², avec un nombre de calques déclaré puis un cas de charge : temps CPU et GPU distingués, médiane/P95 des frames, latence, readbacks, coût de transport, taille des archives, mémoire des buffers de travail et durée d’undo. Cible exploratoire : 60 images/s avec P95 de frame ≤ 16,7 ms sur la machine de développement ; ce n’est pas un résultat acquis. Qualifier séparément le repli CPU. Consigner les cas lents et régler le budget avant activation par défaut.

Toutes les commandes de build et tests futurs passent par Portly : commencer par `/Applications/Portly.app/Contents/Resources/portly-cli status`, réutiliser le serveur sain, puis `portly temp '<commande>' --path /Volumes/Dev/Code/Makeup_Lab_3D --timeout 30m` et `portly wait <id>`. Réutiliser les harness pour les fichiers et IndexedDB ; ne pas répéter les sélecteurs et téléchargements CUA. Aucun serveur n’est nécessaire pour lire ce plan.

**9. Calibration et utilisation de la composition**

Choisir un produit réel par profil et constituer une fiche : formule INCI déclarée, référence exacte/teinte/lot si disponibles, date, outil, support, dose, pression, vitesse, température/humidité et éclairage. La liste INCI fournit des hypothèses de phases et de fonctions ; elle ne permet pas de calculer directement les proportions ou la rhéologie complète.

Protocole commun : au moins trois répétitions d’une application contrôlée, captures immédiates puis à 30 s, 2 min et 10 min, essuyage standardisé sur zones distinctes, observation de la largeur de trace, des stries, de la couverture et du transfert. Utiliser une pesée uniquement avec un instrument adapté ; une image de transfert reste une mesure optique, pas une masse. Pour le gloss, ajouter une lumière rasante et plusieurs angles.

Commencer sur un support reproductible pour comparer les modèles, puis vérifier sur peau avec des références autorisées. Un support artificiel ne valide pas à lui seul le comportement sur peau. Réserver une séquence de gestes différente à la validation après réglage, pour ne pas seulement reproduire les observations utilisées pour ajuster les paramètres.

Marquer chaque paramètre `estimé`, `ajusté visuellement` ou `mesuré`, avec provenance et incertitude. Fixer les tolérances de comparaison aux références selon la répétabilité des mesures ; ne pas inventer un seuil colorimétrique sans capture calibrée. Publier séparément « qualifié numériquement » et « comparé à une référence réelle ». L’absence momentanée de produits réels permet d’avancer avec des démonstrateurs, mais pas de déclarer leur calibration achevée.

**10. Extension aux autres familles**

| Extension | Base réutilisée | Travail supplémentaire et condition d’entrée |
| --- | --- | --- |
| Fluides / fonds de teint | Crème, phase volatile et mobilité | Paramétrer une plage plus fluide ; qualifier couverture et traces sur les régions actuelles avant d’étendre le masque au visage. |
| Gels / jelly | Structure et fixation indépendantes | Ajouter une réponse élastique si les références l’exigent ; nouveaux champs → nouveau format/modèle, pas réemploi d’un canal existant. |
| Cires / sticks | Dépôt et seuil de mouvement | Modèle de contact/frottement et éventuellement température ; distinguer prélèvement du stick et comportement du film déposé. |
| Poudres compactes / mousses | Poudre / crème | Qualifier d’abord le chargement de l’outil et l’écrasement de la texture ; ne pas simuler un contenant complet sans besoin. |
| Nacres / paillettes / métallique | Famille mécanique existante | Nouvelle optique pour distribution/orientation des particules, stable au changement d’éclairage et d’échelle. |
| Interactions entre couches | Échange outil/surface v2 | Après les quatre profils : poudre sur crème, crème sur poudre, gloss sur film fixé ; règles par paire, conservation et provenance des composants. |

Le jalon initial est terminé lorsque les quatre profils, les documents mixtes, les sauvegardes et le rejeu passent leurs critères, avec un rapport des limites physiques et des performances. Le mapping en profil, les matériaux avancés de peau, le pont image/vidéo et les autres critères P0 restent des chantiers distincts.

Références techniques de départ : [ADR historiques](02_DOSSIER_TECHNIQUE/03_DECISIONS_ARCHITECTURE.md), [contrats historiques](02_DOSSIER_TECHNIQUE/contracts/domain.ts), [runtime](RUNTIME.md), [format projet actuel](PROJECT_FORMAT.md), [rapport pinceau](benchmarks/2026-10-24-brush-rapport.md). Les explications de formulation de la discussion s’appuient notamment sur [l’étude de rhéologie des rouges à lèvres](https://pubs.rsc.org/en/content/articlehtml/2026/sm/d5sm01032b) et [l’exemple de filmogène en solvant volatil de Dow](https://www.dow.com/en-us/pdp.dowsil-fc-5002-idd-resin-gum.04126094h.html) ; elles ne fournissent pas les constantes calibrées des quatre futurs profils.

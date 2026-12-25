# Makeup Lab 3D · Feuille de route pour Opus

**12 décembre 2026 · Plan proposé, prêt à exécuter par lot**

> Remplacée le 25 décembre 2026 par [ROADMAP_2026-12-25.md](ROADMAP_2026-12-25.md). Les fiches OP-11, OP-12 et OP-16 restent la référence de ces lots.

[Inventaire des 120 améliorations](AMELIORATIONS_2026-12-12.md) · [Consignes du dépôt](AGENTS.md) · [Décisions techniques](02_DOSSIER_TECHNIQUE/03_DECISIONS_ARCHITECTURE.md) · [Plan de tests](02_DOSSIER_TECHNIQUE/04_PLAN_DE_TESTS.md)

## Décision de produit proposée

**Priorité au studio Web.** D’abord sécuriser une séance entière, du premier geste à la réouverture. Ensuite livrer **« Essayer une variante »**. Une personne reprend son look, tente un autre liner, compare sous la même lumière, garde sa version préférée et retrouve les deux le lendemain. Ce parcours donne un objectif commun à l’historique, aux calques, à la bibliothèque et au mobile.

Préparer dès le départ les essais physiques. Traiter le natif GPUI et les nouvelles matières comme des expériences séparées tant que leur bénéfice pour ce parcours n’est pas établi. Aucun calendrier de livraison ni changement de format n’est présumé.

## Ordre d’exécution

| Étape | Lots | Résultat pour l’utilisateur | Décision de sortie |
|---|---|---|---|
| 1 · Retrouver une base fiable | OP-01 à 03 | Le studio démarre, les coupes disponibles se chargent et les contrôles redeviennent fiables | Tests expliqués puis corrigés et budget respecté |
| 2 · Sécuriser la séance | OP-04 à 07 | On sait ce qui est sauvé, le premier trait répond et le maquillage reste au bon endroit | Reprise, fidélité et performance mesurées |
| 3 · Livrer une première amélioration visible | OP-08 à 10 | On essaie deux versions et on retouche au doigt sans risque | Parcours complet vérifié sur bureau et format mobile |
| 4 · Qualifier sur appareils | OP-11 et 12 | Studio mobile et essayage local utilisables dans des conditions connues | Rapport par appareil, limites explicites |
| 5 · Affiner le rendu et arbitrer la suite | OP-13 à 16 | Matières plus cohérentes, coiffures plus stables et prochain investissement choisi | Gain démontré sur les mêmes cas témoins |

Les identifiants OP sont propres à ce plan et évitent les collisions avec les anciens numéros de lots. **S** désigne un changement local, **M** un parcours entre plusieurs modules et **L** une campagne ou une évolution à scinder. Ces tailles indiquent la complexité. Les critères chiffrés nouveaux sont signalés comme propositions.

## Point de départ vérifié

Relevé local sur `main`, HEAD `2582dcb`, avec des changements non commités notamment sur le vêtement, les coiffures, la sonde de contact et les textures ASTC. Ces résultats décrivent **le dossier partagé au moment du relevé**. Ils ne permettent pas d’attribuer les échecs au dernier commit.

| Vérification locale du 12 décembre | Résultat et interprétation |
|---|---|
| Validateurs générés et types | `npm run check:validators` puis `npm run typecheck` réussis |
| Vitest ciblé, trois fichiers | 10 réussites et 25 échecs sur 35 tests. La suite mobile passe. La suite complète reste à rejouer |
| Surface de l’avatar | 17 assertions sur 62 017 triangles observés contre 59 426 attendus. L’ajout local du t-shirt avant le comptage global est une piste à isoler |
| SAFE-Hair | 5 fichiers de couverture `safehair-*-coverage.r8` introuvables dans le chemin utilisé par le test. Vérifier la résolution réelle côté application |
| Pose pendant la peinture | 3 erreurs sur `this.reducedMotion.matches`. La simulation du studio contourne son constructeur. Le comportement réel du navigateur reste à vérifier |
| Budget | JS initial 779 364 o gzip sur 800 000. JS total 1 987 309 o sur 1 940 000, soit **47 309 o à retirer au minimum**. Arrêt avant le banc de pipelines |
| Sauvegarde | Le bloc de reprise de [use-study-recovery.ts](apps/web-studio/src/use-study-recovery.ts) réessaie après 60 s en cas d’erreur sans transmettre d’état à l’interface. Observation du code, panne de quota non simulée ici |

Repères historiques à reproduire sur la version candidate, avec leurs conditions d’origine.

- Le [10 décembre](benchmarks/2026-12-10-webgl2-retire-rapport.md), le changement WebGPU seul passait à 1 939 359 o gzip et 39 pipelines, avec huit échecs déjà présents. Les dépendances et le dossier de travail ont changé depuis.
- Le [correctif des paillettes](benchmarks/2026-12-10-paillettes-repli-cpu-rapport.md) a ramené les éclats de paupière à 305 en CPU contre 237 en compute sur « Éclats de verre ». Le détail de l’atlas différait entre les deux parcours.
- La [caméra du lot 24](benchmarks/2026-12-02-lot24-camera-webgl.md) a été mesurée sur un flux synthétique sous forte charge. La cible de 30 images distinctes par seconde et la [recette téléphone](benchmarks/2026-11-30-recette-telephone-rapport.md) restent à établir sur appareils physiques.

## 1 · Retrouver une base fiable

### OP-01 · Reproduire et classer les échecs — S · A04, A05, N05

**Prérequis** — aucun. Relever HEAD, état de travail, versions Node et npm, ressources disponibles et changements locaux. Rejouer les trois suites ci-dessous et le budget. Comparer à une référence propre disponible avec les mêmes dépendances et les mêmes assets. Si elle manque, marquer l’attribution comme incertaine. Ne déplacer aucun travail local.

**Livrable** — un rapport daté dans `benchmarks/` comprenant la commande, les résultats séparés par famille, le premier échec de chaque famille et la matrice P0 ci-dessous. Contrôler aussi [proof-engines.mjs](scripts/proof-engines.mjs) avec un profil inconnu et une sélection vide. Si une preuve peut réussir sans scénario, ajouter un test négatif puis corriger ce cas en préservant les profils mobiles.

**Sortie** — chaque échec observé est reproductible ou identifié comme intermittent. Aucune conclusion de régression applicative sur le seul résultat d’une simulation de test. Ne pas attendre que le budget soit vert pour passer à OP-02.

### OP-02 · Restaurer les garanties sur la pose et la géométrie — M · A01–A03, I07, N04

**Dépend de** OP-01. Trois corrections à vérifier séparément.

1. [Pose](tests/face-motion-pointer.test.ts) — construire une simulation fidèle de la préférence de mouvement. Couvrir les deux valeurs et vérifier l’immobilité pendant l’appui, la mise en attente puis la reprise.
2. [Surface](tests/avatar-surface.test.ts) — dans [avatar-surface.ts](apps/web-studio/src/avatar-surface.ts), compter la peau et les objets de présentation séparément. Vérifier l’écart de 2 591 triangles avec et sans vêtement. Prouver que le vêtement ne reçoit aucun dépôt et que les UV restent identiques. Garder un contrôle de topologie indépendant des accessoires.
3. [Coiffures](apps/web-studio/src/avatar-hair.ts) — vérifier manifeste, chemins, générateur et chargeur de couverture pour les cinq coupes. Tester les ressources présentes et absentes. Une coupe réellement indisponible doit être signalée sans détruire la coupe active. Ne pas fabriquer de masque vide ni supprimer les cas du jeu de tests.

**Sortie** — les 35 cas initiaux ou leurs équivalents renforcés passent. Si une source sous licence est inaccessible, identifier précisément la preuve bloquée et continuer les autres corrections. Rejouer la suite complète avant de conclure.

### OP-03 · Récupérer une marge durable sur le code — M · B01, B02, B08

**Dépend de** OP-01. Reprendre la méthode du [lot 40f](benchmarks/2026-12-05-lot40f-budget-rapport.md). Comparer les cartes de sources et les octets gzip par fichier. Examiner d’abord les données des bijoux, KTX2, les doublons worker et les changements de dépendances. Une grande taille absolue ne prouve pas l’origine d’une hausse.

Tester séparément mutualisation, compression sans perte des données et chargement différé. Un import dynamique seul déplace du code entre les fichiers et peut laisser le total intact. Mesurer aussi la taille des données hors JS, le décodage et le premier affichage pour éviter un simple déplacement du coût.

**Sortie** — [check-studio-performance.mjs](scripts/check-studio-performance.mjs) inchangé et vert. Plafonds de 2 700 000 o initiaux minifiés, 800 000 o initiaux gzip, 1 940 000 o totaux gzip, 3 300 Kio demandés avant interaction, 42 pipelines dont 4 inutilisés au maximum. **Cible de confort proposée** de 1 910 000 o totaux, soit 77 309 o à gagner sur le relevé. Conserver les bijoux, textures, modes et résultats numériques.

## 2 · Sécuriser la séance

### OP-04 · Rendre le brouillon vérifiable — M · C01, C02, C04, C08

**Dépend de** OP-02 et 03 pour l’intégration. Partir de [use-study-recovery.ts](apps/web-studio/src/use-study-recovery.ts), [look-library-storage.ts](apps/web-studio/src/look-library-storage.ts), [LookLibrary.tsx](apps/web-studio/src/LookLibrary.tsx) et [ProjectFiles.tsx](apps/web-studio/src/ProjectFiles.tsx).

Premier changement limité à l’état « modifications en attente / enregistré à… / échec » et aux actions Réessayer et Exporter. Afficher l’heure seulement après validation de la transaction. Garder la capsule libre. Dans une seconde passe, traiter les écritures concurrentes et l’import refusé.

**Sortie** — injecter quota plein, écriture lente terminée après une nouvelle modification, onglet masqué, fermeture, deux onglets et archive invalide. Aucune fausse confirmation, aucun écrasement silencieux, aucun blocage de la peinture. Export manuel encore possible si IndexedDB échoue. Reporter la rotation des brouillons C03 à une décision sur le coût en stockage.

### OP-05 · Traverser une interruption sans perdre l’étude — M · A06–A08, C08

**Dépend de** OP-04. Tester [studio.ts](apps/web-studio/src/studio.ts), [compute-probe.ts](apps/web-studio/src/compute-probe.ts) et [project-io](packages/project-io). Simuler absence de WebGPU, adaptateur nul, perte pendant un trait, rejeu, chargement, sauvegarde et reprise.

**Sortie** — message explicite si WebGPU indisponible. Après perte, contrôle rendu ou rechargement proposé avec date du dernier état certain. Vérifier les derniers champs validés après réouverture. Ne pas promettre la récupération des gestes postérieurs au dernier brouillon. Vérifier 20 opérations, 5 annulations, 5 rétablissements puis export et réimport.

### OP-06 · Mesurer puis réduire la latence du pinceau — L · B03–B07, E01, E02

**Dépend de** OP-03. Utiliser [le banc de qualification](scripts/perf-qualification-drive.mjs), [pending-pointer-stroke.ts](apps/web-studio/src/pending-pointer-stroke.ts) et [pointer-stroke.ts](apps/web-studio/src/pointer-stroke.ts). Comparer premier geste à froid, trait long au fond de teint avec recharges, geste court, estompe, rotation et annulation. Tester aussi une étude proche de 2 000 gestes.

**Sortie** — enregistrement de dix minutes sur machine calme, charge du Mac au plus 4, scène et qualité fixes, définition interne réelle consignée. Cibles du [prototype](02_DOSSIER_TECHNIQUE/02_PLAN_PREMIER_PROTOTYPE.md) en 1080p sur GPU principal, médiane 60 i/s, 1 % low ≥ 40 i/s, premier retour p95 ≤ 50 ms, sans blocages répétés de plus de 200 ms. Nommer tout indicateur indirect. Distinguer repos sans rendu et activité. Tracer les ressources après vingt changements d’avatar ou de coupe.

**Décision** — corriger le premier coût démontré, puis rejouer à paramètres constants. Pour l’annulation par appui, conserver le journal détaillé. Si une nouvelle sémantique persistante est nécessaire, isoler E03 derrière une proposition de contrat versionné.

### OP-07 · Vérifier la fidélité d’un visage à l’autre — L · G01–G05, G07, H01–H03

**Dépend de** OP-02 et 05. Utiliser [surface-picking.ts](apps/web-studio/src/surface-picking.ts), [skin-boundary.ts](apps/web-studio/src/skin-boundary.ts), [les recettes étalonnées](knowledge/maquillage/etalonnage.md) et les contrôles [du cou et du front](benchmarks/2026-12-08-teint-cou-front-rapport.md).

**Sortie** — dix trajectoires déterministes par visage sur les neuf visages, incluant paupière fermée, commissure, tempe, nez, menton et cou. Zéro dépôt dans une région interdite. Vérifier continuité des transitions autorisées, symétrie anatomique, seconde topologie et projection sans repeindre. Comparer poudre, crème et gloss, puis dix estompes sans apport. Objectif numérique initial de 2 % d’écart de masse maximum pour un transfert conservatif. Publier séparément les résultats compute et CPU, la résolution et les tolérances. Inscrire les contrôles de perception encore ouverts dans la matrice.

## 3 · Livrer une première amélioration visible

### OP-08 · Essayer une variante — M · C05, F08

**Dépend de** OP-04 et 05. Réutiliser [HistoryTimeline.tsx](apps/web-studio/src/HistoryTimeline.tsx), [LookLibrary.tsx](apps/web-studio/src/LookLibrary.tsx), [LookComparison.tsx](apps/web-studio/src/LookComparison.tsx) et [ComparisonCurtain.tsx](apps/web-studio/src/ComparisonCurtain.tsx). Commencer sur l’état courant. Étendre ensuite à un point antérieur.

1. « Essayer une variante » sécurise l’état de départ. Si l’écriture échoue, rester sur l’étude et proposer l’export.
2. La personne change la bouche, ouvre Comparer et déplace le rideau. Les deux vues utilisent le même avatar, la même pose figée, la même lumière et le même cadrage. Préférer deux rendus successifs à deux studios GPU simultanés.
3. « Garder les deux » crée deux entrées distinctes. « Revenir à l’original » restaure les champs exacts. Signaler toute modification non sauvegardée avant de la quitter.

**Sortie** — l’original reste identique après modification, erreur, annulation et réouverture. Le changement de lumière seul ne modifie aucun look. Les deux variantes restent exportables en `.makeup` et lisibles par le lecteur actuel. Conserver les liens de parenté locaux dans la bibliothèque. Vérifier le surcoût mémoire, le clavier et le tactile.

### OP-09 · Peindre d’une main — M · D01–D08, N02

**Dépend de** OP-08 pour la recette complète. Réutiliser [ImmersiveChrome.tsx](apps/web-studio/src/ImmersiveChrome.tsx), [MobileMoreMenu.tsx](apps/web-studio/src/MobileMoreMenu.tsx), [workflow-steps.ts](apps/web-studio/src/workflow-steps.ts) et [les tests du menu](tests/mobile-menu-refactor.test.ts). Conserver le mode rotation pour les suggestions, les trois crans, les quatre groupes, la capsule et les 15 identifiants internes.

Mesurer d’abord trois tâches sans aide, reprendre la dernière teinte, changer d’applicateur, comparer une variante. Améliorer le chemin le plus pénible. Tester la loupe décalée et le placement main gauche séparément. Éviter un nouveau panneau permanent.

**Sortie** — chaque commande existante conserve un chemin documenté. Contrôler 320 × 568, 390 × 844, 844 × 390 et bureau, cibles 44 px, aucun contrôle essentiel masqué, focus restauré, texte agrandi et mode opaque. Zéro dépôt parasite sur dix transitions peinture/rotation à deux doigts. Réutiliser [le pilote de mise en page](scripts/lot40-layout-drive.mjs) et [celui d’accessibilité](scripts/lot6-a11y-drive.mjs). Ajouter des interactions réelles aux tests qui lisent seulement le code source.

### OP-10 · Corriger un détail sans refaire le look — M · F01, F02, F04, L03

**Dépend de** OP-08. Étendre [LayersPanel.tsx](apps/web-studio/src/LayersPanel.tsx) et [layer-edits.ts](apps/web-studio/src/layer-edits.ts). Livrer d’abord « Isoler » avec restauration exacte, puis le verrou de session et l’aperçu local d’une teinte. Tester ensuite l’édition liée gauche/droite.

**Sortie** — quitter un aperçu ou annuler une opération liée rend les propriétés initiales des deux côtés. Un côté verrouillé reste intact. Pas de nouveau geste pour une simple prévisualisation. Les masques persistants et le réordonnancement physique F05/F07 réclament une conception de format séparée.

## 4 · Qualifier sur appareils

### OP-11 · Dix minutes sur iPhone et Android — L · B05–B08, D02, D04, D06–D08

**Préparer après OP-01**, qualifier après OP-06 et 09. Adapter le [protocole téléphone](benchmarks/2026-11-30-recette-telephone-rapport.md) au build candidat WebGPU. Vérifier ce que charge la page de test avant de l’utiliser. Prévoir Safari sur iPhone et Chrome sur un Android intermédiaire compatible.

**Sortie** — pour chaque appareil, consigner modèle, OS, navigateur, qualité, définition interne, alimentation, durée visible et conditions initiales. Peindre, tourner et comparer chaque minute. Relever aux minutes 0, 5 et 10 cadence, mémoire disponible, chauffe observable, retards et pertes de contexte. Tester arrière-plan et reprise. Cible allégée de 30 i/s. Distinguer une baisse de qualité automatique d’un gain à qualité fixe. Une simulation tactile ne valide ni la chauffe ni la latence physique. Si un appareil manque, livrer le protocole et laisser la case ouverte.

### OP-12 · Stabiliser l’essayage local — L · J01–J05, J08, N08

**Dépend de** OP-07 pour la projection. Réutiliser [CameraTryOn.tsx](apps/web-studio/src/CameraTryOn.tsx), [camera-tracker.ts](apps/web-studio/src/camera-tracker.ts), [camera-webgl.ts](apps/web-studio/src/camera-webgl.ts) et [le pilote caméra](scripts/camera-tryon-drive.mjs). Tracer séparément détection, projection CPU, transferts et composition. Conserver le repli de composition CPU. Tester la trame la plus récente sans accumuler de file de détection.

**Sortie** — rejouer AR-001 à AR-008, dont miroir, bouche ouverte, retour du visage et arrêt effectif des pistes. Aucun envoi de portrait ou de repères, aucune conservation par défaut. Export avant/après de la même trame. Viser 30 images distinctes/s sur une source qui les fournit. Publier cadence acquise, suivie et affichée, âge p95 et erreurs de placement. Une source à 12 i/s dupliquée ne valide pas cette cible. Si la cadence manque, optimiser l’étape dominante puis remesurer le coût et la précision.

## 5 · Affiner le rendu et arbitrer la suite

### OP-13 · Des éclats cohérents — M · H03–H05, H08

**Dépend de** OP-07. Avec [lot30-fx-drive.mjs](scripts/lot30-fx-drive.mjs), comparer « Éclats de verre » et « Larmes pailletées » sur Neutre, Asha et Zuri, paupière, dessous de l’œil et pommette. Fixer la graine, les angles et l’éclairage. Comparer à résolution identique avant d’évaluer le coût du détail adaptatif. Relier l’ambiance à [RenderDials.tsx](apps/web-studio/src/RenderDials.tsx) sans dupliquer l’état.

**Sortie** — relever nombre d’éclats, luminance ajoutée et stabilité pendant la rotation. **Cible proposée** sur les zones d’au moins 100 éclats de référence, écart CPU/compute ≤ 10 % du nombre et de la luminance ajoutée à résolution égale. Pour les petits motifs, publier l’écart absolu. Aucune fuite derrière une occlusion complète, retour identique ambiance retirée, témoin sans FX inchangé. Si l’écart tient au filtre, documenter son coût avant d’augmenter la résolution mobile.

### OP-14 · Coiffures et finition du personnage — M · I01–I05, G08

**Dépend de** OP-02 et 06. Reprendre [hair-crown-density.ts](apps/web-studio/src/hair-crown-density.ts) et [hair-skull-fit.ts](apps/web-studio/src/hair-skull-fit.ts). Reproduire le carré court sur Neutre et Aera à 50° et 75°, puis profils et mouvement. Utiliser le produit des transmittances du masque de couverture et compter les trous comme transparents. La luminance seule confond cheveux et cuir chevelu sombre.

**Sortie** — rapport avant/après sur la même série avec part des trous, transmittance avant, intersections, contour, coût GPU et mémoire. Conserver la version actuelle si le candidat masque les tempes ou détériore la silhouette. Isoler la sonde en cours et les essais de mèches natives. Tout changement des constantes crée une nouvelle version.

### OP-15 · Prochain outil créatif — S pour l’essai, puis M · E08, K02, K03, L05, M01

**Dépend de** OP-08 à 10. Faire essayer sur une copie trois tâches distinctes, réussir un liner, refaire un mélange et transmettre une recette. Observer erreurs, retours arrière et besoin d’aide. Choisir **une seule** première extension. Par défaut, privilégier le guide de liner si les essais montrent une difficulté de précision.

**Sortie** — prototype désactivable, comparaison avec le parcours actuel et décision documentée. Pour le liner, vérifier la pointe œil ouvert et fermé, l’édition indépendante des côtés et l’annulation unique. Pour la recette, vérifier le rejeu hors ligne et l’absence de données faciales personnelles.

### OP-16 · Décider de la prochaine étape native — L · N03, O03–O05

**Dépend de** OP-06, 07 et des retours OP-11. Reprendre [la décision du lot 36](benchmarks/2026-12-02-lot36-spike-rust-gpui.md), [le studio GPUI](benchmarks/2026-12-04-lot39b-desktop-gpui-metahuman-rapport.md) et [les mèches natives](benchmarks/2026-12-06-lot42a-safehair-strands-rapport.md). Mesurer sur le même Mac une tâche identique, avec appui, orbite, annulation et réouverture. Séparer coût du rendu hors écran et présentation effective. Vérifier les contrats partagés avant d’en porter un autre.

**Sortie** — décision motivée entre poursuivre le Web, partager un noyau précis ou étendre GPUI. Pour une revendication 120 Hz, mesurer le p95 face aux 8,33 ms de trame et tester le stylet physique. Sans prise en charge complète du projet, signaler les éléments incompatibles et empêcher toute réécriture destructive. Garder les versions GPUI, NSH et wgpu verrouillées.

## Matrice de sortie du prototype

La sortie P0 dépend des [exigences F-001 à F-010](02_DOSSIER_TECHNIQUE/01_CAHIER_DES_CHARGES_TECHNIQUE.md), des tests critiques du [plan original](02_DOSSIER_TECHNIQUE/04_PLAN_DE_TESTS.md) et de mesures qualifiantes. Compléter ce tableau dans le rapport d’OP-01, avec pour chaque ligne le build, le résultat, la preuve et l’écart restant.

| Exigences | Vérification | Lot responsable |
|---|---|---|
| F-001, F-008 | T-001 · orbite, trois lumières, comparaison sans mutation du look | OP-07, OP-08 |
| F-002, F-003, F-004 | Sélection de trois familles et deux outils, T-002, T-004, T-005 · placement, couture et exclusions | OP-06, OP-07 |
| F-005 | T-008, T-009 · conservation, crème, poudre et brillance du gloss | OP-07 |
| F-006 | T-010, T-011 · masquage du gloss, opacité, estompe, effacement et historique | OP-05, OP-10 |
| F-007 | T-012 · réouverture exacte, complétée par T-017 pour les entrées mal formées | OP-04, OP-05 |
| F-009 | Mesures du rendu, T-014 et T-015 · refus sans WebGPU et perte du périphérique | OP-05, OP-06 |
| F-010 | T-019 · même look sur une seconde topologie | OP-07 |

T-003, T-006, T-007, T-013, T-016, T-018 et T-020 complètent la recette. Évaluer séparément le mobile réel, l’essayage P1 et la perception des matières. Consigner ce qui manque avant toute annonce de validation.

## Règles d’exécution pour Opus

- Lire les consignes actuelles, l’état de reprise et les contrats concernés avant de modifier le code. Préserver l’archive reçue, les assets sous licence, l’étude courante et les modifications des autres sessions. Travailler sur une branche dédiée. Aucun commit, push ni déploiement sans demande.
- CI exclusivement locale via Portly. Réutiliser un serveur sain. Navigateur sans fenêtre visible. Mesurer par l’état de l’application et les résultats numériques. Tester la persistance dans un contexte vierge avec clés `proof-<UUID>` nettoyées.
- Studio WebGPU compute et CPU sur WebGPU avec `?paint=cpu`. Conserver le refus explicite sans WebGPU, la limite de 16 textures du fragment de peau et l'usage WebGL séparé de la caméra (les petites visionneuses passent en WebGPU depuis OP-03, accord du 12 décembre).
- Garder UV0 pour la peau et UV1 avec conversion V pour le maquillage. Conserver les gestes historiques, les canaux, les champs Float32 et la séparation look, projet, rendu et préférences. Toute évolution des contrats exige version, tests historiques et [parité Rust](scripts/verify-makeup-core-parity.mjs).
- Pour chaque lot, livrer un changement isolable, les tests ciblés puis les contrôles pertinents, un rapport court dans `benchmarks/` et la procédure de retour arrière. Ne pas assouplir les seuils pour faire passer un résultat. Distinguer validé, en échec, non exécuté et bloqué par le matériel.
- Les idées de l’inventaire hors périmètre des lots restent disponibles. Les réévaluer après la recette. Synchronisation, nouveaux formats et refonte native demandent une décision distincte.

### Commandes de départ

Depuis la racine, lancer chaque contrôle séparément pour conserver son code de sortie. La suite complète et le budget se mesurent l’un après l’autre.

```sh
portly_cli=/Applications/Portly.app/Contents/Resources/portly-cli
"$portly_cli" status
git status --short --branch
git rev-parse HEAD

makeup_opus_job() {
  local job_id
  job_id=$("$portly_cli" temp "$1" --path "$PWD" --timeout 30m) || return
  "$portly_cli" wait "$job_id"
}

makeup_opus_job 'npm run check:validators && npm run typecheck'
makeup_opus_job 'npm test -- tests/avatar-surface.test.ts tests/face-motion-pointer.test.ts tests/mobile-menu-refactor.test.ts --reporter=dot --no-color'
makeup_opus_job 'npm run check:performance'
```

En fin de correction, lancer `makeup_opus_job 'npm run check'`, puis le budget et les pilotes du parcours touché. Relever séparément les échecs déjà présents. Si une étape de la commande composée échoue, lancer les vérifications indépendantes restantes via Portly.

## Consigne à transmettre à Opus

> Lis AGENTS.md, AMELIORATIONS_2026-12-12.md et ROADMAP_2026-12-12_OPUS.md. Commence par OP-01, reproduis les constats sur l’état actuel et poursuis avec OP-02 puis OP-03. Traite chaque cause séparément. Préserve les changements des autres sessions, les contrats et les budgets. Ne baisse aucun seuil et ne supprime aucun cas pour rendre la suite verte. Si une ressource manque, indique laquelle et avance sur les points indépendants. À la fin de cette première étape, livre les correctifs locaux, la matrice P0, les chiffres avant/après et les limites restantes. Ne commite, ne pousse et ne publie rien. Le prochain lot sera OP-04.

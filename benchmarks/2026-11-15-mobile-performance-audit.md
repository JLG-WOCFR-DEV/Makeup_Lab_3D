# Makeup Lab — interface mobile et budget de 30 FPS

Audit du 15 novembre 2026, demandé par l’utilisateur. Cibles retenues après sa réponse : iPhone/Safari et Android/Chrome de milieu de gamme ; modèles exacts à sélectionner pour la recette matérielle.

**Recommandation : une interface mobile dédiée et une qualité adaptative mesurée. La première optimisation concerne le calcul du point touché, notamment les cheveux. La préparation des variantes de rendu explique aussi des pauses ponctuelles.**

Ce travail est un diagnostic et une proposition : aucune modification de l’application ni nouvelle publication. Les changements en cours sur Styles sont préservés.

## 1. Méthode et limites

- Checkout `codex/trousse-pinceaux-3d`, HEAD `3906171`, avec les modifications locales de Styles présentes lors du build. Bundle figé `output/mobile-audit-2026-11-15/dist`, entrée `index-B5y6Srod.js`. Three r186.
- Captures de l’interface actuelle dans le navigateur intégré, à 390 × 844 puis 844 × 390. L’étude existante a été observée ; aucun geste, import ou enregistrement effectué dans ce navigateur.
- Mesures dans Chrome for Testing 156, WebGPU/Metal, profils isolés. Les gestes de diagnostic ne touchent pas l’étude utilisateur.
- Mac Apple M4, 10 cœurs selon le dossier de reprise ; charge moyenne pendant les essais environ 18–23. **Ces essais ne qualifient ni un téléphone ni les objectifs absolus.** Les comparaisons, le comptage des passes et les chemins de code orientent les travaux.
- Une fenêtre de téléphone sur ce Mac mesure une disposition et une charge de pixels, pas le GPU, la mémoire ni la chauffe d’un téléphone. Aucun essai matériel Safari/iPhone ou Android n’a été fait.
- Temps d’image : intervalles `requestAnimationFrame`. La latence de fin GPU vient de `queue.onSubmittedWorkDone()` : elle comprend la file et l’ordonnancement ; **ce n’est pas un chronométrage GPU par passe**. Ni la composition finale du navigateur ni l’écran ne sont chronométrés.
- Variantes de rendu parcourues deux fois ; deuxième passage retenu. Le test de peinture détaillé attend chaque mouvement, donc réduit la cadence des événements sous charge. Il sert à attribuer les coûts CPU, pas à certifier la latence à cadence native.

Build de production réussi. Les deux sondes détaillées se terminent sans erreur de page. Aucun test de non-régression du moteur n’est nécessaire pour cet audit, qui ne change pas le moteur.

## 2. Ce qui ne fonctionne pas sur petit écran

### Étape 1 — choisir un produit en portrait : bloquant

À 390 × 844, le visage occupe 570 px de haut. Le panneau Produits ne conserve que **41 px**, et l’inspecteur **37 px**, pour respectivement 184 et 950 px de contenu dans l’état Teint observé. Les zones défilantes existent, mais leur hauteur les rend peu utilisables.

![Étape Teint en portrait, capture actuelle](../output/mobile-audit-2026-11-15/screens/02-teint.jpg)

La cause est structurelle : `.app-shell` conserve son organisation flex, `.studio-layout` est flexible et a `min-height: 0`, le visage possède un minimum de 570 px, et les deux panneaux défilants se rétractent. Empiler les panneaux du bureau ne suffit pas.

### Étape 2 — régler les cheveux : bloquant

La navigation fonctionne et le visage reste visible, mais les réglages se trouvent dans une mince bande sous le visage. Le rail contient douze étapes guidées plus Rendu ; il faut faire défiler horizontalement pour découvrir la suite.

![Étape Cheveux en portrait](../output/mobile-audit-2026-11-15/screens/03-cheveux.jpg)

Les indications « à droite », le clic droit et Espace appartiennent encore au parcours bureau. Des commandes de vue mesurent moins de 44 px de haut d’après les styles ; les boutons Focus mobiles sont également à revoir. Les contrôles DialKit possèdent déjà des cibles plus adaptées, à conserver.

### Étape 3 — passer en paysage : inadapté à la faible hauteur

À 844 × 390, la règle de largeur réactive l’organisation du bureau. L’application garde une hauteur minimale de **680 px** et le canevas mesure 559 px de haut : une partie du visage et des commandes se trouve au-delà de l’écran de 390 px. La capture ci-dessous provient du navigateur intégré ; sa partie inférieure vide correspond à la limite de capture de cette surface, pas à une suppression du contenu dans le DOM.

![Vue paysage à faible hauteur](../output/mobile-audit-2026-11-15/screens/04-paysage.jpg)

Les styles ne traitent pas les marges de sécurité de l’écran. La navigation, le clavier virtuel, VoiceOver/TalkBack, le zoom de texte et les gestes natifs restent à tester : les captures ne prouvent pas une conformité d’accessibilité.

## 3. Les saccades : faits et attribution

### 3.1 Le point touché coûte davantage que le dépôt

Peinture sur la joue, même parcours, 84 appels de détection par variante :

| Variante | Détection médiane | Détection p95 | `paintPointer` médian |
| --- | ---: | ---: | ---: |
| Élevé, après le premier geste | 25,1 ms | 31,3 ms | 0,4 ms |
| Sans visage vivant | 19,7 ms | 23,5 ms | 0,3 ms |
| Sans cheveux | 7,5 ms | 8,5 ms | 0,4 ms |
| Graphismes Bas | 13,0 ms | 15,0 ms | 0,4 ms |
| Retour Élevé | 20,4 ms | 24,1 ms | 0,4 ms |

La variation entre les deux références montre le bruit de charge/pose. Elle n’efface pas le poids des cheveux. Le temps du dépôt est ici le temps CPU d’envoi du calcul ; il ne mesure pas son exécution GPU.

Une deuxième sonde attribue 40 rayons fixes par maillage, en grande fenêtre :

| Objet testé | Temps moyen par rayon |
| --- | ---: |
| Fibres du carré court | 21,16 ms |
| Cartes de cette coiffure | 8,84 ms |
| Peau MetaHuman animée | 7,80 ms |
| Autres surfaces | chacune ≤ 0,005 ms |

Ce sont d’autres rayons et une autre taille de fenêtre : ne pas additionner ces valeurs à celles du tableau précédent. Pour cette sonde, les cheveux représentent environ 79 % du temps attribué, les fibres seules environ 56 %.

**Cause vérifiée dans le code :** `Studio.hit()` lance un rayon récursif sur tout l’avatar puis retient le premier résultat. `HairPicker` possède déjà une hiérarchie spatiale, mais parcourt les plages candidates et appelle le raycast natif pour chacune. La peau recalcule les positions morphées des sommets demandés par le raycast. Même en peignant une joue, les cheveux peuvent donc coûter cher.

Priorité : parcours ordonné par distance, bornes plus sélectives, arrêt quand aucun obstacle plus proche ne peut remplacer le résultat, et cache des positions déformées par révision de pose. Garder les trous d’alpha, les mèches devant la peau, les UV et les triangles exacts. Il ne suffit pas d’ignorer les cheveux pour peindre à travers eux.

### 3.2 Les variantes de shaders se préparent encore en cours d’interaction

- Premier dépôt détaillé : **4 pipelines de rendu créés**, correspondant notamment au pinceau visible et à son contour. Deuxième dépôt : zéro nouveau pipeline, mais la détection reste coûteuse.
- Passage de l’état sans cheveux au niveau Bas avec cheveux rétablis : **9 pipelines**, intervalle maximal observé **1 216,6 ms**. Cette transition combine plusieurs changements ; ce n’est pas une mesure isolée du simple bouton Bas.
- Retrait des cheveux : **19 pipelines**, intervalle maximal **283,3 ms** et travail CPU d’image élevé.
- Le code préchauffe les noyaux compute avec `compileComputeAsync()`. Il ne préchauffe pas les variantes visuelles avec `compileAsync()`.

Les appels synchrones natifs `createRenderPipeline()` reviennent presque immédiatement. Ces traces établissent une préparation tardive des variantes, **pas la part exacte du compilateur GPU** dans les pauses. La génération du graphe TSL, les ressources et les changements de passes y contribuent aussi. Un profil CPU et des timestamps GPU sur machine calme doivent départager cette part.

Action : préparer uniquement les variantes du profil retenu et de l’outil sélectionné, après configuration de l’éclairage et des cibles de rendu. Inclure le pinceau, les ombres, le MRT et les passes temporelles ; ne pas considérer un simple `compileAsync(scene, camera)` comme une preuve suffisante pour toute la chaîne. Garder l’ancienne image jusqu’à disponibilité du nouveau rendu. Ne pas compiler toutes les coupes et tous les profils au démarrage.

L’ajout de calque mérite un essai séparé : `swapPaintEngine()` relit le checkpoint, recrée un moteur, préchauffe ses noyaux et reconnecte les matériaux. C’est confirmé par le code, mais **aucun ajout de calque n’a eu lieu dans la séquence détaillée**. Des dispositions de tuiles dans un buffer et des capacités par paliers pourraient éviter ces reconstructions ; chantier à qualifier au bit près.

### 3.3 Les cheveux et l’occlusion coûtent aussi à chaque image

Fenêtre 1920 × 1080, canevas réel **1306 × 959**, DPR 1, deuxième passage, au repos :

| Variante | Dessins/image | Passes/image | Triangles/image | Début image → fin file GPU, médiane |
| --- | ---: | ---: | ---: | ---: |
| Élevé | 29 | 7 | 1 092 813 | 13,4 ms |
| Sans occlusion ambiante | 18 | 5 | 634 655 | 9,0 ms |
| Sans fibres | 23 | 7 | 348 429 | 12,0 ms |
| Sans cheveux | 18 | 4 | 194 776 | 8,7 ms |
| Moyen | 29 | 7 | 834 381 | 13,3 ms |
| Bas | 14 | 5 | 213 311 | 9,2 ms |

Toutes ces variantes atteignent 60 FPS au repos sur ce Mac dans cette courte série. La colonne de droite est une latence de fin de file, pas un temps GPU pur ; les gains ne s’additionnent pas.

L’occlusion ambiante ajoute une pré-passe de normales/profondeur et son calcul, déjà à demi-résolution. Optimiser les surfaces incluses ou réutiliser une profondeur compatible est plus intéressant que réduire seulement le nombre de fibres. La géométrie seule n’explique pas tous les coûts : les pixels de cheveux superposés, leur matériau, les ombres et la stabilisation temporelle comptent aussi.

### 3.4 Les pics doivent être mesurés autrement

Le banc existant, avec mouvements injectés environ toutes les 8 ms, a reproduit une chute pendant la peinture : **13,6 FPS moyens**, p95 **283 ms**, intervalle maximal **2 767 ms**, contre environ 60 FPS au repos et en rotation. 18 gestes ont été créés. Le test de seuil p95 ≤ 33,5 ms échoue comme attendu.

Cette cadence injectée peut surcharger davantage la file qu’un navigateur regroupant les mouvements tactiles réels. Elle constitue un test de stress, pas une mesure de téléphone. Le parcours détaillé, qui attend chaque mouvement, reste vers 57–60 FPS mais révèle un calcul de point de 20–25 ms : il diminue implicitement la fréquence des entrées.

`FrameStats` affiche actuellement le FPS médian et ignore les intervalles ≥ 1 000 ms. **« 60 FPS » ne suffit donc pas à prouver la fluidité.** Enregistrer FPS moyen, p95/p99, proportion d’images > 33,3/50/100 ms, plus longue pause et latence du geste. Compter les pauses de premier affichage séparément, sans les effacer.

### 3.5 Vitiligo, diagnostics et mémoire

- Vitiligo, temps synchrone de `setOptions()` : activation **110,5 ms**, étendue **8,1 ms**, symétrie **51,4 ms**, intensité **0,3 ms**. Le motif partage une texture avec les taches de rousseur ; c’est son calcul ponctuel sur CPU qui mérite un worker, un cache et une seule demande courante. Préserver le masque et le modèle versionné.
- Désactiver temporairement les relectures de diagnostic ou les notifications UI ne réduit pas le coût dominant de la détection dans cette série. Les optimiser reste utile, mais ce ne sont pas les premiers responsables établis ici.
- Chargement de référence local : **53 Mio** de corps de ressources, dont **35,1 Mio de PNG**, 5,8 Mio de JS, 5,3 Mio de GLB. Ces nombres ne mesurent pas le trafic compressé du site en ligne.
- Mémoire après peinture du banc de référence : `performance.memory` environ **418 Mio**, dont tas V8 seul 44 Mio ; ressources estimées par Three environ **410 Mio**. Ce ne sont pas des mesures de mémoire physique résidente et il ne faut pas les additionner comme deux postes indépendants.
- En profil Bas, les fibres sont masquées/réduites ; leurs buffers et les textures restent chargés. Le cache de coiffures garde jusqu’à trois coupes ; l’historique prévoit 64 Mio. Après les variantes en petite fenêtre, Bas reste vers 396 Mio de ressources estimées contre 402 Mio en Élevé. La rétention des variantes participe à ce résultat : mesurer aussi des démarrages directement en Bas.

## 4. Interface proposée

### Choix recommandé : visage permanent et panneau au pouce

En portrait : en-tête compact de 48–52 px, visage occupant la majeure partie de l’écran, bande d’outil actif, puis quatre accès de 48 px minimum : **Personnage · Maquillage · Calques · Rendu**. Les actions Projet (ouvrir, enregistrer, exporter) vont dans un menu clairement nommé.

- **Personnage** contient visage, cheveux, cils, sourcils, bijoux, taches et vitiligo. Les neuf avatars et les seize coupes restent disponibles, chargés à la demande.
- **Maquillage** contient Styles puis les familles de produits. Garder le parcours guidé dans ce panneau, sans exposer treize boutons permanents.
- La bande active montre produit/teinte, pinceau, diamètre et accès à la charge. Un appui ouvre le réglage concerné. Les propriétés avancées restent disponibles dans le panneau.
- Un seul panneau coulissant à la fois, avec trois positions : compact, réglages, galerie presque pleine hauteur. Positionner le visage dans la zone libre ; conserver la taille du canevas pendant l’animation pour éviter de recréer ses cibles et ses historiques à chaque pixel du glissement.
- Choix de coupe/avatar par vignettes, recherche/filtre si utile. Pas de présentoir 3D chargé automatiquement sur mobile ; proposer l’aperçu 3D sur demande. Les présentoirs actuels rendent déjà à la demande : le gain recherché concerne surtout l’initialisation et la mémoire des contextes supplémentaires.
- Annuler/rétablir et avant/après restent accessibles près du canevas. Une commande Vues ouvre Face/¾/Yeux/Lèvres/Cou, plutôt que six boutons toujours visibles.
- Réutiliser les contrôles DialKit et leurs contrats ; ne déplacer ni forme de visage dans les préférences de rendu, ni graphismes dans le projet.

En paysage court : barre d’outils verticale compacte et un panneau latéral, visage dans l’espace restant. Détecter aussi la hauteur et le pointeur tactile, pas seulement `max-width: 800px`. Sur tablette, panneau permanent possible si la largeur utile le permet. Sur ordinateur, préserver l’interface actuelle.

Autre piste viable : une zone visage fixe de 60 % et des outils dans les 40 % restants. Elle est plus simple, mais moins favorable aux gros plans ; la réserver aux petites tablettes ou comme préférence d’accessibilité. Éviter une succession d’écrans où le réglage masque complètement le résultat.

### Interaction tactile complète

Un doigt peint, deux doigts tournent/pincent ; un bouton explicite **Peindre / Observer** aide les débutants. Le code actuel conserve le premier dépôt lorsqu’un deuxième doigt arrive : tester et corriger ce cas avec une transaction de geste/tampon d’intention avant validation. Le stylet garde sa pression et un démarrage immédiat. Aucune annulation globale cachée du dernier geste utilisateur.

Prévoir un mode précision : gros plan sur Yeux/Lèvres et aperçu décalé du point couvert par le doigt. Respecter droitiers/gauchers, cibles de 44–48 px, libellés accessibles, annulation de capture, interruption système, clavier virtuel et changements d’orientation. Appliquer `touch-action` au canevas, conserver le défilement et le zoom de page là où ils sont utiles. Utiliser `100dvh` et les marges `safe-area-inset-*`, sans verrouiller le zoom de texte.

## 5. Budget adaptatif : même produit, plusieurs coûts de rendu

Les trois niveaux existants sont une base : DPR 1 / 1,25 / 1,5, fibres 0 / 60 / 100 %, retrait de l’occlusion et de la peau vivante en Bas. Ils ne changent ni les assets chargés, ni le budget de détection, ni les compilations tardives, et le défaut reste Élevé.

Je propose **Auto (30 FPS)** par défaut sur mobile, plus un plafond manuel Économie / Équilibré / Haute qualité. Auto est un régulateur, pas un quatrième moteur. Détecter les capacités et mesurer une courte séquence après préchauffage ; ne pas assimiler petit écran à petit GPU.

| Budget proposé, à valider | Économie | Équilibré | Haute qualité |
| --- | --- | --- | --- |
| Présentation | 30 FPS | 30 FPS ; 60 si marge durable | 60 si capable ; option 30 |
| Résolution du canevas 3D | échelle adaptative, plafond DPR 1 | plafond DPR 1,25 | plafond DPR 1,5 actuel, ajustable après recette |
| Cheveux | cartes Epic, fibres de silhouette bornées ou zéro | cartes + fibres limitées par taille à l’écran et temps | qualité actuelle, fibres complètes selon zoom |
| Occlusion | retirée ou variante légère préparée | variante légère mesurée | actuelle |
| Ombres de tête | dérivé 512–1024, à comparer | 1024 | 2048 actuel |
| Textures | dérivés 1K/2K selon surface et gros plan | 2K ciblé | sources de qualité actuelle |
| Cache coiffures | coupe active, remplacement contrôlé | 1–2 selon budget | 3 actuel |
| Historique exact en mémoire | point de départ 16 Mio | 32 Mio | 64 Mio actuel |
| Ressources GPU estimées visées | ≤ 192 Mio | ≤ 256 Mio | selon adaptateur et mesure |

Ces plafonds sont **des enveloppes de départ**, pas des garanties universelles de mémoire disponible dans un navigateur. Le chargement simultané ancienne/nouvelle coupe et les checkpoints temporaires doivent entrer dans le budget de pointe. Réduire le cache d’historique affecte le coût de rejeu, pas le journal ni la possibilité d’annuler.

Protéger en priorité la couleur du maquillage, les lèvres/paupières, la silhouette et l’identité de la coiffure. Garder le vitiligo dans tous les profils. Ne pas changer automatiquement la résolution des champs peints, les coefficients matière ou les temps des gestes pour gagner des FPS. Un LOD de visage devra conserver UV0/UV1 et les contraintes de morphologie ; le modèle exact de détection peut rester distinct du maillage affiché.

La compression WebP utilisée pour certains assets du site réduit le transfert ; elle ne rend pas leurs texels compressés en mémoire GPU. Évaluer KTX2/Basis sur des dérivés séparés, avec comparaisons des normales, couvertures, couleurs et reflets. Les textures de données linéaires et l’alpha des cheveux exigent une qualification spécifique ; conserver les originaux de haute qualité.

### Règles du régulateur

- 30 FPS = **33,33 ms par présentation**. Cibles initiales : CPU interaction + orchestration ≤ 6 ms p95, travail GPU peinture + rendu ≤ 22 ms p95, marge restante pour navigateur et fluctuations. CPU et GPU peuvent se chevaucher : mesurer la chaîne complète avant d’attribuer ces enveloppes.
- Mesurer séparément temps CPU, timestamps GPU lorsqu’ils sont disponibles, file d’attente et latence d’entrée. Échantillonner les diagnostics ; ne pas ajouter une synchronisation GPU bloquante à chaque image.
- Si le coût soutenu dépasse environ 30 ms pendant 1–2 s, réduire progressivement un coût disponible. Ne remonter qu’après 8–10 s de marge sous environ 22 ms. Valeurs de départ à ajuster sur appareils ; pas d’oscillation permanente entre variantes.
- Quand le GPU limite : résolution, fibres, ombres/occlusion. Quand le CPU limite : détection, file d’entrées, tâches de préparation. Diminuer la résolution ne répare pas un raycast CPU de 25 ms.
- Préparer les variantes avant la bascule. Ne pas modifier la topologie du pipeline, charger une autre texture ou réallouer les cibles pendant un geste. Conserver le facteur courant pendant ce geste et appliquer les changements coûteux à une frontière sûre.
- Les événements sont mis en file et traités dans l’ordre avec leur horodatage. Mutualiser le travail par pose/image, sans jeter des échantillons ni changer le transfert temporel `finite-brush-v1`. Grouper les notifications d’interface sans perdre l’état final au relâchement.
- Cadencer la présentation 3D à 30 FPS tout en gardant les contrôles réactifs ; conserver le pas physique fixe 30 Hz et les contrats de rejeu. Une scène totalement immobile peut rendre à la demande ; une scène animée continue à son budget. Suspendre hors écran et au passage en arrière-plan.

## 6. Ordre de réalisation conseillé

| Lot | Travail | Taille relative | Critère de sortie |
| --- | --- | --- | --- |
| 1 | Mesures honnêtes + optimisation de la détection peau/cheveux | Moyen | mêmes triangles, UV, occultations et gestes sur corpus de rayons ; coût de détection dans le budget |
| 2 | Préparation du pinceau et des variantes ; worker vitiligo | Moyen | première utilisation et changements sans tâche longue évitable ; retours visuels et champs identiques |
| 3 | Coque mobile, panneau unique, gestes, vues de précision | Moyen à important | parcours entier réalisable en portrait/paysage sans panneau écrasé ni marque involontaire |
| 4 | Auto 30 FPS, profils de ressources, textures et cache | Important | cadence et mémoire stables après 10–15 min sur appareils cibles ; rendu haut conservé |
| 5 | Disposition des calques en données, sans reconstruction par extension | Important | ajout produit/région sans longue pause ; checkpoints et trois backends qualifiés |

Les lots 1–3 apportent le bénéfice le plus direct. Un shader de cheveux plus simple ne suffirait pas à traiter la détection CPU et l’interface.

## 7. Recette avant de promettre « compatible mobile, 30 FPS »

Sur au moins un iPhone ancien encore ciblé, un iPhone récent, un Android de milieu de gamme et un Android puissant : chargement froid/chaud, 10–15 min de session, portrait/paysage, quatre coiffures représentatives dont Afro et longue, changement des neuf avatars, vitiligo, teint continu, lèvres/yeux, estompe, calques, ajout de produit, undo/redo, projet/export, perte/reprise de contexte et retour d’arrière-plan.

Séparer WebGPU et le repli CPU/WebGL2. La sonde compute existe déjà ; ajouter une vérification des limites nécessaires et une allocation de référence. Le repli conserve des fonctionnalités, mais n’a pas été qualifié ici à 30 FPS : il faudra optimiser sa composition/relecture ou définir explicitement les appareils compatibles. Ne pas annoncer « tous les téléphones ».

Acceptation proposée : 30 FPS soutenus, p95 ≤ 35 ms et p99 ≤ 50 ms en interaction après préchauffage ; pas de pauses > 100 ms répétées ; geste → fin GPU p95 ≤ 60 ms et ressenti à l’écran contrôlé ; aucun crash de mémoire, perte de geste ou modification silencieuse du look. Mesurer la première action séparément et viser sa réponse ≤ 100 ms après indication de disponibilité. Ce sont des objectifs, pas des résultats obtenus.

Tester VoiceOver/TalkBack, navigation clavier sur tablette, texte agrandi, cibles tactiles, focus des panneaux, choix de couleur, sélection de fichier et export/partage sur appareil réel. Les sélecteurs de fichiers ne sont pas à répéter via CUA sur ce Mac, conformément aux consignes du projet.

## 8. Preuves, reproduction et sources

- Baseline : `output/mobile-audit-2026-11-15/baseline/baseline-390x844@3.json`.
- Comparaisons : `output/mobile-audit-2026-11-15/diagnostic-390x844.json` et `diagnostic-1920x1080.json`.
- Sonde temporaire, conservée dans `output/` ignoré : `diagnose.mjs`. Les surcharges ne vivent que dans la page de test fermée en fin de passage.
- Build : `PERF_OUT=output/mobile-audit-2026-11-15/dist npx vite build --config scripts/perf-qualification.vite.config.mjs`.
- Serveur temporaire Portly : `node scripts/perf-static-serve.mjs 5395 output/mobile-audit-2026-11-15/dist apps/web-studio/public`.
- Baseline : `PERF_URL=http://127.0.0.1:5395/?step=makeup PERF_OUTPUT=output/mobile-audit-2026-11-15/baseline node scripts/perf-qualification-drive.mjs 390x844@3 --seconds 7 --label baseline`.
- Attribution : `node output/mobile-audit-2026-11-15/diagnose.mjs 390x844`, puis `IDLE_ONLY=1 node output/mobile-audit-2026-11-15/diagnose.mjs 1920x1080`.
- Lancer builds, sondes et serveur via `portly temp`, puis `portly wait`. Une seule page de mesure à la fois. Le serveur de cet audit est arrêté à la fin ; le studio existant est conservé.

Code relu : `style.css`, `workflow-steps.ts`, `studio.ts` (`hit`, `paintPointer`, `inspectGPU`, `swapPaintEngine`), `hair-picking.ts`, `avatar-hair.ts`, `face-motion-rig.ts`, `gpu-paint.ts`, `studio-lighting.ts`, `graphics-quality.ts`, `frame-stats.ts`, `freckle-surface.ts`, `vitiligo.ts`, `CollectionViewer.tsx`, et ADR-001/002/007/008.

Documentation primaire vérifiée le 15 novembre :

- [Three.js — Renderer.compileAsync](https://threejs.org/docs/pages/Renderer.html) : préparation des matériaux et conditions d’éclairage. La disponibilité locale a aussi été vérifiée dans la version installée ; aucune mise à jour de Three n’est nécessaire pour commencer ce chantier.
- [Three.js — KTX2Loader](https://threejs.org/docs/pages/KTX2Loader.html) : transcodage vers les formats compressés pris en charge par le GPU et workers.
- [WebKit — Safari 26](https://webkit.org/blog/17333/webkit-features-in-safari-26-0/) : WebGPU sur iOS/iPadOS ; la présence de l’API ne garantit pas les performances de l’application.
- [Chrome — disponibilité WebGPU](https://web.dev/blog/webgpu-supported-major-browsers) : prise en charge dépendant du système et du GPU, notamment sur Android. Vérifier à l’exécution et sur les appareils retenus.
- [W3C — Pointer Events](https://www.w3.org/TR/pointerevents/) : arbitrage des gestes, capture, annulation et `touch-action`.

Les rapports du 8 et du 10 novembre ont servi à retrouver les bancs et les contraintes. Les captures et tous les nombres présentés dans les tableaux de cet audit proviennent des nouveaux essais du 15 novembre.

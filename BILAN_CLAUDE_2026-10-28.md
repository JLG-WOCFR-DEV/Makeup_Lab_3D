# Makeup Lab 3D — bilan de l’application et des bugs pour Claude

État du **28 octobre 2026**, sur la branche `vague-2-fin`, commit **`4084a86`**. Dossier : `/Volumes/Dev/Code/Makeup_Lab_3D`. Le dépôt était propre au début de cette revue.

Le studio fonctionne et possède désormais un moteur de maquillage, une persistance et un rendu avancés. **Le P0 n’est cependant pas terminé.** Cette revue reproduit trois défauts : effacement concurrent avec l’historique, quantités GPU incorrectes avec l’atlas adaptatif et état « prêt » conservé après une perte GPU. Le build passe ; la suite de tests ne passe pas entièrement dans les conditions de cette session.

Cette passation actualise celle du 24 octobre. Elle livre un diagnostic et des preuves ; aucune correction de production, aucun commit et aucun envoi à Claude n’ont été effectués. L’étude enregistrée a été ouverte en lecture seule et retrouvée à **32 gestes, 20 secondes, en pause**. Aucun Enregistrer, import ou effacement n’a été exécuté sur cette étude. Les reproductions utilisent une instance distincte et des données synthétiques.

## État fonctionnel actuel

| Domaine | Disponible | Limites importantes |
| --- | --- | --- |
| Socle | TypeScript, React 19.3.1, Three.js 0.186.1, Vite 8.3.5. Peinture WebGPU compute et référence CPU, rendue sur WebGPU ou WebGL2. | Application locale ; pas de qualification complète sur plusieurs appareils. |
| Avatars | Canonique MediaPipe et cinq MetaHuman : MakeupNeutral, Vivian, Aoi, Lani, Zuri. Peau, yeux, dents, UV0 natif et UV1 maquillage. | Mapping frontal expérimental, transféré par UV0 ; validation anatomique insuffisante sur les quatre nouveaux visages. |
| Morphologie | Onze réglages symétriques ; annulation séparée ; profil dans les projets `.makeup` v2. | Déformation locale du maillage statique, pas éditeur DNA Epic, rig ou expressions faciales. |
| Produits et régions | Catalogue v2 de **17 produits génériques** ; trousse de 1 à 6 produits, au plus 3 produits de teint. Joues, lèvres, paupières et teint. | Trousse modifiable seulement sur une étude vide ; pas de produits réels calibrés. |
| Matière | Dépôt avec réserve finie et débit temporel ; pigment, liant, véhicule ; séchage ; étalement conservatif ; prélèvement/redépôt et nettoyage de l’estompeur. | Unités UV normalisées, pas de grammes ; pas de calibration physique, gravité ou contact entre lèvres. |
| Optique | Mélange Kubelka–Munk RGB, mode alpha historique, huit ambiances, température, exposition, tone mapping et occlusion ambiante. | Teintes et coefficients non mesurés ; pas de recettes de pigments, mélange spectral, paillettes ou gloss teinté. |
| Peau et yeux | Normale/speculaire Epic, diffusion approchée, translucidité, pores, duvet, cornée réfractive, film lacrymal ; coque d’occlusion et bande humide ajoutées le 28 octobre. | Approximation web ; cils Epic et occlusion de bouche à faire. Coût des nouvelles pièces transparentes non mesuré. |
| Cheveux | **15 coupes** Epic en cartes, chargement à la demande, cache de 3 coupes, teintes, lobes de fibre, ombres d’opacité et flexion légère. Ajustement aux cinq têtes. | Pas de fibres/groom Unreal, simulation physique ni LOD adaptatif ; implantation et silhouette à qualifier sur toutes les combinaisons. |
| Atlas | MakeupLook v0.7 : lèvres/paupières à 2048, joues à 1024, teint à 512. Les anciens looks gardent leurs solveurs et leurs grilles. | Affichage CPU ramené à 1024 ; étalement dense plafonné par la stabilité ; petits interstices entre grilles possibles. |
| Historique et fichiers | Undo/redo asynchrones, cache exact LRU de 64 Mio, projets Float32 sans perte, import ZIP validé dans un worker, sauvegarde volontaire IndexedDB, lecture des anciens formats. | Une seule étude courante par origine ; pas de bibliothèque de projets. Le choix de preset MetaHuman, la coiffure et les réglages de rendu sont hors projet. |
| Interface | Rotation au clic droit/Espace/deux doigts, raccourcis AZERTY, mode focus, surbrillance des zones, galeries et réglages DialKit 2.0.2. | Gestion d’erreur/verrouillage à corriger ci-dessous ; traduction accessible des interrupteurs incomplète. |
| Caméra | Le format de look demeure indépendant de l’avatar. | Pont image/clip puis caméra live MediaPipe non livrés. |

Le découpage du 28 octobre a extrait `studio-types`, `region-masks`, `atlas-preview`, `face-history`, `paint-material`, `replay-scheduler` et `frame-stats`. `Studio` reste l’orchestrateur. Cela améliore la structure sans constituer une refonte complète du moteur.

Sources récentes : [fin de vague 2](benchmarks/2026-10-28-vague-2-fin-rapport.md), [visages](benchmarks/2026-10-27-visages-rapport.md), [densité](benchmarks/2026-10-26-densite-rapport.md), [cheveux](benchmarks/2026-10-26-hair-shading-rapport.md), [DialKit](benchmarks/2026-10-26-dialkit-rapport.md). Les qualifications rapportées dans ces documents sont historiques ; les contrôles frais de cette revue sont détaillés ci-dessous.

## Bugs reproduits

Les priorités ci-dessous sont celles de la revue : P1 à traiter avant de poursuivre les fonctionnalités ; P2 à corriger dans le prochain lot de fiabilisation. Les preuves chiffrées sont dans [bilan-bugs.json](benchmarks/2026-10-28-bilan-bugs.json).

### B1 — P1 — Effacer pendant un rejeu fait réapparaître les gestes

**Résultat reproduit sur WebGPU compute et CPU/WebGL2 :** une étude de 6 gestes passe à 0 après `clear()`, puis revient à **5 gestes** lorsque l’annulation commencée avant l’effacement se termine. `busy` était bien `true` lors de l’effacement.

Reproduction :

1. Charger une étude synthétique avec plusieurs gestes.
2. Déclencher Annuler, ce qui prépare le moteur de remplacement de façon asynchrone.
3. Pendant le calcul, utiliser « Effacer tous les gestes ».
4. Le calcul se termine et réinstalle son journal antérieur à l’effacement.

La preuve appelle directement les mêmes méthodes du Studio pour atteindre précisément l’intervalle de concurrence ; elle ne dépend pas de la vitesse d’un clic humain. Le chemin UI est accessible : le bouton d’effacement n’est désactivé que si `canUndo` et `canRedo` sont faux, sans condition `ready`/`busy`.

**Cause :** `Studio.clear()` ne respecte pas `ioLocks`. `replaceFlowJournal()` réinstalle ensuite sa copie du look. Fichiers : `apps/web-studio/src/studio.ts` lignes 590–600 et méthode `replaceFlowJournal()` à partir de la ligne 646 ; `StudioInspector.tsx` ligne 33 ; `App.tsx` ligne 136.

**Correction attendue :** protéger l’opération au niveau Studio et désactiver le bouton pendant toute opération incompatible. Si l’effacement doit interrompre un rejeu, prévoir une invalidation explicite du résultat asynchrone. Examiner aussi l’avance de simulation et la capture/import, qui utilisent le même verrou. Ces variantes ne sont pas reproduites dans ce bilan.

**Recette :** effacement tenté pendant undo/redo, avance de temps et IO ; aucune résurrection de gestes, aucune divergence look/champs, message UI fidèle à l’opération réellement effectuée. Préserver les tests d’historique bit pour bit.

### B2 — P2 — Les diagnostics GPU utilisent la mauvaise aire pour l’atlas adaptatif

**Résultat reproduit sur un vrai Studio WebGPU, look v0.7 :**

| Région peinte seule | Quantité rapportée | Intégrale calculée depuis le checkpoint et ses résolutions | Rapport |
| --- | ---: | ---: | ---: |
| Lèvre supérieure, 2048 | 0,0000759290128418 | 0,0000189822532104 | **4** |
| Teint, 512 | 0,00000381106267949 | 0,0000152442507180 | **0,25** |

La relecture GPU était terminée dans les deux cas. Il ne s’agit pas d’un snapshot périmé. Les quantités sont des intégrales UV normalisées.

**Cause :** `inspectGPU()` divise l’ensemble du tampon par `ATLAS.width²`, soit 1024², via `sumMaterial(materials, ATLAS.width)` puis le calcul de `snapshot.mass`. Les tuiles ont pourtant leurs propres résolutions. `PaintAtlas.materialTotals()` et `mass()` regroupent déjà correctement les cellules par résolution côté CPU.

Fichiers : `apps/web-studio/src/studio.ts` lignes 432–441 ; `packages/paint-engine/src/atlas.ts` lignes 216–239 ; `packages/paint-engine/src/layout.ts`. Les canaux de matière alimentent aussi l’interface `StudioDiagnostics.tsx`.

**Portée :** erreur de diagnostics et d’export de mesures. Cette reproduction ne démontre pas une erreur dans les champs peints, les transferts ou la conservation du solveur : ne pas modifier les coefficients physiques pour « corriger » ces chiffres. Le même facteur est prévisible sur les paupières à 2048, mais seules la lèvre supérieure et la zone teint ont été mesurées ici.

**Correction attendue :** intégrer les valeurs par tuile/résolution, garder l’arithmétique historique pour les looks uniformes, puis comparer diagnostics CPU/GPU sur une étude mixte teint/joues/lèvres/paupières.

### B3 — P1 — Après perte GPU, le studio reste marqué prêt

La destruction du device de l’instance de test produit bien le message « Connexion au GPU perdue… », mais le snapshot conserve **`ready: true`, `busy: false`**. La condition utilisée dans App, `snapshot.ready && !snapshot.busy`, reste donc vraie.

**Cause :** `fail()` arrête le rendu et renseigne `error` sans invalider `ready`. App n’intègre pas `error` à son état de disponibilité. Certains appels du Studio protègent explicitement les erreurs, mais ce n’est pas uniforme ; les contrôles dépendant de `ready` continuent à se présenter comme disponibles.

Fichiers : `apps/web-studio/src/studio.ts` ligne 798, `App.tsx` ligne 150, `ProjectFiles.tsx`. La perte réelle et l’état fautif sont reproduits dans le harness ; l’activation des contrôles découle de leur condition dans le code. Aucun clic d’enregistrement après perte n’a été tenté sur l’étude utilisateur.

**Correction attendue :** distinguer clairement le rendu utilisable de la possibilité d’exporter le journal. Conserver l’export Gestes JSON après perte ; bloquer les mutations et captures qui exigent un moteur valide. Vérifier également les pertes survenant pendant un rejeu/changement d’avatar pour éviter qu’un `finally` réactive l’interface.

**Recette :** device lost réel sur une instance jetable ; message visible, JSON exportable, autres actions incompatibles désactivées et sans mutation du look. Une simple vérification de la présence du message d’erreur ne suffit pas.

## Vérifications du 28 octobre

| Vérification | Résultat frais | Preuve |
| --- | --- | --- |
| TypeScript et build | **Réussis**. Chunk principal 1 955,12 kB minifié, 557,92 kB gzip ; avertissement Vite sur la taille. | [Build et tests](benchmarks/2026-10-28-bilan-build-tests.log), Portly `tmp_3f72e616` |
| Suite complète, un worker | **184/186 réussis**, 25/26 fichiers réussis. Deux délais de 5 s dépassés : largeur et longueur du visage. | Même log ; durée Vitest 100,52 s |
| Relance isolée de la morphologie | **9/17 réussis**, huit dépassements de 5 s sur d’autres paramètres. Pas de timeout augmenté. | [Relance morphologie](benchmarks/2026-10-28-bilan-morphologie.log), Portly `tmp_a2a074db` ; durée Vitest 89,80 s |
| React Doctor 0.9.18 local | **1 erreur statique, 9 avertissements**, six fichiers ; aucun score distant demandé. | [Diagnostic JSON](benchmarks/2026-10-28-bilan-react-doctor.json), Portly `tmp_bc3179cc` |
| Ouverture de l’application | Canonique WebGPU affiché, étude restaurée en pause : 32 gestes à 20 s ; aucun avertissement/erreur console relevé dans cet onglet à l’inspection. | Inspection du navigateur intégré ; aucun Enregistrer |
| Preuves ciblées | B1 reproduit sur WebGPU et WebGL2 ; B2/B3 sur WebGPU. | [Harness](scripts/bilan-claude-proof.html), [résultats](benchmarks/2026-10-28-bilan-bugs.json) |

Les échecs de morphologie sont **des dépassements de temps, pas des assertions montrant une géométrie fausse**. Leur variation entre les deux exécutions suggère une sensibilité aux conditions de charge, sans établir sa cause. Plusieurs autres projets tournaient sur la machine. Profiler séparément la déformation et les comparaisons de grands tableaux dans `tests/face-shape.test.ts:41–47`, puis reproduire dans des conditions contrôlées. Ne pas publier « 186 tests passent » sur la base du rapport antérieur du même jour.

Le harness utilise Chromium intégré 156, Apple Metal, un canvas de 640 × 480, DPR 1. **Ce n’est pas un benchmark 1080p.** La matrice récente complète GPU/CPU/visages/coiffures n’a pas été rejouée dans cette revue.

## Diagnostics secondaires et dette

- **React Doctor, erreur :** mutation de `latest.current` pendant le rendu dans `App.tsx:151` (`no-ref-current-in-render`). Le risque signalé concerne les rendus React rejoués/abandonnés ; aucun dysfonctionnement utilisateur précis n’est reproduit ici. Corriger sans casser la fraîcheur des raccourcis ni la répétition du clavier.
- **Complexité :** App atteint une complexité cyclomatique de 40 ; `RenderDials` est également signalé. Ce sont des points de maintenance, pas dix bugs utilisateurs supplémentaires.
- **Autres avertissements :** état `viewAngle` non affiché, gestion du clic du dialogue, recherche linéaire de petites listes et assertions non nulles après `find`. À trier selon les invariants réels. Le dialogue possède déjà des boutons Fermer et la fermeture par Échap : le diagnostic automatique ne prouve pas à lui seul une absence d’accès clavier.
- **Chargement séquentiel des cheveux :** deux avertissements `async-await-in-loop` sont intentionnels pour borner la mémoire. Ne pas les remplacer mécaniquement par un chargement parallèle de toutes les coupes.
- **Traduction accessible :** DialKit montre Oui/Non via CSS mais expose encore Off/On dans l’arbre d’accessibilité. Constat visible dans le studio et déjà documenté le 26 octobre. Priorité basse ; traduire le nom accessible sans détériorer les contrôles clavier ni les cibles de 44 px.
- **Documentation périmée :** `PREPARATION.md`, `PASSATION_CLAUDE_2026-10-24.md` et plusieurs sections de `RUNTIME.md` parlent encore de fonctions absentes alors qu’elles existent. Exemples : trois coiffures au lieu de quinze, catalogue v1 au lieu de v2, cache d’historique à faire, absence de cornée/duvet. Le rapport « fin de vague 2 » ne signifie pas que toutes les ambitions cheveux AAA ou la recette P0 sont acquises.

## Travail restant avant de déclarer le P0 terminé

1. **Fiabiliser les transitions d’état** : B1 et B3, puis B2 pour retrouver des mesures fiables. Revalider sauvegarde/import/historique et perte GPU avec les formats actuels.
2. **Achever la recette anatomique** : peinture réelle des paupières, du teint, des lèvres et des joues sur les cinq visages ; face/profil/gros plan ; formes extrêmes ; coutures et frontières de densité. Le transfert UV1 correct structurellement ne garantit pas un placement anatomique correct sur chaque visage.
3. **Publier la qualification des performances** : scène fixe, 1080p, séquence prolongée, FPS médiane/1 % low, latence pinceau P95, temps CPU/GPU, mémoire et temps de chargement. Le cahier vise 60 FPS médiane, 1 % low ≥ 40 et retour pinceau ≤ 50 ms P95 : ce sont toujours des objectifs. Profils Éco/Standard/Ultra et textures compressées restent à traiter.
4. **Compléter les fonctions Must** : choix d’applicateurs réellement différenciés et gestion complète des calques (ajout/opacité), au-delà du masquage déjà disponible. Faire une matrice de conformité F-001 à F-010 et des tests T-001 à T-020.
5. **Qualifier le réalisme** : références peau/produits et carnations, calibration couleur, cils et bouche, limites de la composition en mélange intime. Les expressions, fibres réelles et dynamique des mèches restent des développements supplémentaires.
6. **Construire le pont image/clip**, puis préparer la caméra live P1, avec le même look portable et des médias explicitement autorisés.

Référence de recette : [plan de tests](02_DOSSIER_TECHNIQUE/04_PLAN_DE_TESTS.md) et [cahier technique](02_DOSSIER_TECHNIQUE/01_CAHIER_DES_CHARGES_TECHNIQUE.md). Le nombre de fonctions visibles ou de tests unitaires réussis ne remplace pas les critères GO/no-go du cahier.

## Reprise conseillée à Claude

Lire `AGENTS.md`, ce bilan, les ADR/contrats dans `02_DOSSIER_TECHNIQUE`, puis les rapports récents liés plus haut. Commencer par les trois reproductions, puis proposer un correctif minimal par problème avec sa vérification. Garder séparés les défauts reproduits, les alertes statiques et les fonctionnalités encore absentes.

Le serveur existant est `Makeup Lab/studio`, [studio local](http://127.0.0.1:5194/). Réutiliser Portly, avec le CLI `/Applications/Portly.app/Contents/Resources/portly-cli`. La preuve isolée s’ouvre à [cette adresse locale](http://127.0.0.1:5194/@fs/Volumes/Dev/Code/Makeup_Lab_3D/scripts/bilan-claude-proof.html), ou avec `?backend=webgl`. Elle détruit uniquement le device WebGPU de sa propre instance à la fin du cas B3 ; ne pas transposer ce geste dans la page de travail.

Contraintes à conserver :

- Aucune modification de l’étude courante pour tester. Les harness restent isolés ; jamais remplacer `current` dans IndexedDB.
- Aucun changement silencieux des modèles/coefficients versionnés ni des looks historiques. Les égalités bit pour bit restent obligatoires pour les checkpoints et l’historique.
- UV0 peau inchangé ; UV1 look avec la conversion glTF de V ; transfert des presets par slot/UV0, pas par indices ; convention de normale Epic `(1, -1)` inchangée.
- Look, profil morphologique, rendu et choix d’assets restent séparés. Les nouveaux contrôles de rendu passent par `RenderDials.tsx`, sans persistance DialKit ni import CSS qui déclenche Google Fonts.
- Assets Epic, dérivés et captures restent ignorés par git. Conserver Unreal et ses caches volumineux sur `/Volumes/Dev`. Pas de nouvelle requête Epic nécessaire pour corriger ces bugs.
- Travailler sur une branche ; ne committer/pousser que sur demande. Préserver l’archive reçue et les autres travaux présents dans le dossier.

Cette revue ajoute seulement le présent bilan, les logs/JSON de preuve et le harness isolé. Les fichiers de production sont inchangés.

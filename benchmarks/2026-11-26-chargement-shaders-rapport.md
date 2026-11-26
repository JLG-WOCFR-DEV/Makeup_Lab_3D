# Chargement et compilation des shaders — 26 novembre 2026

Demande : réduire le temps de chargement et de compilation des shaders. Référence `94dc238` (+ rapport `633b9f8`), branche `t3/optimize-shader-loading`.

## Méthode

`scripts/load-shaders-drive.mjs` : bundles de production figés (référence et nouveau), servis en local par Portly, Chrome for Testing sans écran, WebGPU, 1440 × 900 @1,5, visage Neutre, trousse par défaut, profil vierge, variantes alternées, médianes de trois passages. Il relève la chronologie, les tâches longues, le voile « Préparation du rendu », chaque module WGSL et chaque pipeline (création, fin de compilation, **premier usage par un rendu**), l'attente de la file GPU, les envois de textures, puis dix actions.

Trois états de cache, à ne pas confondre :

- `CACHE=cold` : première visite. Le cache Metal du système (2,5 Go, partagé avec les autres sessions, jamais effacé) survit à un profil vierge et masque les compilations : le pilote ajoute donc à chaque shader un sel, le même pour toute la session, pour que deux shaders identiques le restent.
- `CACHE=fresh` : profil vierge, cache du système chaud.
- `CACHE=warm` : second passage du même profil jetable.

Charge du Mac : 3,6 à 5,6 pendant la première série complète, 4,5 à 9,5 pendant la série finale ci-dessous (d'autres sessions tournaient). Au-delà de 4, les durées absolues sont indicatives ; les écarts alternés sont stables entre les deux séries.

## Constat sur la référence

| Chargement, à froid | |
| --- | ---: |
| Page → studio lancé | 0,3 s |
| Assets, géométrie, coiffure, sourcils, morphologie (fil principal saturé) | 0,3 → 3,1 s |
| Voile « Préparation du rendu », en deux fois | 8,3 s |
| Interactif | 11,7 s |

Le réseau local ne compte pas (30 Mio). Le temps est pris par la compilation Metal : 113 pipelines créés, 1,8 Mo de WGSL, dont **48 jamais utilisés** (884 Ko) et **38 doublons**. Seuls 43 étaient utiles.

1. **La précompilation ne servait pas.** `StudioLighting.prepare()` compilait la pré-passe d'occlusion hors de son imbrication réelle (elle est rendue depuis la passe principale, à une autre profondeur d'appel et avec son contexte). Aucun de ses 13 pipelines n'était repris ; le premier rendu les recompilait tous, de façon synchrone. Un contournement hérité de Three 0.186 donnait aussi un autre nœud de contexte à la passe principale.
2. **Clé d'environnement périmée.** Three mémorise la clé lumières/ombres par numéro d'appel ; la carte d'opacité des cheveux, rendue sans lumières juste avant, la faussait. Tous les objets de rendu étaient reconstruits au premier rendu.
3. **GTAO reconstruit une trentaine de fois** : `GTAONode.setup()` marque son matériau à reconstruire pour chaque matériau qui lit l'occlusion.
4. **Peau compilée deux fois** (61 et 70 Ko) : Three construit une fonction TSL à son premier usage dans un ordre, puis l'émet dans un autre. Le shader de peau, premier à utiliser les bruits des pores, changeait de texte à sa deuxième génération.
5. **Seconde préparation au chargement** : la trousse mémorisée remplaçait le moteur de peinture juste après l'initialisation et reliait le matériau de peau, donc un second voile.
6. Avant tout affichage : 21 schémas de look compilés par Ajv à l'import (environ 0,13 s).

## Corrections

- `studio-lighting.ts` : chaque passe est précompilée à sa profondeur d'appel réelle, relevée à chaque rendu ; numéro d'appel avancé avant la compilation ; ni pré-passe ni occlusion rendues pendant la compilation ; la pré-passe garde le contexte du moteur (elle lisait l'occlusion qu'elle sert à calculer, sans effet sur la normale et la profondeur écrites) ; GTAO construit une seule fois ; fibres et objets transparents exclus de la précompilation de la pré-passe, comme au rendu.
- `skin-shading.ts`, `primeSkinNoise()` : un matériau minuscule construit les bruits des pores avant la peau, en parallèle du chargement. Le texte de la peau est alors celui que la référence utilisait après sa recompilation.
- `studio.ts` : à l'ouverture d'une étude ou d'une trousse, le nouveau moteur reprend les nœuds du précédent (`takeOver`), comme pour annuler et rétablir. Plus de second voile.
- `packages/domain/src/index.ts` : chaque schéma de look se compile à son premier usage.

Aucune constante versionnée, aucun format, aucun asset, aucune préférence ni dépendance modifiés.

## Résultats (médianes, série finale)

| Chargement → interactif | Référence | Après |
| --- | ---: | ---: |
| À froid (`cold`) | 11,7 s (11,3–12,1) | 7,1 s (7,0–7,1) |
| Profil vierge, système chaud (`fresh`) | 4,4 s | 3,5 s |
| Second passage (`warm`) | 4,3 s | 3,6 s (2 passages) |
| Voile, à froid | 8,3 s en deux fois | 3,7 s en une fois |
| Voile, `fresh` / `warm` | 1,2 / 1,2 s | 0,7 / 0,6 s |
| Pipelines créés / jamais utilisés / doublons | 113 / 48 / 38 | 62 / 19 / 4 |
| WGSL généré au chargement | 1,58 Mo | 0,74 Mo |
| Tâches longues, à froid | 3,6 s | 3,1 s |

Les 19 « jamais utilisés » restants : 16 noyaux de calcul pas encore appelés, deux mipmaps de Three, le matériau d'amorce (12 Ko, compilé en arrière-plan).

| Action | Référence, froid / fresh / warm | Après |
| --- | ---: | ---: |
| Changer de coupe, voile | 1,8 / 1,4 / 0,8 s | 1,1 / 0,4 / 0,4 s |
| Changer de coupe, total | 3,0 / 2,6 / 1,9 s | 2,2 / 1,5 / 1,5 s |
| Changer de visage, voile | 1,3 / 0,7 / 0,7 s | 0,9 / 0,5 / 0,6 s |
| Changer de visage, total | 4,2 / 3,6 / 3,6 s | 3,5 / 3,3 / 3,2 s |
| Changer d'ambiance | 0,12 s | 0,12 s |
| Survol (première zone), nouvelle zone | 0,13 s, 0,1–0,35 s | inchangé |
| Premier appui, outil, produit | aucune attente | inchangé |
| Annuler, rétablir | 0,06–0,1 s, sans voile | inchangé |

Autres mesures : soft glam, navigation → interactif 7,4 → 6,5–6,8 s (charge 4 à 5), le second voile disparaît ; mise en page mobile (niveau Auto, un passage) et WebGL2 (deux passages, 4,5 → 4,2 s) sans erreur.

## Identité

- Pixels, `perf-made-up-pixels.mjs`, référence contre nouveau, 495 444 pixels, de face et sur les yeux : **0** sans cheveux (soft glam, occlusion active) ; **0** avec le carré court, phase des mèches fixée (`HAIR_PHASE`, ajouté au pilote) ; **0** avec carré court, occlusion coupée et ambiance Rembrandt.
- Long lisse (coupe changée en cours de session) : la référence diffère d'elle-même d'un passage à l'autre (jusqu'à 25 à 56 sur 255) ; le nouveau est identique à lui-même (0) et s'écarte de la référence de moins que ce plancher. Non concluant au pixel.
- Champs : mêmes empreintes SHA de quantité, matière et réserve d'outil après ouverture du soft glam et du smoky.
- Peinture GPU = CPU : `gpu-paint.ts` et les bancs de qualification ne sont pas touchés ; non relancés.
- Tests : `npm test -- --maxWorkers=1`, 1 815 réussis ; les 18 autres lisaient des fichiers locaux ignorés absents du worktree (`assets-source/`, `output/playwright/`) et passent une fois ces dossiers liés (48 sur 48). `tests/zz-probe-lips.test.ts` n'existe pas dans ce worktree. TypeScript sans erreur.
- Zéro erreur de console ou GPU sur tous les passages.

## Pistes vérifiées et écartées

- **Compilations en parallèle** : Three lance déjà jusqu'à 16 pipelines asynchrones. Les deux passes restent compilées l'une après l'autre : l'état de précompilation de Three n'est pas réentrant.
- **Variantes d'autres modèles de cheveux, passes inactives** : aucune au chargement, tout pipeline de matériau créé est utilisé. Le niveau Auto prépare exprès sa seconde variante d'occlusion.
- **Visage avant la coiffure** : non fait. La coiffure demanderait ensuite sa propre préparation, qui masque le canevas ; il faudrait d'abord une préparation sans voile.
- **Pré-passe allégée** : ses shaders gardent tout le code d'éclairage (61 Ko pour la peau) alors qu'elle n'écrit que la normale. Un matériau réduit changerait `ao-prepass-v1` et demande une requalification au pixel (couverture des cartes de cheveux).
- **Morphologie en parallèle de la compilation** (`FaceShape.warmup()`, 0,5 s avant le voile) : non fait, AGENTS.md la demande avant présentation ; gain attendu à froid seulement.
- **Découpage du code, préchargements** : non traités. Le code principal (2,56 Mo) n'a pas changé de taille ; un second moteur WebGL (visionneuse des collections, 346 Ko) est chargé au démarrage. Le réseau local ne permet pas d'en mesurer le gain.
- **Décodage** : déjà hors du fil principal ; 0,33 s d'envois de textures sur le fil principal, 575 Mo de pixels.

## Limites

- Une machine, un visage, réseau local ; le Site public n'est ni touché ni mesuré. « À froid » est simulé par le sel : une vraie première visite ajoute le téléchargement et le cache de Dawn.
- Charge du Mac au-dessus de 4 pendant la série finale. Le second passage `warm` du nouveau n'a que deux mesures (lot interrompu à sa limite de durée).
- La précompilation dépend d'un état privé de Three (`_callDepth`, clé d'environnement par numéro d'appel). Une mise à jour peut la rendre inutile sans rien casser : relancer le pilote et lire « jamaisUtilisés ».
- Le voile reste pour : coupe, visage, cils, sourcils, vue, qualité des cheveux, peau, yeux, occlusion, tone mapping, niveau graphique.
- Avant le voile, 3 s de fil principal (coiffure 0,7 s, sourcils 0,3 s, morphologie 0,5 s) ne sont pas réduites.

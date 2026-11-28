# Démarrage progressif — 28 novembre 2026

Demande : passer sous 4 s au démarrage à froid avec la seule piste qui ne change pas l'image finale, la **présentation progressive**. Le visage s'affiche dès qu'il est prêt, puis la coiffure, les sourcils et le préchauffage morphologique arrivent ensuite, sans voile ni saut de cadrage. Référence : `9d0ed94` (avec `startup-overlap-v1`).

**Résultat : sur le bundle final, le premier visage s'affiche à froid en 4,2 à 4,7 s, contre 8,7 à 8,9 s pour la référence, sous une charge de 49 à 60.** Avec cette charge, les mesures ne qualifient pas la cible de 4 s, et je ne peux pas dire que le premier visage passe sous 4 s. Sur le cache Metal du système (`CACHE=fresh`), il s'affiche en 1,7 s, contre 4,8 s pour la référence. L'image finale est identique au pixel près. Le studio complet devient interactif à peu près au même moment qu'avant.

## Fonctionnement (`startup-progressive-v1`)

1. `loadAvatarSurface(…, deferred = true)` (seulement depuis `Studio.init()`) rend la surface sans coiffure, sans sourcils et sans préchauffage morphologique. Peau, yeux, dents, cils, cou, visage vivant et bijoux sont chargés comme avant.
2. `adoptSurface(surface, true)` applique le **profil enregistré** avant la première image. Si le profil est déformé, `FaceShape.apply()` prépare ses champs de manière synchrone : la forme est juste dès la première image. Le préchauffage par tranches n'est qu'une optimisation.
3. Première préparation des shaders (avec le voile), puis `ready` et la boucle de rendu. **Premier visage.**
4. `completeStartup()` conserve l'image affichée (`.stage-retained`, l'image de transition des changements de coupe) et suspend les images du studio. Il appelle ensuite `AvatarSurface.completeLoading()`, qui enchaîne **dans l'ordre** la coiffure mémorisée, les sourcils, puis `warmupMorphology()`. Le petit bandeau « Coiffure et sourcils en préparation… » s'affiche pendant ce temps.
5. Une seule nouvelle préparation des shaders compile les cartes de cheveux, les fibres et les sourcils. L'image conservée est ensuite retirée : la coiffure apparaît avec le même cadrage. **Studio complet.**

Pendant les étapes 4 et 5 :

- `startupPending` rend `canMutate()` faux et `snapshot.interactive` faux. Aucun geste ne peut se poser sur un état incomplet ; une action refusée affiche « Le personnage termine sa préparation ».
- `hairLoading` et `browLoading` sont vrais, pour que les anciens bancs qui attendent la coiffure ne partent pas trop tôt.

`switchAvatar()` et tous les harness qui appellent `loadAvatarSurface()` sans `deferred` gardent le chargement complet d'avant.

### Passe principale fixée dès la première image

Le premier essai affichait le visage à 4,3–4,5 s, mais toute la scène se recompilait à l'arrivée de la coiffure : 59 pipelines au lieu de 46, 98 modules WGSL au lieu de 74, et un doublon. La cause : la passe principale ajoute un MRT (`hairMask`, filtre temporel des cheveux) dès qu'une mèche est affichée. Chaque matériau change donc de sortie, y compris le fond.

Le studio active maintenant ce filtre dès la première image quand une coiffure est attendue (`awaitedHair` dans `renderHairShadow()`). Sans mèche affichée, le masque est nul. À l'arrivée de la coiffure, `StudioLighting.resetHairTemporal()` vide l'histoire, comme au premier affichage d'une coiffure dans le chargement complet. Sans cette remise à zéro, l'image finale différait de 63/255 avec le carré court.

Résultat : 46 pipelines créés au chargement comme la référence, 4 jamais utilisés, 0 doublon. La seconde préparation ne compile plus que les 9 pipelines des cheveux et des sourcils.

### Carte du cuir chevelu provisoire

Même après la remise à zéro, l'image finale avec le carré court différait encore de 63/255 sur 2 393 pixels, à la lisière. La comparaison des WGSL a montré que seul le fragment de la peau changeait. Compilée avant l'arrivée de la coiffure, la peau lisait la carte du cuir chevelu par `textureLoad` (lecture au plus proche), parce que la texture provisoire 1 × 1 de `hair-scalp.ts` était en `NearestFilter`. La référence la lisait par `textureSample` (filtrage linéaire), avec la vraie carte déjà présente à la compilation. Three choisit cette lecture d'après le filtre vu à la compilation, et ne recompile pas quand la texture change.

La texture provisoire a maintenant le même filtrage linéaire que `scalpTexture()`. Sans coiffure, sa lecture est multipliée par `enabled = 0` : l'image sans coiffure ne change pas. Ce défaut existait déjà sans le démarrage progressif : une session ouverte sans coiffure, puis passée à une coupe, gardait la lecture au plus proche.

## Mesures (`scripts/load-shaders-drive.mjs`, `CACHE=cold`, `SCENARIOS=load`, alterné)

Protocole inchangé : Chrome for Testing sans écran, WebGPU compute, 1 440 × 900 à 1,5, profil vierge, sel WGSL. « Premier visage » = jalon `visage` (canevas visible ou image conservée). « Studio complet » = jalon `interactif` (`canMutate()`, sans voile dans la seconde qui suit).

Bundle final (`ROUNDS=2`) :

| Passage | Charge (réf. / var.) | Référence : visage / complet | Variante : visage / complet | Écart visage | Écart complet |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1 (réf. puis var.) | 49,0 / 53,4 | 8,68 / 8,75 s | 4,66 / 9,95 s | −4,0 s | +1,2 s |
| 2 (var. puis réf.) | 59,5 / 60,2 | 8,92 / 8,96 s | 4,20 / 9,13 s | −4,7 s | +0,2 s |

Série précédente (`ROUNDS=3`), avant la correction de la carte du cuir chevelu décrite plus bas. Les pipelines et les durées sont les mêmes :

| Passage | Charge | Référence : visage / complet | Variante : visage / complet | Écart visage | Écart complet |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1 (réf. puis var.) | 38,2 / 37,0 | 11,99 / 12,05 s | 5,04 / 11,93 s | −6,9 s | −0,1 s |
| 2 (var. puis réf.) | 35,4 / 37,5 | 9,85 / 9,89 s | 5,09 / 10,34 s | −4,8 s | +0,4 s |
| 3 (réf. puis var.) | 38,2 / 41,4 | 9,47 / 9,51 s | 5,88 / 12,16 s | −3,6 s | +2,7 s |

- Le voile de la première préparation passe de 4,6–6,0 s à 2,9–4,0 s : la coiffure et les sourcils ne sont plus compilés avant le premier visage.
- L'image conservée couvre ensuite 4,9 à 6,8 s : chargement de la coiffure et des sourcils, préchauffage, puis seconde préparation.
- Le studio complet n'est pas plus rapide. Il fait le même travail, en partie après la première image au lieu de le faire pendant l'ouverture du moteur de rendu. L'écart sur le temps complet (−0,1 à +2,7 s) est du même ordre que le bruit à cette charge.
- Premier essai, avant la correction du MRT (charge 17,5 à 21,2) : visage 4,48 / 4,33 s contre 9,42 / 7,89 s, complet 9,71 / 9,46 s contre 9,48 / 7,92 s.
- `CACHE=fresh` (cache Metal du système déjà rempli), bundle final : visage 1,70 s, complet 5,17 s, contre 4,76 / 4,85 s pour la référence.
- Contrôle `MAX_UNUSED_STARTUP_PIPELINES=19` : réussi à chaque passage. On compte 46 pipelines (732 Ko), dont 4 inutilisés et aucun doublon, comme pour la référence. En `CACHE=fresh`, les jeux de WGSL de la référence et de la variante sont identiques, module par module.

**Sur la cible de 4 s :** la charge du Mac est restée entre 15 et 60 pendant toute la session. Au-delà de 4, les durées absolues ne qualifient rien. Sur le bundle final, les écarts alternés montrent un gain de 4,0 à 4,7 s sur le premier visage, et de 3,6 à 6,9 s sur la série précédente. Le chemin restant jusqu'au premier visage est le démarrage du moteur WebGPU et des noyaux de peinture, puis la construction TSL et la compilation Metal de la peau, des yeux et de l'occlusion. Il doit être remesuré sur un Mac au calme.

## Identité

`perf-made-up-pixels.mjs`, soft glam, de face et sur les yeux, 1 265 936 pixels par vue :

- sans coiffure : **0/255** sur les deux vues ;
- avec le carré court (`HAIR_PHASE=3`) : **0/255** sur les deux vues, après les deux corrections ci-dessus (63/255 et 3/255 avant).

Le plancher référence contre référence vaut 0 dans les deux cas. Les champs ne sont pas touchés : le moteur de peinture, le look et le rejeu ne changent pas. L'exemple est chargé après la fin du démarrage, comme avant.

## Session

`load-shaders-drive.mjs` complet (`CACHE=fresh`, charge 44 à 53, variante intermédiaire avec MRT fixé) : survol, appui, nouvelle zone (lèvre inférieure, un calque), outil, produit, ambiance, annuler, rétablir, coupe (vers `long-straight`, 1,2 s d'image conservée) et visage (vers Vivian puis retour) s'enchaînent sans voile et sans erreur de console ni de GPU. Comme dans le rapport du démarrage à froid, le tracé synthétique de l'appui tombe hors du visage dans cette mise en page (0 geste) ; ce n'est pas une régression.

## Limites et suite

- Une étude restaurée ou un exemple (`?example=`) s'ouvre toujours après la fin du démarrage. App attend `init()`, qui attend la finition. Son maquillage n'est donc pas dans la première image. Ouvrir le projet pendant la finition demanderait de lever le verrou de mutation pour le seul `loadProject()`.
- Pendant la finition, l'image est figée : ni visage vivant, ni rotation. C'est voulu, puisque l'interface n'est pas encore interactive.
- Pistes restantes pour le premier visage, toutes hors du périmètre « image finale identique » : première image sans occlusion, puis montée en qualité, `ao-prepass-v2` et textures compressées.

## Fichiers

- `apps/web-studio/src/avatar-surface.ts` : `deferred`, `completeLoading()`.
- `apps/web-studio/src/studio.ts` : `startupPending`, `completeStartup()`, `awaitedHair`, refus et indicateurs.
- `apps/web-studio/src/studio-lighting.ts` : `resetHairTemporal()`.
- `apps/web-studio/src/hair-scalp.ts` : filtrage linéaire de la texture provisoire.
- `apps/web-studio/src/studio-types.ts`, `App.tsx` : `completingStartup` et bandeau.
- Mesures brutes (ignorées) : `output/demarrage-progressif/`.

# Lot 40a — interface plein écran à îlots (bureau)

Date : 5 décembre 2026
Branche : `claude/lot40-plein-ecran`
Référence de conception : `DESIGN_INTERFACE_2026-12-05.md` (copie conforme du document fourni).

## Résumé

Le studio de bureau s’ouvre désormais en **plein écran à îlots** (`immersive-layout-v1`) : la scène 3D occupe toute la fenêtre et les commandes flottent par-dessus elle en îlots. L’**Atelier classique** reste disponible et se choisit dans le bandeau ou dans la palette `⌘K`.

Aucun changement de format `MakeupLook` ou `.makeup`, de solveur ni de shader. Le canevas n’est jamais redimensionné : quand un tiroir couvre la scène, le visage se recadre par **décalage de vue** (`studio-view-inset-v1`). Sans couverture, la vue est effacée et les pixels restent identiques. Le style Liquid Glass (`backdrop-filter`, `.solid-ui`) est conservé tel quel ; la réfraction est prévue au lot 40c.

## Ce qui est livré

### Mise en page et préférence
- `immersive-layout.ts` : préférence `makeup-lab.layout.v1`, `immersive` par défaut ou `classic`. `?layout=classic|immersive` l’emporte. Sans ce paramètre, `?step=` (bancs historiques) garde l’Atelier classique, comme il passe déjà l’accueil.
- Le bouton « Atelier classique / Plein écran » du bandeau et la commande « Mise en page · … » de `⌘K` changent de mise en page. Le choix est mémorisé.
- `immersive.css` est chargé après `liquid-glass.css`. La scène est en `absolute inset 0`, sans contexte d’empilement parasite (`position: static` pour `studio-body` et `studio-layout`), et la poignée de largeur est masquée.
- Îlots :
  - rail des étapes en pilule à gauche, icônes seules (libellés lisibles par les lecteurs d’écran) ;
  - îlot haut droit : Annuler, Rétablir, Historique visuel, Plein écran, Accueil, Mes looks, Importer, Exporter, Enregistrer, plus le Guide à côté ;
  - vues et statistiques en haut à gauche ;
  - barre d’état réduite en bas à droite ;
  - outils rapides (Recharger, Lumière directe, Audio…) en bas à gauche.

### Capsule d’outil (`tool-capsule-v1`)
- Toujours en bas au centre. Elle porte l’étape (bouton qui ouvre la liste des étapes), la pastille et le nom de la teinte (anneau de réserve quand le pinceau illimité est désactivé), l’outil (halo bref à chaque changement ; un clic ouvre le menu radial), la taille en mm estimés et la symétrie miroir. Le chevron ouvre Produits et pinceau.
- Commandes de la taille :
  - la taille est un `role="slider"` : flèches, Début et Fin ;
  - glisser horizontalement change la taille de 0,0004 UV par pixel ;
  - la molette sur la taille la change aussi.
- La molette ailleurs sur la capsule passe à l’outil suivant : Déposer → Estomper → Effacer → Coton → Rotation.
- Quand rien ne peut être peint, la capsule affiche l’état « Rotation seule » avec un bouton Réglages, ou « Aucune teinte » avec un bouton Choisir une teinte.
- `ImmersiveChrome.tsx` est chargé en `React.lazy`. Il porte aussi les effets du plein écran (recadrage, teinte du curseur, effacement des îlots, plein écran réel), ainsi que l’îlot d’historique et l’en-tête du tiroir, rendus par portail. Le chunk initial n’embarque donc pas ce code.

### Tiroir droit
- Le tiroir contient nuancier, calques et réglages. Il existe à chaque étape, y compris Visage, Cheveux et Rendu, et s’ouvre au changement d’étape.
- Il se replie au premier `pointerdown` sur le visage. Les autres îlots ne le ferment pas.
- Le bouton Épingler le garde ouvert pendant les gestes ; Fermer ou Échap le referme.
- Ouvert, il recadre le visage dans la zone libre : `setViewInset({ right })` est mesuré par un `ResizeObserver` sur `#studio-inspector`.

### Recadrage par décalage de vue (`studio-view-inset-v1`)
- `view-inset.ts` est pur et testé. La fenêtre est décentrée par `PerspectiveCamera.setViewOffset`, avec un recul `s = min(1,6 ; max(1 ; 1 + (shrink − 1) × 0,72))`. Le centre de l’image tombe au centre de la zone visible : `x = W/2 − cx·s`, `y = H/2 − cy·s`.
- `Studio.frame()` anime l’inset de manière exponentielle (facteur 0,3, instantané sous `prefers-reduced-motion`), **seulement hors appui** (`pointerId === null`). Une prise de vue n’est jamais déplacée pendant un geste.
- Les captures (`captureLookScene`) suspendent le décalage et le rétablissent ensuite. Le picking et les raycasts suivent la projection.

### Gestes et curseur
- Pendant un geste de peinture, `is-stroking` passe les îlots à 25 % d’opacité ; la capsule reste opaque.
- Curseur parlant :
  - l’anneau 3D prend la teinte du produit au pinceau (`Studio.setCursorTint`), assombrie si elle est trop claire pour rester lisible sur la peau ;
  - un glyphe d’outil teinté suit le pointeur sans rendu React.
- Mémoire par étape (`makeup-lab.step-memory.v1`) : dernier outil de peinture, jamais Rotation, et dernier produit (identifiant source du catalogue) de chaque étape de maquillage. Revenir sur une étape rend l’outil et la teinte quittés.

### Plein écran réel
- `F` (hors dialogue), le bouton de l’îlot et la commande `⌘K` appellent l’API Fullscreen. Échap en sort (navigateur).
- Le choix est mémorisé (`makeup-lab.fullscreen.v1`). Comme l’API exige un geste, il ne revient qu’au premier appui **hors** du visage.
- En Atelier classique, `F` garde le mode focus historique.

### Dépendances allégées
- `coach-steps.ts` copie les six étapes qui ont un coach. App n’importe plus `coach-goals.ts`, qui suit `CoachCard` (lazy). `tests/coach-steps.test.ts` exige l’égalité avec `COACH_GOALS` et `COACH_PLANS`.

## Mesures

Bureau 1440 × 900, Chrome for Testing sans écran, profil jetable, serveur Vite du worktree via Portly.

| Mesure | Atelier classique | Plein écran |
|---|---|---|
| Part de l’écran à la scène, Teint, nuancier ouvert | 63,1 % | **68,6 %** (visage recentré dans la zone libre) |
| Part de l’écran à la scène, Teint, nuancier fermé | 75,4 % | **88,7 %** |
| Canevas (CSS / tampon / moteur) | variable selon les panneaux | 1440 × 900 constant à chaque étape, tiroir, kit, Miroir et plein écran réel |
| Décalage de vue, tiroir ouvert | — | inset 394 px, fenêtre `{x: 55, y: −122, w: 1830, h: 1144}` (recul 1,27) |

La part d’écran est mesurée par échantillonnage toutes les 8 px : un point compte s’il tombe sur le canevas ou sur le voile transparent de l’Atelier classique.

Budget `check:performance` :

| | Avant (da770d2) | Après |
|---|---|---|
| JS initial gzip | 798 118 o | **798 698 o** / 800 000 |
| JS total gzip | 1 928 409 o | 1 935 020 o / 1 940 000 |
| Pipelines au chargement | 39 | 39 |

## Preuves

- `scripts/lot40-layout-drive.mjs` (`PART=desktop`, `PROOF_URL`) : **61/61** contrôles passent. Ils couvrent :
  - le plein écran par défaut ;
  - la capsule visible et le canevas inchangé aux 13 étapes ;
  - le tiroir ouvert et la vue décalée ;
  - un geste sur Sculpter : îlots à 25 %, capsule opaque, tiroir replié, vue recentrée, geste enregistré ;
  - le tiroir épinglé ;
  - la taille au clavier et la molette ;
  - le kit au-dessus de la capsule ;
  - la mémoire du produit et de l’outil (Estomper aux Lèvres, Déposer en Sculpter, retour aux Lèvres sur Estomper) ;
  - `F` pour le plein écran réel, et le Miroir de loge ;
  - la bascule vers l’Atelier classique, `?step=` en classique et `?layout=immersive` ;
  - la part d’écran.

  Captures dans `output/lot40/`.
- `scripts/lot6-a11y-drive.mjs` (bureau en plein écran par défaut, puis mobile) : contraste 0, cibles < 44 px 0, ordre clavier complet (44 arrêts), annonces ; « accessibilité : OK ».
- Bancs historiques rejoués sur ce worktree : `workflow-steps-drive`, `lot6-welcome-drive`, `reset-dialog-drive`, `lot6-history-drive`, `lot6-startup-drive`.
  - `lot6-startup-drive` échouait avant le lot 40 : la coiffure se charge désormais par son jumeau `.glb.gzbin`, que la route de retard `\.glb$` n’attrapait pas. Le motif accepte maintenant les deux formes ; la fenêtre de 6 s est de nouveau observée.
- Tests unitaires : `tests/lot40-immersive-layout.test.ts` (décalage de vue, couverture bornée, animation, choix de mise en page, mémoire par étape, mémoire corrompue), `tests/coach-steps.test.ts` et `tests/storage-keys.test.ts`. `tsc --noEmit` passe ; `oxfmt` est appliqué aux fichiers modifiés.
- Suite complète (`vitest run --maxWorkers=2`, via Portly) : 2 354 tests réussis, 1 ignoré, 3 en échec dans `tests/face-motion-pointer.test.ts` (`this.reducedMotion` indéfini dans `stepFace`, ligne `salonTalk` du lot 34). Ces 3 échecs sont **antérieurs** au lot 40 : ils se reproduisent à l’identique sur `da770d2` dans un worktree temporaire.

## Limites

- L’îlot haut regroupe déjà dix commandes : sous 1100 px, les libellés disparaissent, mais il reste dense.
- La teinte du curseur ne suit que le plein écran ; l’Atelier classique garde la couleur historique.
- Le mobile garde son interface historique dans ce sous-lot (voir le lot 40b).

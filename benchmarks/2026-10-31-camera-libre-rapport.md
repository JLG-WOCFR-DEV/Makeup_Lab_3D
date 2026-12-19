# Caméra libre du Studio — 31 octobre 2026

Réalisé par Claude sur la branche `camera-libre` (worktree
`.claude/worktrees/camera-libre`, base `4b07c75`), non commité. Aucun modèle de
matière, format de look ou de projet ne change : c’est un comportement de
caméra, hors look, hors projet et non mémorisé.

## Résultat

- **Bouton « Libre »** à la suite des vues Face, ¾ droit, ¾ gauche et Lèvres
  (`aria-pressed`, 44 px de haut), et **touche C** (`event.key`, donc AZERTY
  et QWERTY). La barre d’état explique les gestes à l’activation ; l’aide (`?`)
  liste C et décrit le mode.
- En caméra libre :
  - tour complet autour de la tête (azimut non borné) et passage par le dessus
    ou le dessous (angle polaire 0 à π) ;
  - zoom vers le pointeur, de 1,5 à 95 unités (cadrage : 14 à 65). La molette
    rapproche le point survolé, par exemple une paupière ;
  - déplacement du point visé : clic molette, ou Maj + clic droit (ou Maj +
    Espace + glisser). Le point visé reste à 25 unités au plus de l’origine
    de l’avatar : on ne peut pas perdre la tête de vue ;
  - au toucher, avec l’outil Rotation : un doigt tourne, deux doigts pincent
    et déplacent. Avec un outil de peinture, deux doigts tournent et zooment,
    comme avant.
- Le clic gauche peint toujours ; clic droit, Espace maintenu et deux doigts
  tournent toujours. L’outil Rotation garde son comportement : il n’est pas
  redevenu le seul moyen de tourner.
- Les vues prédéfinies et la touche V restent actives en mode libre et
  replacent la caméra. Quitter le mode (bouton ou C) revient à la dernière vue
  prédéfinie, car les limites du cadrage couperaient brutalement une position
  libre.

## Choix d’ergonomie

Le mode élargit l’OrbitControls existant au lieu d’ajouter un vol WASD + souris :

- **Raccourcis.** S, E et A sont déjà Estomper, Effacer et Avant/après. En
  AZERTY, le carré de déplacement serait ZQSD, et Z sert à annuler.
- **Peinture.** Un vol à la souris capture le pointeur, ce qui est incompatible
  avec « le clic gauche peint toujours ». Tourner autour d’un point garde les
  gestes déjà appris (clic droit, Espace, deux doigts, molette).
- **Objet à étudier.** Pour un seul objet, tourner autour d’un point visé
  déplaçable suffit pour voir l’arrière, le dessus ou un détail. Le zoom vers le
  pointeur remplace la navigation au clavier.
- **Retour simple.** Un bouton et une touche, sans nouvelle préférence : comme
  le mode focus, l’état n’est pas mémorisé. Le cadrage historique reste le
  comportement par défaut.

## Implémentation

- `apps/web-studio/src/camera-modes.ts` (pur, testé) : `FRAMED_CAMERA` reprend
  à l’identique les limites précédentes de `studio.ts`. `FREE_CAMERA` et
  `pointerBindings()` décrivent les boutons de souris et les gestes tactiles
  selon l’outil, Espace et le mode.
- `studio.ts` : `updateControls()` applique limites et liaisons ;
  `view()` mémorise la dernière vue prédéfinie (`presetView`) ;
  `setOptions()` y revient à la sortie du mode. `StudioOptions.freeCamera` est
  facultatif et absent du look, du projet et des préférences.
- `shortcuts.ts` : action `freeCamera` sur C. `App.tsx` : bouton, raccourci,
  avis, aide. `style.css` : bouton de 44 px, séparé des vues, état actif.
- Plan lointain inchangé (150) : 95 + 25 + 28,1 ≤ 150, où 28,1 est l’extension
  maximale du buste MetaHuman mesurée dans le studio. Le plan proche (0,1) suffit
  à 1,5 unité.

## Vérifications

- `tests/ergonomics.test.ts` : C et c → `freeCamera` ; limites de cadrage
  inchangées ; limites libres et marge du plan lointain ; clic gauche et un doigt
  sans effet hors Rotation ou Espace, dans les deux modes ; clic droit et deux
  doigts tournent ; clic molette = zoom en cadrage, déplacement en mode libre ;
  deux doigts = pincer-déplacer avec l’outil Rotation en mode libre.
- `tsc --noEmit` et `npm test -- --maxWorkers=1` via Portly : voir
  « Résultats » ci-dessous.
- Studio réel, serveur Portly `studio-camera-libre` (127.0.0.1:3017), WebGPU,
  fenêtre émulée de 1 280 × 800 ; glissers synthétiques avec
  `setPointerCapture` neutralisé :
  - C active le mode (`aria-pressed`, avis, limites, liaisons) ;
  - clic droit sur une demi-hauteur : azimut π, vue de l’arrière ; puis vers le
    haut : angle polaire 0, vue du dessus ;
  - clic molette et Maj + clic droit : le point visé se déplace avec la caméra ;
  - molette vers le pointeur : la distance passe de 37 à 7,9, puis bute sur la
    limite à l’éloignement ;
  - clic gauche sur la joue en mode libre : un geste, caméra immobile ;
  - ¾ droit en mode libre, rotation derrière la tête, puis C : retour exact à
    la vue ¾ droit et aux limites historiques ;
  - MetaHuman avec la coupe bob : captures de face, de l’arrière, du dessus,
    du dessous, d’un œil à 8 unités et d’une vue lointaine à 91 unités. Le rendu
    est complet et sans découpe par le plan lointain. Planches locales dans
    `output/camera-libre/` (non versionnées). Le panneau du navigateur était
    masqué : `requestAnimationFrame` a été remplacé par un `setTimeout` dans
    l’onglet de test, et les images viennent de `studio.screenshot()` ;
  - barre de vues à 375, 768 et 1 280 px : boutons de 44 px, sans chevauchement
    avec Annuler/Rétablir ni défilement horizontal.
- Aucun Enregistrer ni écriture IndexedDB. Le geste de test est resté en
  mémoire sur l’origine du port 3017. L’étude courante n’a pas été touchée.

## Résultats

Job Portly `tmp_fd8e1380` (`npx tsc --noEmit && npm test -- --maxWorkers=1`) sur le code
final : 26 fichiers, 190 tests, sortie 0. Une première exécution complète
(`tmp_1215fa0c`, avant le passage de la distance maximale libre de 100 à 95) était
aussi sortie à 0.

## Limites

- Le pivot suit le zoom vers le pointeur : après un fort rapprochement,
  la rotation tourne autour d’un point devant la caméra et non autour de la
  tête. Une vue prédéfinie recentre.
- Pas de déplacement au clavier (flèches) ni de double-clic pour viser un
  point : un double-clic déposerait de la matière.
- Le mode n’est pas mémorisé, et la position libre n’est pas enregistrée.
- Le dossier `node_modules` est partagé par lien symbolique avec le dossier
  principal, comme pour les autres worktrees. Au premier lancement, Vite a
  réoptimisé ses dépendances dans ce cache commun.

# Ergonomie du Studio : rotation, zones, raccourcis, focus — 25 octobre 2026

Deuxième étape de la vague 1 de `BILAN_PROPOSITIONS_2026-10-24.md`, réalisée
par Claude sur la branche `vague-1-eclairage`. Aucun modèle de matière, format de
look ou de projet ne change : ce sont des comportements d’interface et de rendu.

## Résultat

- **Rotation toujours disponible.** Avec Déposer, Estomper ou Effacer, le clic
  gauche peint ; le clic droit, Espace maintenu + glisser, ou deux doigts font
  tourner le visage. La molette zoome comme avant. L’outil Rotation reste
  disponible et conserve la rotation au clic gauche ou à un doigt.
- **Zone autorisée au survol.** Le visage affiche un contour doux et un léger
  voile sur les régions permises pour le produit choisi (joues pour le blush,
  lèvres pour le rouge et le gloss). Le contour s’atténue pendant le geste et
  disparaît en Rotation, en Avant/après et dans les vues de contrôle.
  Une pastille sous la scène nomme la région survolée ; hors zone, elle indique
  « hors zone · produit ». Le curseur est prune dans la zone, gris hors zone,
  ambre si le pinceau est vide.
- **Raccourcis clavier**, listés dans l’aide (`?`) :
  B Déposer, S Estomper, E Effacer, R Rotation, Espace maintenu pour tourner,
  1–3 produit, − / + (ou [ / ]) diamètre, V vue suivante, A avant/après,
  F mode focus, Échap pour sortir, ⌘Z / ⇧⌘Z inchangés. Les lettres suivent
  `event.key` et les chiffres `event.code` : AZERTY et QWERTY fonctionnent ; en
  AZERTY, « - » (touche 6) règle le diamètre et ne choisit pas un produit.
  Aucun raccourci n’agit pendant une saisie ; Espace garde son action native sur
  un bouton ou un curseur ayant le focus.
- **Mode focus** (bouton Focus ou F) : en-tête et panneaux masqués, scène pleine
  largeur, trousse compacte (produits, gestes, sortie) en haut à gauche. Le
  mode n’est pas mémorisé.

## Implémentation

- `studio.ts` : `updateControls()` configure OrbitControls (`LEFT` nul hors
  Rotation, `RIGHT` rotation, `TWO` doigts dolly-rotation). `setTemporaryOrbit()`
  termine le geste en cours et bloque la peinture tant qu’Espace est maintenu.
  Un deuxième doigt termine le geste du premier ; ce qui a déjà été déposé reste
  et peut être annulé.
- `region-highlight.ts` : couverture floue (deux flous boîte séparables, rayon 5
  texels) des régions autorisées, calculée depuis le masque immuable de l’atlas
  au changement de produit. Le shader ajoute un `emissiveNode` : anneau autour
  de la valeur 0,5 et voile intérieur, multipliés par une intensité animée
  (constante de temps 120 ms, indépendante de la fréquence d’images). Le masque
  de peinture et sa frontière exacte ne changent pas.
- `snapshot.hover` expose la région survolée et son autorisation.
- `shortcuts.ts` (pur, testé), `FocusPalette.tsx`, intégration dans `App.tsx`.
  Les gestionnaires clavier lisent l’état courant par une référence mise à jour
  immédiatement, pour que la répétition de touche ne lise pas une valeur périmée.

## Vérifications

- `tests/ergonomics.test.ts` : correspondance des touches AZERTY/QWERTY,
  priorité diamètre sur produit, modificateurs ignorés ; bornes du diamètre et
  cycle des vues ; couverture limitée aux régions autorisées, masque inchangé,
  bord intermédiaire ; atténuation identique à 30 et 60 images/s.
- Build et suite complète via Portly `tmp_59ea6ba5` : 15 fichiers, 112 tests,
  sortie 0.
- Studio réel, WebGPU, MetaHuman, fenêtre émulée 1 280 × 800 :
  - survol joue avec blush → « Joue droite », autorisée, curseur prune,
    intensité 1 ; survol lèvre → « hors zone », curseur gris ;
  - clic droit glissé : caméra déplacée, aucun geste créé ; Espace + glisser :
    caméra déplacée, aucun geste ; clic gauche : un geste, caméra fixe ;
  - deux doigts : le premier peint, le second interrompt sans nouveau geste ;
  - raccourcis vérifiés sur l’interface (états `aria-pressed`, diamètre,
    avant/après, cycle des vues, aide à 16 touches, saisie ignorée) ;
  - focus : scène 1 280 px, panneaux masqués, Échap restaure 792 px ;
  - mobile 375 px : palette de 338 px sans défilement ni débordement de page.
  Pour les glissers synthétiques, `setPointerCapture` a été neutralisé le temps
  du test : un `pointerId` synthétique n’est pas capturable par OrbitControls.
- Planches locales dans `output/ergonomie/` (non versionnées).

L’étude courante n’a pas été touchée : aucun Enregistrer ni écriture IndexedDB.

## Limites

- La pastille et le contour décrivent les polygones P0 actuels ; les zones de
  joue sont petites, ce que la surbrillance rend désormais visible.
- La touche V suit le dernier cadrage choisi par bouton ou clavier, pas une
  rotation libre.
- Le geste interrompu par un second doigt n’est pas retiré automatiquement.
- Pas de remappage des raccourcis ni de mémorisation du mode focus.

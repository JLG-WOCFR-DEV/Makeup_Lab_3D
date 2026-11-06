# Illustrations des quinze éclairages — 2 novembre 2026

## Parcours

Dans **Le rendu → Éclairage → Voir les 15 éclairages**, un guide présente les
quinze ambiances avec leur vignette, une scène en perspective, des sources
numérotées et une explication de l’effet sur le visage. Une vignette de
l’ambiance active est également affichée sous les réglages DialKit.

Parcourir le guide ne change pas le rendu. « Utiliser cet éclairage » applique
le préréglage avec sa température et une correction d’exposition de zéro,
comme le menu Ambiance existant. « Garder cet éclairage » préserve les
ajustements actuels. Échap ferme le dialogue natif et rend le focus à son
bouton d’ouverture.

## Implémentation

- `lighting-guide.ts` : légendes et effets pédagogiques des quinze ambiances,
  avec les sources dans l’ordre des panneaux de `LIGHTING_PRESETS`.
- `LightingIllustration.tsx` : SVG locaux, projection des directions des
  panneaux du moteur, avec espacement de lisibilité autour du buste. Softbox,
  réflecteur, fenêtre, plafonnier, anneau, ampoules, beauty dish, ciel et soleil
  ont des symboles distincts. Les sources chaudes, froides et les gélatines
  portent une couleur illustrative.
- `LightingGuide.tsx` / `lighting-guide.css` : dialogue, navigation et vignette.
- `RenderDials.tsx` : action DialKit et application via `updateLighting()`.
  Les modifications concurrentes cheveux et taches de rousseur sont conservées.

Les dessins sont des schémas de disposition, pas des prévisualisations
photométriques. L’illustration correspond au préréglage ; elle ne simule pas
les ajustements de température/exposition. Aucun asset externe ni appel
réseau supplémentaire. Aucun changement des paramètres de `studio-light-v1`,
des solveurs, de MakeupLook ou du format de projet.

## Vérifications

- `tests/lighting.test.ts` : **5/5** via Portly (`tmp_3504e0f3`).
- Build Vite de production réussi via le même job.
- Build global lancé (`tmp_430f7daf`) : TypeScript bloqué par une modification
  concurrente dans `packages/domain/src/index.ts:96` (TS2367, comparaison des
  versions `0.5.0` et `0.8.0`). Aucun diagnostic TypeScript dans les nouveaux
  fichiers. Ce problème extérieur à l’illustration n’a pas été modifié ici.
- React Doctor local **0.9.14**, `--no-score --json --no-parallel` : aucun
  diagnostic dans les nouveaux composants. Avertissement de complexité sur
  le panneau partagé `RenderDials` conservé. Résultat local dans
  `output/lighting-guide-react-doctor.json`.
- Chrome, build de production servi temporairement par Portly sur 127.0.0.1,
  sans HMR concurrent : **15/15** choix vérifiés (titre et illustration),
  sources légendées, application de Clamshell à 5 600 K / 0 IL, vignette et
  DialKit synchronisés. Une correction de +0,1 IL est conservée par « Garder ».
- Fermeture par Échap et restitution du focus vérifiées. Vues 1 440 × 900
  et 375 × 812 inspectées visuellement ; liste et dialogue défilants sur mobile.
  Cibles du guide de 44 px au minimum.
- Aucun enregistrement, import ou appel IndexedDB de test. Compteur de
  gestes resté à zéro sur cette origine séparée ; étude de l’onglet utilisateur
  non utilisée. Serveur temporaire arrêté après contrôle.

Capture locale : `output/lighting-guide-desktop.jpg` (non versionnée).

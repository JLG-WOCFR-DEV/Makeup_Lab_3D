# Éclairage IBL, occlusion ambiante et tone mapping — 24 octobre 2026

Première étape de la vague 1 de `BILAN_PROPOSITIONS_2026-10-24.md`, réalisée
par Claude. Le projet est désormais un dépôt git : commit de référence
`41758d8` sur `main`, travail sur la branche `vague-1-eclairage`.

## Résultat

Le Studio éclaire maintenant le visage par un environnement (IBL) en plus de la
lumière clé. Huit ambiances sont proposées dans « Le rendu → Éclairage » :
Studio doux, Lumière rasante, Lumière neutre (les trois anciennes, refaites),
Fenêtre lumière du jour, Bureau néons, Miroir de loge, Ring light, Soirée tamisée.
Le gloss, les yeux et le sébum reflètent désormais les sources : un reflet en
anneau sous ring light, une rangée d’ampoules sous le miroir de loge, une fenêtre
sous lumière du jour.

Réglages ajoutés sous l’ambiance :

- **Température** 2 000–10 000 K, initialisée par l’ambiance.
- **Exposition** −2 à +2 IL, relative à l’exposition de l’ambiance.
- **Rendu des couleurs** : Fidèle (Khronos PBR Neutral, par défaut), Photo (AgX),
  Cinéma (ACES, l’ancien rendu).
- **Ombres de contact** : GTAO appliquée à la seule lumière indirecte.

Ce sont des réglages de rendu, comme « Détails de peau » : le MakeupLook, ses
champs, le journal et le format `.makeup` ne changent pas. Le choix est mémorisé
pour le navigateur sous `makeup-lab.lighting.v1` (localStorage, lecture protégée).

## Modèle `studio-light-v1`

`apps/web-studio/src/lighting.ts` (données et calculs purs) et
`apps/web-studio/src/studio-lighting.ts` (Three.js).

- **Environnements procéduraux**, sans téléchargement ni licence tierce : une
  pièce émissive (murs, sol) et des sources émissives (panneaux, anneau,
  ampoules), converties par `PMREMGenerator.fromScene` puis mises en cache par
  ambiance. Une lumière directionnelle alignée sur la source principale garde
  les ombres portées des cheveux.
- **Température de couleur** : locus de Planck (approximation de Kim et al.
  2002) → XYZ → sRGB linéaire, 6 504 K = blanc neutre, luminance unitaire.
  Toutes les sources d’une ambiance sont rendues en blanc relatif ; la teinte de
  l’illuminant est un multiplicateur linéaire de l’image HDR avant tone mapping.
  C’est exact pour un éclairage d’un seul spectre en rendu linéaire RGB. Les
  ambiances mixtes (fenêtre + pièce, soirée + contre-jour froid) portent leurs
  teintes relatives dans l’environnement.
- **Adaptation** : 75 % de la teinte est compensée (`WHITE_ADAPTATION`), comme un
  œil ou un appareil photo partiellement adapté. Une lumière à 2 900 K reste
  visiblement chaude sans saturer l’image en orange.
- **Fond de scène** : `scene.backgroundNode` est divisé par l’illuminant et
  l’exposition, ce qui garde le fond proche de la couleur de la page en mode
  Fidèle. Avec AgX, le fond devient plus gris : la courbe n’est pas compensée.
- **GTAO** : pré-passe normales/profondeur sans MSAA ni objets transparents
  (le curseur est exclu), AO à demi-résolution, rayon 1,8 unité (≈ 2 cm : 18
  unités pour la hauteur du visage), injectée par `builtinAOContext`. Elle
  n’assombrit donc que l’irradiance et le spéculaire indirects, jamais la
  lumière clé.
- **Ombres** : frustum de la clé resserré à ±16 unités, PCF avec rayon 3.
  `PCFSoftShadowMap` n’existe plus dans Three.js 0.186.1.
- Le rendu passe par `THREE.RenderPipeline` ; `Studio.screenshot()` l’utilise
  aussi, donc les harness existants capturent la nouvelle chaîne.

## Vérifications

- `tests/lighting.test.ts` : blanc neutre à 6 504 K, luminance constante,
  monotonie rouge/bleu, adaptation qui atténue la teinte sans l’inverser,
  presets valides, options absentes → valeurs par défaut (compatibilité des
  harness qui ne passent que `lighting`).
- Build et suite complète via Portly `tmp_618da568` : 14 fichiers, 108 tests,
  sortie 0.
- Studio réel, Apple Metal 3, `?avatar=metahuman` :
  - WebGPU + peinture compute : 8 ambiances, rouge + gloss sur les lèvres,
    blush sur les joues, aucune erreur console, 60 FPS en panneau visible.
  - `?backend=webgl` (WebGL2 + peinture CPU) : mêmes ambiances, reflets de
    gloss corrects.
  - Fond mesuré constant (226, 226, 222) pour Studio doux, Rasante et Miroir de
    loge.
- Planches locales (non versionnées) dans `output/lighting/`.

L’étude courante n’a pas été touchée : aucun Enregistrer, aucune écriture
IndexedDB ; les gestes de test sont restés dans le navigateur intégré.

## Limites

- La première image après un changement d’ambiance peut encore montrer
  l’environnement précédent ; l’image suivante est correcte. Les harness doivent
  rendre deux fois avant de capturer.
- En lumière très rasante, l’ombre de la carte 2 048² reste légèrement crénelée
  en vue macro (nez, menton). Pistes : cascade ou carte dédiée au visage,
  ombres de contact en espace écran.
- La peau n’a toujours ni SSS ni double lobe spéculaire : l’IBL rend les reflets
  crédibles, mais les oreilles et les ombres terminatrices restent « opaques ».
- Pas de HDRI photographique : les environnements procéduraux évitent tout
  téléchargement et toute licence. Une HDRI CC0 (Poly Haven) pourrait s’ajouter
  après accord sur le fichier et sa source.
- Chiffres de performance ponctuels, pas une qualification 1080p prolongée.
  Le coût ajouté est une pré-passe géométrique et une GTAO à demi-résolution ;
  « Ombres de contact » peut être désactivé.

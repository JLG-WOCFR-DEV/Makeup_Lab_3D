# Ambiance des éclats `fx-mood-v1` — 10 décembre 2026

Étape 4 de la reproduction de la démo de paillettes Three.js WebGPU partagée par l'utilisateur : un curseur d'ambiance qui
fait passer la scène d'argent à rose puis ambre. Les étapes précédentes sont `glitter-brdf-v3` (paillettes éclairées par
l'environnement), `duochrome-gloss-v1` (reflet mouillé irisé) et `makeup-fx-halo-v1` (halo des éclats).

## Modèle

`FX_MOOD` (`apps/web-studio/src/fx-mood.ts`) définit trois arrêts : Argent (0), Rose (0,5) et Ambre (1). Chaque arrêt
porte :

- une **teinte de lumière** (multiplicateur de l'illuminant, linéaire, ramenée à une luminance de 1) :
  `StudioLighting.setMoodLight()` la multiplie au facteur de température dans `setFlashBoost()`. Sans ambiance, le calcul
  est exactement l'ancien ;
- une **teinte des éclats** (linéaire, luminance 1) : l'uniforme partagé `FX_MOOD_GLINT` multiplie les paillettes de la
  surimpression FX, donc aussi leur halo. Il vaut (1, 1, 1) sans ambiance, ce qui rend des pixels identiques ;
- un **décor sombre à bokeh** : un dégradé vertical et des orbes en sRGB, dessinés par `drawBokehBackdrop()`, extrait de
  `shooting-backdrop.ts` sans changer le dessin des décors du Shooting.

`fxMoodAt(t)` interpole linéairement entre les deux arrêts voisins (teintes renormalisées, couleurs du décor en sRGB).
C'est un réglage de rendu **de session** : hors look, projet et préférences, aucune clé de stockage. Le module garde la
position quand le panneau se ferme. Modifier ces constantes exige un nouveau modèle versionné.

## Câblage

- **Panneau.** L'Atelier FX (`AtelierFxPanel.tsx`, chargé à la demande) a une section « Ambiance des éclats » :
  - trois boutons Argent, Rose et Ambre ;
  - un curseur 0–100 % (`aria-valuetext` « Rose · 50 % » ou « Sans ambiance ») ;
  - « Retirer l'ambiance ».

  Toutes les cibles font 44 px. Le curseur redessine au plus une fois par image (`requestAnimationFrame`).
- **Studio.** `Studio.setFxMood(mood | null)` pose la lumière et le décor, et devient propriétaire de la texture du décor
  (il libère la précédente).
  - Le décor du Shooting a priorité. Quand le Shooting rend son fond (`null`), le décor de l'ambiance revient.
  - `null` rend l'illuminant et le fond neutre du préréglage.
- **App.** Une seule prop, `onFxMood`, est passée au panneau.

Le réglage vit dans l'Atelier FX, comme l'ambiance Club UV, et non dans `RenderDials.tsx`. Une autre session a ce fichier
en cours de modification. C'est une entorse à la règle « tout nouveau réglage de rendu entre dans DialKit », à régler une
fois ce travail intégré.

### Deux pièges rencontrés

1. **Décor flou figé.** Avec `backgroundBlurriness` à 0,12, le décor restait celui de la première image dessinée (argent)
   quand le curseur avançait : la carte filtrée est mise en cache. Le flou est donc nul ; les orbes ont déjà des bords
   doux.
2. **Texture redessinée ignorée.** Un décor équirectangulaire est converti une fois en cube et gardé en cache par texture,
   sans suivre `needsUpdate`. Même sans flou, le rendu gardait la toile de l'argent : seule la lumière changeait (ambre
   mesuré à 61,58,56 alors que la toile valait 81,61,38). Chaque changement crée donc une nouvelle `CanvasTexture` sur la
   même toile, et le studio libère l'ancienne, ce qui libère aussi son cube.

## Mesures

Pilote `scripts/lot30-fx-drive.mjs` avec `MOOD=1` (`MOOD_DEBUG=1` ajoute les diagnostics). Conditions :
- vue de face, Ring light, halo actif ;
- look FX du pilote (paillettes et duochromes) ;
- Chrome sans écran, serveur Vite géré par Portly.

Relevés :
- **Décor** : moyenne des quatre coins.
- **Centre** : carré de 40 px au centre de l'image.
- **Éclats** : lumière ajoutée par la surimpression (image avec moins image sans), sur les pixels qui gagnent plus de 8 en
  luminance ; on donne les rapports R/G et B/G de cette lumière.

| Moteur | Ambiance | Décor | Centre | Éclats R/G | Éclats B/G |
|---|---|---|---|---|---|
| WebGPU | sans | 226,226,222 | 174,118,95 | 0,635 | 1,252 |
| WebGPU | Argent | 52,62,81 | 169,119,102 | 0,563 | 1,434 |
| WebGPU | Rose | 89,37,67 | 185,115,98 | 0,986 | 1,514 |
| WebGPU | Ambre | 95,62,18 | 186,117,77 | 0,890 | 0,699 |
| CPU sur WebGPU | Argent / Rose / Ambre | identiques à WebGPU | identiques | 0,721 / 1,221 / 1,100 | 1,462 / 1,552 / 0,742 |
| WebGL2 | Argent / Rose / Ambre | identiques à WebGPU | identiques | 0,643 / 1,120 / 1,008 | 1,550 / 1,641 / 0,786 |

- **Retour sans ambiance :** 0 pixel changé (écart maximal 0), sur les trois moteurs.
- **Coût d'un déplacement du curseur :** 0,1 ms en médiane. Il comprend le dessin de la toile 1024 × 512 et la pose des
  teintes, pas l'image suivante ni la conversion du décor en cube.
- **Assertions :**
  - le retour est identique ;
  - le décor argent est froid et le décor ambre chaud ;
  - les éclats roses sont plus rouges, et les éclats ambrés moins bleus, que les éclats argentés.
- **Pilote complet sans `MOOD`, WebGPU :** `passed: true`. Les mesures historiques des paillettes, du reflet mouillé et du
  halo sont inchangées, puisque la teinte vaut 1.
- **Parcours d'interface** (headless, canevas masqué, lecture du DOM seulement) :
  - les trois boutons, le curseur et « Retirer » font 44 px ;
  - Rose est enfoncé quand on le choisit ;
  - le curseur annonce « Ambre · 80 % » ;
  - le décor reste posé après la fermeture du panneau et se retrouve à la réouverture ;
  - « Retirer » rend le fond neutre (`backgroundNode`).

### Copie du module en développement

Après une modification de `fx-mood.ts`, Vite sert ce module à l'application avec un suffixe `?t=`. Une importation directe
du pilote obtient alors une seconde copie, avec un autre `FX_MOOD_GLINT`. Le pilote compare donc
`fxOverlay.moodGlint` (référence exposée par la surimpression) à sa copie, le signale (`sameModule`) et recopie la teinte.
Le bundle de production n'a qu'une copie.

## Budget et contrôles

- `check:performance`, sur une copie de HEAD plus ces seuls changements :
  - JS initial : 768 429 / 800 000 o (+319 o) ;
  - JS total : 1 939 101 / 1 940 000 o (+2 052 o ; **marge restante 899 o**) ;
  - 39 pipelines.

  `fx-mood` forme un chunk de 0,95 Ko gzip. `shooting-backdrop` devient un chunk partagé avec le Shooting (1,38 Ko).
- tsc : 0 erreur. Il corrige au passage deux erreurs de type du halo (somme des niveaux de mip dans `makeup-fx-halo.ts`,
  même WGSL).
- vitest : 45 tests en 9 fichiers, dont `tests/fx-mood.test.ts`.
- oxlint : 0 erreur. oxfmt : conforme.

## Limites

- Les boutons de caméra libre / face / biais n'ont pas été ajoutés : la barre des vues (Face, Gauche, Droite) et l'orbite
  font déjà ce travail.
- Le coût de l'image qui suit un changement (conversion du décor en cube) n'est pas mesuré. Aucun essai sur téléphone.
- Le décor est équirectangulaire, comme ceux du Shooting : il tourne avec l'orbite.
- Pas de flou de décor, pour la raison donnée plus haut.

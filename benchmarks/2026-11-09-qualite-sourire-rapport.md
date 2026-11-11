# Qualité d'affichage et sourire dans l'interface — 9 novembre 2026

Demande : « ajoute les nouveautés dans l'interface, et réfléchis aussi à trois niveaux
d'option de qualité (low, medium, high) pour l'affichage sur le web ». Ce travail est sur la
branche `claude/integration-portrait`, à la suite de l'intégration du 8 novembre.

## Nouveautés dans l'interface

- **Déjà accessibles avant ce lot** : les deux coupes guidées sont dans la galerie de
  coiffures, groupe Longs. Les teintes Blond ombré et Roux cuivré sont dans « Cheveux · Teinte ».
- **Ajouté : une remarque sur les teintes.** Quand Blond ombré ou Roux cuivré est choisi
  avec un autre modèle de cheveux, une remarque indique que le dégradé demande
  « Fibres · dégradés ».
- **Ajouté : le grand sourire**, dans le groupe DialKit « Visage vivant ». Il a deux contrôles,
  affichés seulement si le visage chargé est cuit en `face-motion-v2` (`snapshot.faceSmileAvailable`) :
  - **Sourire** : joue un sourire d'environ trois secondes. Il interrompt la moue.
  - **Garder le sourire** : maintient le sourire pour peindre la bouche souriante.
    Ce choix vaut pour l'instant seulement et n'est jamais mémorisé
    (`StudioOptions.faceSmile`). Il est absent des anciens harness.

### `face-smile-v1`

- **Constantes** : elles sont dans `FACE_SMILE` (`face-motion.ts`). La montée et la descente
  suivent une approche exponentielle (τ = 0,15 s), et un sourire joué tient 2,6 s.
- **Effet sur les autres canaux** : les joues se lèvent de 0,25 avec le sourire, comme dans
  les poses de preuve. Le petit sourire de micro-vie et la moue sont multipliés par
  (1 − sourire).
- **Ce qui ne change pas** : les constantes de `FACE_MOTION` et les seize canaux v1.
  - Sans sourire demandé, les poids sont identiques à l'option absente (test sur 3 000 pas).
  - La micro-vie ne déclenche jamais le grand sourire (test sur 120 s).
- **Pinceau près de la bouche** : le sourire se fige (`holdMouth`), sans montée ni descente,
  comme les autres mouvements de bouche.
- **Visage cuit en `face-motion-v1`** : `playSmile()` ne fait rien et l'option est ignorée.

## Trois niveaux de qualité

`render-quality-v1` (`render-quality.ts`) est un regroupement de préférences qui existent
déjà, plus une nouvelle préférence de densité de pixels :

- **Choisir un niveau** écrit les préférences qu'il nomme, comme le bouton d'apparence d'un
  portrait.
- **Après un réglage fin**, le menu affiche Personnalisé.
- **Aucun niveau** ne touche au look, à ses champs, au projet ni aux modèles versionnés.

| Niveau | Densité max. | Cheveux | Fibres en volume | Ombres de contact |
|---|---|---|---|---|
| Haut (défaut historique) | 1,5× | v13 | toute la chevelure, 100 % | oui |
| Moyen | 1,25× | v13 | lisière seulement (hair-fibres-v1), 100 % | oui |
| Bas | 1× | v13 | aucune (cartes seules) | non |

- **Interface** : groupe DialKit « Affichage », en tête du panneau, avec deux menus :
  - « Qualité » : Haut, Moyen, Bas, et Personnalisé seulement quand les réglages ne
    correspondent à aucun niveau.
  - « Définition » : Fine 1,5×, Intermédiaire 1,25×, Standard 1×.
- **Remarque sous le panneau** : elle décrit le niveau et rappelle que le maquillage et le
  projet ne changent pas.
- **Densité de pixels** : préférence `makeup-lab.pixel-ratio.v1`, hors look et projet.
  - Sans choix enregistré, elle vaut 1,5×, comme avant. Le studio sans préférence est donc
    exactement au niveau Haut.
  - L'écran réel la limite toujours (1 sur un écran standard).
  - Le studio applique `min(devicePixelRatio, plafond)` à l'initialisation et à chaque
    changement, puis redimensionne. Les historiques temporels des cheveux se réinitialisent
    sur la nouvelle taille.
  - Les aperçus d'éclairage restaurent la densité courante, et non plus celle qu'ils avaient
    lue au départ.
- **Autres préférences écrites par un niveau** : il passe par les clés existantes. Les
  cheveux utilisent `makeup-lab.hair-shading.v9` et les clés de fibres. L'occlusion passe
  par `makeup-lab.lighting.v1` : l'ambiance, la température et l'exposition y sont conservées.

### Pourquoi ces compositions

Pilote `scripts/render-quality-drive.mjs` : studio réel sans écran, Chrome for Testing, WebGPU
sur GPU Apple, profil vierge, cheveux et bijoux immobiles. Pour chaque cas, 4 s au repos puis
une rotation au clic droit. Chaque niveau est mesuré deux fois en alternance, et seul le
second passage est retenu. La charge moyenne du Mac était entre 2,8 et 4,2 : les écarts de
moins de 1 ms ne sont pas significatifs.

Des compositions candidates pour Moyen ont été comparées (`output/render-quality/variants.json`) :

- **Moitié des fibres** : aucun gain. Le budget de fibres dépend déjà du zoom.
- **Sans fibres** : gain le plus net, mais on perd la finesse de la lisière.
- **Fibres de lisière seulement** : gain proche, sans perdre la lisière. C'est cette
  composition qui est retenue.
- **Couper seulement les ombres de contact** : gain trop bruité pour être retenu seul.
- **Cartes Epic** : plus lentes que v13 sur une coupe guidée, car elles n'ont pas le pas
  d'ombre de `guided-cards-v1`. Le niveau Bas garde donc v13.

### Mesures finales (temps moyen par image, ms ; `output/render-quality/final.json`)

| Fenêtre | Coupe | Haut | Moyen | Bas |
|---|---|---:|---:|---:|
| 1920 × 1080, densité 1 | Carré | 7,5 | 5,9 | 3,8 |
| 1920 × 1080, densité 1 | Longues ondulations glamour | 11,4 | 10,5 | 7,5 |
| 1440 × 900 Retina (2) | Carré | 8,6 | 7,6 | 2,8 |
| 1440 × 900 Retina (2) | Longues ondulations glamour | 17,3 | 12,5 | 6,0 |

- **Rotation** : en moyenne, les écarts sont les mêmes qu'au repos.
- **Pics p95 de 40 à 70 ms** : ils viennent du lancer de rayon de survol pendant la rotation.
  Cette branche ne contient pas encore la piste 1 du checkout principal (`hover-orbit`). Ils
  ne dépendent pas du niveau.
- **Taille du canevas** : seul le canevas de la scène est mesuré, sans les panneaux. En Full
  HD il fait 1 326 × 959 pixels. En Retina il fait 1 344 × 1 168 en Haut, 1 120 × 973 en Moyen
  et 896 × 779 en Bas.

## Preuves

- **Tests unitaires** :
  - `tests/face-smile.test.ts` (6 tests) : micro-vie, invariance sans sourire, sourire joué,
    effacement de la moue, maintien, gel sous le pinceau, `rest()`.
  - `tests/render-quality.test.ts` (4 tests) : défaut = Haut, reconnaissance des niveaux et de
    Personnalisé, ordre des niveaux, densité invalide.
- **Interface, panneau du navigateur intégré** (DOM réel) :
  - Choisir Bas écrit densité 1, fibres 0 et occlusion coupée, et mémorise les clés.
  - Passer ensuite la Définition à 1,25× affiche Personnalisé.
  - Choisir Haut rétablit tout.
- **Sourire, studio réel sans écran** (`scripts/face-smile-ui-drive.mjs`, clics DialKit) :
  - Le poids monte à 0,998, puis revient exactement à 0.
  - « Garder le sourire » tient le poids à 1.
  - Rien n'est mémorisé et le studio n'a aucune erreur.
  - Captures dans `output/face-smile-ui/`.
- **Suite complète** : `npx vitest run --maxWorkers=2` via Portly, 102 fichiers et 1 685 tests réussis, aucun échec. `tsc --noEmit` passe.

## Limites

- **Densité réelle** : en Moyen ou en Bas, un écran Retina perd de la netteté sur les contours
  fins (cils, lisière). C'est le prix du gain, à juger à l'œil.
- **Choix automatique** : aucun niveau n'est choisi selon l'appareil. Une détection (WebGL2 de
  repli, pointeur grossier, mesure des premières images) pourrait proposer Moyen ou Bas sans
  l'imposer.
- **Ombres** : la carte d'ombre de la tête (2 048²) et la carte d'opacité profonde des
  cheveux ne changent pas selon le niveau. Leur coût n'a pas été isolé.
- **Mesures** : elles sont faites sans écran sur un Mac chargé. Elles ne remplacent pas une
  mesure sur une tablette ou un portable modeste.
- **Défauts du sourire** : ceux relevés le 8 novembre demeurent. Les dents du bas sont
  visibles sur certains visages, et la texture des dents n'est pas nettoyée.

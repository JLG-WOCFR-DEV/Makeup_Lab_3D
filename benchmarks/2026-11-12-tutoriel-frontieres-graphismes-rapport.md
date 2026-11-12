# Tutoriel des rayons, frontières de zones et modes de graphisme — 12 novembre 2026

Trois demandes de l’utilisateur, traitées sur la branche `claude/integration-r0`.
Aucun champ, format ni solveur ne change.

## 1. Tutoriel au survol des rayons (`shelf-guide-v1`)

- **Contenu** : `shelf-guide.ts` décrit les onze rayons de l’étagère (Teint,
  Poudres & lumière, Blush, Fards & liners, Sourcils, Mascaras, Faux cils,
  Rouges à lèvres, Gloss & baumes, Pinceaux, La trousse). Chaque fiche dit à
  quoi sert le rayon, où le poser, à quel moment de la routine, et donne une
  astuce.
- **Affichage** : la fiche (`ShelfGuide.tsx`) apparaît au survol ou au focus
  clavier :
  - du titre de chaque rayon sur le meuble ;
  - du titre du rayon ouvert ;
  - des icônes du rail, en une ligne (infobulle native).
- **Accessibilité** : la fiche est reliée par `aria-describedby` ; le nom du
  bouton reste le seul titre du rayon. Sur écran tactile, sans survol, elle
  s’affiche au focus.
- **Portée** : texte d’aide seulement, hors look et hors projet.

Capture : `benchmarks/2026-11-12-captures/tutoriel-blush.png`.

## 2. Trait le long des frontières de zones (`paint-seam-v1`)

- **Cause** : chaque zone dense a sa propre grille, à sa propre résolution
  (joues 768, teint 512, paupières et lèvres 2048), et classe ses cellules par
  leur centre. Le long d’une frontière, certains points ne tombent dans la
  cellule d’aucune zone. Ils restaient sans maquillage et dessinaient un
  pointillé couleur peau.
- **Correction**, à la composition seulement :
  - un point que le masque de l’atlas place dans une zone, mais qu’aucune
    grille ne couvre, lit la cellule voisine de cette zone (gauche, droite,
    haut, bas, dans cet ordre) ;
  - un point déjà couvert ne change pas, donc aucune double couche ;
  - la règle est la même sur CPU (`PaintAtlas.compose`) et sur GPU
    (`GPUPaintAtlas.surfaceNodes`), où l’appartenance et la voisine sont lues
    une fois par zone, pas par calque ;
  - `seamFill` (booléen CPU, uniforme GPU) rend la composition d’avant, pour
    comparer.

| Contrôle | Résultat |
| --- | --- |
| `tests/paint-seam.test.ts` : fond de teint uniforme sur ses zones, atlas 1024², masque v5 | 1 820 points nus sur 674 094 avant, 2 après ; aucun point déjà couvert ne change ; rien ne change hors des zones ; champs identiques au bit près |
| `density-qualification.html` (GPU contre CPU) | Réussi : champs à 1,2·10⁻⁶, composition alpha et KM à 0, peau à 0 |
| `pickup-qualification.html`, `pigment-qualification.html` | Réussis |
| Studio réel, 78 gestes de blush en travers des frontières joue / nez / paupière, rendu avec puis sans comblement | Le pointillé disparaît (captures `frontiere-avant.png` et `frontiere-apres.png`, agrandies 4 fois) |

**Ce que cette correction ne règle pas :**

- **Bande plus claire le long d’une frontière** : elle reste visible sur les
  captures. Un geste appartient à une seule zone ; l’empreinte du pinceau qui
  déborde sur la zone voisine n’y dépose rien. Près d’une frontière, chaque côté
  reçoit donc moins de matière. Corriger cela demande qu’un geste dépose dans
  toutes les zones que son empreinte recouvre, donc une nouvelle version de
  MakeupLook. Ce n’est pas fait.
- **Trou au coin du nez** de la capture de l’utilisateur : il ne vient pas des
  grilles. C’est probablement une zone du maillage sans correspondance de
  maquillage (narine, triangles partiellement projetés). Non étudié ici.
- **Duvet et gel sourcils** (`fuzzNode`, `browGelNode`) : ils gardent leur
  lecture d’avant.
- **Coût GPU** : cinq lectures par zone dense au lieu d’une par calque. Non
  mesuré, la charge du Mac ne le permettant pas.

## 3. Trois modes de graphisme

`render-quality-v1` existait déjà sur cette branche, dans le panneau Affichage
(Haut, Moyen, Bas). Il est maintenant aussi dans la barre d’état, toujours
visible : **Graphismes : Bas · Moyen · Haut** (`QualitySwitch.tsx`).

| Mode | Définition | Cheveux | Ombres de contact |
| --- | --- | --- | --- |
| Bas | 1× | Cartes, sans fibres en volume | Non |
| Moyen | 1,25× | Fibres à la lisière | Oui |
| Haut | 1,5× | Toutes les fibres | Oui |

- Un mode écrit les mêmes préférences que le panneau, hors look et hors projet.
  Un réglage fin ensuite affiche « Personnalisé ».
- Les boutons font 44 px. Vérifié dans le studio : chaque clic applique ses
  réglages et se reconnaît ensuite.
- Les niveaux eux-mêmes ne changent pas.

## Tests

- `tsc --noEmit` : réussi.
- Nouveaux tests : `tests/shelf-guide.test.ts` (une fiche par rayon, modes de
  graphisme reconnus et mémorisés) et `tests/paint-seam.test.ts`.
- Suite complète, `--maxWorkers=1`, sous charge : **1 732 réussis, 7 en échec**
  sur 1 739, dans `hair-fibres-dense`, `jewelry-hair-response` et
  `layer-allocation`. Aucune assertion en échec : ce sont des dépassements du
  délai de 5 s.
- La boucle CPU du comblement a ensuite été allégée (plus de fonction créée par
  zone et par pixel), sans changer son résultat : mêmes 1 820 et 2 points.
- Relance de ces trois fichiers, avec `paint-seam` et `skin-application`, délai
  long en ligne de commande : **42 sur 42**. Ce n’est pas une suite complète au
  vert en un seul passage.
- `density-qualification` et `pigment-qualification` repassés après
  l’allègement : réussis.

## Où voir le résultat

Sur le studio de cette branche, port 3026. Le studio habituel (port 5194, checkout
principal) n’a aucun de ces trois changements. À l’inverse, le meuble de cette
branche porte encore le monogramme « m. » : le nom « Beauty by Lilith » n’existe
que dans le checkout principal, non commité.

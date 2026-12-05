# Interface plein écran, verre liquide et outil toujours visible — 5 décembre 2026

Proposition de conception, avant tout développement. Elle s'appuie sur l'existant : mode Miroir de loge (`H`, lot 34, `LiquidGlassOverlay.tsx`, `liquid-glass.css`), studio natif `apps/desktop-gpui/` (lots 39a/39b, thème Liquid Glass / Sillage), `MobileStudio.tsx`, et sur le contrat « Liquid Glass » de la famille Blob Suite (`_modernisation/…/docs/LIQUID_GLASS_QUALITY_ROADMAP.md` : réfraction de la scène composée, profils de bord, spéculaire, ressort au toucher).

## 1. Principes

1. **La scène occupe toujours tout l'écran.** Le plein écran n'est plus un mode : c'est la mise en page normale. Le Miroir de loge devient l'interface par défaut, l'ancienne mise en page à panneaux latéraux reste disponible comme « Atelier classique » le temps de la transition.
2. **L'interface flotte sur la scène, en îlots de verre.** Ouvrir un panneau ne redimensionne jamais le canevas : pas de réallocation, pas de recompilation, pas de saut du visage (règle déjà en vigueur : ne jamais redimensionner pendant un geste). Le visage se recadre par décalage de vue quand un tiroir couvre une partie de l'écran.
3. **On sait toujours quel outil est en main.** Un seul élément, toujours au même endroit, sur bureau, en plein écran et sur mobile.
4. **Moins de texte.** Les aides passent derrière le bouton Guide unique (lot 22) ; les îlots ne portent que des icônes, une pastille de teinte et des valeurs.

## 2. La capsule d'outil (problème « parfois je ne trouve pas »)

Un îlot fixe, en bas au centre, visible en permanence :

```
 ┌───────────────────────────────────────────────────────────┐
 │ [Yeux]  ● Fard taupe  │  🖌 Déposer  │  6 mm  │  ⇋  │  ⌄  │
 └───────────────────────────────────────────────────────────┘
   étape   pastille+nom     outil         taille   miroir  menu
```

- **Étape** (catégorie) : icône + nom court ; un clic ouvre la liste des étapes.
- **Produit** : pastille vivante (fini mat / satiné / paillettes, lot 34) et nom ; un clic ouvre le nuancier de l'étape.
- **Outil** : Déposer, Estomper, Effacer, Coton, Rotation. Clic = menu radial (`Tab`, existant) ; molette sur la capsule = outil suivant.
- **Taille** en mm estimés (`formatBrushDiameter`) ; glisser horizontalement = régler.
- **Miroir** et état « réserve vide » (anneau qui se vide) quand le pinceau illimité est désactivé.
- **Rien à peindre** (étape du personnage, aucun produit) : la capsule l'écrit en un mot (« Rotation seule ») au lieu de laisser un pinceau inactif.

Compléments :
- **Mémoire par étape** : chaque étape retient son dernier outil et son dernier produit ; revenir sur Yeux rend exactement le fard et l'outil quittés (préférence locale, hors look et projet).
- **Curseur parlant** : l'anneau du pinceau prend la teinte du produit et un petit glyphe d'outil à côté ; changement d'outil = court halo sur la capsule.
- **Pendant un geste**, les îlots descendent à 25 % d'opacité, sauf la capsule ; ils reviennent au relâchement.

## 3. Disposition bureau (au-dessus de 800 px)

```
┌──────────────────────────────────────────────────────────────────────┐
│ ◉ Étapes        ┌ titre discret ┐            ↶ ↷  🕘  ⤓  ⛶  ? │ ← îlot haut droit
│ ┃ Visage                                                             │
│ ┃ Cheveux                                                            │
│ ┃ …           (scène plein écran, visage centré)        ┌──────────┐ │
│ ┃ Yeux  ●                                                │ Nuancier │ │ ← tiroir à la demande,
│ ┃ Lèvres                                                 │ Calques  │ │   se replie au premier geste
│ ┃ Rendu                                                  └──────────┘ │
│                  [ capsule d'outil, bas centre ]                      │
└──────────────────────────────────────────────────────────────────────┘
```

- **Rail des étapes** : pilule verticale à gauche, icônes seules, nom au survol ; l'étape active et celles déjà maquillées sont marquées.
- **Haut droit** : annuler, rétablir, historique, exporter, plein écran, Guide.
- **Tiroir droit** (nuancier, calques, réglages DialKit en mode Simple) : s'ouvre depuis la capsule ou un raccourci, se replie automatiquement au premier `pointerdown` sur le visage, reste épinglable.
- **Plein écran réel** : bouton `⛶` et touche `F` (API Fullscreen, préférence mémorisée, retour propre sur Échap). Sur macOS natif, plein écran système de la fenêtre GPUI.

## 4. Verre liquide

### Web

Aujourd'hui `backdrop-filter: blur(18px) saturate(1.8)` : un flou, pas une réfraction.

Proposition `studio-glass-v1` : une **passe de rendu** dans `StudioLighting`, juste avant la sortie, qui réfracte la scène composée sous les îlots, comme le `liquidGlass` de Blob Suite.
- Les rectangles des îlots (position, rayon, profil) sont lus dans le DOM (`ResizeObserver`) et passés en uniformes : au plus 8 formes, distance signée par forme, aucun texture ni attribut ajouté à la peau.
- Optique : profil de bord (convexe, squircle, lèvre), indice, grossissement léger, aberration chromatique faible, flou de fond, spéculaire de bord orienté par la lumière clé du studio, ombre portée douce.
- Ressort au toucher (press, drag, release) sur la capsule et les boutons, comme la référence.
- Le contenu des îlots (texte, icônes) reste du DOM net, sur fond transparent : accessibilité et lecture d'écran préservées.
- Repli : flou CSS actuel sur WebGL2 ou matériel faible ; `.solid-ui` sous `prefers-reduced-transparency` et au niveau graphique Éco.
- Option absente = rendu actuel au pixel près ; coût mesuré et borné (cible < 0,5 ms à 1080p).

### Natif (GPUI)

Le même shader WGSL vit dans `crates/makeup-render/` (`glass.wgsl`) et sert les deux : le studio GPUI le compose sur le `DynamicRenderTarget` existant, le web l'appelle via `wgslFn` en TSL. Une seule définition de l'optique, deux applications.

## 5. Mobile (390 × 844 et paysage)

But : rendre au visage ~85 % de l'écran au lieu des panneaux empilés.

```
┌──────────────────────┐
│ ↶  ↷        ⛶   ?    │ ← 44 px, sous l'encoche (safe-area)
│                      │
│     visage plein     │
│        écran         │
│                      │
│                      │
│ ┌──────────────────┐ │
│ │Yeux ● Fard 🖌 6mm│ │ ← capsule (56 px), la seule barre permanente
│ └──────────────────┘ │
└──────────────────────┘
```

- **Une seule barre permanente** : la capsule, réduite à étape · pastille · outil · taille.
  - Toucher l'étape → bandeau d'étapes horizontal défilant.
  - Toucher la pastille → feuille du nuancier.
  - Glisser horizontalement sur la capsule → outil suivant ; glisser verticalement → taille.
- **Feuille du bas à crans** (aperçu 25 % / moitié / plein) pour nuancier, calques, réglages, styles. Elle passe par-dessus la scène ; à mi-hauteur, la caméra recadre le visage dans la moitié visible (décalage de vue, pas de redimensionnement).
- **Gestes** : deux doigts tourner/zoomer, tap deux doigts annuler, trois doigts rétablir (existants) ; appui long = pipette ; double tap = recadrer le visage.
- **Paysage** : rail d'étapes à gauche, capsule en bas, feuille latérale.
- **Plein écran réel** :
  - Android : API Fullscreen (bouton `⛶`).
  - iPhone : Safari ne permet pas le plein écran d'un élément ; installer en application d'écran d'accueil (manifeste PWA `display: standalone`, `viewport-fit=cover`, safe areas), ce qui supprime les barres du navigateur.
- **Moins de texte** : aucune aide permanente ; le Guide s'ouvre en feuille.

## 6. Découpage proposé (lot 40)

| Lot | Contenu | Où |
|---|---|---|
| 40a | Mise en page plein écran à îlots, capsule d'outil, mémoire par étape, curseur parlant, plein écran `F` | Web |
| 40b | Mobile : capsule unique, feuille à crans, recadrage par décalage de vue, gestes, manifeste PWA | Web |
| 40c | Passe `studio-glass-v1` (réfraction, profils, spéculaire, ressort) avec replis | Web + `crates/makeup-render` |
| 40d | Parité GPUI : mêmes îlots et capsule dans `apps/desktop-gpui`, plein écran système, même shader | Natif |

Critères communs : canevas jamais redimensionné à l'ouverture d'un îlot ; capsule visible dans 100 % des états (preuve headless : bureau, Miroir, mobile portrait et paysage, chaque étape) ; parcours clavier et lecteur d'écran du lot 6 rejoués ; option de verre absente = 0/255 ; budget `check:performance` tenu ; essai sur un vrai iPhone et un vrai Android avant d'annoncer le mobile.

## 7. Décisions du 5 décembre 2026

- **Validé par l'utilisateur** : la mise en page plein écran à îlots devient le défaut ; la capsule d'outil est en bas au centre.
- **Atelier classique** (laissé à notre choix) : l'ancienne mise en page reste accessible par un réglage « Mise en page : Plein écran / Atelier classique » (préférence locale, hors look et projet), pendant la transition. Elle sera retirée seulement quand le lot 40 aura été validé sur bureau et sur au moins un vrai téléphone, et que tous les bancs qui pilotent le studio utiliseront la nouvelle mise en page. Les bancs historiques qui en dépendent la forcent explicitement en attendant.

# Lot 40b — plein écran mobile

Date : 5 décembre 2026
Branche : `claude/lot40-plein-ecran`
Référence : section 5 de `DESIGN_INTERFACE_2026-12-05.md`, puis le lot 40a (`benchmarks/2026-12-05-lot40a-interface-plein-ecran-rapport.md`).

## Résumé

Sur le layout mobile, la mise en page plein écran (`immersive-layout-v1`, préférence `makeup-lab.layout.v1`) devient aussi le défaut, avec la classe `.is-mobile-immersive` en plus de `.is-mobile`. La **capsule d’outil est la seule barre permanente**. Les onglets historiques et la barre pinceau sont retirés ; la barre des vues, l’avant/après et le bandeau d’état sont masqués (l’état reste lu par les lecteurs d’écran). L’Atelier classique mobile reste disponible par le bouton de mise en page de la barre haute.

Aucun changement de format `MakeupLook` ou `.makeup`, de solveur ni de shader. Le studio reçoit trois ajouts d’interface : `pickAt()`, `cancelPress()` et `strokeCount`. Ouvrir, agrandir ou fermer la feuille ne redimensionne jamais le canevas : le visage se recadre par décalage de vue (`studio-view-inset-v1`), en bas en portrait et à droite en paysage.

## Ce qui est livré

### Barre haute minimale
- Flottante sous l’encoche (`env(safe-area-inset-top)`).
- À gauche : Annuler, Rétablir, Calques et Plein écran. À droite : Exporter, Enregistrer, Mise en page et Guide.
- Toutes les cibles font 44 px. La barre passe à 25 % pendant un geste.
- Le bouton Plein écran est masqué quand l’API Fullscreen manque (iPhone). Sur Android, il appelle `requestFullscreen({ navigationUI: 'hide' })`.
- L’icône de mise en page (`PanelLeft`) se distingue de celle du plein écran. Ce bouton lit désormais `layout` et non `immersive` (réservé au bureau) : sans cette correction, il n’aurait jamais quitté le plein écran mobile.

### Capsule (ImmersiveChrome, chargé en `React.lazy`)
- Contenu : étape (icône), pastille et nom de la teinte, outil, taille, miroir, et chevron de la trousse (feuille Produits et pinceau).
- Glisser horizontalement sur la capsule (48 px) passe à l’outil suivant ; glisser verticalement règle la taille. Le clic qui suit un glisser est avalé.
- La capsule se place juste au-dessus de la feuille ouverte, à tous les crans. En paysage, elle se centre dans la zone libre à gauche de la feuille latérale.
- Étapes :
  - en portrait, bandeau horizontal défilant (`capsule-steps is-band`), ouvert depuis le bouton d’étape ;
  - en paysage, rail d’icônes permanent à gauche (`is-rail`).

  Choisir une étape ouvre sa feuille, comme les anciens onglets.

### Feuille du bas à trois crans
- Crans : aperçu à 30 dvh, moitié à 50 dvh (à chaque ouverture), plein jusque sous la barre haute. L’attribut `data-sheet` est posé sur la racine et la CSS en tire `--mobile-sheet`.
- Poignée `sheet-grabber` (44 px) : toucher passe au cran suivant, glisser choisit le cran le plus proche (`nearestDetent`), flèches haut et bas au clavier.
- La feuille porte nuancier, réglages, calques (bouton Calques de la barre haute) et trousse, avec les panneaux et l’en-tête historiques (`MobilePanelHeading`) passés en `position: fixed`.
- En paysage, la feuille devient latérale, à droite (44 vw, au plus 380 px).
- Recadrage : l’effet de couverture de `ImmersiveChrome` est généralisé. Il réunit les rectangles de l’en-tête et du panneau visible : une union qui fait au moins 70 % de la largeur de la scène donne une couverture en bas, sinon une couverture à droite. Un `ResizeObserver` suit les crans.

### Gestes
- **Appui long immobile = pipette** : 520 ms, 10 px de tolérance, un seul doigt.
  - Le premier appui tactile peint au bout de 80 ms. `Studio.cancelPress()` abandonne donc l’appui comme l’arrivée d’un second doigt.
  - Si l’appui a déjà enregistré un geste, App l’annule par `undo()`, au bit près, puis `Studio.pickAt()` reprend le produit posé à cet endroit. C’est le même chemin que `Alt + clic`, factorisé.
  - Vibration brève quand le navigateur la permet.
- **Double tap = recadrer** : deux tapes de moins de 280 ms, à moins de 320 ms et 32 px d’écart. La vue en cours est rétablie (`showView(viewAngle)`).
  - Seulement si les tapes n’ont rien déposé (`Studio.strokeCount` inchangé) : avec un pinceau, le double tap se fait hors du visage ; avec Rotation, n’importe où.
- **Conservés** (code inchangé) :
  - deux doigts tournent et zooment ;
  - un tap à deux doigts annule, à trois doigts rétablit ;
  - le délai tactile de 80 ms ;
  - la file des appuis pendant une allocation de calque.

### PWA
- `public/manifest.webmanifest` : `display: standalone`, `start_url` et `scope` en `./`, icône `favicon.svg`, couleurs du thème clair.
- `index.html` relie le manifeste et ajoute les métadonnées `mobile-web-app-capable`, `apple-mobile-web-app-capable` et `apple-mobile-web-app-title`. `viewport-fit=cover` était déjà présent.
- Aucun service worker, aucun appel réseau ajouté. La CSP du build ne restreint que `connect-src`, et les chemins sont les mêmes que `favicon.svg`. Le build Sites n’est donc pas touché, mais il n’a pas été republié.

## Mesures

Chrome for Testing sans écran, contexte tactile (`isMobile`, `hasTouch`, DPR 2), accueil fermé, niveau graphique fixé à Élevé. La part de l’écran laissée à la scène est mesurée par échantillonnage toutes les 8 px (canevas, ou voile transparent de l’Atelier classique).

| Part de l’écran à la scène | Avant (mobile historique) | Après (plein écran) |
|---|---|---|
| Portrait 390 × 844, au repos | 76,0 % | **91,4 %** |
| Portrait, feuille Teint ouverte (moitié) | 40,2 % | **41,1 %**, visage recadré dans la moitié haute |
| Paysage 844 × 390, au repos | 52,1 % | **86,1 %** |
| Paysage, feuille Teint ouverte | 34,5 % | **47,7 %** |

Autres mesures :
- **Canevas** : 390 × 844 constant dans tous les états en plein écran. L’Atelier classique mobile garde ses barres dans le flux, avec un canevas de 390 × 714.
- **Couverture par cran** (portrait) : aperçu 260 px, moitié 428 px, plein 716 px, plafonnée par le recul maximal de 1,6.
- **Budget `check:performance`** : JS initial gzip **799 002** / 800 000, total 1 936 881 / 1 940 000, 39 pipelines au chargement. Pour mémoire, le lot 40a était à 798 698 et `da770d2` à 798 118.

## Preuves

- `scripts/lot40-layout-drive.mjs` (`PART=all`) : **160/160** contrôles passent, dont tous ceux du bureau (lot 40a). Côté mobile, en portrait et en paysage :
  - plein écran par défaut, sans onglets ni barre pinceau ;
  - capsule visible et canevas inchangé au repos et à 8 étapes ;
  - bandeau (portrait) ou rail (paysage) ;
  - feuille ouverte et visage recadré, en bas ou à droite ;
  - capsule visible aux trois crans, et crans croissants ;
  - feuille fermée : vue sans décalage ;
  - geste au doigt ;
  - appui long : pipette (« Blush · rose boisé repris au pinceau ») sans dépôt restant ;
  - tap à deux doigts : annuler ;
  - glisser sur la capsule : outil puis taille ;
  - double tap hors du visage : caméra ramenée de `[38,4 ; 2 ; 48]` à `[0 ; 2 ; 62,4]` ;
  - trousse depuis la capsule ;
  - manifeste `standalone` ;
  - ordre de la barre haute ;
  - retour à l’Atelier classique (préférence écrite, onglets revenus) ;
  - part d’écran supérieure au classique.

  Les gestes passent par CDP `Input.dispatchTouchEvent`. Captures dans `output/lot40/` (`mobile-*`), avec la référence avant dans `avant-mobile-*.png` et `mobile-*-classique.png`.
- `scripts/lot6-a11y-drive.mjs` : la partie mobile suit désormais la capsule et le bandeau d’étapes quand les onglets sont absents. Sur les états accueil, teint, personnage, rendu et bandeau : contraste 0, cibles sous 44 px 0, annonces « Visage affiché » et « Pinceau prêt ». Bureau inchangé, avec un ordre clavier de 44 arrêts. Résultat : « accessibilité : OK ».
- Tests unitaires : `tests/lot40-immersive-layout.test.ts` (8, dont les crans). `tsc --noEmit` passe ; `oxfmt` et `oxlint` sont propres sur les fichiers du lot.
- Suite complète (`vitest run --maxWorkers=2`, via Portly) : 2 355 tests réussis, 1 ignoré, 3 en échec dans `tests/face-motion-pointer.test.ts`. Ces 3 échecs sont antérieurs au lot 40 : ils se reproduisent à l’identique sur `da770d2`.

## Limites

- **Aucun essai sur un vrai téléphone.** Le document de conception l’exige avant d’annoncer le mobile. Les gestes sont simulés par CDP dans Chrome ; Safari iOS (standalone, safe areas réelles, `100dvh`) et un Android physique restent à essayer.
- En plein écran mobile, plusieurs entrées ne sont pas reprises :
  - Mes looks, Importer, Historique visuel et l’Accueil, absents de la barre haute faute de place à 390 px (l’accueil reste accessible au premier lancement) ;
  - la barre des vues (cadrages nommés, yeux forcés, Tout effacer) et la rangée Avant / Essayer / Shooting / Inspire-moi ;
  - le bouton des zones en pointillés.

  L’inspecteur garde « Effacer tous les gestes », et l’Atelier classique mobile garde toutes ces entrées. Un menu « Plus » dans la barre haute serait la suite logique.
- L’appui long sur le visage avec un pinceau dépose puis annule. C’est exact au bit près, mais un rejeu d’annulation s’exécute. Pendant une allocation de calque (`layerJob`), l’annulation peut être refusée : le dépôt reste alors et la pipette s’applique quand même.
- Le double tap ne recadre pas s’il a déposé (pinceau sur le visage) : il faut toucher le fond ou passer en Rotation.
- L’icône PWA est le SVG existant. Une icône PNG 512 px et `apple-touch-icon` amélioreraient l’installation sur iPhone.

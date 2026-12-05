# Lot 40e — plein écran mobile : menu « Plus », appui long sans dépôt, double tap, icônes PWA

Date : 5 décembre 2026
Branche : `t3/lot40e-mobile-plus-menu`
Référence : limites du lot 40b (`benchmarks/2026-12-05-lot40b-mobile-plein-ecran-rapport.md`).

## Résumé

Le lot corrige les quatre limites relevées au lot 40b, sans changer le format `MakeupLook` ou `.makeup`, les solveurs, les shaders, ni ajouter de préférence :

1. **Menu « Plus »** dans l’îlot haut du plein écran mobile : Mes looks, Importer un look, Historique visuel, Revoir l’accueil, la barre des vues, Après / Avant / Rideau, Essayer sur une photo / à la caméra, Shooting, Inspire-moi, Zones en pointillés, Tout effacer et Atelier classique.
2. **Appui long avec un pinceau** : plus aucun dépôt, donc plus d’annulation. L’appui immobile reste retenu jusqu’à un déplacement ou au relâchement (`touch-hold-v1`).
3. **Double tap** : recadre aussi sur le visage avec un pinceau, sans dépôt. Une tape brève attend la fenêtre du double tap (320 ms) avant de déposer.
4. **Icônes PWA PNG** : `apple-touch-icon.png` 180 × 180, `icon-192.png` et `icon-512.png`, rendues localement depuis `favicon.svg`.

## Ce qui est livré

### Menu « Plus » (`MobileMoreMenu.tsx`, chargé à la demande)
- Bouton `…` (« Plus d’actions », 44 px) dans l’îlot haut, entre Rétablir et Calques. Il remplace dans cet îlot le bouton Historique visuel, que la CSS masquait déjà sur mobile. Il n’existe que sur le plein écran mobile ; le bureau et l’Atelier classique ne changent pas.
- **Barre haute à 390 px** : avec ce bouton, elle débordait et le bouton Guide sortait de l’écran. Le bouton « Mise en page » du bandeau est donc masqué sur le plein écran mobile. Le retour à l’Atelier classique passe par l’entrée « Atelier classique » du menu (même `chooseLayout`, même préférence `makeup-lab.layout.v1`). Le pilote vérifie qu’aucun bouton de la barre ne sort de l’écran.
- Le panneau est **non modal** (`role="dialog"`, « Plus d’actions »). Il s’ouvre sous la barre haute (z-index 31, au-dessus de la feuille). Sa hauteur est bornée par `--capsule-bottom` + `--capsule-height` : il ne recouvre jamais la capsule, feuille ouverte ou non. Le canevas n’est ni redimensionné ni recadré.
- Clavier et focus :
  - à l’ouverture, le focus va sur la première entrée ;
  - Échap ferme le menu et rend le focus au bouton ;
  - un appui hors du panneau le ferme ;
  - une entrée qui ouvre une fenêtre ferme d’abord le menu, puis le focus suit la fenêtre.
  
  Le bouton porte aussi la référence `historyButton` d’App : à la fermeture de la frise, le focus y revient.
- **Aucune logique dupliquée** : chaque entrée appelle le gestionnaire de l’Atelier classique, transmis par App dans un seul objet `more`.
  - `setLibraryOpen`, `setPhotoOpen`, `setCameraOpen`, `setShootingTab`, `setConfirmReset`, `setWelcome` et `showView` sont repris tels quels.
  - `chooseCompare` (Après / Avant / Rideau) et `toggleOutlines` sont extraits d’App. Ils servent aussi au sélecteur de la barre des vues et au bouton de la barre pinceau classique.
  - Les vues réutilisent le composant `ViewAngles` (Face, ¾, Lèvres, Bouche, Yeux, Cou, cadrages de détail). « Bouche » laisse le menu ouvert pour l’angle suivant.
  - Importer ouvre le champ de fichier de `ProjectFiles`, partagé par une nouvelle prop facultative `importInput`. Ce sont la même validation et le même worker.
- La barre des vues reste masquée, mais passe en `display: contents` sur mobile plein écran : seuls la frise d’historique et le dialogue « Tout effacer » qu’elle porte s’affichent. Un ancêtre en `display: none` empêchait aussi le dialogue modal de s’afficher. Sur cet écran, la frise est fixée sous la barre haute, hauteur bornée au-dessus de la capsule.
- Deux défauts du plein écran mobile, trouvés par le pilote, sont corrigés en CSS :
  - la croix de la carte Shooting / Inspire-moi était recouverte par la barre haute ;
  - l’accueil rouvert restait caché sous la feuille ouverte.

  Les deux cartes sont désormais fixées sous la barre haute (z-index 25), avec une hauteur bornée au-dessus de la capsule. Le sélecteur porte `.app-shell` : la feuille de style du Shooting, chargée à la demande, arrive après dans la cascade.

### Retenue tactile `touch-hold-v1` (`pending-pointer-stroke.ts`, `studio.ts`)
- `ImmersiveChrome` appelle `Studio.setTouchGestures(TOUCH_GESTURES)` sur mobile, et `null` au démontage. Sans cet appel (Atelier classique, bureau, bancs), l’arbitrage historique de 80 ms est identique au bit près.
- **Appui immobile** : passé 80 ms, `PendingPointerStroke` garde les échantillons tant que le doigt ne s’est pas déplacé de plus de 10 px (`slop`).
  - Au premier déplacement au-delà, le dépôt reprend avec les heures d’arrivée d’origine, par le même chemin que l’arbitrage historique (`flushTouch(true)`).
  - L’appui long (520 ms) appelle `cancelPress()`, qui retire les échantillons : **rien n’a été déposé**, `undo()` n’est plus appelé. Le repli `undo()` d’App reste en place pour le cas où un geste aurait quand même été enregistré.
- **Tape brève** (< 280 ms, immobile) : au relâchement, elle est garée (`parkedTap`) pendant 320 ms puis rejouée comme un appui à part entière. Elle garde son appui (`press`), son début, ses échantillons et leurs heures. Les gestes courts ne sont donc pas perdus : ils sont déposés avec 320 ms de retard.
- Si le studio est occupé à ce moment (préparation des shaders, ouverture), la tape attend par pas de 50 ms, 10 s au plus, au lieu d’être perdue. Ce cas s’est produit dans le pilote juste après une pipette.
- **Double tap** : une seconde tape qui commence à moins de 32 px et se relâche dans la fenêtre, brève et immobile, n’est pas déposée, et la première non plus. L’interface recadre alors, comme avant, puisque `Studio.strokeCount` n’a pas changé.
- Dans tout autre cas, la tape garée est rejouée **avant** ce qui suit :
  - une seconde tape trop tardive ou trop lente ;
  - un déplacement ;
  - un appui long (pipette) ;
  - un second doigt (le tap à deux doigts annule donc bien cette tape) ;
  - un dépôt de l’appui suivant (`flushTouch(true)`).
- Pas de tape garée pendant une allocation de calque (`layerJob`) ou une pose de travail (`poseGate`) : leurs files existantes restent seules maîtres. L’appui immobile y reste retenu.

### Icônes PWA
- Elles sont générées par ImageMagick (rendu SVG interne) depuis `public/favicon.svg`, sans réseau.
- `apple-touch-icon.png` est carrée et opaque : iOS applique son propre masque. `icon-192.png` et `icon-512.png` gardent les coins arrondis du SVG.
- Le manifeste liste ces deux PNG après le SVG, et `index.html` relie `apple-touch-icon`.

## Mesures

Chrome for Testing sans écran, contextes tactiles (`isMobile`, `hasTouch`, DPR 2), serveur Vite du worktree via Portly. La charge du Mac variait de 11 à 21 pendant les essais.

| Contrôle | Résultat |
|---|---|
| `scripts/lot40-layout-drive.mjs` (`PART=all`) | **208/208** : 59 bureau (inchangés), 147 mobile dont 44 pour le menu Plus, 2 de comparaison mobile |
| Appui long sur la joue (portrait, paysage) | `strokeCount` relevé 4 fois pendant l’appui : 1, 1, 1, 1 ; après : 1 ; `canRedo` faux (aucune annulation) ; « Pipette : Blush · rose boisé repris au pinceau » |
| Tape brève sur la joue | 1 → 2 gestes (le point est déposé) |
| Double tap sur le visage, pinceau Blush | 2 → 2 gestes ; caméra `[38,4 ; 2 ; 48]` → `[0 ; 2 ; 62,4]` |
| Double tap hors du visage (lot 40b) | inchangé, même recadrage |
| Menu Plus, portrait 390 × 844 | panneau y = 60 → 334, capsule à y = 352 : aucun recouvrement ; focus sur « Mes looks » ; 0 cible sous 44 px ; Échap ferme et rend le focus |
| Menu Plus, paysage 844 × 390 | panneau y = 60 → 306, capsule à y = 324 ; mêmes contrôles |
| Entrées du menu | chacune ouvre ce qu’ouvre l’Atelier classique, au premier plan (point haut non recouvert), canevas inchangé : Mes looks, Historique visuel, Rideau, photo, caméra (sans demander la caméra), Shooting, Inspire-moi, Tout effacer, accueil, sélecteur de fichier d’Importer, vue ¾ gauche, Avant / Après, zones en pointillés aller-retour, Atelier classique |
| Barre haute portrait | historique x = 8, Guide x = 338, aucun bouton hors de l’écran |
| Part de l’écran à la scène | portrait 91,2 % au repos / 41,0 % feuille ouverte, paysage 86,0 % / 47,6 % (lot 40b : 91,4 / 41,1 et 86,1 / 47,7) |
| `scripts/lot6-a11y-drive.mjs` | « accessibilité : OK » ; nouvel état mobile « plus » : 45 éléments, 0 contraste, 0 cible sous 44 px, focus rendu au bouton ; bureau : 44 arrêts clavier, inchangé |
| `tests/lot40e-touch-hold.test.ts` | 8/8 : arbitrage de 80 ms inchangé sans tolérance, retenue et reprise au déplacement, tape déposée à 320 ms à son heure, double tap sans dépôt, seconde tape tardive (deux dépôts dans l’ordre), appui long abandonné, appui immobile plus long |
| `npm run typecheck` | OK |
| `npm run check:performance` | JS initial gzip **799 864** / 800 000 (lot 40b : 799 002, soit +862 o), total 1 939 549 / 1 940 000, 39 pipelines au chargement |
| `npm test -- --maxWorkers=4` | 2 363 réussis, 1 ignoré, 3 en échec dans `tests/face-motion-pointer.test.ts` (`matchMedia` absent). Ces 3 échecs sont préexistants : messages identiques avec `studio.ts` et `pending-pointer-stroke.ts` de `c6d281b` |

Le menu (`MobileMoreMenu`) est un chunk à part. Le JS initial ne reçoit que :
- la retenue tactile de `Studio` ;
- l’objet `more` d’App ;
- `chooseCompare` et `toggleOutlines`, extraits d’App ;
- la prop `importInput` de `ProjectFiles`.

Les icônes du menu sont celles déjà présentes dans le chunk initial. Seule l’icône `…` (`MoreHorizontal`) est nouvelle, et elle est dans le chunk paresseux d’`ImmersiveChrome`. Une première version avec quatre icônes de plus dépassait le budget du JS total de 252 o.

Captures : `output/lot40/mobile-portrait-plus.png`, `mobile-paysage-plus.png` (non versionnées).

## Limites

- **Aucun essai sur un vrai téléphone.** Les gestes sont simulés par CDP (`Input.dispatchTouchEvent`) dans Chrome sans écran ; Safari iOS et un Android physique restent à essayer.
- Une tape brève sur le visage avec un pinceau dépose **320 ms après le relâchement** (fenêtre du double tap). Un appui immobile plus long n’apparaît qu’au premier déplacement de plus de 10 px ou au relâchement. Les heures d’arrivée sont conservées, mais le retour visuel est retardé.
- Le premier dépôt d’une tape qui précède de peu un double tap (deux tapes rapprochées) est sacrifié : c’est la définition du geste.
- Pendant une allocation de calque ou une pose de travail, l’appui immobile reste retenu (l’appui long ne dépose rien), mais une tape brève n’est pas garée : un double tap sur le visage y dépose donc ses deux points et ne recadre pas.
- Le menu ne reprend pas « Yeux forcés » (bouton de la barre des vues) ni le niveau graphique et les FPS (`GraphicsStatus`). Le niveau graphique reste accessible par l’étape Rendu.
- Budget du JS initial : il ne reste que **136 o**. Le lot suivant devra libérer de la place avant d’ajouter du code au chunk initial.
- Le bouton « Essayer » de la barre des vues, masquée sur mobile, garde la référence de retour du focus des essayages photo et caméra (`tryOnButton`). Quand on les ferme après les avoir ouverts depuis le menu Plus, le focus n’est donc pas rendu au bouton `…`. Le corriger demande quelques octets dans le chunk initial.

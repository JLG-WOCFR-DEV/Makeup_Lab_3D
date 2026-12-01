# Lot 6 · Accessibilité (contrastes, annonces, noms de teintes, focus)

## Méthode

`scripts/lot6-a11y-drive.mjs` audite le studio réel (bundle de production figé, Chrome sans écran, contextes jetables) sur bureau 1440 × 900 (accueil, Teint, Visage, Cheveux, Lèvres avec teintes ouvertes, Rendu) et mobile 390 × 844 (accueil, Teint, Personnage, Rendu) :

- **contrastes WCAG AA** : chaque élément visible portant du texte, y compris sous le pli des panneaux défilants ; couleur du texte (opacités cumulées) composée sur le fond réel (couches semi-transparentes empilées, fond de scène pour les cartes posées sur le visage) ; seuil 4,5:1, ou 3:1 pour un grand texte ; les commandes désactivées sont exemptées comme le prévoit WCAG 1.4.3. Les couleurs sont lues par un canevas 1 × 1, donc tout format CSS (oklch, color-mix de DialKit) est pris en compte ;
- **focus visible** : parcours au Tab (90 pressions sur Teint, 70 sur Rendu, bureau) ; chaque élément atteint doit porter un contour ou une ombre de focus ;
- **cibles** : toute commande visible et active sous 44 px (règle du projet) est listée ; l’échec est réservé aux cibles sous 24 px (WCAG 2.5.8) ;
- **annonces** : un `MutationObserver` relève le texte de chaque région `aria-live` persistante.

Le studio n’a qu’un thème (`color-scheme: light`, `tokens.css`) : l’audit porte sur ce thème seul. `AUDIT_ONLY=1` relève sans échouer ; l’état initial est dans `output/lot6/a11y-avant/`.

## État initial (après les sujets 1 à 4)

- Contrastes : aucun échec sur les textes visibles du premier écran (55 à 64 éléments par état), ni ensuite sous le pli.
- Focus : 41 éléments atteints sur Teint et 39 sur Rendu, tous avec un indicateur. Le contour global ne couvrait pourtant que `button`, `a`, `input`, `select` : un `summary`, un `textarea` ou un élément rendu focalisable par `tabindex` hors composants dépendait de leurs règles propres.
- Cibles : la marque « Makeup Lab » (lien d’accueil) mesurait 43 px de haut ; le bouton Diagnostics du bandeau d’état 28 px ; la poignée de largeur du panneau des réglages 12 px de large.
- Annonces : seul le bandeau d’état (`role="status"`, `aria-live="polite"`) était persistant. Il annonçait déjà enregistrement, import et export, ainsi que les consignes d’étape. Les messages de préparation (« Préparation du visage », « Préparation du rendu », « Mise à jour du rendu… ») et l’erreur GPU (« Le rendu est interrompu », `role="alert"`) étaient insérés puis retirés du document, ce que les lecteurs d’écran annoncent irrégulièrement, et rien n’annonçait que le pinceau devenait prêt.
- Noms de teintes : les pastilles du nuancier, de la trousse, du mode focus, des calques et du bouton mobile portent toutes un nom textuel. Seul le bouton flottant « Produits et pinceau » (bureau) montrait la teinte au pinceau par sa seule couleur.

## Corrections

- `StudioAnnouncer.tsx` (`studio-announcer-v1`) : deux régions persistantes, polie et assertive, toujours dans le document. Polie : « Visage affiché. Le pinceau se prépare ; vous pouvez déjà choisir une étape et une teinte. », puis « Pinceau prêt : vous pouvez peindre. » au premier `interactive` après le démarrage (même si l’ouverture d’une étude enregistrée retient encore le studio juste après), puis « Préparation du rendu… » / « Rendu prêt. » pour les préparations ultérieures. Assertive : « Le rendu est interrompu. <cause> » une seule fois par erreur (GPU refusé ou perdu). Les messages visuels correspondants perdent leur `role` pour éviter les doubles annonces ; l’échec d’ouverture d’un exemple garde son `role="alert"`. Enregistrement, import et export restent annoncés par le bandeau d’état.
- Bouton flottant de la trousse : nom « Produits et pinceau · <teinte> ». `scripts/shelf-ui-proof.mjs`, qui cherchait le nom exact, accepte désormais ce suffixe.
- Focus : règle complémentaire `:where(textarea, summary, [tabindex]:not([tabindex="-1"]), [role=slider], [contenteditable=true]):focus-visible`, de spécificité nulle pour ne jamais écraser les anneaux propres aux composants (pastilles, barre d’outils, DialKit).
- Cibles : la marque prend 44 px de haut ; le bandeau d’état passe à 44 px (au lieu de 43 px + 16 px de marge) et son bouton Diagnostics à 44 px de haut.

## Restes consignés

- La poignée de largeur des panneaux (`PanelResizer`, 12 px) reste sous 24 px. Elle est isolée entre deux panneaux (exception d’espacement de WCAG 2.5.8), se règle aussi au clavier (flèches, Début/Fin, Entrée) et revient à l’origine au double-clic. L’élargir changerait la mise en page des panneaux.
- Les textes posés sur le visage 3D (pastille de zone survolée, carte de préparation) sont mesurés sur la couleur de fond de la scène, pas sur les pixels du rendu ; leurs cartes sont opaques à 96 %, ce qui rend l’écart négligeable.
- Les listes déroulantes DialKit ouvertes (portail) et les états de survol ne sont pas mesurés. L’interface du présentoir 3D (canevas) n’a pas d’équivalent textuel de sa vue ; le nom de la teinte, sa fiche et ses boutons en tiennent lieu.
- Aucun thème sombre n’existe : rien à auditer de ce côté.

## Vérifications

- `scripts/lot6-a11y-drive.mjs` après corrections (bundle `output/lot6/dist`) : 0 échec de contraste sur 58 à 71 textes par état au bureau et 19 à 40 sur mobile ; 41 et 39 éléments atteints au clavier, tous avec un indicateur de focus ; plus aucune cible sous 44 px hormis la poignée de largeur ; annonces relevées sur bureau et mobile : « Visage affiché… », « Pinceau prêt : vous pouvez peindre. », consignes d’étape, puis « Enregistrement de l’étude… » et « Étude et champs enregistrés sur ce navigateur… » (enregistrement dans le contexte jetable). Résultats et captures dans `output/lot6/a11y/`, état initial dans `output/lot6/a11y-avant/`.
- `tests/studio-announcer.test.ts` : séquence visage → pinceau prêt, y compris une fin de démarrage suivie d’une ouverture d’étude, préparations ultérieures, erreur GPU annoncée une seule fois.
- `scripts/desktop-overlay-proof.mjs` et `scripts/shelf-ui-proof.mjs` sur le serveur de preuve 5473 : parcours OK, `passed: true`, aucune petite cible.

## Complément : carte « Rejouer » sur mobile

Dans un onglet `?example=<style>` sur mobile, la carte du rejeu pas à pas (`StyleReplay.tsx`, 340 px de large à 64 px du haut de la scène) couvrait le visage et gênait la retouche. Sur le layout mobile seulement (prop `compact`), elle devient une barre de 58 px posée en bas de la scène, au-dessus de la barre d’outils : Étape précédente, état court (« Soft glam · 4/5 · Mascara », avec l’état complet pour les lecteurs d’écran), Étape suivante, Détails (`aria-expanded`) et Masquer, tous à 44 px. Les chapitres, l’explication de l’étape et « Visage nu » s’ouvrent par Détails, repliés par défaut ; le bouton de réouverture reste aussi en bas. Le bureau garde la carte complète à sa position historique (16 px, 64 px). `scripts/lot6-replay-drive.mjs` (Soft glam, Chrome sans écran) vérifie sur mobile la barre à 75 % de la hauteur de scène, le centre du visage libre, les détails repliés, Précédente puis Suivante, l’ouverture des détails, la réouverture sous le visage, et sur bureau la carte complète inchangée. Captures dans `output/lot6/replay/`.

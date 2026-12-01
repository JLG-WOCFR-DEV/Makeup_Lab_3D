# Lot 6 — Historique visuel (1er décembre 2026)

## Parcours

Le bouton **Historique visuel** (icône d’horloge) se trouve à gauche d’Annuler, sur bureau et sur mobile. Il ouvre une frise non modale au-dessus de la barre des vues. Le premier point est **Visage nu**. Viennent ensuite la fin de chaque étape du parcours dans l’ordre des gestes : Teint, Sculpter, Yeux, Lèvres… Une étape qui revient plus tard forme un nouveau point. Chaque point affiche une vignette du portrait, le nombre de gestes de l’étape et le total. Le point actuel est encadré (`aria-current="step"`) et reçoit le focus à l’ouverture.

Choisir un point revient à l’état qui suit ses gestes. Le message d’état indique le nombre d’actions annulées et précise qu’un seul **Rétablir** les rend. Échap ou la croix ferme la frise et rend le focus au bouton. L’atelier reste utilisable pendant le rendu des vignettes. Toutes les cibles mesurent au moins 44 px (112 × 172 px pour un point).

## Conception

- **Chargement à la demande.** `HistoryTimeline.tsx` est chargé par `React.lazy`. Il forme un chunk de 4,74 kB (2,25 kB gzip), absent du chunk principal. Le pilote vérifie qu’aucune ressource `HistoryTimeline` n’est chargée avant l’ouverture.
- **Points.** `history-points.ts` reprend `replayChapters()` du rejeu des exemples. La clé d’un point est une empreinte FNV des identifiants du préfixe : gestes, nettoyages et changements de teinte. Une vignette reste donc valable tant que ce préfixe ne change pas, même après un retour, un rétablissement ou une réouverture. Les 64 dernières vignettes restent en mémoire de la page.
- **Vignettes.** Elles sont rendues par `renderMakeupThumbnails` dans le cadre `timelapse.html` déjà utilisé par l’export vidéo. Ce cadre a sa propre scène et son propre `Studio`. `openPortrait()` est maintenant partagé entre la vidéo et les vignettes. Le cadre reçoit la capture du projet (`captureTimelapseSource`), rejoue chaque préfixe par `showStyleChapter`, puis capture le portrait (`captureLookImages('video')`) en JPEG de 96 × 120. L’atelier ne fait que la capture du projet, sous son verrou habituel : il n’avance ni sa pose ni ses champs. Le cadre est invisible (opacité nulle), inerte et hors tabulation.
- **Focus.** Les points utilisent `aria-disabled` plutôt que `disabled`. La capture du projet verrouille brièvement l’étude, et un bouton désactivé aurait perdu le focus.
- **Retour groupé.** `history-rewind.ts` ordonne le journal (`journalActions`) : gestes, nettoyages selon leur ancrage, changements de teinte selon leur ancrage et leur `cleanCount`. `rewindJournal(look, count)` applique, de la plus récente à la plus ancienne, les annulations successives des actions qui suivent le point. Les actions ancrées juste après le dernier geste du point sont gardées. Les gestes sont repris dans l’état où Annuler les trouverait : un geste retiré après l’annulation d’un changement de teinte porte déjà les identifiants de la teinte d’avant. `Studio.rewindTo(count)` rejoue une seule fois (`replaceFlowJournal(…, 'rewind')`) et empile les actions comme des annulations successives. Il note le groupe et les réserves d’avant le retour (`rewindGroups`). Un Rétablir rend tout le groupe en un seul rejeu (`replayGroup`), réserves comprises. Un Annuler ultérieur continue normalement.
- **Formats.** Aucun format, modèle ni solveur ne change. Le retour passe par le cache de rejeu existant.

## Vérifications

- `tests/history-rewind.test.ts` (3 cas) utilise une étude v0.23 : teint, blush estompé puis nettoyé, rouge, deux changements de teinte. Il vérifie l’ordre chronologique des neuf actions. Pour chaque point (0 à 6 gestes), le retour est égal aux annulations successives, se relit par `parseLook`, et le groupe rétabli rend l’étude exacte. Le point « après Sculpter » garde le nettoyage, mais pas le changement de teinte posé après le rouge. Les points sont Visage nu, Teint, Sculpter et Lèvres. Leurs clés restent stables après un retour.
- Pilote [lot6-history-drive.mjs](../scripts/lot6-history-drive.mjs) : serveur Vite de ce worktree via Portly, Chrome for Testing sans écran, profils jetables, sans IndexedDB. La fixture v0.21 compte 7 gestes, puis un changement de teinte du rouge (v0.23).

| Moteur | Points | Vignettes | Étude et champs inchangés pendant le rendu | Retour après Teint | Un Rétablir = état d’origine (SHA-256) | Mise en page | Durée |
| --- | ---: | ---: | --- | --- | --- | --- | ---: |
| WebGPU compute, 1 440 × 900 | 4 | 4 | oui | 3 gestes, teinte d’origine | identique | 820 px, sans débord | 36,4 s |
| CPU sur WebGPU, 1 440 × 900 | 4 | 4 | oui | identique | identique | identique | 36,8 s |
| CPU sur WebGL2, mobile émulé 390 × 844, toucher | 4 | 4 | oui | identique | identique | 370 px, sans débord horizontal | 25,4 s |

Sur bureau, le retour se fait au clavier (Entrée). Sur mobile, il se fait au toucher. Le pilote vérifie aussi le focus initial sur le point actuel, la fermeture par Échap avec retour du focus au bouton, et la réouverture avec quatre vignettes. Captures : `output/lot6-history*/`. Une première capture mobile montrait la barre de pinceau par-dessus la frise : la frise passe au-dessus (`z-index: 4`, sous les panneaux mobiles).

Le build (`npm run build`, qui inclut `tsc --noEmit`) réussit (`tmp_1c9df5e0`).

## Limites

- La frise découpe par étape, pas par geste : revenir au milieu d’une étape reste le rôle d’Annuler.
- Le rendu d’une vignette rejoue le préfixe dans la seconde scène. Il a pris quelques secondes par vignette sur la fixture. Une étude de 150 gestes et dix étapes n’a pas été mesurée. Le premier rendu coûte aussi l’ouverture du portrait (avatar, coiffure).
- Les vignettes montrent le portrait de face, sans recadrage sur la zone de l’étape.
- Les nettoyages de l’estompeur ne changent pas la clé de révision de la frise ouverte. Elle se relit à la réouverture ou au geste suivant.

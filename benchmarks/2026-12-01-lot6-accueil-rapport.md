# Lot 6 · Accueil de la première ouverture (`welcome-v1`)

## Ce qui change

À la première ouverture, une carte « Bienvenue dans l’atelier » apparaît sur la scène pendant que le studio se prépare derrière. Elle n’est pas modale : elle ne prend pas le focus, ne couvre pas le centre du visage et n’arrête aucun geste. Trois entrées :

- **Partir d’un style** ouvre l’étape Styles ;
- **Maquillage libre** ouvre l’étape Teint, avec ses teintes à droite comme un changement d’étape ordinaire ;
- **Reprendre mon look** n’apparaît que si la galerie locale contient un look ou un brouillon (elle ouvre alors Mes looks), ou si une étude enregistrée avec des gestes a été rouverte au démarrage (le message l’indique, l’étude est déjà à l’écran).

Le choix, ou la fermeture par la croix ou Échap, est mémorisé dans `makeup-lab.welcome.v1` (`welcome-preferences.ts`, via `preference-store.ts`, inscrit dans `storage-keys.ts`), hors look et hors projet. La carte ne revient jamais seule ensuite. Le bouton Accueil (icône maison, 44 px) en tête des actions du bandeau la rouvre à tout moment. Une adresse avec `?step=` ou `?example=` passe l’accueil : les bancs de preuve et les liens partagés ouvrent directement ce qu’ils demandent.

La vérification de la galerie n’ouvre la base `makeup-lab-look-library` que si le navigateur la connaît déjà (`indexedDB.databases()`), après la première image : l’accueil ne crée pas la galerie et ne lit ni n’écrit l’étude courante.

## Coût au démarrage

`WelcomeCard.tsx` et `welcome.css` sont chargés à la demande (`React.lazy`). Le chunk principal du bundle de production passe de 1 955,39 kB (base `b7b3c4e`, même configuration) à 1 956,76 kB, soit +1,4 kB (+0,6 kB gzip) pour la préférence, le bouton et l’état. Dans le pilote, la carte apparaît vers 0,6 s, avant le premier visage (1,3 à 1,4 s sur ce Mac, bundle figé).

## Vérifications

- `tests/welcome.test.ts` : affichage tant qu’aucun choix n’est mémorisé, fermeture comptée comme un choix, `?step=` / `?example=`, valeur inconnue et stockage bloqué.
- `scripts/lot6-welcome-drive.mjs` (Chrome sans écran, contextes jetables, bureau 1440 × 900 et mobile 390 × 844) : carte visible avant le visage, centre de la scène libre, aucun vol de focus, cibles de 44 px, Maquillage libre → Teint, Partir d’un style → Styles, aucun nouvel affichage après rechargement, réouverture par le bouton Accueil puis fermeture par Échap, Reprendre mon look absent sans galerie puis présent avec un look d’essai écrit dans le contexte jetable, ouvrant Mes looks. Captures et `report.json` dans `output/lot6/welcome/`.

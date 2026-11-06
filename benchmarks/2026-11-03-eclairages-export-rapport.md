# Export de la comparaison des éclairages — 3 novembre 2026

## Parcours

Dans **Comparer en grand**, le bouton **Exporter la comparaison** télécharge
un PNG contenant les deux portraits côte à côte, leurs noms A/B et le
pourcentage de zoom. Le cadrage inclut le déplacement effectué dans les
images. Le fichier porte les identifiants des deux ambiances et le zoom,
par exemple `makeup-lab-comparaison-softbox-rembrandt-350pct.png`.

Le bouton attend la fin des deux grands aperçus. Pendant l’encodage, il
est désactivé et annonce la progression. Une erreur affiche un message
et permet de réessayer. Fermer le guide, modifier la sélection ou actualiser
les portraits annule un export encore en préparation.

## Image produite

`lighting-export.ts` compose les portraits déjà capturés sur un canvas 2D,
sans nouveau rendu du Studio. Le cadrage est figé au clic ; une modification
du zoom pendant l’encodage ne change pas le fichier en cours.

L’export mesure le rectangle réel de l’image dans le portrait, avec les
dimensions fractionnaires de la grille et les bordures. Cela conserve
aussi le cadrage sur mobile : recalculer uniquement depuis `clientWidth`
arrondissait les colonnes et décalait légèrement l’image exportée.

Chaque panneau conserve le rapport du cadre visible, avec une taille
maximale de 768 × 960. Les noms et le zoom figurent hors des portraits.
L’agrandissement reste celui des captures existantes ; aucun détail
supplémentaire n’est synthétisé. L’URL du téléchargement est révoquée après
usage. Aucun appel réseau externe, changement de caméra, écriture du look
ou du projet, ni accès à l’étude sauvegardée.

## Vérifications

- Build initial TypeScript + Vite et sept tests ciblés réussis :
  Portly `tmp_92ca645d`.
- Après correction des dimensions fractionnaires : compilation TypeScript
  isolée des composants et de la preuve, build du harness, sept tests
  `lighting-export` / `lighting-zoom` réussis (`tmp_6fda5f1a`).
- React Doctor 0.9.14 local, sans score distant : zéro erreur et aucun
  diagnostic sur les fichiers d’éclairage ; treize avertissements dans
  le reste du projet au moment du contrôle.
- Preuve navigateur du bouton réel, en interceptant seulement le lien de
  téléchargement dans le harness : PNG valide, deux noms, zoom 350 %,
  cadrage déplacé, modification du zoom pendant l’encodage, absence de
  double téléchargement et de recapture, erreur/réessai et annulation
  à la fermeture.
- Comparaison de tous les pixels des deux panneaux avec un canvas de
  référence obtenu depuis le cadrage CSS affiché : écart maximal **1/255**
  sur ordinateur et à 390 × 844. Images obtenues respectivement en
  1586 × 1116 et 1604 × 1116 selon le rapport visible.
- Sur mobile, bouton de 44 px et absence de débordement horizontal du
  dialogue. PNG inspecté visuellement avec les noms et le zoom lisibles.

Le build global de la première vérification (`tmp_3d9e893f`) était bloqué par sept erreurs des
travaux concurrents de coiffage : `brow-controller.ts`, `groom-system.ts`,
`strand-groom.ts` et `tests/fiber-groom.test.ts`. Ces fichiers n’ont pas été
modifiés pour cet export. La compilation isolée de l’export passe.

### Revalidation après les corrections du coiffage

Le build complet TypeScript + Vite réussit désormais (`tmp_8dfee74e`).
Les corrections étaient déjà présentes lors de cette reprise : accès typé
aux gestes de coiffage, raccordement à `GroomSystem`, paramètre de
constructeur sans propriété inutilisée et fixture de test acceptant les
calques des deux versions du look. Aucune réécriture supplémentaire de ces
fichiers n’a été nécessaire.

Les **24 tests ciblés** passent : `fiber-groom` (11, dont les neuf visages),
`brow-controller` (6), `lighting-export` (2) et `lighting-zoom` (5).
Le seul avertissement du build concerne la taille existante du bundle.

Preuves locales ignorées : `output/lighting-export-browser.json`,
`output/lighting-export-mobile.json`, `output/lighting-export-react-doctor.json`
et `output/lighting-comparison-export-proof.png` (portraits de contrôle).

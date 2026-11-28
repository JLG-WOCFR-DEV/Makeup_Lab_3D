# Lot 4 — Galerie locale, brouillon et démarrage

**Mes looks** enregistre une copie du projet ouvert avec un titre, sa date et une vignette. Le panneau ouvre, renomme, duplique ou supprime chaque copie. L’ouverture et la suppression demandent confirmation. Les exemplaires se rouvrent avec l’archive `.makeup` validée, puis le titre de la galerie.

Un brouillon exact est capturé après une pause d’édition. Son encodage se fait dans un worker. La restauration est proposée par **Mes looks → Reprendre**. Le bouton **Enregistrer** garde son rôle et écrit l’étude courante dans sa base historique. Les écritures du brouillon et de la galerie passent par une autre base. Les transactions de la galerie associent les métadonnées et l’archive. Un brouillon supprimé ne peut pas être rétabli par une capture antérieure encore en cours dans un autre onglet.

La trousse présente au démarrage est créée directement, évitant un premier moteur de peinture provisoire. Le chargement du visage et celui du moteur se chevauchent. La séquence de préparation de la coiffure, des sourcils et de la morphologie est conservée. Pendant les recompilations liées à une coupe ou à un visage, la dernière image est affichée jusqu’au rendu suivant.

## Mesures à froid

Chrome for Testing, Mac M4, WebGPU compute, viewport 1 440 × 900 @1,5. Deux passages par version avec ordres alternés et sel WGSL pour simuler un cache Metal froid. Référence `3d302dd`. La fin du chargement correspond au studio interactif mesuré par le pilote.

| Mesure | Lot 3 | Lot 4 |
| --- | ---: | ---: |
| Démarrage jusqu’au studio interactif | 6,41–6,45 s | 6,13–6,19 s |
| Pipelines créés au démarrage | 62 | 56 |
| Pipelines de démarrage sans usage pendant le parcours | 19 | 14 |
| Voile de compilation au changement de coupe | 1,11–1,13 s | 0 s |
| Voile de compilation au changement de visage | 0,84–0,85 s | 0 s |

La disparition du voile ne raccourcit pas mécaniquement le chargement d’un visage. La dernière image reste visible environ 1,13 s pour la coupe et 3,35 à 3,45 s pour le visage. Le premier chargement conserve son indicateur de préparation et dépasse la cible de 4 s.

Le contrôle `MAX_UNUSED_STARTUP_PIPELINES=19` déclenche un échec en cas de dépassement, de démarrage invalide ou de mesure sans pipelines WebGPU. [Journal des mesures alternées](/Volumes/Dev/Code/Makeup_Lab_3D/output/lot4/comparaison-cold.log)

## Recette de la galerie

Le build et les 153 tests ciblés passent. Le pilote utilise des bases préfixées `proof-<UUID>` dans un contexte isolé. Il vérifie la création d’une vignette, la duplication, le renommage, l’annulation de la suppression puis la suppression, la réouverture et la reprise d’un geste avec son opacité. Le SHA-256 de la sauvegarde explicite est identique après création du brouillon, réouverture et opérations de galerie. La suppression du brouillon retire son archive.

Les parcours couvrent Chromium bureau, Chromium mobile émulé et WebKit sur Mac en CPU/WebGL2. WebKit a refusé le stockage IndexedDB des objets Blob lors du premier essai. La galerie conserve désormais les octets PNG et recrée l’objet d’affichage à l’ouverture. [Pilote de recette](/Volumes/Dev/Code/Makeup_Lab_3D/scripts/lot4-library-drive.mjs) · [Résultat WebKit](/Volumes/Dev/Code/Makeup_Lab_3D/output/lot4/galerie-webkit.json)

## Périmètre restant

La compression KTX2/Basis et la réduction GPU des totaux matière restent à réaliser. Aucun iPhone ni Android physique n’a été détecté sur la machine de recette. La cadence, la mémoire, la chauffe sur dix minutes et la latence tactile sur appareil réel restent à qualifier.

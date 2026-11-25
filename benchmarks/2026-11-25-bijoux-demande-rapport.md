# Bijoux à la demande — 25 novembre 2026

Les huit géométries importées (2,8 Mo de JSON) étaient dans le code principal, même sans bijou.

- `jewelry-import.ts` : un `import()` par modèle, gardé en mémoire ; `importedPendant()` reste synchrone une fois le modèle lu et refuse sinon. Données, générateurs et dimensions inchangés.
- `AvatarJewelry.set()` : un emplacement dont le modèle n'est pas lu garde son bijou affiché, puis tout le dernier choix est repris. Lecture devenue inutile ignorée ; échec signalé, retenté au réglage suivant.
- `Studio.init()` lit les bijoux mémorisés en parallèle du visage, avant la présentation.
- Tests et bancs synchrones : `await loadAllJewelry()` en tête.

| | Avant | Après |
| --- | ---: | ---: |
| Code principal | 5,25 Mo | 2,55 Mo |
| Code principal, gzip | 1,3 Mo | 0,75 Mo |
| Soft glam, octets transférés | 33,3 Mio | 30,6 Mio |
| Studio créé, 20 Mbit/s simulés | 2,63 s | 1,49 s |
| Soft glam interactif, 20 Mbit/s simulés | 21,3 / 21,7 s | 20,3 / 20,4 s |

Charge du Mac de 27 à 40 pendant ces durées : seul l'écart alterné compte. Serveur local sans compression : sur un hébergement qui compresse, le gain réel est d'environ 0,5 Mo par ouverture.

Preuves : `tests/jewelry-loading.test.ts` ; 431 tests de bijoux ; `scripts/jewelry-loading-drive.mjs` dans Chrome (aucune géométrie à l'ouverture, un seul fichier par choix, panne réseau puis nouvel essai réussi, bijou mémorisé prêt à l'ouverture, aucune erreur) ; champs du soft glam identiques.

## Limites et constats

- Nouvel essai après panne vérifié dans Chrome seulement.
- Poser une pendante prend 0,4 à 1,5 s dans ce pilote, lecture et calcul des contacts cou/cheveux compris. La part de chacun n'est pas séparée ; calcul non modifié.
- Constat : DialKit 2.2 affiche « Save version » (en anglais) au-dessus des réglages. La photo de page supprimée le 25 novembre servait de vignette à cette barre, donc la barre n'était pas masquée, contrairement au rapport d'ouverture. La photo se fait encore quand on ouvre la galerie ou qu'on enregistre une version.

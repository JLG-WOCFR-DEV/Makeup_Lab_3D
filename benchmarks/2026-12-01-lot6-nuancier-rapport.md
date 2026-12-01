# Lot 6 · Favoris et teintes récentes du nuancier (`shade-shortcuts-v1`)

## Ce qui change

En tête des collections d’une étape de maquillage, une rangée **Favoris et récents** reprend les teintes de cette étape seulement : d’abord les favorites, puis les dernières prises au pinceau qui ne sont pas déjà favorites (huit au plus). Toucher un raccourci fait exactement ce que fait une pastille du nuancier : la teinte passe au pinceau, et rejoint l’étude si besoin (`onAdd`, chemin existant). La collection et la page de cette teinte s’ouvrent en dessous, sur sa fiche.

La fiche de la teinte porte une étoile **Favori** (bouton de 44 px, `aria-pressed`, nom accessible « Favori : <teinte> »). Dans la grille, une petite étoile marque les favorites, avec « , favori » pour les lecteurs d’écran ; les raccourcis annoncent « , favori » ou « , récent ». Les faux cils n’entrent pas dans ces listes : leur bouton reste « Poser sur les cils ».

Favoris (24 au plus) et récentes (6) sont mémorisés par identifiant du catalogue dans `makeup-lab.shades.v1` (`shade-preferences.ts`, via `readJSONPreference` / `writeJSONPreference`, inscrit dans `storage-keys.ts`), hors look et hors projet. Un petit magasin partagé (`useSyncExternalStore`) garde l’inspecteur et l’étagère d’accord. Marquer un favori n’ajoute rien à l’étude.

## Aperçu au survol : non fait

Un aperçu de la teinte sur le visage au survol d’une pastille demanderait de composer un produit absent de l’étude. La composition GPU et CPU ne lit que les calques réservés de l’étude (table de calques de `surfaceNodes`, `PaintAtlas`) : il faudrait soit ajouter le produit et réserver un calque, soit un nouveau chemin de shader. Les deux sont exclus de ce lot (interface seulement, aucune réservation au survol d’une pastille). L’aperçu reste la fiche 3D du présentoir et la pastille de couleur.

## Vérifications

- `tests/shade-preferences.test.ts` : ordre et bornes des récentes, bascule des favoris, notifications, ordre des raccourcis filtrés par étape, valeur corrompue et stockage bloqué.
- `scripts/lot6-shades-drive.mjs` (Chrome sans écran, contextes jetables, bureau et mobile, étape Lèvres) : aucun raccourci sur un profil vierge ; deux teintes prises au pinceau apparaissent, la dernière en tête ; l’étoile (44 px) place la teinte en favori, marquée dans la grille, sans ajouter de geste ; après rechargement, un raccourci reprend sa teinte au pinceau ; rien dans le look exporté ; à l’étape Teint, aucune teinte des lèvres. Captures et résultats dans `output/lot6/shades/`.

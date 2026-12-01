# Lot 6 · Attente du pinceau au démarrage (`startup-progress-v1`)

## Constat

Avec le démarrage progressif (`startup-progressive-v1`), le visage s’affiche d’abord, puis coiffure, sourcils et préchauffage morphologique se préparent sous l’image conservée, et une préparation des shaders rend enfin le pinceau disponible. Sur le poste de l’utilisateur, le visage arrive vers 3 s et le pinceau vers 7 s. Pendant cet intervalle, l’interface affichait deux pastilles superposées (« Mise à jour du rendu… » et « Coiffure et sourcils en préparation… »), et tous les produits et teintes étaient désactivés, car ils suivaient `snapshot.interactive`.

## Ce qui change

- Une carte **Le pinceau se prépare** remplace ces messages pendant tout le démarrage, du premier visage au pinceau prêt. Elle suit les étapes réelles lues dans l’instantané du studio : Visage, puis Coiffure et sourcils (avec la coupe et le style de sourcils choisis), puis Rendu et pinceau, avec une barre de progression croissante. `completeStartup()` charge coiffure, sourcils et formes en une seule tâche sans publier d’état intermédiaire : ils forment une seule étape plutôt qu’une progression inventée. La carte ne prend aucun geste (`pointer-events: none`). Le message central « Préparation du rendu » reste celui des préparations ultérieures (changement de modèle, de niveau graphique).
- Dès que le visage est à l’écran (`snapshot.ready` sans erreur), les étapes, les produits de la trousse, les teintes des collections et les raccourcis Favoris et récents se choisissent. Choisir un produit de la trousse ne fait que changer les options du pinceau (`setOptions`, sélection seule). Une teinte absente de la trousse est **retenue** : le bandeau d’état l’annonce, puis elle rejoint la trousse par le chemin habituel (`Studio.addProduct`) dès que le studio accepte les mutations (`canMutate()`). La dernière teinte choisie l’emporte. La même file sert si le studio est momentanément occupé (ouverture d’une étude, réservation d’une zone) au lieu de refuser l’ajout.
- `canMutate()`, `startupPending` et le studio ne changent pas : un geste sur le visage pendant la préparation reste refusé par le studio, comme avant. Outils, diamètre et autres réglages du pinceau restent désactivés jusqu’au pinceau prêt.

## Vérifications

- `tests/startup-progress.test.ts` : séquence des étapes et progression croissante sur les quatre phases, libellés selon la coiffure et les sourcils demandés.
- `scripts/lot6-startup-drive.mjs` (Chrome sans écran, contextes jetables, bureau et mobile, étape Lèvres) : la coiffure est retardée de 4 s par une route Playwright pour rendre la fenêtre observable sur ce Mac. Carte visible après le visage, `canMutate()` faux, choix de l’étape Teint et d’une teinte hors trousse pendant la préparation (bouton actif, message « retenu »), glisser sur le visage sans effet (bureau), puis teinte ajoutée et prise au pinceau dès que le pinceau est prêt, carte retirée, progression croissante, étapes nommées. Visage vers 2,0 à 2,2 s et pinceau vers 5,9 à 6,4 s avec ce retard. Journal des phases et captures dans `output/lot6/startup/`.

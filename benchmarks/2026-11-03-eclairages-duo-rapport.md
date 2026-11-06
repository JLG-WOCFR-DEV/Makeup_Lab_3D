# Comparer deux éclairages en grand — 3 novembre 2026

## Parcours

Dans « Voir les 15 éclairages », **Comparer à deux** ouvre une sélection
multiple dans la grille. Deux cartes distinctes sont marquées A et B ; le
compteur et leurs noms restent visibles dans le pied du dialogue. Un clic
sur une carte sélectionnée la retire. À deux choix, les autres cartes
restent visibles et sont désactivées jusqu’au retrait d’un choix.

**Comparer en grand** présente les deux portraits côte à côte. Chaque
portrait porte le nom de son ambiance et un bouton pour l’appliquer au
studio. **Modifier la sélection** retrouve le duo dans la grille, avec
restitution du focus au bouton de comparaison. Échap ferme le dialogue et
rend le focus à son point d’entrée. Les cibles restent d’au moins 44 px.

La grille et les schémas conservent leur sélection simple et leur parcours
précédents. Les choix A/B restent propres au dialogue, sans préférence
persistante ni changement du MakeupLook ou du format de projet.

## Captures

`LightingPreviewRequest` accepte maintenant une liste facultative de
préréglages et une hauteur de 480 ou 960 px. Sans ces options, la capture
des quinze portraits de 384 × 480 reste inchangée.

La comparaison demande seulement les deux éclairages sélectionnés, en
**768 × 960**. Les vignettes restent affichées pendant leur préparation.
Les deux captures utilisent le même visage, le maquillage visible, la
caméra et les réglages du Studio. L’ambiance actuelle garde ses ajustements ;
l’autre utilise ses valeurs de départ. Aucun second moteur ou avatar.

Le rapport de pixels temporaire vise la hauteur demandée, plafonnée par le
rapport de pixels du moteur ouvert. Sur une petite scène, la résolution
effective peut donc être inférieure aux dimensions du fichier.

`useLightingPreviews` partage la progression, l’erreur, l’actualisation et
l’annulation. Quitter la comparaison annule sa capture et libère ses
portraits détaillés. Les captures restent sérialisées par le Studio et
restaurent ses options, sa résolution et ses verrous dans `finally`.
Les deux frames distinctes par ambiance sont conservées.

## Vérifications

- Build TypeScript + Vite réussi : job Portly `tmp_137461dc`.
  Avertissement Vite existant sur la taille du bundle.
- Tests `lighting` et `lighting-previews` : **7/7** (`tmp_fad09ce0`).
- React Doctor 0.9.14 local, sans score distant : zéro erreur, aucun
  diagnostic dans les composants du guide ou `useLightingPreviews`.
  Onze avertissements globaux dans le reste du projet.
- Parcours isolé : bouton désactivé à zéro ou un choix ; deux sélections ;
  vue agrandie ; retour avec duo conservé ; remplacement de Rembrandt par
  Ring light ; actualisation ; application de Ring light ; fermeture et
  retour du focus réussis. Aucun accès à l’étude sauvegardée.
- Contrôle à 390 × 844 dans une iframe du composant de production : deux
  portraits alignés côte à côte, aucun débordement horizontal, cibles de
  44 px minimum. La comparaison reste aussi utilisable sur ordinateur.
- `lighting-live-proof` étendu et passé sur **WebGPU compute** et
  **CPU / WebGL2** : quinze aperçus distincts, puis exactement deux grands
  portraits distincts de 768 × 960. Look et champs scalaire/matière/réserve
  identiques bit pour bit ; options, caméra, résolution et état de lecture
  restaurés. Annulation après le premier grand portrait vérifiée.
- Les contrôles existants du vrai moteur passent également : premier
  dépôt de contact, calques visibles, morphologie, changement de personnage,
  mode Avant/UV et erreur de callback.

Preuves locales ignorées : `output/lighting-pair-webgpu.json`,
`output/lighting-pair-webgl.json`, `output/lighting-pair-react-doctor.json`
et capture du studio `output/lighting-pair-studio.jpg`.

L’étude courante n’a été ni peinte ni enregistrée pour ces contrôles.

# Comparaison des quinze éclairages en grille — 2 novembre 2026

## Comportement

« Voir les 15 éclairages » ouvre désormais la vue **Grille** : les quinze
portraits du visage et du maquillage courants sont présentés côte à côte,
avec leur nom. L’ambiance appliquée porte la mention « Dans le studio ».
Sélectionner une carte prépare le choix ; « Utiliser cet éclairage »
l’applique. Le nom du choix reste visible dans le pied du dialogue.

Le bouton **Schémas** retrouve la disposition des sources, le portrait et
les explications. Le choix est conservé entre les deux vues. Ces changements
de vue utilisent les mêmes portraits en mémoire et ne relancent pas la
capture. **Actualiser** renouvelle le lot dans les deux modes.

Le mécanisme de capture du look courant reste celui décrit dans
`2026-11-02-eclairages-look-courant-rapport.md`. Aucun changement du moteur,
du look, des préférences ou du format de projet dans cette évolution.

## Mise en page et interaction

- Cinq colonnes sur ordinateur, trois jusqu’à 960 px, deux jusqu’à 520 px.
- Hauteur des portraits adaptée à la fenêtre sur ordinateur : les quinze
  cartes tiennent sans défilement dans le contrôle à 1440 × 900.
- Sur petit écran, défilement vertical et bouton d’application visible dans
  le pied fixe du dialogue ; aucun débordement horizontal.
- Boutons natifs, état `aria-pressed`, focus visible, cibles d’au moins 44 px.
  Échap ferme le guide et rend le focus au bouton d’ouverture.
- Progression, erreur et actualisation partagées par les deux vues.

## Vérifications

- `npm run build` : TypeScript et Vite réussis, job Portly `tmp_a611dde4`.
  Avertissement existant sur la taille du bundle principal.
- Tests `lighting` et `lighting-previews` : **7/7**.
- Contrôle isolé du composant de production : sélection de Rembrandt,
  passage Grille → Schémas → Grille, choix conservé, quinze images,
  application de l’ambiance, actualisation et fermeture au clavier réussis.
- Formats 1440 × 900, 768 × 1024, 390 × 844 et 320 × 720 : aucun
  débordement horizontal, commandes d’au moins 44 px. Le contrôle isolé
  utilise les portraits de référence uniquement pour vérifier la mise en
  page ; il n’accède ni au Studio ni à IndexedDB.
- React Doctor 0.9.14 local (`--no-score --json --no-parallel`) : zéro erreur,
  aucun diagnostic dans `LightingGuide.tsx`. Dix avertissements globaux,
  dont la boucle séquentielle de capture existante : ses deux frames par
  ambiance partagent le même moteur et doivent rester séquentielles.

Contrôle dans le Studio habituel : quinze portraits mémoire de 384 × 480,
visage et coiffure ouverts repris, quinze cartes visibles simultanément.
L’étude n’a pas été peinte, enregistrée ou remplacée pour ce contrôle.
Preuves locales ignorées : `output/lighting-grid-studio.jpg` et
`output/lighting-grid-react-doctor.json`.

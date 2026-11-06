# Export de la grille des éclairages — 3 novembre 2026

La vue **Grille** propose **Exporter la grille**, à côté d’Actualiser.
Le PNG `makeup-lab-grille-15-eclairages.png` contient cinq colonnes et trois
lignes, dans l’ordre des quinze ambiances, avec leur nom sous chaque
portrait. Dimensions : **2064 × 1748**, portraits de 384 × 480.

`LightingGridExport` utilise les aperçus du look courant déjà capturés.
`renderLightingGrid` fige leurs sources au clic et les assemble localement
sur un canvas. Aucun nouveau rendu 3D ni changement du look, de la caméra,
des préférences ou de l’étude enregistrée. L’export attend les quinze
captures, bloque les doubles clics et permet de réessayer en cas d’erreur.
La fermeture, l’actualisation et le changement de vue annulent la
préparation encore en cours. Les URL de téléchargement sont libérées.

## Vérifications

- Build TypeScript + Vite, types du harness et quatre tests existants
  d’export/aperçus réussis : Portly `tmp_eb1f8abd`.
- Une incompatibilité de type rencontrée dans `jewelry-collision.ts` est
  corrigée en passant une copie du tableau d’attaches à `Box3.setFromPoints`.
  Les vecteurs et le comportement géométrique restent inchangés.
- React Doctor local : zéro erreur, aucun diagnostic dans l’éclairage ;
  treize avertissements dans le reste du projet.
- Preuve navigateur `?gridExportProof` sur le composant de production :
  quinze noms, quinze portraits à leur place, PNG aux bonnes dimensions,
  garde de chargement, absence de doublon et de recapture, erreur/réessai,
  annulation avant téléchargement à la fermeture.
- Tous les pixels des portraits exportés correspondent à la référence
  dessinée depuis les images affichées : **écart maximal 0/255**.
  La référence dessine toutes les images avant relecture, comme l’export ;
  les relectures intermédiaires faisaient changer le chemin de
  redimensionnement de Chromium (GPU vers CPU).
- Contrôle à 390 × 844 : bouton de 44 px, sans débordement horizontal du
  dialogue. Inspection visuelle du PNG : quinze légendes complètes.

Preuves ignorées : `output/lighting-grid-export-proof.json`,
`output/lighting-grid-export-proof.png` (portraits de contrôle) et
`output/lighting-grid-react-doctor.json`.

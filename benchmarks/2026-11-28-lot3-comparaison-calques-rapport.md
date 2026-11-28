# Lot 3 — Comparateur, exports PNG et calques

## Parcours dans le studio

- **Comparer** ouvre un rideau entre deux captures en mode Matières. Le cadrage, la pose et l’éclairage sont communs. Le curseur fonctionne au clavier, à la souris et au toucher. Échap ferme le comparateur et rend le focus au bouton. La bascule `A` reste disponible.
- **Exporter → Photo PNG** rend la vue ouverte, avec un bord long de 1 920 px. **Fiche look PNG** compose les deux vues dans une planche de 2 048 px de large, avec le titre et les produits des calques peints, affichés et d’opacité positive. Les captures masquent le pinceau, ses curseurs et les pointillés.
- **Calques** permet d’ajuster l’opacité de chaque zone et d’effacer les gestes d’une zone ou d’un produit. L’effacement est définitif après confirmation. Si un geste traverse plusieurs zones d’un même produit, son rejeu peut redistribuer la matière dans les zones restantes.

## Moteur et formats

Le moteur actif rend les images dans la même tâche, avec la simulation sous le verrou de l’étude. Deux captures fixes alimentent le rideau. Le moteur restaure la résolution et l’affichage de l’atelier à la fin.

L’opacité utilise le champ existant de `MakeupLayer`. L’effacement adapte les participants des gestes mixtes et rattache les nettoyages au dernier geste conservé, avec leurs ticks d’origine. Le remplacement utilise le rejeu asynchrone existant. Les champs et réserves des autres produits sont transférés depuis le moteur précédent, par copie des tampons sur WebGPU et par transfert des tableaux sur CPU. Le cache conserve les checkpoints issus du rejeu. Les formats `MakeupLook` et `.makeup` gardent leur contrat.

## Vérifications

Le pilote [lot3-drive.mjs](/Volumes/Dev/Code/Makeup_Lab_3D/scripts/lot3-drive.mjs) a utilisé Chrome for Testing sur le Mac M4, avec un profil isolé par moteur. La fixture reprend un checkpoint dans lequel la matière d’un produit diffère du rejeu de son journal. Les empreintes SHA-256 des champs restent identiques après les captures et, pour les produits indépendants, après l’effacement. La zone puis le produit ciblés sont vidés. Le journal passe de 12 à 8 puis à 4 gestes sur chaque parcours.

| Parcours | Comparateur | Photo PNG | Fiche look PNG |
| --- | ---: | ---: | ---: |
| WebGPU compute, bureau 1 280 × 900 | 531 × 1 280 | 797 × 1 920 | 2 048 × 1 748 |
| CPU sur WebGPU, bureau 1 280 × 900 | 531 × 1 280 | 797 × 1 920 | 2 048 × 1 748 |
| CPU sur WebGL2, mobile émulé 390 × 844 | 585 × 1 071 | 1 048 × 1 920 | 2 048 × 1 748 |

Les captures et le relevé par moteur sont dans [output/lot3-qualification](/Volumes/Dev/Code/Makeup_Lab_3D/output/lot3-qualification/rapport.json). Le pilote vérifie le clavier, le retour du focus, les téléchargements, l’annulation du dialogue d’effacement et le parcours tactile émulé.

Le build et les 40 tests ciblés passent (`tmp_88619ee3`). Le chunk principal pèse 1 931,82 kB minifiés et 609,46 kB gzip, soit +11,95 kB et +3,69 kB par rapport au build du Lot 2. React Doctor 0.9.23 en local ne relève aucun nouveau diagnostic sur le Lot 3. Il signale trois avertissements hérités du Lot 2 dans `EyesToggle.tsx` et `brush-assist.ts`.

La suite complète (`tmp_5b776ef5`) obtient 1 862 tests réussis sur 1 865. Les trois échecs sont des dépassements du délai de cinq secondes dans la recette bijoux. Les trois tests passent lors de la relance isolée avec le délai standard (`tmp_41f86690`).

Le timelapse WebM reste une option de la feuille de route.

# Calques à la demande — rapport du 6 novembre 2026

Suite de `2026-11-06-ajout-en-cours-etude.md`. Modèle : `LAYER_ALLOCATION_MODEL.md`.

## Résultat

Les collections proposent « Ajouter à la trousse » : un produit rejoint l'étude
ouverte, peinte ou vide, sans toucher à sa matière ni à son historique. Une étude
n'est plus limitée à trois produits hors lèvres. L'enregistrement `.makeup` des
trousses à trois produits de peau, refusé jusqu'ici, fonctionne : la limite
d'archive passe de 32 à 48 Mio pour contenir tout le budget de cellules.

## Correction de l'étude préalable

L'étude estimait 8 produits à 15 calques et 1 157 091 cellules, en supposant une
seule région par produit de teint. Les zones d'usage du catalogue sont plus
larges : les mêmes huit produits occupent 1 510 521 cellules. Un fond de teint
réserve cinq régions, puisque joues et paupières sont disjointes du teint.

## Contrôles

| Contrôle | WebGPU compute | CPU sur WebGPU | CPU sur WebGL2 |
| --- | --- | --- | --- |
| Départ d'une trousse de deux produits | 4 calques | 4 | 4 |
| Champs et réserves intacts après ajout | oui | oui | oui |
| Geste avec le produit ajouté | oui | oui | oui |
| Contact hors zone réservée, 9 échantillons conservés | oui, pendant la préparation | oui, immédiat | oui, immédiat |
| Annuler reprend à la frontière d'avant l'ajout | oui | oui | oui |
| Annuler = rejeu complet, au bit près | oui | oui | oui |
| Rétablir conservé | oui | oui | oui |
| Archive exacte, y compris étude pleine | oui | oui | oui |
| Écart maximal à la référence CPU | 7,1e-7 | 0 | 0 |
| Refus de capacité | 9 produits, 26 calques, 1 980 681 cellules | identique | identique |

Interface réelle, profil Chrome vierge, aucune action Enregistrer : ajout de
quatre produits depuis les collections, sept produits en tout, 0 geste perdu,
aucune erreur console. `collections-drive webgpu` reste réussi.

Tests : `tests/layer-allocation.test.ts` (12 cas), `skin-application`,
`replay-cache`, `project`. Le rejeu reste identique au bit près, sur les deux
modèles de pigments, avec flux, estompe et nettoyage de l'outil.

Suite complète sous charge du Mac : TypeScript sans erreur, 1 632 tests réussis.
Dix tests de bijoux et de sourcils ont dépassé 5 s sans échec d'assertion ; leurs
cinq fichiers repassent à 312 sur 312 avec `--testTimeout=120000`. Une sonde non
suivie d'une autre session (`tests/zz-probe-lips.test.ts`) échoue seule, sans
lien avec ce lot.

## Coût

Sur WebGPU, dans le dernier passage à vue 800² sans cheveux, l'ajout prend
environ 0,2 s à 15 calques, puis environ 2 s à partir de 20 calques. L'image continue d'être dessinée pendant ce temps. Le contact hors
zone réservée a le même délai : le début du geste apparaît ensuite, sans perte.
Sur les moteurs CPU, l'ajout prend moins de 10 ms. Le palier à 2 s n'est pas
expliqué ; l'étude préalable le voyait de façon irrégulière.

## Limites

- Un maquillage avec plusieurs produits de teint atteint vite la capacité :
  chacun réserve environ 410 000 cellules.
- Pas de retrait de produit, ni de compactage des calques vides.
- Les études v0.14 déjà enregistrées gardent leurs calques complets.
- Mesures sur études courtes. La fluidité avec un long journal n'est pas qualifiée.

## Reproduction

Via Portly : `node scripts/build-layer-allocation-proof.mjs`, serveur temporaire
sur `output/layer-allocation-harness` lié à 127.0.0.1:5332, puis
`node scripts/layer-allocation-drive.mjs webgpu`, `webgpu-cpu` et `webgl`.
`scripts/collections-ui-proof.mjs` couvre l'interface.

# Ajout de produits en cours d'étude — étude du 6 novembre 2026

Étude de faisabilité préalable à l'étagère 3D. Aucun fichier du studio n'est
modifié et aucune étude enregistrée n'est lue ou écrite. Le prototype et ses
résultats bruts sont dans `output/kit-study/` (ignoré par git).

## Conclusion

L'ajout en cours est faisable sur les études v0.14 (`skin-application-v1`,
masque v4, densité v3), sans nouveau solveur ni modèle de geste. Il ne suffit
pas seul : une étude n'accepte que trois produits hors lèvres, car chacun
réserve 8 calques et 608 634 cellules. Il faut allouer les calques à la demande,
paire produit × région réellement utilisée.

## Pourquoi c'est sûr

Les calques d'un produit n'interagissent qu'à la composition. Un produit vide
ajouté en fin de liste ne déplace aucune tuile et ne contribue à rien : il est
rétroactif, sans événement à journaliser.

| Contrôle | Résultat |
| --- | --- |
| A. Rejeu avec un produit vide ajouté : flux, séchage, estompe, nettoyage | Champs, réserves et composition identiques au bit près (alpha et Kubelka-Munk) |
| B. Ajout au milieu : checkpoint étendu, puis suite des gestes | Identique au rejeu complet ; aller-retour `.makeup` sans perte |
| C. Calques à la demande, dans l'ordre de création | Identique au look complet, 3 calques au lieu de 10, 86 816 cellules au lieu de 695 094 |
| GPU réel, 13 passages, jusqu'à 24 calques | Champs existants intacts à chaque ajout |
| Image après ajout, dernier passage instrumenté | 0 pixel modifié sur 640 000 aux quatre ajouts |

Le `parseLook` actuel accepte ces looks jusqu'à 32 calques. Recharger un projet
sans le modifier change 90 pixels au premier chargement (écart max. 84/255) :
ce témoin existe sans ajout, sa cause n'a pas été cherchée. Les premières
comparaisons d'image ont été écartées à cause de cet effet.

## Coût mesuré

Chrome for Testing sur WebGPU compute, vue 800², 1 à 2 gestes. Le remplacement
passe par `Studio.loadProject()`, car les noyaux GPU incorporent les tuiles et
le tampon de réserves dépend du nombre de produits : l'extension en place est
impossible.

| Calques | Cellules | Relecture | Remplacement | Image à jour |
| --- | --- | --- | --- | --- |
| 12 | 862 710 | 24–35 ms | 150–240 ms | 0,31–0,46 s |
| 14 | 1 030 326 | 25–28 ms | 145–228 ms | 0,28–0,46 s |
| 22 | 1 638 960 | 28–38 ms | 266–570 ms | 0,45–0,88 s |
| 24 | 1 928 298 | 45–107 ms | 288–533 ms, ou environ 1,9 s | 0,47–0,69 s, ou environ 2,2 s |

La colonne « Image à jour » ne couvre que les sept passages où elle était
mesurée.

À 24 calques, 4 passages sur 13 ont pris environ 1,9 s, avec ou sans
cheveux. Dans ces passages, l'attente GPU d'une image forcée monte d'environ
10 ms à 60–110 ms. La cause n'est pas identifiée : charge de la machine ou
compilation restent à départager. Jusqu'à 14 calques, les valeurs restent
stables. Un maquillage courant de 8 produits (15 calques) reste dans cette zone.

## Limites actuelles

| Limite | Valeur | Où |
| --- | --- | --- |
| Produits par trousse | 6 | `kitLimit` |
| Produits hors lèvres | 3 | `MAX_SKIN_PRODUCTS` ; blush, fard, teint, sourcils et mascara comptent |
| Calques | 32 | `MAX_LOOK_LAYERS`, `parseLook` |
| Cellules | 2 000 000 | `validateCheckpoint`, archive |
| Archive | 32 Mio, soit environ 1,68 M de cellules | `MAX_PROJECT_BYTES` |

Coût par paire produit × région, en cellules : joue 22 200, lèvre 42 000–44 000,
cil 38 000, sourcil 53 640, cou 70 602, paupière 83 808, teint 218 736.

| Maquillage, calques à la demande | Calques | Cellules | Taille brute | Verdict |
| --- | --- | --- | --- | --- |
| 8 produits : teint, poudre, blush, 2 fards, mascara, crayon sourcils, rouge | 15 | 1 157 091 | 22,1 Mio | Tient dans les limites, refusé aujourd'hui |
| 18 produits : routine très complète | 35 | 2 903 883 | 55,4 Mio | Dépasse calques, cellules et archive |

## Défaut existant découvert

Le compositeur accepte trois produits de peau, mais `.makeup` les refuse :
1 825 902 cellules, soit 34,8 Mio bruts, donnent « Projet trop volumineux
(32 Mio maximum) », même sur une étude vide. Deux produits de peau passent
(24,9 Mio). Le budget de `SKIN_APPLICATION_CELLS.maximum` (2 M) et celui de
l'archive (1,68 M) ne sont pas alignés. Le commentaire de
`scripts/collections-proof.ts` connaissait la limite, mais l'interface ne la
bloque pas. `ProjectFiles.tsx` passe par `encodeProject` : l'enregistrement
échoue pour ces trousses.

## Travail à prévoir

1. `Studio.ensureLayers()` : relecture, extension du checkpoint, remplacement
   sans réinitialiser l'historique, contrairement à `loadProject()`.
2. Migrer ou re-clé `replay-cache-v1` : ses clés incluent produits et calques,
   donc tout ajout invalide le cache actuel.
3. Allouer les régions probables à la sélection du produit, pendant la
   transition de l'étagère, puis les autres au survol, avant le contact.
4. Remplacer les plafonds fixes par un budget de calques et de cellules, puis
   aligner l'archive : encodage creux des tuiles vides ou plafond relevé.
5. Au-delà de 32 calques, créer une version de format : les lecteurs actuels
   refusent ces looks.
6. Pour les études antérieures à v0.14, garder masque et densité. Seules les
   régions du masque existant restent possibles ; sinon proposer une nouvelle
   étude, sans conversion.

## Non vérifié

- Longue étude : les mesures portent sur 1 à 2 gestes GPU, et 7 gestes CPU.
- Moteurs WebGL2 et CPU sur WebGPU : seul le solveur CPU est couvert par les
  tests, sans remplacement réel dans le studio.
- Cache d'historique après ajout, et préservation du rétablissement.
- Coût par image en usage réel à plus de 24 calques.
- Cause des passages lents à 22–24 calques.

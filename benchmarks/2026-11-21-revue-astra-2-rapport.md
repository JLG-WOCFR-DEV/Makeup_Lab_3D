# Seconde revue Astra (21 novembre) : vérification et corrections

Astra (Codex `gpt-6.2-astra`) a relu en lecture seule les commits `ca7f9d2..d0493cb`. Chaque constat a été vérifié dans le code avant d'être corrigé. L'archive v0.21 testée par Astra conservait son masque et ses champs au bit près.

| # | Constat d'Astra | Vérification | Correction |
| --- | --- | --- | --- |
| 1 | `prepare-brow-fit.mjs` : sans `--fit`, le premier visage demandé est ignoré et cinq visages sont réécrits | Confirmé à la lecture : `fitIndex = -1` retire l'indice 0 | Les deux arguments ne sont retirés que si l'option est présente |
| 2 | Le rejeu de la file vide le tampon tactile de l'appui suivant | Confirmé : `finishStroke()` appelle `flushTouch(false)` | `finishStroke(keepContinuation, keepTouch)` ; les clôtures du rejeu passent `keepTouch` |
| 3 | Un changement d'outil ou de produit pendant l'allocation ne clôt pas le geste au rejeu | Confirmé : seul `setOptions()` en direct clôt | `closesStroke()` est partagé entre le direct et le rejeu, y compris avant de rendre la main à l'appui en cours |
| 4 | L'UV est recalculée au rejeu avec les autorisations du produit courant | Confirmé : `paintUV` lit `outerSkinAccess`, réglé par `hit()` | L'UV est figée à la réception (`hold`) et passée à `paintPointer` |
| 5 | Le coiffage ignore la queue v8 des sourcils | Confirmé : `regionAt(..., 'p1-regions-v4')` codé en dur dans les trois modules | Les classements v4 et v8 sont préparés une fois ; le masque du look choisit. Les anciens looks gardent le v4 au bit près |
| 6 | La rangée racine tenue par le coiffage peut flotter à plus de 0,4 mm en `brow-fit-v2` | Confirmé : v2 ancre le sommet le plus bas, le coiffage la rangée de V natif minimal | `brow-fit-v3` pose toute la rangée racine à 0,05 mm, allonge depuis son centre et mesure le relief depuis elle |
| 7 | Une étude v0.18 proche du plafond refuse à tort son premier calque périphérique | Confirmé : contrôle fait avec la table du masque v5 | `allocationTable()` calcule avec le masque cible (v7) au survol, au contact, dans le refus et dans `extendStudy()` |
| 8 | Le repli `brows.json` échoue sur le serveur Vite | Confirmé par `curl` : `200 text/html` pour un JSON absent | Requête avec `Accept: application/json` ; une réponse non JSON vaut absence |
| 9 | Le dialogue « Tout effacer » perd le focus quand on le ferme par un bouton | Confirmé par le pilote : focus perdu (rendu à BODY selon Astra) | Fermeture native d'abord, puis focus rendu au déclencheur |
| 10 | Couverture historique du gel sous 50 % (Fournis) avec les poils allongés | Mesuré : sans allongement, la v3 garde 50,3 % comme la v1 ; 1,25 donne 49,5 %, 1,10 donne 49,9 %, 1,05 donne 50,25 % | Arbitrage : allongement de 1,25 conservé (demande « trop courts »), qualifié sur le masque v8 des études neuves (au moins 51,7 % partout). Le test historique reste inchangé sur la v1 |
| 11 | Le pilote de profil attend v0.20 pour une étude neuve | Confirmé | Il attend v0.21 pour une étude neuve, v0.20 ou v0.19 pour un exemple retouché |

## Preuves

- `tests/studio-held-samples.test.ts` : changement de produit dans un même appui, UV figée, aucune clôture du rejeu ne vide le tampon tactile.
- `tests/strand-groom.test.ts` : le même trait de goupillon dans la queue ne coiffe rien avec le masque v4, et coiffe les brins avec le masque v8.
- `tests/brow-fit.test.ts` porte sur les fichiers et sur la rangée racine.
  - Fichiers : v2 et v3 complets sur neuf visages × six styles.
  - Rangée racine sur MakeupNeutral (Naturels et Fournis) : plus de 90 % des cartes au-delà de 0,4 mm en v1, aucune en v3. La couverture sur le masque v8 dépasse 50 %.
- Pilotes navigateur : appuis pendant l'allocation, peinture de profil (export v0.21) et dialogue (bureau et mobile, focus rendu).
- La suite complète passe (1 802 tests avant ces derniers ajouts).

## Limite assumée

Sur les anciens masques (v3/v4), les sommets du style Fournis dans la bande du gel tombent de 50,3 % à 49,5 % avec la v3, à cause de l'allongement : les pointes plus longues qui dépassent la bande ne reçoivent pas de gel. Les études neuves (masque v8) ne sont pas concernées. Pour retrouver le critère historique, il faudrait un allongement de 5 % au plus, ou choisir l'ajustement selon le masque de l'étude ouverte.

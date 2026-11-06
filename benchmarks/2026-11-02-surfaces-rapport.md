# Cou, duvet, mascara et aides d’application — 2 novembre 2026

## Résultat

Le studio peut déposer le fond de teint sur le cou, un voile sur le duvet simulé et du mascara sur chaque frange de cils. Le goupillon est compatible avec le gel sourcils et les mascaras noir/brun. Neuf produits sont ajoutés au catalogue ; les produits historiques et la trousse par défaut restent inchangés. Pour utiliser ces surfaces, composer une trousse sur une étude vide : aucun projet peint n’est migré automatiquement.

À la demande de l’utilisateur, la surbrillance colorée au survol disparaît du mode Matières. Le curseur montre uniquement le contour de l’empreinte. « Limiter le geste à une zone » est facultatif ; « Toutes les zones du produit » libère la restriction. Les vues Cou et Yeux rapprochent les surfaces utiles. La consultation explicite des régions reste disponible dans le rendu.

Contrat détaillé : [`EXTENDED_SURFACES_MODEL.md`](../EXTENDED_SURFACES_MODEL.md). MakeupLook v0.10, masque `p1-regions-v4`, densité `atlas-density-v3`. Les solveurs et checkpoints historiques ne changent pas.

## Vérifications

| Vérification | Résultat |
| --- | --- |
| Typage final `npx tsc --noEmit` | Réussi |
| Build de production `npm run build` | Réussi ; avertissement de taille des chunks conservé |
| Tests ciblés catalogue, routine, surfaces, contacts | 29 réussites ; puis 12 réussites après ajout des cibles d’îlots |
| Suite entière `npm test -- --maxWorkers=1` | 498 réussites, 6 échecs déjà identifiés hors de cette extension |
| Masque v4 comparé à v3 | Aucun code de cellule ancien modifié |
| Mapping cou, cinq visages | SHA-256 vérifiés, 1 590 sommets par visage |
| Morphologie des cils | Déformation puis restauration neutre bit à bit, cinq visages |
| WebGPU compute, quatre gestes réels | Cou, duvet, cils droits et gauches ; aucune erreur navigateur |
| Écart maximal des champs GPU / référence CPU | 0,000002743, sous la borne 0,00001 |
| Composition du duvet GPU / CPU | 0 / 255 |
| CPU sur WebGL2, mêmes gestes | Écart des champs nul, aucune erreur navigateur |
| Historique et projet | Annuler/rétablir exact et sauvegarde/réouverture `.makeup` réussis sur les deux parcours |
| React Doctor local 0.9.14 | 0 erreur, 1 alerte préexistante de complexité de `App` |
| Détecteur Impeccable | Aucun signal sur les contrôles modifiés |
| Interface | Captures 1280 × 900 et iframe 375 × 812 ; aucun débordement intérieur |

Les six échecs de la suite entière sont deux mesures de morphologie extrême sur Aoi, deux contrôles anatomiques sur Lani, une mesure de symétrie des lèvres sur Zuri et la sonde `zz-probe-lips` sans variable `PROBE_OUT`. Ils restent visibles ; aucune tolérance n’a été relâchée. Les tests propres au cou, au duvet et aux cils passent.

Les preuves utilisent une origine distincte et ne lisent ni n’écrivent l’étude IndexedDB courante. `scripts/build-extended-surfaces-proof.mjs` fige le harness pour éviter HMR ; `scripts/build-surfaces-ui-proof.py` copie le build et ses assets pour les contrôles d’interface. Les tâches et serveurs temporaires sont gérés par Portly. Les résultats bruts sont dans `2026-11-02-surfaces-mesures.json` ; les captures locales sont dans `.impeccable/review/surfaces/`.

La revue Impeccable a demandé deux corrections de notice : retirer le conseil de gloss du mascara et expliquer le duvet simulé avec la condition Peau vivante. Après correction, build et typage ont réussi ; les mêmes tailles ont été recapturées. Le verdict de contre-revue est **ship**, limité à ces deux corrections, toutes deux résolues. La documentation vérifie la continuité du système existant dans `.impeccable/review/surfaces/documentation.md`. Les serveurs et onglets de preuve ont été fermés ; le studio de l’utilisateur reste ouvert.

## Limites

Le cou exclut le décolleté, les triangles de bord et la couture arrière. Le duvet colore/matifie le sheen existant masqué par SRMF et exige Peau vivante ; il ne crée pas de poils géométriques. Le mascara se dépose sur les cartes Epic avec picking de leur couverture. Le goupillon ne coiffe pas physiquement les poils et ne crée pas de volume supplémentaire. Ces modèles restent non calibrés ; cette extension ne clôt pas le P0.

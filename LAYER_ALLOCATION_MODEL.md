# Calques à la demande — 6 novembre 2026

## Extension du 15 novembre : capacité v2

Les nouvelles trousses démarrent sans calque (`deferredLayersLook`) et
`addProduct()` ajoute uniquement le produit et ses réserves d'outil. Toute région,
y compris sa zone d'usage, se réserve au premier contact. Les études déjà ouvertes
gardent leurs calques ; aucun compactage ni rééchantillonnage n'est effectué.
`primaryLayersLook()` reste disponible pour les preuves historiques.

Les limites v0.14 restent 32 calques et 2 000 000 de cellules. Quand un ajout de
zone explicite les dépasse, `expandedStudyLook()` passe le conteneur en v0.15 :
`study-capacity-v2` autorise 64 calques et 4 000 000 de cellules. La sélection d'un
produit et le survol ne font pas cette promotion. Le plafond reste 32 produits,
2 000 gestes et 50 000 échantillons. Résolutions, masques et solveurs ne changent pas.

Le format v0.15 garde `paint-f32-v2` et ses canaux. Les lecteurs anciens refusent
son numéro de version ; les formats précédents conservent leurs plafonds.
L'archive v0.15 accepte 96 Mio ; les autres restent limitées à 48 Mio. Les contrôles
ZIP, hashes, disposition, temps et champs restent obligatoires.

La capacité ne changeant aucun solveur, les frontières du cache de rejeu
normalisent v0.15 en v0.14 : une promotion conserve les checkpoints précédents.
L'extension copie les champs par identifiant et garde l'historique et les réserves.

Les sections suivantes décrivent l'allocation v1 historique.

`layer-allocation-v1` permet à une étude v0.14 de recevoir de nouveaux produits
et de réserver sa mémoire par paire produit × région. Aucun solveur, modèle de
geste ni format de look ne change. Les études antérieures gardent leur masque,
leur densité et leurs produits.

## Principe

Les calques d'un produit n'interagissent qu'à la composition. Un calque vide
ajouté en fin de liste ne déplace aucune tuile et ne contribue à rien. L'ajout
est donc rétroactif : aucun événement n'est journalisé, et un rejeu complet avec
la liste finale donne les bits de l'étude peinte.

Le journal reste la seule histoire. Annuler un geste ne retire ni produit ni
calque ; `Effacer` conserve la trousse étendue.

## Allocation

- `canAllocateLayers(look)` : v0.14 sur `atlas-density-v3`, donc masque v4.
- `primaryRegions(product)` : régions de la source au catalogue, réservées à la
  sélection. Un fond de teint en prend cinq, un blush deux.
- `primaryLayersLook()` : nouvelle trousse, zones d'usage seulement. `createStudyLook()`
  reste complet pour les harness.
- `withProductLayers()` : ajoute en fin de liste. `order` vaut l'indice du produit,
  comme pour une étude complète ; l'ordre du tableau ne change pas la composition.
- Toute autre région autorisée se réserve au premier contact, jamais au survol :
  traverser le visage ne doit rien consommer. La gomme ne réserve rien.

`REGION_CELLS` donne le coût par région, contrôlé contre la disposition réelle.
`allocationRefusal()` applique 32 calques et 2 000 000 de cellules. `.makeup`
monte à 48 Mio pour contenir ce budget ; `MAX_SKIN_PRODUCTS` reste la limite
d'une trousse de départ, pas celle d'une étude.

## Moteur

Sur GPU, les noyaux embarquent les tuiles et le tampon de réserves dépend du
nombre de produits. `Studio.extendStudy()` relit les champs, les recopie par
identifiant de tuile avec `adaptCheckpoint()`, prépare un moteur de remplacement,
puis l'échange. L'ancien moteur dessine jusqu'à l'échange. En CPU, l'ajout est
immédiat : les champs sont déjà indexés par calque.

`layerJob` tient un `ioLock` : le look ne peut pas changer, mais l'interface
reste disponible (`ioBusy`). `withProjectIO()` attend la fin du travail. Les
échantillons de pointeur reçus pendant la préparation sont gardés avec leur heure
d'arrivée, puis rejoués : le geste commencé n'est pas perdu. Un échec conserve
l'ancien moteur et affiche le refus au survol.

## Historique

`boundaryKeys()` ne hache plus la liste complète : chaque frontière absorbe les
produits et calques que son préfixe atteint vraiment. Un ajout laisse donc les
clés antérieures valides, et un checkpoint en cache est adapté à la disposition
courante au moment de sa reprise. Redo et historique de forme sont conservés.

## Limites

- Pas de retrait de produit ni de compactage des calques vides.
- Une étude v0.14 créée avant ce modèle garde ses calques complets et sa place.
- Au-delà de 32 calques, il faudra une nouvelle version de format : les lecteurs
  actuels refusent ces looks.
- Les chiffres restent ceux d'un modèle normalisé, non calibré.

## Joues élargies

Depuis le 7 novembre, les nouvelles études utilisent `p1-regions-v5` et
`atlas-density-v4` : `cellTable(look)` donne le coût réel de chaque région. Les
chiffres de capacité ci-dessus décrivent les études sur `p1-regions-v4`. Voir
`benchmarks/2026-11-07-joues-rapport.md`.

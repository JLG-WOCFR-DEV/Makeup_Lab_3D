# Lot 6 — Changer la teinte d’un produit déjà posé (1er décembre 2026)

## Parcours

**Calques → un produit → Changer de teinte** liste les autres teintes de la même sorte au catalogue (« Blush poudre », « Fond de teint », « Rouge crème »…). Un clic rejoue les mêmes gestes avec la teinte choisie. Le message d’état confirme le remplacement et rappelle qu’**Annuler** revient à la teinte précédente. Une teinte déjà présente dans l’étude reste listée, désactivée, avec sa raison. Le pinceau suit le produit renommé. Chaque cible mesure 44 px.

## Modèle : `shade-swap-v1`, MakeupLook v0.23

- **Format.** MakeupLook **v0.23** = v0.22 + `shadeSwaps`. Seule une étude v0.21 ou v0.22 (masque v8) passe en v0.23, au premier remplacement (`shadeSwapLook`). Les études antérieures refusent avec « Cette étude ancienne garde ses teintes… ». Le schéma `makeup-look.v0.23.schema.json` exige `shadeSwaps` (200 au plus).
- **Événement.** `{ model: 'shade-swap-v1', id, afterStrokeId, cleanCount, from, to }`. L’événement garde les deux définitions complètes. Il se place après un geste et après `cleanCount` nettoyages, comme un nettoyage de l’estompeur.
- **Rétroactif.** La nouvelle définition prend la place de l’ancienne dans `look.products`, à la même position. Les références sont renommées pour garder l’identifiant `<source>-free` de `skin-application-v1` : identifiants et libellés de calques, `layerId` et `surface.layerIds` des gestes, clés de `brushReserves` (ordre conservé), `productId` des nettoyages. Les échantillons, les modèles de transfert, de contact, de prélèvement et de surface ne changent pas. L’étude obtenue est, au caractère près, celle qui aurait été peinte avec la nouvelle teinte. Seuls la version et `shadeSwaps` diffèrent.
- **Compatibilité.** `shadeSwapRefusal()` exige la même famille (`powder`, `cream`, `gloss`), la même surface (`browCosmetic`, `surfaceCosmetic`), la même zone `skin-application-v1` et les mêmes régions autorisées. Exemple de refus : « « Fond de teint · clair rosé » est un produit crème, « Blush · rose boisé » un produit poudre : les gestes posés ne peuvent pas être rejoués avec une autre famille de produit. » L’interface ne propose que la même sorte du catalogue. Le domaine accepte toute teinte compatible, par exemple un fard poudre à la place d’un blush poudre.
- **Garde-fous.** `applyShadeSwap()` vérifie que la définition remplacée est bien celle de l’étude. Il vérifie aussi que la nouvelle n’y est pas déjà, que l’événement est en fin d’historique et que l’annulation rend l’étude au caractère près. Sinon, l’opération est refusée.
- **Lecture.** `validateShadeSwaps()` contrôle les identifiants uniques avec les gestes et les nettoyages, ainsi que les ancrages et l’ordre (`cleanCount` compris entre les nettoyages qui précèdent et ceux qui suivent l’ancrage). Il remonte aussi la chaîne des définitions depuis la trousse courante : chaque `to` doit correspondre et chaque `from` est revalidé.

## Studio

- `Studio.swapShade(productId, teinte)` prend le verrou d’E/S. Il rejoue avec `replaceFlowJournal(next, 'shade-swap', {produit})`. Les champs et réserves des autres produits viennent du moteur précédent, au bit près (chemin `keepUneditedProducts` du lot 3). Sur GPU, le contrôle de disposition accepte maintenant que seules les tuiles du produit rejoué changent d’identifiant, à la même place.
- **Cache de rejeu.** `boundaryKeys()` hachait déjà la définition de chaque produit atteint. Les préfixes qui n’atteignent pas le produit gardent leur clé. `adaptCheckpoint()` accepte désormais une tuile ou une réserve disparue **nulle au bit près**. Un préfixe qui n’atteint pas le produit le laisse en effet à zéro. Une tuile non nulle reste refusée et le rejeu complet reste le recours. Le rejeu reprend donc au dernier geste qui précède le produit remplacé.
- **Historique.** Annuler retire le remplacement s’il est la dernière action (`lastActionIsShadeSwap`) et rejoue seulement ce produit. Rétablir réapplique l’événement gardé. « Tout effacer » vide `shadeSwaps` et garde la trousse courante. L’effacement de calques du lot 3 réancre les remplacements comme les nettoyages. Les préfixes de chapitres (`lookPrefix`, timelapse, exemples) annulent les remplacements postérieurs au préfixe.
- `onProductRenamed` informe l’interface. App met à jour la liste des produits et le pinceau. C’est la seule modification d’`App.tsx` pour ce sujet, avec le gestionnaire `swapShade`.

## Vérifications

- `tests/shade-swap.test.ts`, 7 cas, sur l’atlas CPU 1024² et le masque v8. Ils couvrent la promotion, le renommage et la relecture. L’étude remplacée est égale à l’étude peinte directement avec la nouvelle teinte, et son rejeu aussi, au bit près. Le rouge garde ses bits. Annuler, rétablir, deux remplacements en chaîne et l’archive `.makeup` (`encodeProject`/`decodeProject`) sont exacts. Les cas couvrent aussi les refus (famille, surface, teinte présente, étude v0.14) et les contrôles de lecture (chaîne falsifiée, ancrage inconnu, chronologie, v0.22 avec `shadeSwaps`, v0.23 sans). Un cas vérifie la reprise du cache à la frontière 1 par adaptation d’un checkpoint aux anciens identifiants, égale au rejeu complet. Deux cas portent sur l’effacement de calque et les préfixes.
- Pilote [lot6-shade-swap-drive.mjs](../scripts/lot6-shade-swap-drive.mjs). Chrome for Testing sans écran, serveur Vite de ce worktree sur 5371 via Portly, profils jetables, sans IndexedDB. La fixture v0.21 compte 9 gestes continus. Le rouge reprend un checkpoint d’archive dont la matière est multipliée par 0,75 : ces champs ne correspondent à aucun rejeu.

| Moteur | Refus d’une autre famille | Rouge conservé (SHA-256) | Annuler = rejeu d’origine | Rétablir | Archive puis reprise | Rejeu complet = remplacement | Durée |
| --- | --- | --- | --- | --- | --- | --- | ---: |
| WebGPU compute | oui | identique | identique | identique | 3 887 276 octets, identique | identique | 47,9 s |
| CPU sur WebGPU | oui | identique | identique | identique | identique | identique | 32,7 s |
| CPU sur WebGL2 | oui | identique | identique | identique | identique | identique | 27,8 s |

Le parcours d’interface passe par le panneau Calques et valide le choix au clavier (Entrée). Il vérifie la cible de 44 px et le message d’état. Les captures du panneau sont dans `output/lot6-shade-swap*/`.

## Limites

- Les études antérieures à v0.21 gardent leurs teintes. Leur promotion changerait de masque.
- Le remplacement est rétroactif : tous les gestes du produit prennent la nouvelle teinte. Pour ne changer que les gestes suivants, ajoutez la teinte comme nouveau produit.
- La trousse proposée est limitée à la même sorte du catalogue. Plusieurs sortes n’ont qu’une teinte et n’offrent donc aucun remplacement.
- Le rejeu du produit remplacé coûte le rejeu de ses gestes, à partir du dernier checkpoint qui ne l’atteint pas. Il n’a pas été mesuré sur une étude de 150 gestes.

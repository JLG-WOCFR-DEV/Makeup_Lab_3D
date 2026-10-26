# Catalogue de produits en données — 26 octobre 2026

Quatrième et dernière étape de la vague 1 de `BILAN_PROPOSITIONS_2026-10-24.md`,
réalisée par Claude sur la branche `vague-1-eclairage`. Aucun modèle de
matière, format de look ou de projet ne change : le catalogue alimente les
nouvelles études, il ne relit jamais une étude enregistrée.

## Résultat

- Les produits ne sont plus codés en dur. Ils sont décrits dans
  `packages/domain/catalog/makeup-catalog.v1.json`, validé par
  `packages/domain/schemas/makeup-catalog.v1.schema.json` et par des règles de
  cohérence avec les modèles existants.
- Dix produits génériques, sans marque, dans les trois familles déjà qualifiées :
  - **poudres pour les joues** : blush rose boisé, blush pêche lumineuse, blush
    prune profonde, poudre bronzante ambrée ;
  - **crèmes pour les lèvres** : rouge carmin, rouge nude rosé, rouge framboise,
    rouge brique mat ;
  - **gloss** : gloss transparent, baume transparent.
- **Composer la trousse** (bouton sous la liste des produits) ouvre une fenêtre
  modale. On y choisit de 1 à 6 produits ; l’ordre de sélection donne les
  touches 1 à 6. Chaque fiche indique le type, la finition, la couvrance, la zone
  et une description.
- La trousse ne change que sur une **étude vide**, sans geste, nettoyage ni
  rétablissement en attente. Sinon un message invite à enregistrer ou exporter,
  puis à utiliser Effacer. Rien ne peut donc être perdu ni réinterprété.
- Le dernier choix est mémorisé pour ce navigateur (`makeup-lab.kit.v1`) et
  s’applique à une nouvelle étude au démarrage. Une étude restaurée garde
  toujours ses propres produits.
- Les pastilles de couleur (liste, mode focus, note matière) viennent maintenant
  de la teinte optique de chaque produit, et non plus de sa famille. Le gloss
  garde son style verre.

## Modèle `makeup-catalog-v1`

- Une entrée = `product` (le `CosmeticProduct` du contrat, recopié tel quel dans
  le look) + `kind`, `description`, `base`, `finish`, `coverage`.
- Ces cinq champs sont **descriptifs** : la physique ne lit toujours que
  `family` et `parameters` (`finite-brush-v1`, `surface-film-v1`,
  `surface-flow-v1`, `brush-pickup-v1`). La vitesse de séchage reste celle de la
  famille ; aucune durée par produit n’est revendiquée.
- `parseCatalog()` refuse aussi ce que les modèles ne savent pas rendre :
  - un gloss teinté (le gloss n’entre pas dans la couleur composée) ;
  - une poudre humide ;
  - des identifiants ou graines de grain dupliqués ;
  - les paupières, que le parseur de look refuse encore.
- `kitFrom()` contrôle la trousse (1 à 6 produits, sans doublon, au plus
  32 calques) et renvoie des copies.
- La trousse par défaut (rose boisé, carmin, gloss) est identique à l’octet près
  aux anciens `PRODUCTS` : mêmes clés, ordre, paramètres et calques. Les études,
  harness et rejeux existants sont inchangés. `PRODUCTS` reste exporté pour les
  anciens appelants.
- `Studio.setKit()` crée une nouvelle étude v0.4 avec la trousse, en gardant le
  titre, l’état de l’étalement et la charge de recharge. Elle passe par le
  chargement asynchrone existant, qui vide aussi le cache d’historique.

## Vérifications

- `tests/catalog.test.ts`, 5 tests :
  - trousse par défaut et calques identiques à l’octet près ;
  - chaque produit du catalogue, regroupé en trousses de 6, forme une étude
    acceptée par `parseLook`, dont chaque calque reçoit de la matière au rejeu
    CPU ;
  - bornes des trousses ;
  - catalogues incohérents refusés ;
  - une étude enregistrée garde ses propres produits.
- Build et suite complète via Portly `tmp_c871c7f0`, après le passage en fenêtre
  modale : 17 fichiers, 121 tests, sortie 0.
- Studio réel `?avatar=metahuman`, WebGPU, origine de test `127.0.0.1` :
  - fenêtre « Composer la trousse » : 3/6 au départ, 6 produits choisis, le
    septième grisé, touches numérotées dans l’ordre du choix ;
  - application : 6 produits et 12 calques, 174 592 cellules GPU (contre 87 296),
    60 images/s, aucune erreur ;
  - 5 gestes au pointeur avec les touches 1 à 6 (rose et pêche sur les joues,
    framboise, brique et gloss sur les lèvres) : chaque geste vise le calque
    attendu et reçoit de la matière ;
  - avec des gestes : message d’étude vide, bouton désactivé ;
  - Échap ferme la fenêtre ;
  - rechargement : la trousse mémorisée revient sur l’étude vide ;
  - mobile 375 px : produits en grille 3 × 2, fenêtre de 343 px qui défile, aucun
    débordement horizontal.

  La préférence de test a ensuite été retirée. Aucune écriture IndexedDB, aucun
  Enregistrer.

## Limites

- Pas de nouvelle famille : fond de teint, fards à paupières, liner,
  highlighter, gloss teinté et rouge qui craquelle demandent chacun un modèle
  versionné (vague 2 et suivantes).
- Les paramètres des nouveaux produits sont des choix plausibles et normalisés,
  pas des mesures de produits réels. La calibration par swatches reste en
  vague 3.
- Une trousse de 6 produits double les calques, donc les cellules GPU, la taille
  d’un checkpoint (3,5 Mio) et le coût de composition. À 64 Mio, le cache
  d’historique garde environ 18 entrées au lieu de 36.
- On ne peut pas ajouter un produit à une étude déjà commencée. Il faudrait
  pour cela étendre la disposition GPU sans toucher aux champs peints.

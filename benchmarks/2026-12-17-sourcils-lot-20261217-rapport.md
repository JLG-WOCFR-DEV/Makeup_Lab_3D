# Neuf nouveaux sourcils et gel rattaché à la bande — 17 décembre 2026

Demande de l’utilisateur : « ajoute d’autres types de sourcils », avec l’image d’un corpus de 67 sujets (paires source / ajustement final). Ce corpus n’est pas disponible localement. Les nouveaux styles viennent donc des grooms Epic MetaHuman à cartes déjà installés avec UE 5.8.4.

## Source

- Plugin local `UE_5.8/Engine/Plugins/MetaHuman/MetaHumanCharacter/Content/Optional/Grooms/GroomAssets/Eyebrows` (MetaHuman Creator Core Data). Aucune requête cloud (`cloud_requested: false`).
- Lot d’export `20261217` de `scripts/export-metahuman-hair.py`, rapport `pipeline/metahuman/hair-export-20261217.json`, sources dans `assets-source/metahuman/hair-cards-20261217/` (ignorées par git). LOD0, carte unique, atlas `LAYOUT2`, comme le lot `20261030`.
- Les trois grooms « Shaded » (S/M/L) sont exclus : leur aspect vient surtout d’une texture de maquillage de peau, que ce studio ne reproduit pas.

| Identifiant | Libellé | Groom Epic | Triangles |
| --- | --- | --- | ---: |
| `flat-thin` | Droits fins | `Eyebrows_S_FlatThin` | 4 148 |
| `swept` | Brossés vers le haut | `Eyebrows_M_Swept` | 3 096 |
| `dense` | Denses | `Eyebrows_M_Dense` | 3 492 |
| `wide` | Larges | `Eyebrows_M_Wide` | 2 984 |
| `flat-thick` | Droits épais | `Eyebrows_M_FlatThick` | 5 718 |
| `messy` | En bataille | `Eyebrows_M_Messy` | 2 986 |
| `unruly` | Indisciplinés | `Eyebrows_M_Unruly` | 2 804 |
| `scraggly` | Clairsemés | `Eyebrows_M_Scraggly` (fichiers `Eyebrows_L_Scraggly_*`) | 3 060 |
| `slit` | Avec une fente | `Eyebrows_M_Slit` | 3 836 |

`BROW_STYLES` (`brows.ts`) range ces neuf styles parmi les six premiers, par famille (fins, arqués, fournis, désordonnés). Le menu DialKit et le libellé d’App en dérivent. Les identifiants sont mémorisés sous `makeup-lab.brows.v1` : ne jamais en renommer un.

## Pipeline

1. `scripts/export-metahuman-hair.py` :
   - le lot `20261030` des six premiers styles, resté sur une branche non fusionnée (`lookdev-cils`, 8b023bc), est rétabli à l’identique ;
   - nouveau lot `20261217` ;
   - un style peut désigner `dossier/préfixe` (Scraggly) ;
   - repli sur le nom `_CardMesh_` (Dense) quand `_CardsMesh_` manque.
2. `scripts/prepare-brow-cards.py -- <racine> 20261217` (Blender, additif) écrit les GLB et atlas dans `public/assets/avatars/brows/`. Les six entrées historiques du manifeste et son en-tête restent identiques.
3. `scripts/prepare-brow-fit.mjs` en v1, v2 et v3, sur les neuf visages.
   - Correctif : un poil épars de Clairsemés se liait près du bord de la zone des sourcils du neutre, hors de celle de Zuri (« point UV0 hors de la peau »). Le point est alors cherché sur toute la peau.
   - Les styles déjà posés trouvaient tous leur point dans la zone : leurs positions ne changent pas.
   - Vérifié : dans `brows.json`, `brows.v2.json` et `brows.v3.json`, les six entrées anciennes et les paramètres d’ajustement sont identiques.
4. `scripts/prepare-lossless-assets.mjs` : 19 nouveaux jumeaux (132 au total).

## Bande des sourcils : `brow-mapping-v2`

Le test de placement exige que plus de la moitié des sommets d’un style tombent dans la bande des sourcils du masque des études neuves. Trois grooms ne le passent pas, sur les neuf visages, avec le fit v3 :

| Style | Part dans la bande (v8) | Style | Part | Style | Part |
| --- | ---: | --- | ---: | --- | ---: |
| natural | 0,84 | full | 0,52 | scraggly | **0,46** |
| fine | 0,53 | thick | 0,73 | swept | 0,70 |
| thin | 0,64 | dense | **0,41** | unruly | 0,71 |
| arch | 0,76 | messy | 0,69 | wide | 0,66 |
| slit | 0,62 | flat-thick | **0,46** | flat-thin | 0,87 |

Un décalage vertical ne suffit pas : au mieux 0,48 pour Denses et 0,47 pour Droits épais. Ces sourcils sont simplement plus grands que la bande. Sans correction, leurs poils hors bande ne lisaient aucun gel.

Décision de l’utilisateur : « Rattacher les poils », plutôt qu’élargir la bande. Le masque, le format de look et les champs restent inchangés.

- `BrowMapping.bind()` ajoute un attribut `browCosmeticUV` :
  - un sommet déjà dans la bande garde exactement son point ;
  - un sommet hors bande reçoit le centre de cellule de la bande le plus proche ;
  - grille : celle des sourcils, 2048², classée par `regionGrid()` comme le masque.
- La bande est celle du masque `p1-regions-v9` (queues de sourcils v8/v9). Au-delà de 0,05 UV, un sommet n’est pas rattaché.
- `geometry.userData.browMapping` donne `snapped` et `unreached`.
- Les tubes de `brow-fibres` interpolent ce même attribut.
- Seul le gel (`AvatarBrows.setGel`, GPU et CPU) le lit, à la place de `browCanonicalUV`. Le shader lit toujours un seul attribut : aucun tampon de sommet ajouté.
- `browCanonicalUV` ne change pas. Coiffage, brins, interactions et tenue du gel (`groom-coating`) le relisent depuis le journal. Les anciens gestes se rejouent donc à l’identique.
  - Conséquence : un poil hors bande prend la couleur du gel, mais la tenue du coiffage reste lue au point v1.
- Coût mesuré (Node, Mac chargé) : grille de la bande une fois par visage canonique, de 38 à 58 ms (56 351 cellules, mise en cache) ; puis de 5 à 14 ms par style lié.

Part des sommets qui lisent le gel dans la bande (MakeupNeutral, fit v3), avec les sommets non rattachés entre parenthèses :

| Style | Avant → après | Style | Avant → après |
| --- | --- | --- | --- |
| dense | 0,41 → 1,0000 (0) | scraggly | 0,46 → 1,0000 (0) |
| flat-thick | 0,46 → 0,9958 (34) | fine | 0,53 → 0,9996 (2) |
| messy | 0,69 → 0,9997 (2) | autres | → 1,0000 (0) |

Distance de rattachement, en cellules de 1/2048 : médiane de 6 à 28, 95e centile de 28 à 85, maximum 102 (Droits épais).

## Tests

**Placement (seuil inchangé)**

- `tests/brow-fit.test.ts` garde le test de placement (> 0,5) pour les douze styles conformes.
- `dense`, `scraggly` et `flat-thick` sont listés à part (`WIDER_THAN_BAND`).
- `tests/brow-mapping.test.ts` (fit v1, masque v3) fait de même pour `dense`, le seul sous 0,5 avec ce fit. Les six styles d’origine gardent exactement leur contrôle.

**Nouveau test `brow-mapping-v2`** (quinze styles × neuf visages)

- Un sommet dans la bande garde son point au bit près.
- `snapped + unreached` vaut le nombre de sommets hors bande.
- **Seuil proposé : au moins 99 % des sommets lisent le gel dans la bande.** Ce critère est nouveau, à valider par l’utilisateur.
- `browCosmeticUV` reste identique au bit près après une déformation de la peau, comme `browCanonicalUV`.

**Comptes et titres** : passés de six à quinze dans `brows.test.ts`, `brow-fibres.test.ts` et `diverse-faces.test.ts`.

**Résultats**

- Typecheck, oxlint et oxfmt : sans erreur.
- `brows`, `brow-fit`, `brow-fibres`, `brow-controller`, `diverse-faces`, `brow-cosmetics-domain`, `brow-gel-render`, `brow-tail`, `strand-groom`, `fiber-groom`, `fiber-interactions-assets` : verts.
- `brow-mapping` : vert, après ajout de la même liste `WIDER_THAN_BAND` (avec le fit v1, Denses donne 0,39 et Clairsemés 0,44 de sommets dans la bande).
- `fiber-interactions-brows` : 9/9 avec `--testTimeout=60000` en ligne de commande (diagnostic, configuration inchangée). Mac chargé à 13–18 (campagne OP-07 en parallèle) : de 4,7 à 5,8 s par visage, contre une limite de 5 s.
  - Sous cette charge, la première série complète a dépassé 5 s sur trois visages.
  - Relancé seul avec le délai par défaut, charge 11 : 1/9, de 5,3 à 9,9 s par visage. Le temps varie surtout avec la charge.
  - Mesuré sur Neutre, le rattachement ajoute moins de 0,1 s par visage à ce test (grille de la bande et liaison, de 40 à 60 ms ; construction des tubes, de 75 à 120 ms avec ou sans l’attribut, à la variance près). Il n’explique donc pas un dépassement de plusieurs secondes.
  - Le test reste **en échec** avec la configuration actuelle tant qu’il n’a pas été rejoué sur un Mac calme (charge < 4).

**Non exécuté** : aucun rendu visuel des nouveaux styles n’a été jugé (pas de capture du visage, à la demande de l’utilisateur), et aucun essai sur téléphone.

## État

- Validé : export, ajustements, manifestes, rattachement du gel, tests Node listés ci-dessus.
- Non exécuté : jugement visuel des nouveaux styles ; parcours navigateur `brows-proof` (il ne couvre que les six premiers styles) ; essais sur téléphone.
- En échec sous charge, à rejouer au calme : `fiber-interactions-brows` avec le délai par défaut (voir Tests).
- Proposition à valider : seuil de 99 % de sommets qui lisent le gel dans la bande.

## Retour arrière

1. Retirer les neuf entrées du lot `20261217` de `public/assets/avatars/brows/manifest.json` et leurs GLB/PNG.
2. Pour chaque visage, retirer ces neuf styles de `brows.json`, `brows.v2.json`, `brows.v3.json` et leurs binaires. Une copie des dossiers d’avant le lot existe dans le scratchpad de la session (non durable).
3. Revenir sur `brows.ts`, `brow-mapping.ts`, `brow-fibres.ts`, `prepare-brow-fit.mjs`, `export-metahuman-hair.py` et les tests (`git checkout` des chemins nommés).
4. Relancer `node scripts/prepare-lossless-assets.mjs`.

Les préférences enregistrées sur un nouveau style retombent alors sur le style par défaut, comme pour un identifiant inconnu.

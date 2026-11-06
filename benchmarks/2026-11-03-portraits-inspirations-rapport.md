# Inspirations Sydney 2026 et Scarlett 2010 — 3 novembre 2026

Deux entrées supplémentaires dans « Le rendu → Modifier le visage → Portraits » :
**Sydney Sweeney · 2026 — inspiration** et **Scarlett Johansson · 2010 — inspiration**.
L’utilisateur a précisé vouloir Scarlett rousse, comme Black Widow dans *Iron Man 2*.

## Résultat et limite de ressemblance

Ce lot ajoute des préréglages utilisables, pas deux nouvelles identités sculptées.
La ressemblance « comme deux gouttes d’eau » demandée n’est pas atteinte : les
captures conservent visiblement la base MetaHuman, ses textures et les coiffures
disponibles. Le déformeur est symétrique, avec 26 paramètres locaux. Il ne permet
pas ici de reconstruire leurs paupières, nez, lèvres, asymétries et peau propres.
Les noms d’interface et descriptions signalent explicitement l’inspiration.
Une fidélité forte demanderait une géométrie, des textures et des cheveux dédiés.

Références observées dans le navigateur, sans téléchargement ni incorporation
de photo au produit :

- [Sydney Sweeney au festival de Santa Barbara, février 2026](https://www.hola.com/us/fashion/20260210883156/sydney-sweeney-continues-marilyn-monroe-homage/) : direction blonde et ondulée ;
- [Scarlett Johansson, image d’Iron Man 2 (2010)](https://www.movieinsider.com/photos/16429) : cheveux auburn bouclés, regard en amande et lèvres pleines ;
- [Scarlett Johansson à la première du film, avril 2010](https://www.justjared.com/photo-gallery/2446014/scarlett-johansson-pumps-some-iron-03/) : autre angle du visage.

Ces observations sont artistiques. Les tests ci-dessous ne mesurent aucune
ressemblance à une personne et n’établissent aucune fidélité biométrique.

## Implémentation

`FACE_INSPIRATIONS_V1` dans `packages/domain/src/face-inspirations.ts` fournit les
26 valeurs de chaque portrait. `FACE_PORTRAITS_V4` concatène ces entrées aux quatre
portraits V3 inchangés. Les palettes V1/V2/V3 restent accessibles. Aucun coefficient
du déformeur `local-face-shape-v3` n’est modifié.

| Inspiration | Direction de forme | Apparence associée |
| --- | --- | --- |
| Sydney 2026 | Ovale en cœur, menton fin, yeux ouverts, paupières détendues | Mi-long souple blond, sourcils naturels châtain clair, iris bleus |
| Scarlett 2010 | Ovale plus court, pommettes hautes, yeux en amande, lèvres pleines | Mi-long souple auburn, sourcils arqués bruns, iris verts |

`portrait-appearance-v3` ajoute les deux associations sans changer celles d’Élise,
Clara, Maëlle et Inès. Le choix applique la forme et les cinq préférences existantes.
Les cheveux restent ceux de la bibliothèque : les longues boucles du film ne sont
pas reproduites. Le modèle de fibres choisi est conservé ; seul le matériau
historique sans teinte active le repli existant vers v4.

L’avatar de départ reste celui ouvert par l’utilisateur. Les captures de preuve
emploient Vivian pour faciliter l’observation, sans changer l’avatar du studio
principal. Les UV, solveurs, fichiers Epic et formats de projet restent inchangés.
Le projet garde les valeurs de forme, jamais le nom ou l’ID d’une personne.
La sélection, l’historique et l’import gardent leurs sémantiques antérieures.
L’étude courante n’est ni lue ni écrite par les preuves.

## Vérifications

- **145 tests ciblés réussis** : 129 dans `head-shape.test.ts`, 16 dans
  `portrait-appearance.test.ts`. Les nouveaux profils passent sur les neuf GLB :
  géométrie sans triangles retournés, normales/tangentes valides, UV conservés,
  retour au neutre exact. Les assets associés existent et les préférences ne
  touchent qu’aux cinq clés prévues.
- Les tests de modération des quatre portraits précédents ciblent explicitement
  `FACE_PORTRAITS_V3` ; leurs seuils restent inchangés. Leur ancien harness comparatif
  reste limité à cette palette pour ne pas chercher d’ancêtre V2 aux nouvelles entrées.
- **Compilation Vite du studio et du harness réussie**. Le contrôle TypeScript
  global reste bloqué par cinq déclarations inutilisées dans le script concurrent
  `scripts/hair-jitter-proof.ts` (HEAD_CENTRE, setHairShadingModel, HairShadingModel,
  difference, frame), laissé intact. Aucune erreur TypeScript dans les fichiers
  de ce lot lors des deux passages.
- React Doctor 0.9.12 local, `--no-score --json --no-parallel` : **0 erreur,
  44 alertes** dans 31 fichiers du projet. Aucune dans `portrait-appearance.ts`.
- Preuve figée : `scripts/build-portrait-inspirations-proof.mjs` et
  `scripts/portrait-inspirations-proof.ts`. Captures face / trois quarts, archives
  `.makeup`, historique de forme, dernier choix prioritaire, retouches manuelles
  conservées et réapplication d’apparence sans modification de forme.
- **Trois parcours réels réussis**, sans erreur : WebGPU compute, CPU sur WebGPU
  et CPU sur WebGL2. Look et hashes des champs identiques avant/après tous les
  parcours. Résultats conservés dans
  `benchmarks/2026-11-03-portraits-inspirations-mesures.json`.
- Interface React isolée vérifiée au pointeur : les six portraits sont présents,
  Scarlett charge le mi-long auburn / sourcils arqués / iris verts, puis Sydney
  le mi-long blond / sourcils naturels / iris bleus. Les chargements finissent
  sans erreur et les 26 valeurs affichées suivent chaque sélection.
- Le premier essai du harness lisait un snapshot de pause encore ancien après
  `load()` et relançait la matière synthétique. La preuve publie désormais cet état
  avant de le figer, conformément aux harness existants. L’exigence d’égalité des
  hashes n’a pas été relâchée ; aucun changement de solveur.

Preuves locales : `output/portrait-inspirations-proof/` et
`output/portrait-inspirations-react-doctor.json`. Aucun commit ni push.

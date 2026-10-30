# Cils et sourcils — 30 octobre 2026

Suite de la revue *Silvina* : les cils et les sourcils sont parmi les marqueurs les plus visibles d’un rendu « CG ». Le studio n’avait ni l’un ni l’autre : les sourcils n’existaient qu’en peinture dans l’albédo, et les cils de la section 6 n’étaient pas rendus.

## Sources Epic

Tout vient du contenu installé avec UE 5.8.4, sans requête cloud.

- **Cils** : section 6 de la tête LOD0 (`M_Hide_6`, 1 722 triangles sur les cinq visages) et `Eyelashes_Color.png` de l’export DCC. L’alpha de cette texture *est* la couverture des cils (2,6 % de la texture, RVB brun foncé uniforme). Le rapport du 28 octobre disait qu’il manquait une texture d’opacité : c’était inexact.
- **Sourcils** : grooms `Eyebrows_*` du plugin MetaHumanCharacter, qui ont des cartes LOD0 à LOD4 et les mêmes atlas Attribute et Tangent que les coiffures. Six styles sont exportés (lot additif `20261030` de `export-metahuman-hair.py`) : Naturels, Fins, Très fins, Légèrement arqués, Fournis, Épais.
- Les cils et le duvet (Peachfuzz) n’existent dans le plugin qu’en groom de mèches, sans cartes. Le duvet n’est donc pas traité.

## `epic-eyelash-cards-v1`

- `scripts/prepare-eyelashes.py <racine> <Nom>` (Blender) isole la section 6 avec la transformation de la tête et ne garde que UV0. Il publie `eyelashes.<hash>.glb`, `eyelashes.<hash>.png` et `eyelashes.json` à côté du GLB de peau. Le manifeste, le GLB de peau et les détails des yeux ne sont pas modifiés.
- **Rendu** (`eyelashes.ts`) : matériau physique double face, alpha-to-coverage, aucune ombre portée (plus fins qu’un texel de la carte d’ombre), pas de lancer de rayon du pinceau. Les cils suivent la morphologie.
- **Couverture préservée aux niveaux de mip** : les cils sont des brins de quelques texels dans un atlas 2048². Le mipmapping moyennait leur alpha sous le seuil et ils disparaissaient entièrement. L’alpha est multiplié par 1 + 0,35 × niveau de mip (méthode de Golus pour l’alpha test anti-crénelé).
- Réglage « Yeux · Cils », mémorisé sous `makeup-lab.eyelashes.v1`.

## `epic-brow-cards-v1`

- **Conversion** (`scripts/prepare-brow-cards.py`, Blender) : un GLB brut par style, à la position du gabarit Epic (Y en haut, mètres, tangentes), et des atlas compacts comme ceux des coiffures (Attribute 2048², Tangent 512², linéaires). Ils sont partagés par tous les visages dans `public/assets/avatars/brows/`.
- **Ajustement** (`scripts/prepare-brow-fit.mjs`, Node) :
  1. Le gabarit est recentré sur les repères canoniques des sourcils de MakeupNeutral, avec une échelle latérale tirée de l’envergure 70–300. Les gabarits Epic n’ont pas la même hauteur : vers 1,50 m pour la plupart, 1,63 m pour « Fournis ».
  2. Chaque sommet est projeté sur la peau neutre. Il garde l’UV0 du point le plus proche et sa hauteur au-dessus de la peau, bornée entre 0,25 et 2,5 mm. Avant projection, l’écart médian allait de 4 à 7,5 mm selon le style.
  3. Pour chaque visage, le même point UV0 est retrouvé en 2D sur sa peau (même disposition UV0, triangulation éventuellement différente, comme Lani), puis décalé de la même hauteur le long de sa normale. C’est une liaison de groom statique.

  Les positions sont écrites dans `avatars/<visage>/brows/<style>.<hash>.bin` (Float32 xyz), avec un `brows.json` qui référence le GLB de peau et les cartes partagées.
- **Rendu** (`brows.ts`) : matériau de fibre `hair-shading-v1`, donc la même teinte que les cheveux. Aucune ombre portée, pas de lancer de rayon (la région des paupières passe sous le sourcil). Une copie de `local-face-shape-v1` suit la morphologie, et le neutre restaure exactement les positions.
- **Chargement** : le style mémorisé est chargé avec l’avatar, puis à la demande (la dernière demande l’emporte). Chaque fichier est vérifié par hash. Un échec laisse l’avatar utilisable et s’affiche sous le panneau.
- Réglage « Yeux · Sourcils », mémorisé sous `makeup-lab.brows.v1`, « Naturels » par défaut.

## Vérifications

- `tests/eyelashes-brows.test.ts` :
  - refus de cils ou de sourcils préparés pour un autre GLB, d’autres cartes, tronqués ou mal nommés ;
  - les cinq visages ont des fichiers cohérents (hashes) ;
  - chaque style est posé sur l’arcade de chaque visage, à moins de 12 mm du centre des repères et au-dessus des plis des paupières.
- Build et `npm test -- --maxWorkers=1` via Portly : 30 fichiers, 201 tests réussis.
- **Studio réel** :
  - WebGPU, en gros plan : cils haut et bas visibles ; sourcils Naturels, puis Fournis, en brins sur l’arcade ;
  - Zuri : sourcils et cils posés ;
  - morphologie : un écartement des yeux déplace les sourcils de 1,6 mm, et le neutre les restaure à l’identique ;
  - WebGL2 : cils et sourcils sans erreur.

## Limites

- Pas de duvet (Peachfuzz n’a pas de cartes) ni de simulation des grooms Unreal. Les cils gardent la couleur Epic.
- L’échelle des sourcils est réglée sur MakeupNeutral. Les visages presets en héritent par la liaison UV0, sans recalage de leur propre arcade.
- Pas de profilage du coût WebGPU. Les sourcils ajoutent de 2 448 (Épais) à 4 364 triangles (Légèrement arqués), les cils 1 722.

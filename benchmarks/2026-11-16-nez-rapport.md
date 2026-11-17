# Retouche des ailes du nez — 16 novembre 2026

## Défaut et cause

La capture utilisateur de 11:38:32 montre une poche polygonale brune dans le
pli externe de l'aile du nez. Le contre-exemple sur la géométrie Neutre retrouve
**44 triangles exposés avec une normale frontale positive** qui ne retournent
aucune coordonnée de peinture. Leurs trois sommets portent le sentinel UV1
`(-2,3)` dans la convention glTF. Ce n'était ni une restriction du fond de teint,
ni un réglage de pression, ni la seule ombre du pli.

Le mapping historique était une projection frontale avec exclusion des
surfaces auto-occultées. Deux petites poches externes sont donc restées sans
coordonnées : **29 et 24 nœuds topologiques**, chacune entourée de 22 nœuds
valides. Les narines internes constituent d'autres composantes (171 et 170
nœuds), avec des bords canoniques plus centraux. Elles restent exclues.

## Correction

`alar-mapping-v1`, dans `alar-mapping.ts`, raccorde uniquement les composantes
fermées dont le bord entier appartient aux intervalles alaires canoniques.
Une interpolation harmonique à poids positifs prolonge les UV du bord sur la
surface soudée. Aucune modification de position, d'indice, de normale, de morph,
d'UV0, d'UV1 ou d'asset Epic n'est nécessaire.

L'attribut CPU `alarUV` permet de commencer le premier geste dans la poche. Le
rendu n'est activé qu'avec un nouveau geste `skin-boundary-v1` en look v0.17 :
le patch est alors appliqué à `lidUV`, support déjà utilisé par les shaders.
Il n'ajoute aucun tampon de sommet au rendu. La désactivation restaure les
coordonnées et la validité d'origine. Le fallback sans rig prépare un `lidUV`
équivalent au mapping initial, avec la validité `facePaintValid` lorsqu'elle
existe, sans activer le raccord.

Avec les rigs actuels, 53 sommets sont raccordés. Sans rig, les 44 doublons de
bords doivent également être réparés, soit 97 sommets. Le patch couvre les mêmes
146 triangles. Les nouvelles coordonnées restent toutes dans `faceSkin`.

Un ancien look v0.14 est inchangé à son ouverture. Une retouche dans le pli
active le nouveau raccord en v0.17, tout en conservant exactement le préfixe des
anciens gestes. La réouverture de l'ancien look rétablit son ancien mapping ;
le rejeu du look retouché retrouve le raccord. Les formats antérieurs à v0.14
ne sont pas migrés implicitement par cette correction.

## Vérifications

Le test initial `tests/alar-mapping.test.ts` était rouge avec 44 triangles de
peau exposée non maquillables. Il passe après correction et vérifie que les
narines internes restent exclues.

Les neuf avatars sont couverts : deux poches reconnues, aucune aire UV nulle,
aucune coordonnée dans une autre région, sources géométriques et UV intactes,
activation/restauration exacte, fallback sans rig réversible. Les suites
`alar-mapping`, `skin-boundary` et `paint-projection` passent **23/23**. Le
contrôle TypeScript passe également.

La preuve `alar-contact-proof.ts` charge dans un Studio isolé un look v0.14
couvrant le nez, photographie les deux poches, puis utilise le vrai pointeur
pour les retoucher. Elle vérifie l'enregistrement, la promotion v0.17, le
préfixe ancien inchangé et les deux réouvertures. Elle n'accède pas à IndexedDB
ni à l'étude de l'utilisateur. Les captures avant/après montrent la disparition
de la poche polygonale non peinte ; le creux conserve son ombre naturelle.

Preuves : `output/alar-mapping/` pour la géométrie,
`output/alar-contact-results/` pour les parcours et les captures.

| Contrôle dans le vrai Studio | WebGPU compute | CPU / WebGPU | CPU / WebGL2 |
|---|---:|---:|---:|
| Triangles accessibles aux points de contrôle, droite / gauche | 78 / 68 | 78 / 68 | 78 / 68 |
| Gestes de retouche enregistrés, droite / gauche | 1 / 1 | 1 / 1 | 1 / 1 |
| Région des gestes | faceSkin | faceSkin | faceSkin |
| Préfixe v0.14 inchangé | oui | oui | oui |
| Ancien mapping restauré puis raccord v0.17 rejoué | oui | oui | oui |
| Erreurs navigateur | 0 | 0 | 0 |

Les trois parcours finaux utilisent le même bundle figé. Le serveur de preuve
a été arrêté après les essais.

## Limite du raccord

Le bord hérité provient d'une projection frontale repliée. Le prolongement
comble le trou mais ne transforme pas cet atlas en dépliage bijectif : sur
Neutre brut, les 146 triangles ont 41 orientations UV positives et 105 négatives.
Aucune aire n'est nulle, mais des recouvrements restent possibles et une même
coordonnée peut correspondre à plusieurs points du pli. Le picking direct et
le shader utilisent le même raccord ; cette correction ne constitue pas une
qualification générale d'un nouveau dépliage anatomique.

## Reproduction

Commandes exécutées via les jobs temporaires Portly et `portly wait` :

```sh
npm test -- tests/alar-mapping.test.ts tests/skin-boundary.test.ts tests/paint-projection.test.ts --maxWorkers=1
node scripts/build-alar-contact-proof.mjs
node scripts/perf-static-serve.mjs 5365 output/alar-contact-harness apps/web-studio/public
node scripts/alar-contact-drive.mjs webgpu
node scripts/alar-contact-drive.mjs webgpu-cpu
node scripts/alar-contact-drive.mjs webgl
```

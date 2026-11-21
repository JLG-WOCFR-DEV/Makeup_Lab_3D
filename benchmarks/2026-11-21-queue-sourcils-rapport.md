# Queue des sourcils : le crayon va plus loin — 21 novembre 2026

Demande de l’utilisateur, capture à l’appui : le trait de crayon à sourcils s’arrêtait net, avec un bord en escalier, avant la queue des poils.

## Cause

La région `rightEyebrow` / `leftEyebrow` est le polygone des repères MediaPipe du sourcil. Côté tempe, elle s’arrête au repère 70 (u = 0,2296), alors que la queue des sourcils Epic va plus loin. Au-delà, la copie libre du crayon a bien le droit de déposer sur le teint : le pilote le confirme. Mais le teint est une grille 512, quatre fois plus grossière que celle des sourcils (2048). Sur un trait témoin, la densité maximale tombe de 0,113 à 0,080 sur une poignée de cellules. Le trait y devient pâle et pixelisé, et la composition change de région à la limite, d’où le bord net.

## Correction : `brow-tail-v1`, masque `p1-regions-v8`, MakeupLook v0.21

- `BROW_TAIL_V8` ajoute trois points UV entre les repères 46 et 70 : (0,215 ; 0,680), (0,193 ; 0,688), (0,203 ; 0,697). Le sourcil gauche reçoit leur miroir. La queue gagne environ 0,037 en u vers la tempe, en descendant légèrement.
- Le masque v8 reprend v7, îlot périphérique compris. Au 1024², seules des cellules de teint passent au sourcil : 820 à droite et 819 à gauche. Aucune autre région ne change, et v7 reste intact.
- Les tuiles de sourcils à 2048 passent de 447 × 120 à 521 × 131 cellules (`WIDE_BROW_CELLS`, 68 251).
- `wideBrowsLook()` : seule une étude **vide**, sans geste, checkpoint ni nettoyage, passe en v0.21. Le studio l’applique dans `setKit()`, donc à chaque nouvelle étude. Une étude peinte et les exemples rejouables (v0.18) gardent leur masque : aucune cellule de teint déjà maquillée ne change de région.
- Le schéma `makeup-look.v0.21.schema.json` exige v8. Tous les contrôles acceptent v0.21 comme v0.20 : promoteurs, capacité, cache, archive et `hasOuterSkin`.
- Aucun solveur, shader, constante ni attribut n’est modifié.

## Preuves

- `tests/brow-tail.test.ts` vérifie trois points.
  - Masque : v8 = v7 plus les queues, en miroir. Le point (0,205 ; 0,689) est en teint en v7 et en sourcil en v8. Le repère 71, plus loin vers la tempe, reste en teint. Les tuiles correspondent à la table.
  - Promotion : seule une étude vide passe en v0.21. Elle porte l’îlot périphérique, et le parseur refuse un mélange v0.21/v7.
  - Dépôt : un trait prolongé dépose au-delà du repère 70 sur le calque du sourcil, à 2048.
- Dans le vrai studio (WebGPU, banc figé), le même trait prolongé dépose sur le calque du sourcil jusqu’à u = 0,203, contre 0,238 avant. Seul l’extrême bout, au-delà de la nouvelle queue, passe sur le teint. Captures : `output/brow-tail-2026-11-21/` (`avant`, `apres`).
- Les six styles, rejoués sur une étude v0.21 neuve, passent 91 étapes sur 91. Le soft glam atteint 3,88 millions de cellules sur 4 (`output/look-templates-tous-v021-2026-11-21/`). La suite complète passe.

## Limites

- **Études existantes** : une étude déjà commencée garde l’ancienne limite. Il faut une nouvelle étude, ou une trousse recomposée sur une étude vide, pour profiter de la queue prolongée.
- **Bord** : au-delà de la nouvelle queue, le crayon retombe sur le teint en 512, et le bord en escalier existe toujours, simplement plus loin.
- **Longueur** : la queue est fixe dans l’espace canonique. Elle ne suit pas la longueur propre à chaque style de sourcils.
- **Capacité** : les tuiles de sourcils plus grandes réduisent la marge. Le soft glam n’a plus qu’environ 120 000 cellules de réserve.

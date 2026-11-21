# Smoky : noir intense, aile prolongée, contour fondu — 21 novembre 2026

Demande de l’utilisateur, captures à l’appui : des noirs plus intenses, une extension plus marquée depuis le coin externe et des contours plus flous. Les références consultées (L’Oréal Paris, Revlon, NARS, e.l.f., Cult Beauty) s’accordent sur la même méthode :
- la teinte la plus sombre au coin externe et au ras des cils ;
- un fondu vers le haut et vers l’extérieur, en direction de la queue du sourcil ;
- un estompage long des bords dans une teinte de transition ;
- le ras de cils inférieur fumé sur les trois quarts externes.

## Changements

- **Catalogue** : nouvelle entrée `fard-noir`, « Fard · noir mat » (poudre, `opticalTintLinear` 0,014/0,013/0,013, `pigmentStrength` 0,95). Elle est ajoutée comme option « Noir smoky » de l’étape `fard-coin-externe`. Aucun produit existant n’est modifié. Le seul noir disponible jusque-là était le khôl crème.
- **Recette** `look-templates-draft-8`, smoky seulement : 16 étapes.
  1. Transition caramel large.
  2. Voile taupe.
  3. Chocolat sous l’aile et sur le contour.
  4. Noir mat en V au tiers externe, cinq couches.
  5. Aile renforcée jusqu’à sa pointe, en direction de la queue du sourcil.
  6. Noir au ras des cils.
  7. Une estompe légère sur le contour seulement.
  8. Halo de noir peu chargé.
  9. Recharge du noir au cœur.
  10. Khôl à la racine.
  11. Ras inférieur externe khôl et estompe.
  12. Mascara et lèvres nude.
- **Exemple rejouable** `src/assets/style-examples/smoky.look.json` : nouveau journal v0.18 de 211 gestes (68 auparavant).

## Ce que les essais ont appris

- L’estompeur prélève de la matière (`brush-pickup-v2`). Deux passes larges sur le cœur effaçaient presque tout le noir (essai v8a). L’estompe se limite donc au contour, et le noir est rechargé après le fondu.
- Un chocolat posé sous le noir tire le cœur vers le brun par le mélange Kubelka-Munk. Il reste seulement sous l’aile et sur le contour.
- Un halo très peu chargé, ou un caramel repassé sur le bord (essai v8e), n’élargit pas le dégradé et éclaircit le cœur. Ces essais n’ont pas été retenus.

## Mesures (MakeupNeutral, WebGPU, banc figé `look-templates-drive`, captures « yeux »)

La luminance est mesurée sur la zone des yeux. L’écart est relevé par rapport à la peau nue de la même pose.

| Pose | Version | 2e percentile | Zone sombre (> 25 niveaux) | Dégradé (8–25 niveaux) |
| --- | --- | ---: | ---: | ---: |
| fermés | brouillon 7 | 28 | 2 857 px | 4 272 px |
| fermés | brouillon 8 | 16 | 4 738 px | 2 394 px |
| ouverts | brouillon 7 | 19 | 238 px | 3 258 px |
| ouverts | brouillon 8 | 13 | 1 476 px | 2 502 px |

Le noir est nettement plus profond. La zone sombre est 1,7 fois plus grande yeux fermés et 6 fois plus grande yeux ouverts. L’aile visible part vers l’extérieur et vers le haut. Les 16 étapes sont jouées sans refus ni erreur. L’exemple s’ouvre et se rejoue dans le studio (`style-examples-drive`).

## Limites

- **Contour** : la bande de dégradé intermédiaire reste plus étroite que la zone sombre. Le contour est plus doux qu’une ligne, mais pas aussi vaporeux que sur les photos de référence. Avec les solveurs actuels, une estompe qui prélève et une poudre peu chargée qui dépose très peu ne permettent pas un fondu large sans perdre le noir. Un fondu qui pousse la matière sans la retirer relève du lot Q2 de la feuille de route et demanderait un nouveau modèle versionné.
- **Pointe de l’aile** : un film de noir mince prend une teinte gris-bleu sur peau chaude.
- **Paillettes** : non reproduites.
- **Portée des essais** : un seul visage (MakeupNeutral) et un seul moteur.

Captures : `output/look-templates-smoky-2026-11-21/` (v8a à v8e, la v8d est retenue).

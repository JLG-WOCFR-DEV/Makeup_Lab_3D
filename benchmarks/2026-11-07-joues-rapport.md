# Joues élargies — 7 novembre 2026

## Le défaut

Un dépôt reste borné à la région sous le pinceau. La joue du masque v4 est un
pentagone d'environ 15 600 pixels sur 1024², à mi-pommette. Un balayage réel du
nez vers la tempe en sortait aussitôt : le blush s'arrêtait net sur le bord du
polygone, et le geste se coupait en morceaux sur la peau du visage et même sur
la paupière, avec des bandes visibles entre eux.

## La correction

- **`p1-regions-v5`.** Mêmes régions, mêmes codes, seules les joues changent :
  du sillon du nez à la tempe, du dessous de l'œil au coin de la bouche
  (`WIDE_CHEEKS`). Environ 104 400 pixels par joue, soit 6,7 fois plus. Lèvres,
  paupières, sourcils, cils et cou gardent exactement leurs cellules.
- **`atlas-density-v4`.** Joues à 768 au lieu de 1024, pour contenir le coût d'un
  fard diffus. Une joue passe de 22 200 à environ 75 600 cellules.
- **Compatibilité.** Seules les nouvelles études libres utilisent ce couple, dans
  MakeupLook v0.14 dont le schéma accepte désormais les deux valeurs. Une étude
  déjà enregistrée garde son masque et sa densité, sans conversion, comme les
  gestes des produits historiques. Solveurs, constantes et format de checkpoint
  ne changent pas.

## Vérification

- Balayages réels au pointeur (`scripts/blush-zone-proof.mjs`), profil vierge,
  sans enregistrement : trois balayages sur quatre restent sur la joue pendant
  14 à 20 échantillons. Le plus haut reste surtout sur la peau du visage, sous
  l'œil. Les trajets ne sont pas ceux de la reproduction du défaut : ce n'est pas
  une comparaison chiffrée avant/après. La vue Régions anatomiques montre les
  joues jusqu'à la tempe sur le MetaHuman.
- `layer-allocation-drive.mjs` sur WebGPU compute, CPU sur WebGPU et WebGL2,
  harness recompilé : contrôles réussis sur les trois moteurs, dont le rejeu au
  bit près et l'archive.
- Suite complète : 1 653 réussis sur 1 654 ; seule échoue la sonde
  `tests/zz-probe-lips.test.ts`, étrangère à ce travail.
- `tests/wide-cheeks.test.ts` : surface, autres régions inchangées, réserve aux
  nouvelles études, refus d'un couple masque/densité incohérent.

## Coûts et limites

- **Capacité.** Un maquillage de huit produits passe de 1 510 521 à
  1 820 580 cellules, sous le plafond de 2 000 000 mais avec moins de marge.
- **Teint sur les joues.** Fond de teint et poudre y prennent aussi plus de place,
  à une résolution plus fine que le reste de la peau.
- **Bord restant.** Le geste se coupe toujours en quittant la joue. Le bord est
  simplement loin de la zone habituelle du blush ; il se voit encore si l'on
  dépose à cheval sur le sillon du nez ou sous l'œil.
- **Étude en cours.** Une étude déjà peinte reste sur l'ancienne joue.

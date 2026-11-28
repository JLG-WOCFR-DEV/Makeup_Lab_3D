# Lot 5.2 — Adaptation des styles à la forme des yeux (`eye-shape-adapt-v1`) — 28 novembre 2026

Demande : terminer le lot 5, sujet 4, à partir du classement `eyeShapes` existant. Lus avant de toucher aux recettes : `knowledge/maquillage/lecons.md`, `knowledge/maquillage/yeux.md` (§ 7 « Formes d'œil », R15, § 8 « Œil fermé et œil ouvert »). `tests/makeup-rules.test.ts` lancé avant et après.

## Point de départ

- `eyeShapes.faces` classe Aoi, Aera, Tuya et Lani en « pli couvert » (part de paupière visible au tiers externe sous 1,3 ; `2026-11-23-regles-couleur-rapport.md`). Le 23 novembre, abaisser le smoky de 28 % n'avait rien amélioré : aucune adaptation n'était active.
- Les sources (R15, § 8) vont dans l'autre sens : sur une paupière tombante, fard mat **au-dessus** du pli naturel, nacre et liner sur la partie visible ; « une transition visible doit dépasser la ligne du repli ».

## Fait

- **Recettes draft16** : `eyeShapes.adjust["pli-couvert"]` porte `eye-shape-adapt-v1`. Les points d'une zone listée remontent vers un plafond fixe (v = 0,70), sans le dépasser : `v' = v + (0,70 − v) × 0,25`. Les points bas montent le plus, le haut du creux ne bouge presque pas. Liner, paupière mobile et nacre ne changent pas.
- Zones adaptées : `sg_creux`, `sg_creux_haut`, `sg_creux_bas` (soft glam) seulement. Voir l'essai ci-dessous.
- **Pilote** : `look-templates-drive.mjs` applique cette remontée selon la forme du visage (`EYE_SHAPE=degagee` pour garder les zones d'origine), à côté de l'ancien mécanisme `compress`.
- **Interface** : `eye-shape-advice.ts` copie `eyeShapes.faces` (égalité exigée par test, comme `carnation-advice`) ; le panneau Styles affiche, pour un visage au pli couvert, un conseil : transition et pli un peu au-dessus du repli, regardés œil ouvert, sans monter au sourcil ; nacre et liner sur la partie visible. Guide seulement : ni look, ni projet, ni geste.
- `lecons.md` reçoit la leçon de l'essai.

## Essai sur Aoi (pli couvert)

`look-templates-drive.mjs`, harness figé (`build-look-templates-proof.mjs`, serveur Portly 5403), soft glam et smoky, avec `EYE_SHAPE=degagee` puis avec l'adaptation, sept zones remontées (creux et contour du smoky compris). `makeup-color-rules.mjs` : **54 contrôles, 0 écart** dans les deux cas.

| | Sans | Avec (7 zones) |
|---|---|---|
| Smoky, assombrissement racine → sourcil | 33,8 / 30,5 / 22,1 / 15,2 / 5,7 / 0,5 | 30,1 / 24,0 / 13,6 / 10,9 / 7,5 / 2,0 |
| Smoky, ΔE99 œil ouvert | 37,8 | 33,1 |
| Soft glam, assombrissement racine → sourcil | 3,8 / 4,6 / 5,3 / 3,9 / 1,5 / −0,3 | 3,0 / 3,5 / 3,9 / 3,4 / 2,4 / 0,8 |
| Soft glam, bords durs œil ouvert | 1,7 % | 2,7 % |

- **Smoky** : le brun monte plus haut, mais il se dilue ; le regard s'éclaircit (captures `output/lot5-forme-yeux/{sans,avec}/smoky-aoi-yeux-open.png`). C'est contraire à la leçon « un smoky doit être lisible à un mètre » : **le smoky garde ses zones**. `creux_paupiere`, partagé avec l'Old Hollywood, est donc retiré aussi.
- **Soft glam** : différence faible, transition un peu plus haute au-dessus du repli, règles toutes passées. Retenu.
- La configuration finale (trois zones du soft glam) n'a pas été rejouée en entier : le soft glam garde les mêmes zones que l'essai, et le smoky redevient identique à « sans ».

## Vérifié

- `tests/eye-shape-adapt.test.ts` : zones existantes, points jamais abaissés ni au-dessus du plafond, aucun point remonté dans une région de sourcil ; table du panneau égale à celle des recettes ; conseil seulement pour un pli couvert. `makeup-rules` et `carnation-advice` au vert (17 tests).
- Charge du Mac pendant le rendu : 7 à 17.

## Laissé ouvert

- Latte (`paupiere_raccord`), Douyin (`dy_pli`) et Old Hollywood ne sont pas adaptés : à rendre d'abord sur un pli couvert.
- Seul Aoi a été rendu ; Aera, Tuya et Lani non. Le seuil de classement (1,3) reste choisi sur les neuf mêmes visages.
- Monolid, œil tombant, yeux rapprochés ou écartés (R16 à R20) ne sont ni classés ni adaptés. Les exemples rejouables (`?example=`) restent enregistrés sur Neutre.

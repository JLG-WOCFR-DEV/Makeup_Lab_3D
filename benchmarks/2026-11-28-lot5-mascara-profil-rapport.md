# Lot 5 — Profil de dépôt racine → pointe du mascara (`mascara-profile-v1`, MakeupLook v0.22) — 28 novembre 2026

Demande : « continue sur les points ouverts du lot 5 », point 2. Le rapport `2026-11-28-mascara-v2-rapport.md` laissait ouvert un profil de dépôt racine → pointe, à faire en nouveau modèle de transfert versionné.

## Modèle

- **Idée** : le goupillon se charge au ras des racines (zigzag), puis se vide en tirant vers les pointes. Le dépôt de chaque empreinte est multiplié par un poids qui dépend de la distance, dans l'îlot UV des cils, entre l'empreinte et le **départ du geste** : 1 jusqu'à `hold` = 0,001, puis une descente douce (smoothstep) jusqu'à `tip` = 0,35 à `reach` = 0,006. `reach` reprend la longueur d'un tiré racine → pointe dans l'îlot, mesurée sur les chemins draft15 (0,003 à 0,0074). Constantes dans `MASCARA_PROFILE` (`packages/domain/src/mascara-profile.ts`).
- La matière non déposée **reste dans la réserve** : le facteur s'applique au débit demandé, avant le prélèvement sur la réserve finie. Le bilan transféré + réserve est conservé (test).
- **CPU = GPU par construction** : le facteur entre dans le budget scalaire par empreinte de `FiniteBrushPlan`, planifié sur CPU depuis le masque immuable et partagé tel quel par `PaintAtlas` et `GPUPaintAtlas` (`gpu-paint.ts`). Aucun noyau GPU, champ, constante de `finite-brush-v1`/`v2`, contact ou coiffage ne change.

## Format

- Champ optionnel `transfer.profile: 'mascara-root-tip-v1'` sur un geste. Seul **MakeupLook v0.22** l'accepte (`makeup-look.v0.22.schema.json` = v0.21 + ce champ). `validateMascaraProfile()` refuse le profil hors v0.22, hors dépôt, sur une surface continue ou sur un produit qui n'est pas un mascara.
- v0.22 garde toute la sémantique de v0.21 (masque v8, densité v4, capacité v2, îlot périphérique, 96 Mio d'archive) : chaque test de version qui contenait v0.21 contient v0.22. Le cache de rejeu traite v0.22 comme v0.14, comme les formats v0.15–v0.21 ; un geste profilé entre dans `boundaryKeys()` par son JSON complet (condition explicite sur `transfer.profile`, test : les clés divergent au geste profilé et pas avant).
- **Promotion** : `mascaraProfileLook()` ne fait passer en v0.22 qu'une étude **v0.21**, au premier nouveau geste de mascara profilé. Les formats antérieurs ne reçoivent jamais de profil et ne changent pas de format. Les anciens gestes ne sont pas réinterprétés : un geste sans `profile` garde le transfert historique, dans une étude v0.21 comme v0.22.
- **Studio** : option `mascaraProfile` (`StudioOptions`). Absente : aucun profil, aucune promotion, comme les anciens bancs. App passe `mascara-profile-v1`. C'est un réglage d'outil, ni préférence ni donnée de projet.

## Vérifié

- `tests/mascara-profile.test.ts` (4 cas) : poids monotone, 1 aux racines, 0,35 à la pointe ; promotion v0.21 → v0.22 seulement, refus hors v0.22 et sur un blush ; premier budget d'empreinte identique, transfert réduit et bilan réserve + transfert conservé ; champs réels sur le masque v8 (tiré clean girl `cils_droits`, îlot 2048) : rapport pointe / racine **1,15 sans profil, 0,52 avec** ; clés de checkpoint.
- `tsc --noEmit` ; 14 fichiers de tests du domaine, du rejeu, du projet et des styles : 100/100.
- Pilote réel `look-templates-drive.mjs` (clean girl, Neutre, WebGPU, harness figé `output/lot5-mascara/harness` servi par Portly sur 5412), `MASCARA_PROFILE=off` puis profil actif, `CLOSEUP=1` pour le gros plan :

  | | Format | Gestes profilés | Cellules pigmentées (droit / gauche) | Intégrale de pigment (droit / gauche) |
  | --- | --- | ---: | ---: | ---: |
  | Sans profil | 0.21.0 | 0 | 6 438 / 6 489 | 3,0e-4 / 3,3e-4 |
  | Avec profil | 0.22.0 | 12 / 46 | 6 393 / 6 182 | 1,6e-4 / 1,9e-4 |

  La surface couverte reste la même ; la matière baisse de 45 %. Le zigzag de 6 px CSS sort souvent du rayon `hold` dans l'îlot : le profil allège aussi une partie de la racine. Aucune autre étape ne change de geste.

## Revue en gros plan (honnête)

- Captures : `output/lot5-mascara/{off,on}/clean-girl-gros-plan-yeux-{open,up}.png` (cadrage Yeux, 1 440 × 900 à ×2) et recadrages ×2 de l'œil droit `output/lot5-mascara/{off,on}-oeil-droit-up.png`.
- **Le profil n'est pas discernable à l'œil** sur ces captures. Les cils restent ceux des cartes Epic et des brins `eyelash-fibres-v3` : fins, séparés, d'aspect naturel, avec ou sans profil. Le mascara brun du clean girl ne fonce ni n'épaissit visiblement les cils, avant comme après ce lot. Seuls quelques brins changent de paquet : `fiber-contact-dense-v1` groupe les cils selon la quantité de mascara.
- Les deux parcours ne sont pas reproductibles au pixel près : avant même le mascara (étape 5), les captures diffèrent déjà de 17 230 pixels (max 95/255), car les échantillons suivent l'horloge réelle du pilote. Un écart de pixels entre les deux runs ne mesure donc pas le profil ; seuls les champs le mesurent.
- Conclusion : le profil est correct et qualifié dans les champs. Il ne règle pas le défaut visible principal : le mascara ne donne ni volume ni noirceur perceptibles. Ce défaut relève du rendu des fibres et non du transfert.

## Laissé ouvert

- Le poids part du **départ du geste**, pas de la vraie racine des cils : un geste commencé à mi-longueur dépose plein à mi-longueur. Une coordonnée racine → pointe par cellule de l'îlot exigerait une carte dérivée des brins, donc un nouveau modèle et une donnée de plus côté GPU.
- Avec le pinceau illimité, une recharge en cours de glisser (`REDIP`) ouvre un nouveau geste qui repart à 1.
- Rendu du film de mascara sur les brins (épaississement, noirceur) : à traiter dans un modèle de rendu de fibres, pas ici.
- Les exemples rejouables (`STYLE_EXAMPLES`) restent antérieurs au profil ; les recettes ne changent pas (une ou deux couches fines).
- Charge du Mac : 6 à 17.

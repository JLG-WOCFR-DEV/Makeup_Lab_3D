# Styles de maquillage connus — essai et améliorations, 15 novembre 2026

## Ce qui a été fait

- Six styles documentés par recherche web : Clean girl, Smoky classique, Old Hollywood,
  Latte, Soft glam, Douyin. Chacun devient une recette de 8 à 12 étapes avec les produits
  du catalogue (`apps/web-studio/src/data/look-templates.json`, coordonnées canoniques).
- Étape « Styles » du parcours (`StylesPanel.tsx`, `look-styles.ts`) : explication de
  chaque style derrière un bouton « ? », liste de ses produits, bouton qui les ajoute à
  l'étude. Les explications sont celles fournies par l'utilisateur.
- `scripts/look-templates-drive.mjs` applique les recettes dans le vrai studio, par gestes
  de pointeur, sur WebGPU, profil vierge, sans enregistrement. Captures et looks exportés
  dans `output/look-templates/`.

## Résultat de l'essai

Aucun des six styles n'arrive à son terme, et ce qui se dépose ne ressemble pas au
résultat attendu. Sur 55 étapes de recette, 23 sont refusées.

| Style | Étapes posées | Refusées | Ce qu'on voit |
|---|---|---|---|
| Clean girl | 6 sur 8 | 2 (capacité) | anticernes en bandes blanches opaques, blush et bronzer en taches nettes |
| Smoky | 7 sur 11 | 2 (capacité), 2 (ras de cils inférieur) | paupières à peine assombries, deux traits clairs sur l'arcade |
| Old Hollywood | 3 sur 8 | 5 (capacité) | teint et poudre seuls ; ni liner, ni sourcils, ni bouche rouge |
| Latte | 5 sur 8 | 2 (capacité), 1 (mascara) | bronzer et fards posés, lèvres absentes |
| Soft glam | 4 sur 12 | 7 (capacité), 1 (mascara) | teint, anticernes, contour ; rien sur les yeux ni les lèvres |
| Douyin | 5 sur 8 | 2 (capacité), 1 (crayon) | teint par plaques, blush discret, lèvres sans dégradé |

Une part de ces écarts vient du pilote lui-même : ses coordonnées et ses rayons sont un
premier jet, relevés yeux ouverts alors que le studio ferme les yeux pour les fards.
La liste ci-dessous sépare ce qui tient à l'application.

## À améliorer dans l'application, par priorité

1. **Capacité de l'étude.** C'est le blocage principal : « Cette étude a atteint sa
   capacité » dès 8 ou 9 produits (23 calques), alors qu'un maquillage complet en demande
   10 à 15. La limite est le budget de 2 000 000 de cellules (`MAX_STUDY_CELLS`) : chaque
   produit réserve un calque entier par zone, à la résolution de la zone, dès son ajout.
   Pistes : ne réserver qu'au premier contact pour toutes les zones, partager un calque
   entre produits d'une même famille, ou réduire la résolution des grandes zones.
2. **Couvrance.** Anticernes, fond de teint et blush couvrent totalement dès le premier
   passage, comme une peinture opaque. Un teint « peu couvrant » ou un blush « fondu »
   est impossible. Il faut un dépôt qui se construit par couches fines.
3. **Bords et fondu.** Les dépôts ont des bords nets, et l'estompeur ne traverse pas les
   frontières de zones. Le « sans démarcation » du smoky et du soft glam n'est pas
   atteignable.
4. **Zones.** Un dépôt reste borné à sa zone : écarts de ton visibles entre joue, teint et
   paupière après un fond de teint, coupures franches sous l'œil et au menton.
5. **Yeux.** Le ras de cils inférieur n'est pas accessible (hors zone autour de l'œil),
   donc ni khôl en muqueuse ni fard sous l'œil. La fermeture automatique des yeux déplace
   la paupière sous le pinceau. Les fards se posent en traits fins, pas en aplat fondu.
6. **Mascara.** Un geste au ras des cils est refusé sur la paupière ; le mascara ne se
   pose que sur les fibres de cils visées précisément.
7. **Lèvres.** Les commissures tombent hors zone. Le dégradé de lèvres n'a pas pu être
   essayé (capacité).
8. **Catalogue.** Il manque les fards pailletés et le gloss teinté brun, et les faux cils
   en touffes espacées. Le crayon à sourcils ne sort pas des sourcils, ce qui interdit
   l'ombre sous l'œil du style Douyin.
9. **Coin du nez.** Deux triangles striés au creux des ailes du nez : le mapping frontal y
   est trop étiré. À corriger dans le pipeline hors ligne.

## Non essayé

- Highlighter, eye-liner ailé, crayon à lèvres, rouges : refusés par la capacité avant
  d'avoir pu être jugés.
- Autres visages que Neutre, moteurs CPU et WebGL2.
- Chargement d'un style comme look tout fait : écarté tant que le résultat n'est pas
  convaincant.

## Sources de la recherche

- Clean girl : [Maybelline](https://maybelline.com.au/makeup-tips/makeup-look/clean-girl-makeup-look),
  [L'Oréal Paris](https://www.lorealparisusa.com/beauty-magazine/makeup/makeup-trends/tiktok-clean-look).
- Smoky : [Revlon](https://www.revlon.com/blogs/makeup/how-to-do-a-smokey-eye),
  [Tarte](https://tartecosmetics.com/shop/tarte-talk/smokey-eye-makeup.html),
  [L'Oréal Paris](https://www.lorealparisusa.com/beauty-magazine/makeup/eye-makeup/black-smokey-eye-tutorial).
- Old Hollywood : [Charlotte Tilbury](https://www.charlottetilbury.com/us/secrets/3-steps-to-old-hollywood-glamour),
  [L'Oréal Paris](https://www.lorealparisusa.com/beauty-magazine/makeup/makeup-trends/50s-makeup-tutorials),
  [Yahoo](https://www.yahoo.com/lifestyle/6-marilyn-monroe-makeup-looks-143434800.html).
- Latte : [Maybelline](https://www.maybelline.co.uk/makeup-tips/eye-makeup-tutorials/eyeshadow-makeup-tutorials/latte-makeup),
  [L'Oréal Paris](https://www.lorealparisusa.com/beauty-magazine/makeup/makeup-trends/latte-makeup),
  [Avon](https://www.avon.com/blog/beauty/348/how-to-create-the-latte-makeup-look).
- Soft glam : [Charlotte Tilbury](https://www.charlottetilbury.com/us/secrets/soft-glam-makeup),
  [Lancôme](https://www.lancome.com.au/beauty-magazine/soft-glam-makeup-look.html),
  [Yahoo](https://www.yahoo.com/lifestyle/create-soft-glam-makeup-look-154008701.html).
- Douyin : [Makeup.com](https://www.makeup.com/makeup-tutorials/makeup-tutorials/douyin-makeup),
  [Fashion Journal](https://fashionjournal.com.au/beauty/douyin-makeup/),
  [Glam](https://glam.com/1234808/the-douyin-makeup-trend-promotes-soft-femininity-and-were-here-for-it).

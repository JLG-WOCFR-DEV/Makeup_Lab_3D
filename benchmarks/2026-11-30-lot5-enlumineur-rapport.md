# Lot 5 · Enlumineur et vérification des styles publiés

## Effet propre du dépôt

Le pilote `scripts/look-templates-drive.mjs` mesure l’image juste avant et juste après chaque dépôt d’enlumineur sur la zone `haut_pommette`. La pose et l’éclairage sont identiques. Les deux groupes comprennent chacun six points UV répartis sur les deux joues. Le premier suit la trajectoire du dépôt sur le relief, le second suit le creux. À chaque point visible, le pilote échantillonne un carré de 5 × 5 pixels. Il calcule la clarté CIELAB de la couleur sRGB moyenne de chaque groupe. Les deux captures doivent porter sur les mêmes points de peau visibles.

La règle `joues.enlumineur-localise` utilise un seuil indicatif de +1 L* sur le relief et demande que le gain y soit supérieur à celui du creux. C’est un repère choisi pour la lecture du rendu dans le studio. La mesure porte sur la lumière de cette vue et dépend du dosage et de l’éclairage.

Le banc a reproduit isolément le dépôt de deux recettes, puis un témoin renforcé de quatre passages à l’éventail avec charge et débit de 0,85 et pression de 0,8. Les douze points sont visibles dans les six essais.

| Visage | Clean girl | Latte | Témoin renforcé | Creux dans les trois essais |
| --- | ---: | ---: | ---: | ---: |
| MakeupNeutral | +0,09 L* (champagne) | +0,07 L* (doré) | +5,09 L* (champagne) | 0,00 L* |
| Asha | +0,06 L* (doré) | +0,06 L* (doré) | +2,41 L* (doré) | 0,00 L* |

Les quatre dépôts aux réglages des recettes déclenchent le conseil de faible éclaircissement dans cette vue. Les deux témoins renforcés passent. Les données avant et après figurent dans `output/lot5-enlumineur/{makeup-neutral,asha}/report-*.json`. Le script `scripts/makeup-color-rules.mjs` accepte les deux rapports en arguments et recalcule les verdicts.

## Vérification publique du lecteur v50

Dans Chromium sans écran, chaque style a été ouvert depuis son lien public, remis au visage nu, puis parcouru en sélectionnant ses chapitres. Le nombre de gestes augmente à chaque chapitre. Le dernier chapitre restaure le total observé à l’ouverture dans les six cas, sans erreur JavaScript de page.

| Style | Chapitres sélectionnés | Gestes au dernier chapitre |
| --- | ---: | ---: |
| Clean girl | 4 | 48 |
| Smoky | 3 | 208 |
| Old Hollywood | 7 | 129 |
| Latte | 5 | 56 |
| Soft glam | 5 | 156 |
| Douyin | 10 | 172 |

Les mesures automatiques de l’enlumineur s’exécutent dans le banc local. La version publique vérifiée est la v50. [Ouvrir les styles](https://makeup-lab-3d.jewoc.chatgpt.site/?step=styles)

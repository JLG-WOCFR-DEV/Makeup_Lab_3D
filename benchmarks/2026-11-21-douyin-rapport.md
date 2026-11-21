# Douyin : yeux refaits d’après le schéma de référence — 21 novembre 2026

L’utilisateur a fourni un schéma annoté (en chinois) et la photo du résultat.

| Annotation | Sens | Étape de la recette |
| --- | --- | --- |
| 浅色眼部打底 | base claire sur la paupière | `fard-beige-rose` sur `dy_base` |
| 重色加重眼尾 | foncé au coin externe | `fard-prune` sur `dy_externe`, trois couches |
| 深色叠加晕染 | teinte moyenne fondue | prune léger, puis voile `blush-rose` sur `dy_milieu`, et fondu beige |
| 重色眼影加重截断边缘 | assombrir le bord de la coupe | prune léger le long du pli (`dy_pli`) |
| 遮瑕画眼头截断 | coupe à l’anticernes, côté interne | `anticernes-clair`, puis éclat `fard-or-rose` sur `dy_coupe` |
| 提亮眉骨 | illuminer l’os du sourcil | `fard-or-rose` sur `dy_os_sourcil` |
| 深棕色画上扬眼线 | liner brun relevé | `eyeliner-creme-brun` : trait sur le bord de paupière (`dy_trait`) et aile pleine tracée œil ouvert (`dy_aile`) |
| 深棕色开眼角 | ouvrir le coin interne au brun | `dy_coin_interne`, œil ouvert |
| 重色画下眼睑 / 中间色 | ras inférieur foncé, puis teinte moyenne | prune sur `dy_ras_inf` (repères 33…153), rose sur `dy_bas_milieu` |
| 卧蚕 / 重色画卧蚕线 | bourrelet éclairci et souligné | éclat or rose (`douyin_points_lumiere`), ombre prune légère (`dy_aegyo_ligne`) |

L’ombre à la racine du nez (鼻山根修容) n’est pas reprise : un produit de plus aurait réservé un calque de peau entier. Le khôl beige et le crayon à sourcils sous l’œil sont remplacés par les produits ci-dessus. Le teint, le blush et les lèvres sont inchangés.

## Itérations

- **v8a** : le rose du milieu formait une bande trop saturée. Le liner et l’aile, trop fins, n’apparaissaient yeux fermés que comme une fourche.
- **v8b** : mauve au milieu, aile remplie (cinq chemins), trait épaissi. Le dégradé restait trop discret.
- **v8c, retenue** : coin externe élargi, mauve en deux couches, voile rose du coin externe au milieu.

## Résultat

- 23 étapes sur 23, 11 produits, sans refus ni erreur.
- Six points du ras inférieur tombent sur les cils au premier rayon et sont sautés.
- Yeux fermés : dégradé mauve-rose du coin externe vers le milieu, moitié interne éclaircie en coupe, aile brune relevée.
- Yeux ouverts : mauve au coin externe et aile relevée.
- Nouveau journal rejouable `douyin.look.json` : v0.18, 172 gestes. Les six exemples s’ouvrent, et la suite complète passe (1 792 tests).

Captures : `output/look-templates-douyin-2026-11-21/`. La base est dans `output/look-templates-tous-2026-11-21/douyin-*`.

## Limites

- **Paupière inférieure** : le prune au ras des cils reste discret, et le trait sous le bourrelet est à peine visible.
- **Coupe** : elle est plus grise que le champagne de la référence. Les paillettes ne sont pas reproduites.
- **Cils** : la séparation en touffes du style manga relève des réglages de cils, hors look.
- **Portée** : un seul visage et un seul moteur.

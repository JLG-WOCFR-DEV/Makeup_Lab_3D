# OP-22 · Perles nacrées (`pearl-luster-v1`) — 29 décembre 2026

## En bref

Les perles étaient un blanc uni verni. Une option leur donne une vraie nacre : un corps crème plus profond au bord, une teinte qui glisse du rose (de face) au vert (au bord), et un reflet large sous le reflet net. Elle vaut pour les bijoux et pour les perles posées sur la peau.

**Éteinte par défaut.** Réglage : **Bijoux › Nacre des perles**. Hors look et hors projet. L'effet est mesuré ; savoir s'il est beau reste à juger à l'œil.

## Comment

- Une seule matière, calculée, sans texture ni attribut ajouté. Module chargé à la première demande.
- La teinte vient de l'interférence d'une plaquette de nacre (indice 1,6, épaisseur 426 nm). Sa luminance est nulle : elle colore sans éclaircir ni assombrir.
- L'idée vient de [Lace Glove](https://github.com/Qwinty/lace-glove-webgpu) ; aucun code n'est repris.

## Mesures dans le vrai studio

Couleurs rouge, vert, bleu de 0 à 255. « Glissement » : hausse du rapport vert sur rouge entre le cœur et le bord de la perle, avec la nacre moins sans la nacre. Seuil fixé avant la mesure finale : 0,015.

| Visage et perle | Cœur, avant → après | Bord, avant → après | Glissement |
| --- | --- | --- | --- |
| makeup-neutral, boucle, softbox | 247 241 226 → 248 233 226 | 213 206 191 → 208 199 181 | 0,026 |
| makeup-neutral, boucle, rasante | 238 231 215 → 239 224 215 | 169 163 149 → 164 156 140 | 0,020 |
| makeup-neutral, joue, softbox | 248 237 226 → 248 233 226 | 210 196 186 → 202 189 172 | 0,018 |
| zuri, boucle, softbox | 247 241 226 → 248 233 226 | 213 207 192 → 208 200 182 | 0,026 |
| zuri, boucle, rasante | 238 231 215 → 239 224 215 | 169 163 150 → 164 157 141 | 0,026 |
| zuri, joue, softbox | 248 238 227 → 249 234 227 | 207 194 185 → 194 184 168 | 0,031 |

Le bord reste crème, un peu moins rouge que le cœur : c'est un reflet discret, pas une perle verte.

| Contrôle | Résultat |
| --- | --- |
| Éteinte : image d'origine au bit près (0/255) | validé, six cas |
| Aucun pixel changé hors de la perle | validé, six cas |
| Rallumée : même image, aucun shader de plus | validé, six cas |
| Un bijou retiré puis remis prend la nacre, puis la rend | validé |
| Première activation : 1 à 4 shaders | mesuré |
| Budget | validé : 689 047 o au démarrage (plafond 800 000), 1 829 228 o au total (1 940 000), 29 pipelines (42) |
| Recette complète, 55 contrôles | tous validés, **en deux fois** : 51 au premier passage, coupé à 90 min par la charge du Mac (68 à 210). Relancés seuls et verts : budget (Portly injoignable un instant), tests lents (un test de bijoux sur Vivian, hors délai de 90 s), et les deux contrôles d'exemples de styles, non lancés avant la coupure |
| Coût par image | non exécuté : Mac trop chargé (il faut moins de 4) |
| Téléphone réel | non exécuté |
| Avis sur l'image | attendu |

## Corrigé en route

- Premier réglage : le bord virait au champagne et cachait le vert. Bord moins orangé (`#d3c9b4`), teinte et reflets un peu plus marqués.
- L'essai mesurait la peau au bord de la perle de joue : il prend maintenant le vrai rayon de la perle et ne moyenne que ses pixels.
- « Profil beauté » : l'essai cliquait « Rendre le visage d'avant » pendant qu'un produit se préparait, moment où l'atelier refuse ce bouton et le dit. Il attend maintenant la fin de la préparation, comme à l'aller.

## Retour arrière

Laisser l'option éteinte suffit : rien n'est chargé. Pour tout retirer : `pearl-luster.ts`, son test et son essai, le réglage `Bijoux.Nacre des perles` et `syncPearlLuster()` dans `studio.ts`.

Contrôle : `FACES=makeup-neutral,zuri node scripts/pearl-luster-drive.mjs`.

# OP-33 · Poudre sur le grain de peau (30 décembre 2026)

De près, une joue poudrée montre mieux son grain : la poudre accroche les reliefs, la peau se voit au fond des pores. Réglage `powder-grain-v1`, **éteint par défaut** : étape Rendu, mode Avancé, « Peau · Poudre sur le grain de peau ». Aucune image n'a été regardée.

## Ce que fait l'effet

- **Fond du pore** : couleur et rugosité de la peau nue, jamais plus brillant qu'elle.
- **Relief** : un peu plus voilé par le duvet poudré, relief des pores accentué de 40 %.
- **Rien d'autre** : dépôt, look et projet inchangés, aucune texture ni attribut ajouté. Le bruit des pores déjà calculé suffit.
- Une poudre transparente compte autant qu'une poudre colorée : on lit sa présence, pas sa couleur.

## Dosage

Contraste du grain : écart type de la clarté sur 220 × 220 pixels de joue, au plus près permis (14 unités). Poudre libre, visage Neutre.

| Relief accentué | Lumière rasante | Lumière douce | Lecture |
|---|---|---|---|
| 0 % | +2 % | +1 % | invisible |
| **40 % (retenu)** | **+21 %** | **+10 %** | en lumière douce, 7,5 contre 7,3 pour la peau nue |
| 60 % | +30 % | +15 % | en lumière douce, plus marquée que la peau nue |
| 120 % | +57 % | +26 % | effet plâtre |

## Contrôles

`node scripts/powder-grain-drive.mjs`, ajouté à la recette complète.

| Contrôle | État |
|---|---|
| Réglage éteint, comparé aux images prises **avant** le changement : 45 cas, GPU et CPU | validé, écart 0 |
| Neuf visages : le grain ressort en lumière rasante | validé, +11 à +22 % (poudre libre) |
| Clarté de la joue | validé, moins d'un niveau d'écart |
| De loin, pore plus petit qu'un pixel | validé, écart 0 |
| Peinture CPU (Neutre) | validé, mêmes chiffres qu'en GPU |
| Réglage allumé sans poudre | écart d'arrondi : 1 niveau sur 255 au plus, sur quelques pixels |
| Recette rapide, 11 contrôles | 10 validés ; tests rapides en échec sur le seul délai (Mac chargé à 70–107) : les deux tests restants, looks Euphoria, passent relancés seuls |
| Gros plan (lèvres, zone T, cils), réglages Simple et Avancé, budget | validé ; JS initial 691 261 o, total 1 831 893 o |
| Recette complète | non exécuté |
| Coût en gros plan 1080p (`PART=cost`), charge 2,9 | validé : 13,2 ms allumé, 12,9 et 13,1 ms éteint, soit 0,1 à 0,3 ms |
| Avis sur l'image | non exécuté : essai 9 de la [revue à l'aveugle](2026-12-30-revue-aveugle-rapport.md) |

## Essais écartés

- **Un seul shader commuté par uniforme**, comme les plis des lèvres : ajouter le calcul changeait l'image de près, même éteint. L'effet n'est donc construit qu'allumé, comme `skin-sss-v2`. Contrepartie : la bascule recompile le shader de peau.
- **Rugosité baissée librement dans le creux** : le pore devenait plus brillant que la peau nue, avec des points isolés jusqu'à 86 niveaux.

## Retour arrière

Éteindre le réglage rend l'image d'origine au bit près. Pour le retirer : `POWDER_GRAIN` et `offerPowderGrain` (`skin-shading.ts`), `bare` (`paint-material.ts`), `powderGrain` (options, préférence, réglage).

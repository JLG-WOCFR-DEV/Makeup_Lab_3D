# Soft glam : trait ailé et limite des paupières — 21 novembre 2026

Demande de l’utilisateur, avec une référence : creux cuivré fondu, paupière champagne lumineuse et trait noir ailé net. Selon lui, le trait d’eye-liner n’était pas bon, et la limite des paupières non plus.

## Défaut du studio trouvé en chemin : la préparation au survol épuisait l’étude

En rejouant la recette draft7, les trois étapes de bouche étaient refusées : l’étude atteignait sa capacité, avec 38 calques et 3,97 millions de cellules sur 4. La préparation au survol du 17 novembre réservait, en plus de la zone sous le pinceau, les « zones d’usage » de chaque produit. Par exemple, yeux et joues pour l’enlumineur, joues et teint pour le blush rose. Les gestes continus incluent ensuite ces calques dans leur surface, ce qui les rend permanents. Avec 14 produits, la bouche, peinte en dernier, n’avait plus de place. Le même problème touche une utilisatrice qui survole beaucoup de produits.

**Correction** (`Studio.prewarmZones`). Les zones d’usage ne sont préparées d’avance que si l’étude garde, après la réservation, au moins la moitié de sa capacité (calques et cellules). Sinon, seule la zone sous le pinceau est préparée, comme au contact. Le format, les solveurs et la réservation au contact restent inchangés.

## Recette draft8 (yeux)

Les étapes de teint, de joues, de mascara et de bouche sont conservées. Le mascara passe à deux couches.

1. Caramel mat dans le creux et juste au-dessus du pli, à cheval sur la peau du visage (`sg_creux`, régions paupière et peau). La couleur ne s’arrête donc plus à la limite de la région paupière.
2. Touche de chocolat dans le pli (`sg_creux_bas`) pour tirer le creux vers le cuivre-brun.
3. Halo de caramel peu chargé vers l’os du sourcil (`sg_creux_haut`).
4. V chocolat au coin externe, sur la paupière seulement, refondu au caramel.
5. Paupière mobile en or rose lumineux (`sg_paupiere`).
6. Eyeliner crème noir collé à la racine (`sg_trait`, repères du bord de paupière, rayons 0,0045 puis 0,0065).
7. Aile pleine tracée œil ouvert (`sg_aile`, sept chemins de remplissage). Elle part du coin externe vers la queue du sourcil et s’effile.

Le fard taupe, le prune, le blush rose sur la paupière et le liner brun estompé sont retirés.

## Ce qui n’a pas été retenu

- **Liner au fard noir seul** : quasi invisible au rayon d’un trait.
- **Fixation du liner au fard noir** : elle réserve un calque de peau de plus et redonnait un refus de capacité pour la bouche. Le liner crème garde donc un léger brillant.

## Résultat

- **Soft glam** : 19 étapes sur 19 (13 produits), sans refus ni erreur.
- **Yeux ouverts** : aile noire nette.
- **Yeux fermés** : trait continu prolongé par une aile pleine. Le creux chaud monte au-dessus du pli, sans limite franche.
- **Six styles rejoués** après la correction du survol : 79 étapes sur 79, sans erreur (`output/look-templates-tous-2026-11-21/`).
- **Exemple rejouable** `soft-glam.look.json` remplacé. Les six exemples s’ouvrent, et la suite complète passe (1 792 tests).

Captures : `output/look-templates-softglam-2026-11-21/` (base, base-fix, v8a à v8e ; la v8e est retenue).

## Limites

- **Rendu** : le V chocolat du coin externe reste discret, le creux est plus orangé que le cuivre de la référence, et les paillettes de la paupière ne sont pas reproduites.
- **Capacité** : la recette tient dans la capacité v0.15 à environ 3,9 millions de cellules. Chaque produit qui touche la peau du visage réserve tout son calque (213 528 cellules) : un style plus riche demandera une capacité ou une allocation plus fine, sous un nouveau modèle versionné.
- **Portée** : un seul visage et un seul moteur.

# Leçons apprises dans le studio

Ce carnet est à relire avant de toucher une recette (`apps/web-studio/src/data/look-templates.json`). Chaque leçon donne le défaut constaté, sa cause et la règle qui en découle. Elles viennent des retours de l'utilisateur et des essais des rapports cités. Une nouvelle leçon s'ajoute en bas, avec sa date et son rapport.

## Teint et joues

- **Le fond de teint couvre dès la première couche** (15 novembre, `benchmarks/2026-11-15-styles-maquillage-rapport.md`). Une seule couche à charge modérée suffit. Pour un teint « peau visible » (clean girl, latte), réduire la charge plutôt que le nombre de passes.
- **Un dépôt reste borné à sa région** (`2026-11-07-joues-rapport.md`). Un blush posé à cheval sur la joue et le teint s'arrête net sur la frontière. Il faut poser chaque côté dans sa région, puis estomper avec le même produit.
- **Le survol réserve des zones** (`2026-11-21-soft-glam-rapport.md`). Chaque produit qui touche la peau du visage coûte 213 528 cellules. Dans une recette riche, mettre la bouche en dernier et vérifier la capacité.

- **Le contour se pose large et fondu, à dose mesurée** (23 novembre, draft12). Au pinceau fin, il fait un trait dur ; à 4 couches larges, des plaques boueuses. Réglage retenu : pinceau d'estompe de 0,055, 3 couches, une estompe de 0,07, pour viser −4 à −10 L\* au creux de la joue. Le contour froid éclaircit les peaux foncées : utiliser l'espresso.

## Yeux

- **La transition doit être plus foncée que la peau, sur toutes les carnations** (22 novembre, `2026-11-22-smoky-yeux-forces-rapport.md`). Le caramel et le taupe du smoky draft8 étaient plus clairs que Zuri et Asha et faisaient un anneau clair. Vérifier chaque teinte de transition sur la carnation la plus foncée.
- **Pas de halo de noir peu chargé** (même rapport). Un noir très dilué en bord de smoky donne un voile gris cendré sur peau foncée. Il faut fondre avec un brun chaud (chocolat), pas avec du noir allégé.
- **Ne pas estomper largement le cœur d'un fard sombre** (`2026-11-21-smoky-noir-rapport.md`). L'estompeur prélève la matière, donc le noir disparaît. N'estomper que le contour, puis recharger le cœur.
- **Tracer le liner et son aile œil ouvert** (`2026-11-21-old-hollywood-rapport.md`). Tracée paupière fermée, l'aile se déforme en fourche une fois l'œil ouvert.
- **Ne pas réutiliser les chemins de paupière du smoky pour un liner.** Ils sont 0,005 v au-dessus de la racine des cils. Le liner suit les repères du bord de paupière (33…173).
- **Le creux se pose à cheval sur la paupière et la peau** (soft glam draft8). Sinon la limite de région coupe le fondu.
- **Douyin : suivre le schéma de l'utilisateur** (`2026-11-21-douyin-rapport.md`). Dégradé prune-rose, coin interne ouvert, liner brun relevé, ras inférieur prune.
- **Le smoky et le dégradé Douyin trop discrets** (16 novembre). Les premières versions étaient trop timides. Un smoky doit être lisible à un mètre.

- **Choisir les teintes par carnation, d'après la mesure** (23 novembre, `etalonnage.md`, `benchmarks/2026-11-23-regles-couleur-rapport.md`). Une même poudre assombrit Vivian et éclaircit Zuri. Sur peau foncée, seuls le chocolat et la prune restent des transitions sûres. Le beige rosé, l'ivoire et le taupe y font un voile gris. Les remplacements passent par la table `carnations` de `look-templates.json`. Vérifier par `scripts/makeup-color-rules.mjs` sur Neutre, Asha et Zuri. Complété le 31 décembre : sur une peau **très** foncée, le creux s'ombre à l'espresso ; le chocolat l'éclaircit de 1 L\*, la prune n'y change rien.
- **Ne pas ajouter de produit à une recette riche sans vérifier la capacité.** Dans le soft glam, un fard bronze de plus a fait refuser le gloss final. Réutiliser un produit déjà présent à une autre charge.

- **Smoky : fondre, pas saturer** (23 novembre, draft14). Le chocolat aussi chargé que le noir fait une plaque. Garder le noir au tiers externe, l'estomper, puis recharger la racine. Pour raccourcir un chemin, retirer des points : les rabattre sur une limite empile les dépôts en tache. Les règles de couleur ne voient pas les bords durs : regarder l'image.

- **Pli couvert : remonter le creux, pas le smoky** (28 novembre, `benchmarks/2026-11-28-lot5-forme-yeux-rapport.md`). Sur Aoi, remonter le creux du soft glam vers un plafond fixe (`eye-shape-adapt-v1`) garde toutes les règles. Remonter aussi le creux et le contour du smoky dilue le brun et éclaircit le regard (ΔE99 37,8 → 33,1) : le smoky garde ses zones. Une adaptation ne s'étend à un style qu'après son rendu sur un pli couvert.

- **Pli couvert : le Douyin suit, le Latte n'a rien à remonter** (28 novembre, draft17, `benchmarks/2026-11-28-lot5-forme-yeux-suite-rapport.md`). Sur Aoi, remonter `dy_pli` étend le dégradé prune au-dessus du repli (profil 8,7 → 10,2 puis 2,0 → 2,6) sans le diluer ni durcir les bords. Remonter `paupiere_raccord` ne change rien de mesurable : le Latte n'a presque pas de transition au pli. Deux runs du même pilote ne sont pas identiques au pixel (horloge réelle des échantillons) : un écart de « bords durs » dû au liner n'est pas un effet de l'adaptation, regarder où les pixels changent.

## Mascara et sourcils

- **Le mascara se pose en zigzag à la racine puis en tirant vers les pointes, en couches fines** (17 novembre). Depuis le 28 novembre (`benchmarks/2026-11-28-mascara-v2-rapport.md`), les zones `cils_*` déclarent un zigzag (quatre allers-retours de 6 px sur les premiers 30 % du tracé) que le pilote trace **à l'écran**, puis le tiré vers la pointe, dans le même geste. Ne pas inscrire le zigzag dans les UV des cils : l'îlot est une projection frontale et un décalage latéral tombe entre deux brins (60 points sur 168 perdus au premier essai). Garder le nombre de couches : le zigzag concentre déjà la matière à la racine (×6,5 sur clean girl). Règle `yeux.mascara-zigzag`. Au studio, le goupillon large `mascara-contact-v2` (14 px) garde le contact pendant le zigzag.
- **Clean girl garde ses sourcils natifs** (draft7). Même à matière nulle, le coiffage les rendait trop denses.

## Lèvres

- **Un rouge couvre toutes les lèvres** (règle de l'utilisateur, 23 novembre, `benchmarks/2026-11-23-base-maquillage-rapport.md`). Il va jusqu'au contour et aux commissures, sans peau nue ni débord. Les anciens chemins s'arrêtaient au milieu de chaque lèvre : l'arc de Cupidon restait nu au rendu. Il faut des chemins assez serrés (sept en tout) : l'embout lèvres couvre environ 0,45 de son rayon, et quatre chemins laissaient des bandes pâles. Regarder le rendu, pas seulement le pourcentage. Le dépôt reste borné aux lèvres, donc un bord généreux ne déborde pas. Le contrôleur `tests/makeup-rules.test.ts` mesure la couverture géométrique des chemins.
- **Le gloss reste au centre.** Couvrant ou non, un film non-gloss posé par-dessus atténue le vernis (`COSMETIC_SURFACE_MODEL.md`).

## Mesures automatiques

- **Les bords durs se mesurent maintenant** (28 novembre, `benchmarks/2026-11-28-lot5-realisme-rapport.md`). `makeup-edges-v1` compare la peau nue et le visage maquillé au même cadrage (ΔE76) et compte les transitions qui passent de 25 % à 75 % de l'intensité en moins de 2 pixels. Règle `nettete.bords-fondus` : au plus 8 % pour un maquillage fondu. Sur les séries existantes, les yeux fondus restent sous 6 %, le liner graphique de l'Old Hollywood est à 10–12 % (exclu, voulu) et les contours de joue sont à 0 %. Le seuil est un conseil, calibré sur ces seules captures : continuer à regarder l'image.
- **Le blush du soft glam est à la limite du perceptible** (même rapport). ΔE99 de 3,1 à 4,5 sur Neutre et de 3,4 sur Asha, pour un seuil de 3. Une recette qui l'allège encore passerait sous le seuil.

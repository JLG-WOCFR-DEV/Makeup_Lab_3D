# Queue haute ondulée, dessinée par notre générateur (23 décembre 2026)

Demande : « oui, je t'autorise, commence par la queue de cheval ». Une première coupe est produite sans aucune donnée de coiffure Epic, puis comparée à la queue de cheval Epic. Rien n'est commité ni mis en ligne.

## Ce qui est livré

- **Générateur** `scripts/hair-groom/` (`ponytail.mjs`, modèle `atelier-ponytail-v1`) : déterministe, 17 702 mèches. Longueurs tirées vers l'attache, queue en 54 grosses mèches ondulées, cheveux courts de lisière, mèches de tempe et de nuque, mèche enroulée sur l'attache.
- **Installation** `scripts/prepare-atelier-hair.mjs --install` : mèches (2,1 Mo, 656 364 triangles), cartes de substitution pour le pinceau et les bijoux, vignette sur tête grise. Les fichiers restent locaux, avec les autres coiffures.
- **Studio** : coupe « Queue haute ondulée » (Cheveux, groupe Attachés). Elle s'affiche toujours en vraies mèches, quel que soit le réglage « Cheveux · Rendu ». Volume de lumière et cuir chevelu sont mesurés sur les mèches.
- **Ombre** `fitKeyShadow()` : le cadre d'ombre de la lumière clé s'agrandit aux mèches affichées. Une queue longue en sortait et recevait une coupure de lumière droite. Le cadre d'origine revient dès que la coupe n'est plus en mèches.
- **Dos** `hair-back-fit-v1` : la coupe est dessinée sur le buste de MakeupNeutral. Sur un dos plus fort, la queue recule d'un bloc (Neutre 3 mm, Aoi 14 mm, Lani 24 mm, 0 ailleurs) ; les mèches courtes de nuque se posent sur la peau.

## Contrôles

| Contrôle | État | Résultat |
|---|---|---|
| Queue et nuque dans le dos, 9 visages, avec et sans t-shirt | validé | 0 point sous la peau ni le tissu ; avant correction 52 points sur Lani, jusqu'à 11,7 mm |
| Cuir chevelu visible vu de dessus | validé | moins de 0,2 % (Neutre, Aoi, Lani ; les autres visages avant l'allègement), contre 2,1 à 2,8 % pour les mèches Epic |
| Carré court identique après passage par la nouvelle coupe | validé | 0 pixel |
| Mouvement puis repos, forme du visage puis retour | validé | 0 pixel d'écart au retour |
| Galerie, rechargement, pinceau, repli sans fichiers, WebGPU et CPU | validé | aucune erreur |
| Tests | validé | voir ci-dessous |
| Coût en 1080p, M4 | à confirmer | 16,2 à 17,1 ms contre 12,0 à 13,3 ms pour la queue Epic, charge du Mac de 8 (il faudrait moins de 4) |
| Téléphone | non exécuté | |

La suite complète a tourné sous une charge de 25 à 64 : des tests ont dépassé leurs 5 s, sans échec d'assertion, et un tiers a été coupé par Portly. Les fichiers concernés ont été rejoués par groupes et passent. Douze tests n'ont été validés qu'avec un délai allongé en ligne de commande, à cause de la charge : les neuf de `fiber-interactions-brows`, `jewelry` (Asha, Tuya) et `jewelry-visible-contact` (cheveux longs). La configuration n'a pas changé.

Deux mesures du banc étaient fausses et sont corrigées : le changement de visage était refusé en silence quand le studio était occupé, et le t-shirt n'arrêtait pas les rayons de la sonde.

## Limites

- En gros plan sur la nuque, l'ombre de la tête sur les cheveux dessine de petits blocs. Le modèle d'ombre existait déjà ; le cadre agrandi grossit un peu ses pixels. À corriger par un nouveau modèle versionné. **Corrigé ensuite, et la cause était ailleurs : voir `2026-12-23-coupe-courte-ombres-rapport.md`.**
- De dos, sous une lumière frontale, la queue est très sombre et ses pointes dorées. **Nettement réduit par le même lot.**
- La lisière du front reste un peu régulière.
- Une seule tête sert de base : la coupe est adaptée aux huit autres, pas redessinée.

## Retour arrière

Retirer `atelier-ponytail` de `HAIR_STYLES` et du manifeste local `hair/manifest.json`, puis supprimer `hair/strands/atelier.json`. `fitKeyShadow()` et `hair-back-fit-v1` ne servent qu'aux coupes en mèches : le rendu en cartes n'en dépend pas.

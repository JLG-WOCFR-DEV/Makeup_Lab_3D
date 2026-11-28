# Lot 5 — Essayage photo : estimation locale de la lumière (`photo-tryon-v2`) — 28 novembre 2026

Demande : « continue sur les points ouverts du lot 5 », point 3. `photo-tryon-v1` (rapport `2026-11-28-lot5-essayage-photo-rapport.md`) composait la teinte du maquillage sans tenir compte de l'éclairage de la photo : un fard posé sur une joue dans l'ombre restait aussi clair que sur la joue éclairée.

## Modèle

- Le film composé par le studio décrit une réflectance sous une lumière blanche unité. Sur la photo, la peau vaut albédo × éclairement E. v2 estime E par pixel du visage, puis compose `E·(teinte + T·a)` avec `a = photo / E`, soit `E·teinte + T·photo`. En Kubelka-Munk, le dénominateur d'interréflexion lit l'albédo borné à 1. Sans film (T = 1, teinte 0), la photo reste identique en v2 comme en v1.
- **E = gain d'ombrage × blanc**, tout dans le navigateur, sans réseau ni stockage :
  - **gain** : luminance linéaire de la peau détectée (pixels couverts par le maillage canonique), moyennée sur une fenêtre de 7 % de la largeur du visage (pixels du visage seulement), puis divisée par sa **médiane** et bornée à [0,3 ; 1,6]. En moyenne, le maquillage garde l'intensité de v1. Il s'assombrit dans les ombres et s'éclaircit un peu dans les zones plus éclairées. Une première version rapportait le gain au 75e centile : le maquillage s'affaiblissait aussi sur une photo uniformément éclairée (−35 %). Elle a été écartée.
  - **blanc** : les 30 % de pixels les plus clairs à l'intérieur des deux contours d'yeux de MediaPipe (sclérotique), en moyenne linéaire, ramenés à une luminance de 1, avec une adaptation partielle de 75 % (comme `studio-light-v1`). Avec moins de 24 pixels, le blanc reste neutre.
- Constantes versionnées dans `PHOTO_LIGHT` (`photo-tryon.ts`) ; `estimateLight()` est exportée et testée. `applyMakeupToPhoto(…, model)` vaut `photo-tryon-v1` sans argument : v1 est conservée au bit près (même arithmétique avec E = 1).
- **Interface** : case « Adapter à la lumière de la photo », cochée par défaut (v2), cible de 44 px. La décocher recompose aussitôt la même photo en v1, sans nouvelle détection. La note sous l'image indique si la lumière est estimée.

## Vérifié

- `tests/photo-tryon.test.ts` (7 tests, dont 3 nouveaux) :
  - photo uniforme et sclérotique grise : v2 = v1 octet pour octet, en alpha et en Kubelka-Munk, pour trois films ;
  - sans film, une photo à deux moitiés très contrastées reste identique en v2 ;
  - ombre portée sur un tiers du visage : joue éclairée à 188 ± 1 (comme v1), joue dans l'ombre sous 130, alors que v1 donne 188 des deux côtés ;
  - sclérotique chaude : blanc R > 1 > B, et la teinte posée se réchauffe.
- `scripts/photo-tryon-drive.mjs` (bundle figé de ce lot servi par Portly sur 5413, Chrome for Testing, profils jetables, soft glam de 156 gestes). Photos synthétiques rendues par le studio (`PHOTO_OPTIONS` règle l'éclairage) ; aucune photo réelle. Le pilote rend v2 (case cochée), puis v1 (case décochée), et mesure l'éclaircissement moyen (luminance après − avant, sur les pixels modifiés) par moitié d'image :

  | Photo | Visage | v1 gauche / droite | v2 gauche / droite |
  | --- | --- | ---: | ---: |
  | Rembrandt (ombre à droite) | Neutre | 3,7 / **16,4** | 5,6 / **8,3** |
  | Rembrandt | Zuri | 9,2 / **22,7** | 13,9 / **16,0** |
  | Heure dorée (ombre à gauche) | Neutre | **13,9** / 5,0 | **6,8** / 7,5 |
  | Heure dorée | Zuri | **22,5** / 11,1 | **14,2** / 16,5 |
  | Ring light (uniforme) | Neutre | 4,0 / 3,8 | 3,5 / 3,4 |
  | Ring light | Zuri | 11,0 / 10,8 | 11,9 / 11,9 |

  En v1, le côté dans l'ombre s'éclaircissait deux à trois fois plus que le côté éclairé : le film gardait sa clarté de catalogue sur une peau sombre. En v2, l'écart entre les deux moitiés tombe sous 1,5 point, et une photo uniformément éclairée garde l'intensité de v1. Visuellement (`output/lot5-photo2/b-rembrandt/essayage-makeup-neutral{,-v1}.png`), le rouge à lèvres ne « brille » plus dans l'ombre de la bouche et l'ombre de la joue reste lisible sous le fard.
- Durée de bout en bout 32 à 52 s par visage sous une charge de 10 à 17 (modèle et wasm compris, comme v1). L'estimation elle-même est une passe linéaire sur l'image.

## Cou et cils : non couverts, documentés comme limite

- Le maillage canonique de MediaPipe s'arrête à la lisière et à la mâchoire. Couvrir le cou demanderait un second modèle de segmentation (peau) et une projection sans correspondance UV : la `neck-mapping-v1` du studio est un déroulé cylindrique propre au MetaHuman, sans équivalent dans les 468 repères.
- Les cils de la photo ne sont pas séparés de la paupière par FaceLandmarker. Un mascara projeté en UV teinterait la paupière. Les deux restent hors périmètre ; le dialogue l'indique.

## Laissé ouvert

- Pas de relighting directionnel : la teinte est modulée par un gain scalaire et un blanc global, sans normale ni reflet spéculaire du film (le gloss reste plat).
- Le gain lit la luminance de la photo telle qu'elle est : un maquillage déjà présent sur la photo, une barbe ou des taches assombrissent localement E. La fenêtre de 7 % atténue les détails sans les supprimer.
- Une sclérotique injectée de sang, des lunettes teintées ou des yeux mi-clos faussent le blanc. Le seuil de 24 pixels ne protège que des yeux fermés.
- Constantes choisies sur des rendus du studio, sans photo réelle ni mesure colorimétrique.

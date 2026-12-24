# Long dégradé (24 décembre 2026)

Demande : « dessine le long dégradé ». Coupe n° 6 du catalogue, première des longues lâchées. Elle s'appelle « Long
dégradé » dans la galerie, en tête du groupe Longs (`atelier-long-layers`, modèle `atelier-long-layers-v1`).

## Ce qui est dessiné

- 18 289 mèches, raie au milieu, longueurs qui finissent environ 10 cm sous l'épaule devant et 15 à 20 cm dans le dos,
  étages longs, pointes effilées.
- Mèches de visage étagées de la joue à la clavicule. Une part des longueurs passe devant l'épaule, le reste dans le dos.
- Générateur : `scripts/hair-groom/long-layers.mjs`, par `falls.mjs` et sa nouvelle option `P.drape`.

## Longueurs posées sur chaque buste : `hair-drape-fit-v1`

Les coupes précédentes s'arrêtaient à l'épaule. Le studio savait relever une pointe ou reculer la coupe, pas coucher une
longueur. `apps/web-studio/src/hair-drape.ts` s'en charge, au dessin comme dans le studio :

- la mèche garde sa longueur et glisse sur une épaule plus haute ;
- elle retombe quand l'épaule de Neutre, où la coupe est dessinée, n'est plus sous elle ;
- elle tourne d'un pas sur l'autre, sans se plier ;
- son rang dans la nappe vient de sa racine, donc les cheveux s'empilent au lieu de s'écraser.

Pour cette coupe, cette pose remplace `hair-shoulder-fit-v1` et `hair-back-fit-v1`. Les autres coupes gardent les leurs.

## Contrôles

| Contrôle | Résultat |
| --- | --- |
| Neuf visages : cou, épaules, poitrine et dos, environ 225 000 points chacun | validé : 0 sous la peau |
| Dos et t-shirt (`PART=back`), neuf visages | validé : 0 sous la peau ou le tissu, environ 300 points sondés chacun |
| Pose refaite sur Neutre : 99 % des points bougent de moins de 2 mm (seuil proposé) | validé : 1,6 mm ; 16 mm au plus |
| Aucun cheveu plié en arrière, tirage identique deux fois, devant et derrière des deux côtés | validé |
| Mouvement en mèches et en cartes, repos exact | validé : 35 mm au plus, 1,1 ms par pas |
| Bijoux, pinceau, forme du visage, cadre d'ombre, galerie, carré court identique après la coupe | validé |
| Salon : outils, annulation exacte, rangement, port sur Aoi et Tuya | validé |
| Application réelle sur Aoi et Tuya | validé : 60 images par seconde, aucune erreur |
| Pose sur un visage | 22 à 39 ms, une fois par visage |
| Coupes de `falls.mjs`, queue de cheval, afro : fichiers inchangés | validé, empreintes identiques |

Les contrôles du dos sur les neuf visages et la mesure des 225 000 points précèdent le dernier réglage de la raideur. Après
lui, les neuf bustes ont été repassés hors navigateur (0 point sous la peau) et le dos sur Neutre, Aoi et Tuya.

## Défauts trouvés et corrigés

- Le rang d'un cheveu dans la nappe se calculait autrement au dessin et dans le studio : la pose déplaçait 1 % des points de
  plus de 12 mm sur le visage d'origine.
- Au bord arrière du buste, douze cheveux se pliaient en arrière. Le test de pliure existant l'a montré.
- Pilote du salon : la suppression d'une coiffure était jugée après 0,4 s, alors qu'une coupe dessinée met 0,7 à 1 s à
  revenir. Il attend maintenant l'effacement, 5 s au plus ; la condition est la même. Le « Rachel » échouait aussi.

## Limites

- De profil, une bordure de petites boucles dépasse à la raie, comme sur le « Rachel ». À droite, une fente étroite reste
  visible entre les mèches de visage et le côté.
- Le buste s'arrête au milieu du dos : au-delà, les longueurs tombent dans le vide, sans dos à suivre.
- Une forme de visage modifiée ensuite ne refait pas la pose sur les épaules, qu'elle ne change presque pas.
- Images regardées sur têtes grises seulement (Neutre, Vivian, Aoi, Zuri, Tuya, Asha). Rien n'a été essayé sur téléphone.

## Retour arrière

Retirer `atelier-long-layers` de `HAIR_STYLES`, `STYLE_MOTION` et `STYLE_TO_GROUP`. Les fichiers de la coupe sont locaux et se
régénèrent par `node scripts/prepare-atelier-hair.mjs long-layers --install`, après la vignette.

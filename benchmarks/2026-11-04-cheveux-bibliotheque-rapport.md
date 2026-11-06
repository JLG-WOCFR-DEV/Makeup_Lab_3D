# Cheveux : bibliothèque complète et renfort v9

Les 16 coiffures ont été comparées en contre-plongée centrale et latérale gauche/droite, soit 48 paires v8/v9. Le contrôle exige un masque non vide, des mesures finies, aucune augmentation des trous ou du fond moyen, le même nombre de fibres et des champs de peinture inchangés. Tous passent.

## Correction

`hair-shading-v9` conserve le mip 5, le rayon de voisinage et la courbe angulaire v8. Seule la profondeur optique du soutien local passe de 3 à 5. Le diamètre, les buffers, le nombre de fibres, la reprojection temporelle et les ombres restent inchangés. Une seule lecture de texture supplémentaire comme en v8, aucune nouvelle passe. Le picking utilise le même coefficient versionné ; v8 reste disponible. Ce renfort optique ne reconstruit pas les cartes absentes et ne remplace pas un groom.

DialKit : « Fibres · volume renforcé », préférence `makeup-lab.hair-shading.v5`. Les anciens choix v8 en v4 adoptent v9 ; une comparaison explicite reste respectée, les clés précédentes sont préservées.

## Résultats

Baisse par rapport à v8, calculée sur la moyenne des trois vues. Le fond moyen est un signal après affichage, non une transmittance physique. Les interstices naturels et la géométrie réellement absente ne sont pas comptés comme une obligation de remplissage.

| Coupe | Baisse du fond moyen | Baisse des trous |
|---|---:|---:|
| pixie | 15.2 % | 6.4 % |
| bob | 9.3 % | 6.7 % |
| coils | 11.6 % | 7.4 % |
| cornrows | 12.1 % | 11.0 % |
| bob-bangs | 4.7 % | 2.4 % |
| bob-curly | 7.8 % | 5.0 % |
| waves | 16.1 % | 6.3 % |
| side-fringe | 9.2 % | 2.6 % |
| long-straight | 7.9 % | 4.0 % |
| long-side-waves | 9.6 % | 4.4 % |
| long-bangs | 7.3 % | 4.9 % |
| long-messy | 25.0 % | 10.2 % |
| long-afro | 14.9 % | 7.1 % |
| bun | 13.8 % | 10.5 % |
| ponytail | 10.9 % | 3.7 % |
| updo-braids | 10.1 % | 4.0 % |

Le banc a été corrigé pour mesurer son fond dans un rendu vide : le premier pixel peut être occupé par une coiffure volumineuse, notamment l’Afro. L’ancienne méthode y produisait un masque vide ; les 48 paires finales utilisent la référence indépendante.

## Vérifications

TypeScript et build réussis. 128 tests ciblés réussis, un échec conservé : la nouvelle coupe `long-side-waves` fournit moins de fibres que la borne historique commune de 3 000. Le générateur et cette borne ne sont pas modifiés ici. Dix contrôles supplémentaires de picking v8/v9 et de migration des préférences réussissent après les derniers ajouts.

Les captures comparées sont dans `output/hair-all-2026-11-04`, notamment `contact.png`. Les bancs ne lisent ni n’écrivent l’étude sauvegardée. Aucun asset réexporté.

Reproduction : `hair-underside-proof` avec `?timerFrames&all&variants=v8,v9` ; banc caméra avec `?timerFrames&longs&variants=v8,v9&noTiming&assert`. Les commandes sont gérées par Portly.

## Stabilité des mouvements

Chaque coupe longue est soumise à 40 images de rotation puis 40 images de zoom, avec animation des cheveux, comparaison v8/v9 et mêmes fibres. Le seuil exige une RMS de différence seconde au plus égale à celle de v8 à 1 % près. La pause, la coupure de caméra et les champs de peinture sont aussi contrôlés. Ce signal mesure des différences d’images, pas un pourcentage perceptuel universel.

Le parcours groupé a rencontré une pause non pixel-identique sur le long relevé, en v8, avant de tester v9 sur ce zoom. Le même parcours isolé v8/v9 passe ensuite sans modifier le shader ni assouplir l’assertion. La cause de cet incident de séquencement n’est pas établie ; il reste consigné, sans le présenter comme une régression corrigée. Les autres parcours terminés passent leurs critères.

React Doctor local : zéro erreur, treize avertissements ; aucune API de score.

| Coupe | Mouvement | RMS v8 | RMS v9 |
|---|---|---:|---:|
| long-afro | orbit | 6.82 | 6.57 |
| long-bangs | orbit | 7.40 | 6.76 |
| long-messy | orbit | 22.62 | 18.13 |
| long-side-waves | orbit | 4.60 | 4.00 |
| long-straight | orbit | 9.37 | 7.94 |
| long-afro | zoom | 7.07 | 6.88 |
| long-bangs | zoom | 7.50 | 7.04 |
| long-messy | zoom | 18.14 | 14.59 |
| long-side-waves | zoom | 7.21 | 6.81 |
| long-straight | zoom | 7.82 | 6.83 |

Les dix parcours finaux passent, avec pause et coupure de vue pixel-identiques. Sur l’Afro en 1080p, médianes 22,9 ms (v8) et 15,7 ms (v9), 25 appels de dessin identiques ; mesure séquentielle, sensible à la chauffe et à la charge du Mac, sans promesse d’accélération.

Contrôle alterné du long relevé, quatre blocs par modèle en 1080p : médiane des médianes 19.35 ms en v8, 18.75 ms en v9. Même nombre d’appels de dessin, aucune nouvelle passe. Aucun ralentissement net observé ; les fluctuations de charge ne permettent pas de promettre une accélération.

Contrôle WebGL2 final sur le long relevé : couverture améliorée, fibres et champs identiques, aucune erreur de console ou de shader.

# Cheveux : variation par mèche — 4 novembre 2026

`hair-shading-v11`, **Fibres · mèches naturelles**, ajoute `hair-locks-v1` à la lumière volumique de v10. En v10, toutes les cartes reçoivent la même fibre : le reflet court comme un ruban continu. v11 l'interrompt par mèche, sans changer la géométrie, la couverture, les fibres, les ombres ni la stabilisation. Modèle non calibré : les amplitudes sont des choix visuels versionnés.

## Ce qui change

Chaque carte connexe est une mèche. Une valeur par carte vient de `hairCoverageSeed`, et deux champs lents, lus au centre de la carte, font dériver le ton et la chaleur par zones (5 et 8 cm), pour éviter un damier de cartes. Ces trois valeurs sont calculées une fois sur la géométrie de repos, avant l'ajustement au visage : elles ne glissent pas pendant le mouvement et le rendu n'ajoute aucun bruit par pixel. Les fibres héritent de la mèche de leur carte par la correspondance CPU `FibreGeometry.binding`.

| Effet | Par mèche | Par zone | Le long du brin |
| --- | --- | --- | --- |
| Inclinaison de la fibre (sin θ) | ±0,05 | ±0,035 | ±0,035 sur 5 ondulations, ±0,025 par brin |
| Mélanine | ±14 % | ±20 % | −12 % aux pointes |
| Phéomélanine seule | | ±40 % | |
| Largeur des lobes | ±22 % | | +25 % aux pointes |
| Décalage de cuticule | ±60 % | | |

L'inclinaison agit sur la fibre utilisée par les lobes directs et par les lectures d'environnement. Sa plus forte contribution reste de l'ordre de la largeur des lobes (≈ 0,13), le seuil à partir duquel un reflet se casse visiblement.

## Compatibilité

- v11 partage les matériaux de v10 ; un uniforme ramène la variation à zéro pour v10. Les matériaux v1–v9 ne lisent pas l'attribut.
- `hairLock` : quatre octets par sommet, soit moins de 1 Mio pour les 244 800 sommets de fibres au maximum.
- Préférence `makeup-lab.hair-shading.v7`. Un v10 enregistré dans la clé v6 adopte v11 ; une comparaison explicite reste respectée, les anciennes clés sont préservées.
- Hors look et projet ; picking, couverture et champs de peinture inchangés.

## Stabilité

Banc `hair-camera-proof`, 40 images de rotation ou de zoom, cheveux animés. Le signal est la RMS de la différence seconde de luminance : il inclut le déplacement réel et grandit avec le contraste de l'image. Ce n'est pas un pourcentage de scintillement perçu.

| Coupe, mouvement | v9 | v10 | v11 |
| --- | ---: | ---: | ---: |
| Long lisse, rotation | 7,94 | 8,82 | 8,60 |
| Long lisse, zoom | 6,83 | 7,20 | 7,72 |
| Ondulations, rotation | 4,00 | 4,57 | 4,57 |
| Ondulations, zoom | 6,81 | 7,25 | 8,04 |

Médianes d'une séquence palindrome après écart du premier passage ; les valeurs sont reproductibles au centième d'un passage à l'autre. v11 reste à +7 à +11 % de v10 en zoom et à égalité ou mieux en rotation. Une partie de la hausse depuis v9 peut venir du contraste accru, sans que cette mesure permette de la séparer.

**Attention de méthode.** Le premier passage d'un modèle dans une page neuve donne des valeurs fausses, jusqu'à deux fois plus hautes (8,26 contre 4,57), et non reproductibles. Une première comparaison v10 puis v11 semblait montrer une baisse du scintillement : c'était cet effet d'ordre. Pour comparer des modèles, écarter le premier passage de chacun. La cause exacte n'a pas été isolée ; la compilation asynchrone du matériau est une hypothèse.

**Incident non résolu.** Un passage long lisse / rotation a échoué une fois sur « La pause doit rester pixel-identique », dans une séquence à froid. Sept relances, dont quatre à froid avec capture d'état, n'ont pas reproduit l'échec, sans doute en raison de sa rareté. La cause n'est pas établie. Un incident comparable est consigné en v8 dans le rapport du 4 novembre sur la bibliothèque.

## Contrôles

| Moteur | Peinture | Pause | Retour v9 | Retour v11 | Champs |
| --- | --- | --- | --- | --- | --- |
| WebGPU | WebGPU compute | 0 octet différent | 0 | 0 | inchangés |
| WebGPU | CPU | 0 | 0 | 0 | inchangés |
| WebGL2 | CPU | 0 | 0 | 0 | inchangés |

Vraie page du studio, Chrome sans écran : v11 actif par défaut, DialKit affiche « Fibres · mèches naturelles », attribut présent, volume mesuré, 60 images/s, aucune erreur console, zéro geste dans l'étude. Revue sur planches : teintes brun, blond, noir ; long lisse, ondulations, carré ; vues ¾ et gros plans ; Studio doux, rasante, heure dorée.

## Coût

Mesure alternée, quatre blocs par modèle, seize images après huit de chauffe, attente de fin GPU, 1920 × 1080, long lisse, sans écran : médiane **22,2 ms en v9, 25,3 ms en v11**, soit environ 3 ms de plus, avec les mêmes 33 appels de dessin. Blocs : 21,0 à 22,4 ms contre 24,7 à 26,9 ms. Ce surcoût cumule v10 et v11. Il remplace la conclusion « dans le bruit » du rapport v10, mesurée panneau masqué sur un Mac chargé. Il ne constitue pas une mesure de FPS du studio complet.

## Limites

- Une carte reste une mèche : des cartes larges donnent des mèches larges, et aucune mèche ne traverse plusieurs cartes.
- Les pointes suivent Tangent A, donc la longueur de la carte, pas celle du cheveu.
- L'inclinaison reste un effet de rendu : la silhouette ne change pas.
- La luminance moyenne monte d'environ 8 % par rapport à v10 sur le long lisse, car plus de fibres captent un reflet.
- Sous lumière rasante, le noir reste très sombre sur les zones opposées.
- L'indicateur de stabilité ne dit pas si les reflets scintillent à l'œil : seule une lecture en mouvement le confirmerait.

# Mode Auto avec le style Clean girl et un MetaHuman coiffé

## Dispositif

Chrome sur Mac, WebGPU sur Metal, fenêtre tactile émulée de 390 × 844 pixels CSS, DPR d’appareil de 3. Le mode Auto adapte le DPR de rendu. Le MetaHuman MakeupNeutral porte le carré Epic (221 389 triangles de coiffure). L’exemple Clean girl contient 48 gestes. Les mêmes commandes tactiles déposent de l’anticernes sur la joue, sélectionnent un gloss déjà présent, puis ajoutent un rouge nude absent de l’étude. Chaque passage ouvre un contexte isolé.

La cadence est calculée sur les intervalles entre appels au rendu. Elle comprend les interruptions du thread principal. Le percentile 95 indique la durée sous laquelle se situent 95 % des intervalles. ADB n’a détecté aucun Android et Xcode a uniquement listé des simulateurs. La cadence sur un téléphone physique reste à mesurer.

## Cadence et pauses

| Interaction | FPS moyens avant → après | P95 avant → après | Plus longue pause avant → après |
| --- | ---: | ---: | ---: |
| Repos | 29,9 → 30,0 | 34,4 → 34,8 ms | 42,3 → 34,9 ms |
| Premier glisser | 24,8 → 30,0 | 127,5 → 38,4 ms | 158,3 → 49,8 ms |
| Deuxième glisser | 23,7 → 30,0 | 122,0 → 39,1 ms | 170,6 → 43,0 ms |
| Gloss déjà dans l’étude | — | — | 105,7 → 49,8 ms |
| Nouveau rouge nude | — | — | 254,4 → 46,1 ms |

Au cours des deux glissers, le nombre d’intervalles dépassant 50 ms passe de 65 à zéro. Après correction, les deux glissers commencent au niveau Auto 4 avec un DPR de rendu de 1,5. Avant correction, le deuxième commence au niveau 3 avec un DPR de 1,25. Ces deux répétitions courtes caractérisent le scénario testé. Une session prolongée sur appareil est nécessaire pour mesurer l’effet de la température.

## Ce qui prenait du temps

- Une application d’anticernes déclenchait des relectures de champs GPU et 23 à 28 reconstructions de la géométrie des cils et sourcils par glisser. Le revêtement de ces fibres était identique. Aucune nouvelle compilation de pipeline n’a été observée pendant les deux tracés.
- Le studio suit maintenant séparément les modifications du mascara et du gel. Pendant un dépôt ordinaire en Auto avec simulation en pause, les relectures de statistiques peuvent attendre le relâchement. Après chaque glisser, la révision inspectée rejoint la révision peinte et la masse de pigment augmente. Un dépôt de gel continue de mettre à jour les fibres pendant l’appui.
- Ajouter une couleur à la trousse créait auparavant un nouveau moteur et copiait environ 33 Mo de champs. La réserve des 32 produits possibles est désormais disponible dès l’initialisation. Le choix d’une teinte sans nouvelle couche peinte réutilise le moteur. Dans le parcours tactile, l’ajout prend 11 ms contre 652 ms, sans nouvelle compilation. Le délai entre le début de l’action de test et la confirmation passe de 883 à 253 ms. Le premier dépôt qui exige de nouvelles couches conserve le chemin d’allocation existant.

## Contrôles

Les 43 tests ciblés de performance mobile, allocation, capacité et peau périphérique passent. Lors du premier passage sous charge, trois tests d’allocation ont dépassé le délai de 5 s. Le second passage a utilisé un délai de 60 s en ligne de commande. Le banc WebGPU vérifie aussi l’identité bit à bit des champs après ajout de teinte, l’historique, l’archive, la remise à zéro, les 32 produits et le refus du 33e. Le banc des fibres vérifie l’application du gel ainsi que le masquage et le réaffichage du gel et du mascara.

Les mesures brutes se trouvent dans `output/auto-painted-profile/avant.json` et `apres.json`. Les profils CPU se trouvent dans le même dossier. Les contrôles du moteur et des fibres se trouvent dans `output/gpu-shade-add/`. Le parcours sur le bundle de production utilise `output/gpt-sites/2026-11-18-auto-30/public-proof.mjs`.

La version 16 du GPT Site a été publiée et testée à son adresse publique. Un contexte tactile vierge a chargé le MetaHuman, le carré et les 48 gestes de Clean girl, déposé un 49e geste puis sélectionné le gloss et le rouge sans erreur de page. Le résultat figure dans `output/gpt-sites/2026-11-18-auto-30/live-smoke.json`. [Ouvrir Clean girl sur le GPT Site](https://makeup-lab-3d.jewoc.chatgpt.site/?avatar=metahuman&example=clean-girl)

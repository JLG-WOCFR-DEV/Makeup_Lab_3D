# Simulation mobile sur le GPT Site

Le scénario ouvre Clean girl avec le MetaHuman MakeupNeutral, sa coupe au carré, ses 48 gestes enregistrés et le mode Auto. Il trace deux fois au même endroit, en haut de la joue, puis sélectionne le gloss transparent de la trousse et ajoute un rouge nude. Chaque passage démarre dans un profil vierge, sans écrire dans l’étude de l’utilisateur.

## Dispositif

Les deux profils Playwright utilisent le GPU du Mac avec WebGPU. Le profil Pixel 7 utilise Chrome avec un ralentissement CPU ×4 après le chargement. Le profil iPhone 13 utilise WebKit avec ses dimensions et paramètres tactiles mobiles, sans ralentissement CPU ajouté. Les deux reçoivent les mêmes événements de pointeur tactile pour les glissers et des taps du navigateur sur le nuancier. Le banc vérifie l’augmentation du nombre de gestes et la sélection effective des produits.

Les mesures comptent les images pour lesquelles le moteur acquiert la texture du canevas du studio pendant une trame d’animation. Les appels de création de pipelines WebGPU sont comptés séparément. Un intervalle de rendu mesure l’activité du navigateur sur le Mac. Le matériel, la température et la consommation des téléphones restent hors de cette simulation.

## Avant correction

Sur la version 16 publiée, le premier tracé descend à 17,4 FPS sur le profil Android et 15,9 FPS sur le profil iPhone. Le plus long intervalle atteint respectivement 2,28 et 1,99 seconde. Les deux profils créent 14 pipelines pendant ce premier geste, puis zéro sur le même trajet au second passage. La plus longue pause pendant la sélection du nouveau rouge vaut 33,5 ms sous Chrome et 34 ms sous WebKit.

Le journal exporté après peinture explique la différence. L’anticernes avait déjà une couche sur la joue et la peau du visage. La première empreinte touchait aussi la région de la paupière droite. L’ajout de cette couche entraînait la reconstruction du moteur de peinture. Le journal après correction conserve la même position UV du premier point.

## Correction

À l’ouverture d’un exemple, le studio prépare les régions habituelles du premier produit avant le rejeu des gestes. Il prend ces régions dans le catalogue et vérifie la capacité disponible de l’étude. Pour Clean girl, les deux couches de paupières de l’anticernes sont prêtes pour les retouches. Le changement concerne les exemplaires ouverts depuis le catalogue de styles. Les fichiers de référence et les études personnelles conservent leur contenu.

La version intermédiaire 17 a permis de distinguer une seconde pause. Sur le profil Android, le canevas passait à `visibility: hidden` pendant 10,0 s juste après le relâchement. Sur le profil iPhone, ce masquage durait 3,5 s en début de séance. Le mode Auto relançait la préparation complète en franchissant le seuil de désactivation des ombres de contact.

Le studio compile désormais les deux variantes d’éclairage pendant la préparation initiale lorsque Auto peut les utiliser. Chaque variante garde son pipeline de composition. Le changement de niveau peut donc basculer entre les deux pendant la séance. Le coût de cette préparation est payé à l’ouverture et lors des changements de scène qui exigent de nouveaux shaders. Les plafonds de qualité et les modèles de cheveux restent ceux des profils existants. La compilation TypeScript, le build de production et les 19 tests ciblés de cadence, d’éclairage et de cheveux sont passés.

## Version 18 publique

| Profil | Ouverture à froid | Premier tracé | Deuxième tracé | P95 des deux tracés | Plus grand intervalle en peinture | Plus grand intervalle au choix du nouveau rouge |
| --- | ---: | ---: | ---: | --- | ---: | ---: |
| Android, Pixel 7, Chrome ×4 | 30,2 s | 30,0 FPS | 30,2 FPS | 33,4 / 33,4 ms | 33,5 ms | 33,4 ms |
| iPhone 13, WebKit | 46,9 s | 29,9 FPS | 29,7 FPS | 37 / 45 ms | 50 ms | 36 ms |

Le temps à froid va de la navigation à l’exemple prêt avec sa coiffure et ses 48 gestes. Il inclut le réseau et le rejeu. Le ralentissement du CPU Android est activé après cette mesure. La fréquence de rendu finale utilise le nombre d’images dans la fenêtre divisé par sa durée. Le maximum inclut l’intervalle recouvrant le relâchement afin de détecter une pause immédiatement après le geste. Les changements de teinte sont trop courts pour en tirer une moyenne FPS représentative.

Le nuancier a sélectionné le gloss et le nouveau rouge dans les deux cas. Le studio n’a créé aucun pipeline pendant les tracés ou les sélections mesurés. Le canevas est resté visible après la préparation initiale durant les deux essais. Sous WebKit au repos en fin de séance, deux intervalles ont dépassé 50 ms, avec un maximum de 52 ms. La résolution effective varie avec le budget Auto. Les résultats portent sur deux tracés par profil, avec la même trajectoire relative et le même GPU hôte.

Les relevés finaux contiennent les noms des ressources chargées, l’historique des dimensions du canevas, les gestes et les intervalles par phase. [Android](../output/playwright/auto-mobile-sim/android-v18.json) · [iPhone](../output/playwright/auto-mobile-sim/iphone-v18.json) · [Ouvrir Clean girl](https://makeup-lab-3d.jewoc.chatgpt.site/?avatar=metahuman&example=clean-girl)

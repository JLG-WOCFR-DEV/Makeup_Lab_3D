# Creux entre les mèches (`hair-depth-v1`, 1er janvier 2027)

Demande : « améliore les cheveux », avec l'article de Jetha Chan, « 100,000 Strands of Real-Time Hair on a Mid-Range GPU » (<https://x.com/jetha/status/2138590828377645513>). Idée reprise, aucun code copié.

## Ce qui manquait

L'article résume : « une mauvaise couleur de cheveux est presque toujours une mauvaise profondeur ». Chez nous, les cartes ont une profondeur dans leur atlas. Les vraies mèches n'en avaient aucune : la grille de lumière mélange tout sur 7 mm et l'ombre directe ignore les cinq premiers millimètres. Une mèche cachée sous sa voisine était aussi claire qu'elle.

## Ce qui est livré

- `hair-depth-map.ts` : pour chaque point d'une mèche, 48 directions sur 16 mm comptent les mèches croisées. Les creux s'assombrissent jusqu'à 12 % de lumière ; les mèches isolées reçoivent un léger surplus, jamais plus que ce que les creux ont perdu.
- Les reflets s'éteignent dans les creux. La lumière diffusée y passe mieux dans les cheveux clairs, qui gardent des creux chauds et dorés au lieu de gris.
- Calcul hors écran (`hair-depth-worker.ts`), une fois par coupe et par forme de visage, puis refait après une retouche du salon ou de l'implantation. Rien à refaire par image, aucune texture, une seule valeur interpolée en plus.
- Réglage « Cheveux · Creux entre les mèches », dans les réglages experts. **Allumé d'origine**, hors look et hors projet (`makeup-lab.hair-depth.v1`). Il ne concerne que les vraies mèches.

## Mesures

Vue arrière, pixels changés seulement. Contraste : écart moyen entre un pixel et celui situé 3 pixels plus loin.

| Coupe | Luminosité brun / blond | Contraste brun / blond |
|---|---|---|
| `atelier-long-layers` | +0,2 % / +0,8 % | +7 % / +13 % |
| `atelier-bob-micro` | −1,9 % / −0,7 % | +4 % / +9 % |
| `atelier-ponytail` | +2,4 % / +1,3 % | +1 % / +4 % |
| `atelier-afro` | noir +2,0 % / +0,6 % | noir +1 % / 0 % |

- **Scintillement** : inchangé, entre −2,6 % et +3,4 % selon la coupe et la vue.
- **Coût par image**, 1080p, charge du Mac 1,8 à 2,5, 20 paires de blocs : −0,1 et 0,0 ms (`atelier-long-layers`), +0,3 et +0,3 ms (`atelier-bob-micro`). Dans le bruit de mesure.
- **Calcul d'une coupe** : 0,1 à 1 s dans un worker.

## Essais écartés

- Ouverture de référence à 0,5 : la chevelure brune s'assombrissait de 5 %. À 0,35, la luminosité est gardée.
- Surplus de 0,5 sans limite : l'afro noir s'éclaircissait de 20 %. D'où le surplus de 0,2, plafonné par la lumière retirée.
- Quatre valeurs interpolées au lieu d'une : une première mesure donnait +4,7 ms de trois quarts, sur peu de blocs. Réduit à une valeur par précaution.

## Contrôles

- **Validé** : option éteinte, image identique au bit près à la version commitée (`PART=base`, deux coupes) et retour exact après l'avoir allumée (cinq coupes dessinées, deux coupes Epic).
- **Validé** : recette rapide 11/11 (types, lint, format, tests, démarrage, accessibilité sur bureau et mobile) et 15 contrôles voisins sur 15 (budget, salon, bijoux, mouvement, courant d'air, traits au démarrage, guide du creux, oreilles, deux nouveaux contrôles).
- **Validé** : pinceau prêt avant les cheveux, à froid sur bureau : 7 traits sur 7 entiers, plus long arrêt sous la main 150 ms.
- **Validé** : sept tests (`tests/hair-depth.test.ts`) : cœur sombre, surface intacte, mêmes octets à chaque calcul, lumière jamais créée, retour exact.
- **Non exécuté** : le reste de la recette complète.

## Limites

- Presque rien à gagner sur une queue tirée, un afro ou une coupe très courte : elles n'ont pas de creux à montrer. Le pilote y demande seulement de ne rien perdre.
- La profondeur est celle de la coupe au repos : elle suit les mèches en mouvement sans être recalculée.
- Les vignettes de la galerie datent d'avant.
- **Non exécuté** : ton avis sur le visage maquillé, téléphone physique.

## Idées de l'article non reprises

- 100 000 mèches : nos fichiers en ont 20 000 et le M4 est loin d'une RTX 5060 Ti.
- Passe de visibilité et calcul par tuiles : gros chantier, à rouvrir seulement si le coût des mèches gêne.
- Lissage le long de la mèche en mouvement rapide : nos mouvements de tête restent lents.
- **À faire ensuite, vu sur les images** : les grandes ondulations montrent des angles (`atelier-hollywood`, mèche de face), faute de points assez rapprochés le long des mèches.

## Rejouer et revenir en arrière

- `node scripts/hair-depth-drive.mjs` (`PART=image|app|base`, `STYLES=`, `TINTS=`).
- Retour immédiat : éteindre le réglage ; l'image d'avant revient au bit près. Retour complet : annuler le commit. Aucun look ni projet n'a changé.

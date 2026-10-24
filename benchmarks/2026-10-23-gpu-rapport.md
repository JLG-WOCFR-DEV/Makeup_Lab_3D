# Peinture et composition sur GPU

23 octobre 2026, étape après le prototype de fondation. Le P0 complet et l’objectif global restent en cours.

## Changement effectif

Sur un backend WebGPU dont le test compute passe, le studio utilise désormais un buffer de peinture GPU pour le dépôt, l’accumulation, l’effacement et l’estompe. Le matériau du visage lit directement ce buffer : aucune composition CPU ni carte couleur CPU n’est utilisée pour peindre le visage.

Le backend actif apparaît dans les diagnostics sous **Peinture : Calcul WebGPU · état sur GPU**. Le diagnostic `cpuPaintFields` vaut zéro après des gestes et après un export/import dans ce mode. Le repli WebGL2 conserve la référence CPU et annonce le compute indisponible. Le paramètre `?paint=cpu` permet aussi de garder cette référence avec un renderer WebGPU pour les comparaisons.

Le stockage ne change pas l’atlas canonique ni les fichiers de look : seuls les rectangles des régions sont alloués. Six calques à 1024² utilisent **87 296 valeurs scalaires GPU** au lieu de 6 291 456 pour six atlas pleins. L’aperçu est rendu sur GPU à 256², relu à cadence limitée, puis présenté à côté du visage. La quantité de pigment affichée vient aussi d’une relecture asynchrone ; ce n’est pas une seconde simulation CPU.

## Qualification numérique

Le harnais `scripts/browser-gpu-qualification.js` exécute une simulation séparée de 128² sur le GPU Apple et compare les valeurs à la référence CPU :

- atlas vide ;
- trajectoire poudre, deuxième joue et refus du dépôt hors région ;
- effacement et estompe ordonnée ;
- crème et gloss ;
- accumulation de 20 gestes supplémentaires ;
- rejeu complet du journal.

L’écart absolu maximal observé entre CPU et GPU est **1,14 × 10⁻⁶**. L’erreur relative de quantité de pigment pendant l’estompe testée est **4,56 × 10⁻¹⁰**. La composition RGB de l’aperçu 128² a un écart maximal de **0 niveau sur 255** après quantification. Ces résultats qualifient ce modèle et ces cas, pas une fidélité cosmétique réelle.

Preuve structurée : `2026-10-23-gpu-final-qualification.json`.

## Mesures

Environnement : Mac mini M4 / 24 Go, Chromium 155, WebGPU Apple/Metal, Three.js 186, atlas 1024². Fenêtre du studio 1440×900, canvas 952×779, DPR 1.

Sur le parcours de 80 événements souris :

| Mesure CPU dans le studio | P95 |
| --- | --- |
| Préparation/soumission du dépôt | 0,2 ms |
| Préparation de la composition | 0,1 ms |
| Durée de frame observée par le pilote pendant le geste | 17,7 ms |

La cadence médiane au repos est de 59,88 FPS. Les durées CPU ci-dessus ne sont pas des temps GPU ni une mesure de latence jusqu’à l’écran. Les frames observées incluent le rythme du pilote Playwright.

Un renderer WebGPU détaché a ensuite mesuré de vraies empreintes avec `timestamp-query`, 12 échantillons par combinaison :

| Rayon UV | Estompe GPU médiane | Estompe GPU P95 |
| --- | --- | --- |
| 0,020 | 1,90 ms | 2,29 ms |
| 0,045 | 9,11 ms | 9,90 ms |
| 0,090 | 16,25 ms | 19,73 ms |

Le dépôt et l’effacement sont beaucoup plus courts : les horodatages retournent souvent zéro ou quelques fractions de milliseconde. **Un zéro de ce compteur quantifié ne prouve pas un calcul instantané.** Les durées de soumission CPU et de fin de queue sont conservées séparément dans le JSON. Ce petit échantillon ne remplace pas une campagne de performance sur un avatar réaliste à 1080p.

Les valeurs ci-dessus correspondent au relevé final du harnais dans `2026-10-23-gpu-final-qualification.json`. Les relevés intermédiaires et le parcours du studio sont conservés séparément, sans les présenter comme une moyenne unique.

## Vérifications produit

- 16 tests unitaires passés : conventions canoniques, stockage des régions, bilan, rejeu et import.
- Parcours navigateur sur moteur GPU : peindre, tourner, comparer avant/après, annuler/rétablir, refuser le nez, appliquer rouge/gloss, sauvegarder, recharger, exporter/importer et afficher sur mobile.
- Repli WebGL2 testé réellement ; perte du device GPU de test et asset 404 suivis d’une récupération réussie.
- Build de production testé avec peinture GPU active et sans hook de test exposé.
- TypeScript et build passés. React Doctor revient à 92/100, avec le seul avertissement de complexité déjà présent sur `App.tsx`. Aucune règle n’a été désactivée. Les lectures de produits/calques sont indexées, et le harnais de mesure reste séparé du code de production.

Les captures courantes sont dans `../output/playwright`, et les rapports de parcours portent le préfixe `2026-10-23-gpu-browser-`.

## Corrections révélées par les essais

Le premier essai d’estompe a échoué à la comparaison CPU : deux boucles TSL imbriquées utilisaient le même nom de variable générée. Une boucle à deux indices distincts corrige le parcours. La qualification numérique vérifie maintenant ce cas.

Un essai d’undo/redo a aussi révélé qu’une relecture différée par la cadence limite pouvait ne jamais être relancée après le dernier événement. Le rendu vérifie désormais les révisions en attente, même sans nouvel événement pointeur. Le parcours complet passe après cette correction.

## Limites et suite

L’estompe reste sérielle pour respecter la sémantique ordonnée des looks v0.1. Une version parallèle exigera une évolution de solveur explicite et un contrôle de compatibilité. Les champs de réserve, de liant, d’épaisseur et d’humidité ainsi que le séchage restent à construire : le passage GPU ne les crée pas automatiquement.

Le visage est encore le canonique de travail. La prochaine priorité est un **vrai avatar haute résolution licencié**, ses matériaux et sa correspondance vers le canonique ; MetaHuman reste à évaluer dans cette phase. Unreal, s’il est utilisé, doit être installé avec ses données et ses caches sur `/Volumes/Dev`.

Références vérifiées : [StorageBufferAttribute](https://threejs.org/docs/pages/StorageBufferAttribute.html), [API Renderer : compute et relecture](https://threejs.org/docs/pages/Renderer), et les sources installées de Three.js 0.186.1.

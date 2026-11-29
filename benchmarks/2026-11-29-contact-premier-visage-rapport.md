# Projection du pinceau et démarrage sur Mac M4

## Contact et pose en v41

Le canevas confie les abonnements DOM et OrbitControls à `bindCanvasPointer`. Le démontage retire aussi les fins de capture. `brushContact` projette le pointeur CSS dans la caméra courante. Il garde la sélection spécifique des cils au goupillon et ignore un canevas de dimension nulle. `WorkPoseGate` gère la fermeture de la paupière et le recentrage de la tête avant la projection des échantillons retenus. Studio garde l’ordre des opérations sur l’étude, le tampon et le geste.

Le build et 25 tests ciblés passent. Le parcours de fond de teint, estompe, historique, archive et réouverture de l’étude réussit sur les trois moteurs. L’écart matériel maximal avec le rejeu CPU vaut 4,85 × 10⁻⁸ sur WebGPU compute et zéro sur les deux chemins CPU. Le tracé d’eyeliner compte 11 points et 236 cellules de matière. Les champs du premier tracé, du tracé répété et du rejeu ont les mêmes empreintes SHA-256. La dérive vaut 0 px à la souris et au doigt. Journaux Portly `tmp_f0697fd4` (build), `tmp_a504ddd4` et `tmp_f44ab9ef`.

En Chromium tactile émulé, un premier essai a expiré en attendant le rétablissement. La reprise instrumentée a observé les contacts et les deux actions attendues. Trois répétitions avec le pilote d’origine ont ensuite reproduit les 48 → 47 → 48 gestes et la conservation du journal pendant la rotation. La cause du premier délai reste indéterminée. Journaux `tmp_f0697fd4`, `tmp_7878733a` et `tmp_ceab6ed7`.

## Deux variantes de première image écartées

Mesures locales sur Mac M4 en Chrome sans fenêtre, profil navigateur vierge et sel WGSL distinct à chaque ouverture. Les paires alternent l’ordre de passage. Le premier visage est la première image réelle du studio. La disponibilité du pinceau est relevée séparément.

| Variante | Premier visage (s) | Peinture disponible (s) |
| --- | --- | --- |
| v40 de référence, série A | 3,859 / 4,461 | 7,951 / 9,520 |
| Rendu direct sans précompilation, série A | 6,613 / 7,739 | 11,164 / 12,635 |
| v40 de référence, série B | 3,732 / 4,276 | 7,799 / 9,431 |
| Matériau simplifié pour le visage sans calque, série B | 3,644 / 3,547 | 8,153 / 8,136 |

Les deux variantes donnent la même première image que la référence sur 495 444 pixels. Le rendu direct retarde les deux jalons. Le matériau simplifié nécessite 50 pipelines pour atteindre l’état interactif, contre 46 pour la référence. Dans un essai complémentaire avec chargement anticipé du rig facial et du catalogue de coiffures, la charge initiale vaut 3,97, le premier visage arrive en 4,707 s et le pinceau en 10,453 s. Le passage suivant a été différé après quatre minutes de charge supérieure à 4. Le seuil reste ouvert. La v41 conserve le démarrage de la v40. Journaux `tmp_e997c6df`, `tmp_2a568eba` et `tmp_ff8f12dc`.

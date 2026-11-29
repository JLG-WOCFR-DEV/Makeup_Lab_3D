# Création d’un geste de peinture au pointeur

Le studio appelle `createPointerStroke()` après le contrôle de la réserve, de la capacité et de la zone. Cette fonction prépare la version du look et le geste qui sera inscrit dans le journal. Le studio garde la réservation des calques, la configuration des moteurs et l’application des échantillons.

Le contrôle de parité compare le résultat de la fonction avec le code de création extrait du commit `c441f41`. Sur 264 combinaisons de format, outil, pinceau, mascara, surface et reprise, les looks et les gestes sont égaux en profondeur après neutralisation de l’identifiant aléatoire du nouveau geste. Le contrôle couvre aussi des combinaisons synthétiques. Le code de comparaison est dans `output/2026-11-29-pointeur/` et le relevé Portly dans `tmp_46bb39ad`. Les 30 tests ciblés et le build de production passent.

## Parcours réel

Le banc de surface continue utilise le pointeur du studio sur le visage. Il valide la réponse cosmétique de l’étude v0.21, le transfert v2 et le prélèvement v2. Un trait de fond de teint peint deux calques, puis l’estompe retraverse la frontière. L’annulation répétée, le rétablissement et la restauration de l’archive restituent les champs attendus sur les trois moteurs.

| Moteur du studio | Calques peints | Écart maximal du champ matériel au rejeu CPU | Écart maximal de la réserve |
| --- | ---: | ---: | ---: |
| WebGPU compute | 2 | 5,41 × 10⁻⁸ | 3,64 × 10⁻¹² |
| CPU sur WebGPU | 2 | 0 | 0 |
| CPU sur WebGL2 | 2 | 0 | 0 |

Les gestes dépendent du temps d’arrivée des échantillons. Chaque moteur a été comparé au rejeu de son propre journal. Journal Portly `tmp_fb163e0c`.

Le trait d’eyeliner de 11 points conserve les mêmes empreintes SHA-256 des deux champs que sur la v38, avec 236 cellules de matière et une dérive de 0 px pendant le dépôt. Journal `tmp_b3e51d1b`.

## Version publique

La v39 conserve les 781 routes précédentes hors document d’entrée. La recette publique confirme le chargement WebGPU, le tutoriel, l’ouverture de la bibliothèque, le style de 156 gestes et l’essayage photo avec adaptation de lumière réversible. Journal Portly `tmp_7123ed85`.

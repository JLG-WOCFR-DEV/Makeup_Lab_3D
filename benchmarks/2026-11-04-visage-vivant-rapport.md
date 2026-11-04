# Visage vivant, yeux fermés et moue — rapport du 4 novembre 2026

Modèle `face-motion-v1`, décrit dans `FACE_MOTION_MODEL.md`.

## Résultat

- Micro-vie continue : clignements, saccades, respiration, sourcils, sourire léger.
- Yeux fermés pour base paupières, fards et eyeliner ; regard levé pour anticernes et
  khôl beige. Fermeture réelle du rig Epic, cils compris, sur les neuf visages.
- Moue automatique après rouge, encre, baume ou gloss : presse, frottement, moue, retour.
- DialKit « Visage vivant » : animation, intensité, yeux par étape, moue, action « Faire la moue ».

## Qualification

Harness figé `scripts/face-motion-proof.*`, Chrome for Testing sans écran, gestes réels
par événements de pointeur. Aucun accès à IndexedDB ni à l'étude courante.

| Contrôle | WebGPU compute | CPU sur WebGPU | WebGL2 |
| --- | --- | --- | --- |
| Échecs de la recette | 0 | 0 | 0 |
| Erreurs GPU ou console | 0 | 0 | 0 |
| Fermeture à la sélection | 377 ms | 519 ms | 5 571 ms |
| Gestes sur paupière fermée, zone reconnue | 6, Paupière droite | 6 | 6 |
| Fermeture minimale pendant le geste | 1 | 1 | 1 |
| Clignements sur 7 s de pinceau près de l'œil | 0 | 0 | 0 |
| Moue : presse / moue / frottement | 1,00 / 0,85 / 0,55 | idem | idem |
| Interruption par retour sur la bouche | 150 ms | 469 ms | 444 ms |

Les 5,6 s en WebGL2 correspondent à la compilation des shaders au premier choix du
produit, sous charge ; l'horloge du visage attend sans perdre la pose.

Sur les trois moteurs : look JSON et champs du projet identiques avant et après la
micro-vie, look inchangé par la moue, retour au repos exact, animation coupée sans
clignement ni regard, pose des yeux conservée sans micro-vie. Le pinceau reconnaît la
paupière fermée et le fard reste à sa place quand l'œil se rouvre (`q-fard-*.png`).

Application réelle sur le serveur Portly, profil vierge : DialKit présent, clic sur
« Rouge · carmin », tracé à la souris, sortie de la toile, moue complète, retour à 0,
aucune erreur console (`scripts/face-motion-app-proof.mjs`).

Bake : neuf visages, sept surfaces, appariement GLB/DNA à 0,8 µm au plus, 24 Mo au total.
Tests `tests/face-motion.test.ts` : 27 réussis.

## Performance

1080p, coiffure Bob, WebGPU, Mac partagé avec d'autres sessions. Mesure après 20 s,
pour laisser finir les fibres de cheveux, en alternant statique et animé.

| | Statique | Animé | Statique | Animé |
| --- | --- | --- | --- | --- |
| Images/s | 30,4 | 30,4 | 34,6 | 28,4 |
| p95 ms | 50,4 | 50,7 | 52,4 | 52,4 |

Écart dans le bruit de mesure. Sans cheveux : 57,8 images/s dans les deux états. Le cache
d'ombre n'a recalculé aucune ombre pendant ces fenêtres. Ces temps ne sont pas un budget
garanti : ils dépendent de la charge du Mac et le coût vient ici des fibres de cheveux.

Picking du pinceau (scène complète, médiane) : 6,8 ms au repos, 13,1 ms animé, 17,4 ms
yeux fermés. Le raycast natif de Three coûtait 26 à 27 ms en additionnant les 16 canaux à
chaque sommet ; `getVertexPosition` n'additionne plus que les canaux au-delà de 0,3 mm.

## Défauts trouvés et corrigés

- Neuf tampons de sommets sur la peau, limite WebGPU de huit : pipeline refusé, puis
  processus GPU du panneau figé. `lidUV` regroupe désormais quatre valeurs.
- Point noir sur la paupière : somme de deltas de normales non unitaire dans le pli.
- Paupière trop sombre : pli peint par Epic, relevé par `lidLift`.
- Jour clair aux commissures : lèvres roulées, retirées de `lipsPress`.
- Fente sur les yeux agrandis : fin de course adaptée par `fitLids()`.
- Fenêtre de pose consommée par une compilation : délais portés sur l'horloge du visage.

## Hors de ce modèle

Huit tests échouent dans la suite complète, sans passer par ce code : `anatomy` (cinq,
surface sans rig), `avatar-surface` long-side-waves (asset source
`long-side-waves-coverage.r8` absent), `brows` (nombre de teintes), `zz-probe-lips`
(ancienne sonde sans fichier). Ils n'ont pas été comparés à un arbre vierge, car
d'autres sessions modifient le dépôt en parallèle.

`eyeRoundness` +1 montre une plaque claire au-dessus de l'œil, déjà visible œil ouvert et
poids nuls. Elle reste à examiner séparément.

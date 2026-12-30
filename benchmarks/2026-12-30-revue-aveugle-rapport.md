# Revue à l'aveugle des effets de réalisme · 30 décembre 2026

Huit effets de réalisme sont faits mais éteints, faute d'un avis sur l'image. Une page isolée les montre par paires A / B tirées au sort : [realism-blind-review.html](../scripts/realism-blind-review.html). Aucun fichier du studio n'est modifié.

Adresse, studio Portly allumé : `http://127.0.0.1:5194/@fs/Volumes/Dev/Code/Makeup_Lab_3D/scripts/realism-blind-review.html`. `?new=1` recommence une revue.

## Défauts trouvés et corrigés

- **Sourcil inconnu** (`arched` au lieu de `arch`) : le studio partait en erreur et ne préparait plus ses shaders. L'attente abandonnait après 30 s et affichait « Prêt ».
- **Perles** : les réglages de bijoux sans `model` sont ignorés. Aucune boucle n'était posée, A et B étaient identiques.
- **Votes perdus au rechargement** : ils restent maintenant dans l'onglet.
- **Deux appuis rapprochés sur Espace** pouvaient se croiser.
- **Éclairage de départ** : Rembrandt pour les ombres du visage (5 fois plus de pixels touchés que Latéral), lumière rasante pour les caustiques.

**Ajout du 30 décembre** : essai 9, poudre sur le grain de peau ([rapport](2026-12-30-op33-poudre-grain-rapport.md)). Les votes déjà donnés sont gardés.

Puis essai 10, paillettes dans l'ombre ([rapport](2026-12-30-op32-paillettes-ombre-rapport.md)) : les ombres du visage y sont allumées des deux côtés. A et B diffèrent sous les quatre éclairages (1 155 à 3 560 pixels), retour à A au bit près. La page attend aussi le chargement du module d'ombre avant d'afficher « Prêt ».

Puis essai 11, regard au soleil et le soir ([rapport](2026-12-30-op34-pupilles-rapport.md)) : A et B diffèrent sous les quatre éclairages, retour à A au bit près. La page attend que les pupilles soient immobiles. Le courant d'air des cheveux n'a pas d'essai : c'est un mouvement, à juger dans le studio.

Puis essai 12, oreille à contre-jour ([rapport](2026-12-30-op35-oreilles-rapport.md)), en gros plan : 60 032 pixels changés, retour à A au bit près. Un seul éclairage proposé, le seul dont la lampe principale est derrière la tête.

## Contrôle

`node scripts/realism-blind-review-drive.mjs`, sans fenêtre, nombres seulement. Visage Neutre, 1440 × 900.

| Effet | Pixels changés entre A et B | Écart moyen (sur 255) |
|---|---|---|
| Ombres du visage | 22 447 | 42,6 |
| Plis des lèvres | 32 024 | 3,5 |
| Zone T | 16 137 | 4,3 |
| Ombre des cils | 13 372 | 7,1 |
| Duvet | 121 573 | 10,5 |
| Caustiques de l'iris | 5 050 | 15,6 |
| Perles nacrées | 4 106 | 8,5 |
| Plis et rougeurs | 47 164 | 2,7 |

- **Validé** : retour à A au bit près pour les huit effets ; votes, clavier, rechargement, bilan ; maquillage, cheveux et passage à Zuri sur l'essai 1.
- **Non exécuté** : les sept autres visages, coût GPU (charge du Mac au-dessus de 100), avis sur l'image.

**Retour arrière** : supprimer les trois fichiers `scripts/realism-blind-review*` et ce rapport.

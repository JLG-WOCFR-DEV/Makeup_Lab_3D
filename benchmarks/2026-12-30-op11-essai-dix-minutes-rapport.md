# OP-11 · L'essai de dix minutes, dans l'app (`device-trial-v1`) · 30 décembre 2026

**Constat.** La mesure sur téléphone passait par une page à part, `mobile-lot4.html`. L'app en ligne ne contient pas cette page : l'essai demandé par OP-11 était donc impossible. Il se fait maintenant dans le studio.

## Pour la personne

- **Lancer** : sur téléphone, menu **Plus**, **Réglages & Aide**, **Essai de dix minutes**. Sur ordinateur, bouton **Diagnostics** en bas à droite.
- **Pendant** : on peint quand on veut. Sinon le visage tourne tout seul, pour que l'appareil travaille sans arrêt. Il s'arrête sous le doigt et repart trois secondes après.
- **À la fin** : une phrase de bilan, les minutes 1, 5 et 10, le modèle et la chauffe à renseigner, puis **Copier le bilan**. Rien n'est envoyé ; le bilan ne contient ni maquillage, ni portrait, ni identité du navigateur.

## Ce qui est mesuré, minute par minute

Images par seconde (médiane), 95 % des images, image la plus longue, réponse au doigt, retard de la carte graphique, définition et niveau de détail. S'y ajoutent le temps avant le pinceau et le ralentissement entre le début et la fin. Seul le temps au premier plan compte. Verdict : 30 images par seconde chaque minute, ou non ; sans mesure suffisante, « pas de conclusion ».

Le retard de la carte sert à la décision en attente d'OP-21, « retenir les images quand la carte est en retard » : une bonne cadence peut le cacher.

## Contrôles

| Contrôle | État |
|---|---|
| Calcul : dix lignes, ralentissement, arrière-plan, repos, essai arrêté, bilan | validé, 7 tests |
| Bureau et mobile simulé : le visage tourne, s'arrête sous le doigt, un trait se pose, la vue revient exactement | validé |
| Copie permise, puis refusée (texte sélectionné), fichier enregistré | validé |
| Boutons de 44 px, rien ne couvre les commandes ni le bilan | validé |
| Essai entier, dix minutes, mobile simulé | validé : dix lignes, trois repères, vue rendue. Cadence du Mac : 59,9 images par seconde, le détail Auto variant de 1 à 4 |
| Accessibilité et mise en page, bureau et mobile | validé, 4 contrôles |
| Budget | validé : 695 363 o de JS initial, 1 863 909 o au total, 29 pipelines au démarrage |
| Types, lint, format | validé |
| Tests rapides | validé en deux fois : 2 177 réussis avec des délais longs (Mac chargé entre 90 et 200) ; six tests de styles, limités à 30 s, y dépassaient leur temps. Rejoués avec plus de temps, ils réussissent |
| Tests lents | non exécuté : aucun fichier qu'ils couvrent n'a changé |
| **Vrai téléphone** | non exécuté |
| Écran gardé allumé dans la page Claude | non exécuté : si la page le refuse, la carte demande de toucher l'écran |

## Défauts trouvés et corrigés

- **Bureau, défaut ancien** : le panneau « Diagnostics » s'ouvrait sous le panneau de droite. « Exporter les mesures » était inaccessible.
- **Mobile, défaut ancien** : la capsule d'outils passait par-dessus ce même panneau.
- **Mobile** : la feuille des produits se ferme au début de l'essai, sinon elle cachait le visage.

## Limites

- La cadence vient du navigateur : elle ne dit pas quand l'image arrive vraiment sur l'écran.
- L'ancienne page reste dans le dépôt, elle sert encore à l'ancien site.

**Contrôle** : `node scripts/device-trial-drive.mjs` ; `PART=full` pour les dix minutes. **Retour arrière** : supprimer `device-trial.ts`, `DeviceTrial.tsx`, `device-trial.css`, leur test et leur pilote, puis `turnBy`, `gpuDone` et les deux boutons.

# Lot 5 · Coaching bilatéral et navigation dans l’étagère

## Gestes guidés

Les exercices de mascara et de sourcils tiennent compte du côté sur lequel le premier geste technique a réussi. Pour finir, il suffit de travailler l’autre côté. Un deuxième passage du même côté laisse l’objectif ouvert.

La carte recalcule les objectifs dans l’ordre sur les gestes terminés, à partir du journal de l’étude. Elle ignore les identifiants déjà présents à l’ouverture ou au redémarrage de l’exercice. Annuler le geste validant le dernier objectif le rouvre. Rétablir le geste le valide à nouveau. Les règles de direction continuent à lire les échantillons UV du geste. Le calcul se déclenche quand le dernier geste terminé change.

Les cinq tests des objectifs couvrent notamment les deux sourcils, le zigzag du mascara, un geste encore en cours, le mauvais côté et l’ordre des actions. Avec l’historique des appuis, les modules du studio et le conseiller de carnation, les 23 tests ciblés passent. Sur Asha, le parcours Chromium a posé le fond de teint puis estompé la joue effectivement peinte. Il a retrouvé « Objectif 2 sur 2 » après annulation, puis « Étape réussie » après rétablissement. Les pointillés sont revenus à leur préférence initiale à la fermeture.

## Étagère au clavier

Échap depuis un rayon rend le focus à sa case dès que la grille est prête. Un second Échap ramène le focus au bouton « Produits et pinceau » sur le canevas. La recette utilise l’entrée réelle par la trousse flottante. Dans le rayon Blush, elle vérifie le retour à la case, la tabulation vers Fards & liners, puis le retour par Maj + Tab. Elle vérifie également la fermeture au choix d’une teinte et la pagination de l’inspecteur.

Le banc d’étagère passe aux trois largeurs de 900, 1 100 et 1 440 px, sans débordement horizontal, cible mesurée sous 44 px ou erreur de page. Pour reproduire les deux parcours, lancer `bash scripts/lot5-desktop-proof.sh` via Portly. Chaque passage construit un bundle local figé et utilise des profils Chrome vierges.

## Diagnostic des lèvres

La sonde locale de l’atelier produit sa planche des cinq visages lorsque `PROBE_OUT` désigne un fichier. La suite ordinaire indique ce diagnostic comme facultatif. Les deux modes ont été vérifiés, y compris la génération du PNG. La sonde reste dans le fichier de travail non suivi.

## Publication et contrôles locaux

La v49 du Site a été publiée à partir de la source Sites `6813b0fafcd1d8585d3225100210d76fc093b716`. Le contrôle de compatibilité de l’archive a retrouvé les 970 routes précédentes hors document d’entrée. Le parcours complet de l’étagère passe également aux trois largeurs sur la version publique. [Ouvrir le studio](https://makeup-lab-3d.jewoc.chatgpt.site/?step=makeup)

TypeScript et le build de production passent. React Doctor, en mode local, relève un avertissement dans l’effet de fermeture du menu du canevas introduit avec la version précédente. Le parcours public vérifie son comportement au clavier.

La suite complète compte 1 929 cas. Au premier passage avec deux workers, 1 916 réussissent, la sonde facultative est ignorée et 12 tests de bijoux dépassent le délai de cinq secondes. Les 12 passent en relance isolée avec un worker et un délai de diagnostic de 20 secondes. La configuration du dépôt garde le délai initial.

## Points ouverts

Le bilan des teintes utilise l’étalonnage du studio. La mesure colorimétrique sur le rendu courant et l’accélération des sauts entre chapitres du rejeu restent ouvertes. L’exercice d’estompe vérifie le mode et la région du geste. Distinguer le bord du dépôt de son centre demande un critère supplémentaire.

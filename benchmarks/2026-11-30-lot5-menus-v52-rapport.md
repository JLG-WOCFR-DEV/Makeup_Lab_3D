# Lot 5 · Sélection dans les menus superposés

## Reproduction sur la v51

Dans l’étape Lèvres, ouvrir la trousse, demander les teintes puis choisir une teinte. Le nuancier, le bouton sélectionné et le panneau restent visibles du début de l’appui aux 24 images suivant le clic. À 1 440 px de large, le canevas mesure 1 364 px pendant la sélection et 1 104 px dans la disposition avec colonne.

Une seconde manipulation reproduit un défaut au clavier. Dans **Contours en pointillés**, sélectionner **Zones du produit en main**, attendre la fermeture de la liste puis appuyer sur Échap. Le focus se trouve sur le bouton du réglage. Le panneau reste ouvert, car le conteneur React de DialKit arrête la propagation de la touche avant le gestionnaire de fermeture de l’inspecteur.

## Correction et vérifications

Le bouton focalisé d’un réglage dans le panneau flottant laisse remonter un Échap simple disponible. Si la liste vient de s’ouvrir et que le focus se trouve encore sur son bouton, Échap referme la liste. Une fois le focus dans la liste, DialKit traite la touche lui-même. Le gestionnaire du panneau restitue le focus à son bouton d’ouverture.

Le parcours `scripts/desktop-overlay-proof.mjs` observe le nuancier dès le début de l’appui. Il contrôle la visibilité de la liste Zones sur 24 images avant le choix, la valeur effectivement sélectionnée, la fermeture au clavier à chaque niveau, le maintien du panneau sur Maj+Échap et la restitution du focus. Il utilise Chromium sans écran dans un profil vierge.

La suite complète lancée sur la v51 a exécuté 1 932 tests avec un worker, y compris la sonde des lèvres. Un test de restauration des calques depuis l’archive a dépassé le délai de 5 s. Une première relance du fichier sous charge a aussi dépassé le délai sur deux tests de composition. Les douze tests du fichier passent en diagnostic, puis de nouveau avec le délai d’origine. Le test de l’archive prend 3,78 s lors de cette confirmation. Les rapports figurent dans `output/lot5-recette-v51/`.

Le typage, le build de production et le parcours corrigé passent localement. React Doctor en mode local ne relève aucun diagnostic sur les changements analysés. Le contrôle de l’archive v52 retrouve les 1 028 routes de la v51 hors page d’entrée.

La v52 a été publiée depuis la révision Sites `6a76522e1eb1d4caa10e9ae4565f92b190248280`. Le même parcours sur le Site public réussit, avec 260 px gagnés pour le canevas et aucune erreur de page. [Ouvrir l’étape Lèvres](https://makeup-lab-3d.jewoc.chatgpt.site/?step=lips)

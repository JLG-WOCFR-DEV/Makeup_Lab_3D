# Exemples déjà maquillés et peinture des profils

L’étape Styles propose six copies modifiables de maquillages. Elles reprennent les journaux validés de la série du 16 novembre, pour un total de 481 gestes. Le lien ouvre un nouvel onglet. Seul le journal choisi est téléchargé, puis le Studio le valide et le rejoue. Dans un exemple, Enregistrer télécharge une copie .makeup. Le premier onglet conserve son propre travail. Le réglage de cils de Douyin accompagne la copie.

Les vues Oreille gauche et Oreille droite utilisent les attaches de lobe du personnage affiché. La vue Sous le menton place la caméra sous la mâchoire à partir du repère de cou. Sur ordinateur elles se trouvent dans Détails, et sur mobile dans la liste des vues.

## Couverture du pinceau

Avant correction sur MakeupNeutral, le rayon touchait la peau des deux lobes et la base du cou mais la fonction de picking ne retournait aucune coordonnée de peinture. Les centres des lobes se situaient vers X = ±7,65, Y = 156, Z = 2,2 cm dans le GLB. La base du cou testée se situait à X = 0, Y = 140,7, Z = 5,8 cm.

La première retouche sur ces zones ajoute un îlot au masque v6 du look v0.19. L’îlot utilise les coordonnées natives de la peau et un calque alloué à la demande. Les coordonnées existantes du visage et du cou restent prioritaires. Les produits de peau libres peuvent déposer du pigment sur la périphérie. Les produits de lèvres, de sourcils et de cils conservent leurs surfaces. L’ouverture des exemples v0.18 conserve leurs gestes. Les anciens formats à masque fixe conservent leur couverture.

La première implémentation dépassait de une la limite de 16 entrées du fragment sur le GPU testé. La version retenue calcule la nouvelle coordonnée au fragment à partir des UV0 déjà disponibles. Les tests géométriques couvrent les deux lobes, la mâchoire et le bas du cou pour chacun des neuf avatars. Les contrôles du format portent sur le JSON, les champs du checkpoint .makeup et le rejet des déclarations incompatibles.

## Essais navigateur

- Les six exemples ont été ouverts depuis leurs cartes, sur ordinateur et sur un viewport tactile de 390 × 844. Le pilote vérifie les nombres de gestes et l’intégrité de l’onglet initial. Le parcours Clean girl couvre aussi la comparaison, une retouche, l’annulation, le rétablissement et l’export du projet.
- Sur le MetaHuman neutre sans cheveux, le pilote de profil peint quatre passages d’eyeliner crème noir aux deux lobes, à la base du cou et sous le menton. Sur WebGPU, respectivement 279, 278, 288 et 288 pixels sur un rectangle de 288 ont changé d’au moins 3 niveaux sur 255 entre le rendu avec maquillage et la vue avant. Le journal v0.19 exporté a ensuite été réimporté dans le studio et les 16 gestes retrouvés.
- Un balayage horizontal de profil à la hauteur des lobes a également trouvé des coordonnées de peinture sur tous les points ayant touché la peau, des deux côtés du visage neutre. Les contrôles de navigateur utilisent Chrome sur Mac et des profils vierges.

## Publication du 18 novembre 2026

La version 12 a été déployée à 20 h 56, heure de Paris. Le point d’entrée public sert le module `index-BveWYGDs.js` du build publié. Révision source Sites `ac588cefccd727a0a00c8480b138e4f6eff3ce86`. [Styles sur le GPT Site](https://makeup-lab-3d.jewoc.chatgpt.site/?step=styles)

Sur le site public, le pilote de profil a ouvert Old Hollywood avec ses 108 gestes puis enregistré quatre passages sur chacune des quatre zones, soit 124 gestes. Respectivement 279, 278, 288 et 288 pixels du rectangle de contrôle ont changé sur les deux oreilles, au bas du cou et sous le menton. En prévisualisation du build publié, le même parcours sur visage vierge avec WebGL2 avait permis de retrouver les 16 retouches après export et réimport.

Sur la version publique, l’export du journal Old Hollywood conserve à l’identique ses 108 gestes initiaux, et le studio retrouve les 124 gestes à la réimportation. Les six journaux servis par le site sont identiques, octet pour octet, aux fichiers validés dans le build.

Les six exemples ont également été ouverts depuis les cartes sur le site public en émulation tactile. Le premier affichage modifiable a pris de 22 à 34 secondes sur le Mac de test pendant cette passe. La comparaison avant/après, la retouche tactile et l’enregistrement d’une copie Clean girl ont abouti. La cadence sur téléphone physique reste à mesurer.

La suite générale a été interrompue après plusieurs dépassements de temps dans les tests de bijoux, sur un Mac fortement chargé. Le contrôle TypeScript et les tests ciblés de couverture et de format ont abouti.

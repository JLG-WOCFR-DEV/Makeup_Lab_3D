# Lot 5 · Couleur de la joue, bord de l’estompe et sauts de chapitre

## Mesure de couleur

Dans **Styles → Bilan des teintes de ma trousse → Mesurer la couleur des pommettes**, le studio capture le visage nu et maquillé dans la même pose, sous l’éclairage courant. Trois repères UV de la recette de calibration et leurs symétriques visent les pommettes. Le rayon de sélection vérifie que le point projeté correspond à la surface visible. Si les deux pommettes sont hors champ ou masquées, le panneau invite à recadrer.

Chaque joue visible est mesurée sur des voisinages de 3 × 3 pixels. Le panneau affiche les deux couleurs sRGB moyennes, leur distance CIE76 (ΔE) et la différence de clarté CIELAB (ΔL*, blanc D65). Le résultat reste daté du clic par le libellé « Dernière mesure ». La mesure porte sur l’apparence à l’écran et dépend de l’éclairage et du cadrage.

Sur Asha avec un dépôt sur la joue droite, les trois moteurs mesurent ΔE 13,8 à droite et 0 à gauche. Sur un visage nu, le banc vérifie zéro sur les deux joues. Les contrôles unitaires utilisent le noir, le blanc et le rouge sRGB.

## Bord du dépôt

Les objectifs « Fondre les bords » et « Estomper le bord » examinent le trajet de l’estompeur par rapport aux dépôts de l’exercice sur le même calque. Neuf points régulièrement espacés suivent le glisser. Le calcul tient compte du rayon, du profil et de l’angle du pinceau, du chevauchement des dépôts et des passages de gomme. Un glisser doit parcourir au moins six points dans la bande périphérique et éviter le cœur. Ces seuils sont des repères pédagogiques sur l’empreinte du geste. Ils ne quantifient pas la diffusion physique du pigment.

Les tests couvrent un passage central, un bord, de la peau nue, un ancien dépôt et un bord recouvert. En navigateur, le parcours Teint effectue deux vrais glissers d’estompe. Le premier au centre conserve le deuxième objectif ouvert. Le second en bordure le valide. Annuler puis rétablir le geste met à jour le coaching sur les trois moteurs.

## Rejeu

Les intitulés des chapitres deviennent des boutons. Le lecteur reprend au point de contrôle disponible le plus proche du chapitre demandé. Le cache appartient à l’exemple source, reste en mémoire dans une enveloppe de 64 Mio et réutilise la représentation creuse du moteur. Les retouches de l’utilisateur ne l’alimentent pas. Lorsqu’un point manque ou a été évincé, le lecteur rejoue les gestes nécessaires.

Mesure locale sur Mac, chapitre Sculpter de Soft glam, 48 gestes, un aller-retour par moteur. Les valeurs sont celles de la reconstruction de l’état de peinture. Les sommes SHA-256 des champs scalaire et matériel et des réserves d’estompe sont identiques à celles du rejeu intégral pour chaque moteur.

| Moteur | Rejeu intégral | Retour au chapitre | Gestes rejoués au retour |
| --- | ---: | ---: | ---: |
| WebGPU compute | 536 ms | 229 ms | 0 |
| CPU sur WebGPU | 2 685 ms | 131 ms | 0 |
| CPU sur WebGL2 | 2 036 ms | 132 ms | 0 |

## Vérifications

Le build de production et les 23 tests ciblés passent. Le parcours Chromium sans écran utilise le pilote `scripts/lot5-guidance-drive.mjs` sur un bundle figé, successivement avec le moteur par défaut, `?paint=cpu` et `?backend=webgl`. Les trois relevés sont dans `output/lot5-final/`. Le contrôle de compatibilité de l’archive v50 retrouve les 988 routes de la v49 hors document d’entrée.

La publication v50 a abouti. Sur le Site public, Chromium a ouvert Smoky, sauté du premier au dernier de ses trois chapitres puis mesuré les deux pommettes depuis Styles, sans erreur de page. [Ouvrir la version publiée](https://makeup-lab-3d.jewoc.chatgpt.site/?step=styles)

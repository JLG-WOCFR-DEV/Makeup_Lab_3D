# Nuancier et navigation des panneaux

Le nuancier des collections, le rail des étapes sur ordinateur et les quatre boutons des panneaux mobiles utilisent la barre d’outils de Vercel UI. Les paquets React et Core sont épinglés à `0.1.0-beta.10`. Les réglages de rendu conservent DialKit. [Vercel UI](https://github.com/vercel-labs/ui)

Tab entre une fois dans chaque barre. Les flèches parcourent les boutons, Début et Fin atteignent les extrémités. Dans le nuancier, Haut et Bas suivent les colonnes réellement affichées. Entrée, Espace et le toucher utilisent l’action de sélection existante. Pendant la préparation des shaders, les teintes restent parcourables et signalent leur indisponibilité aux technologies d’assistance. Le choix de teinte attend que le moteur soit prêt. Une nouvelle page ramène le focus sur sa première teinte. Les disques de couleur mesurent 22 px et la hauteur minimale des boutons reste de 44 px.

Sur mobile, ouvrir un panneau place le focus dans son en-tête. La croix ou Échap le ramène à la commande d’origine. Si cette commande disparaît après le choix d’une teinte, le bouton actif de la barre inférieure prend le relais. Le canevas reste disponible pendant l’édition.

## Contrôles

Le pilote `scripts/swatch-navigation-drive.mjs` ouvre une étude isolée avec un rouge nude. Il parcourt les teintes sans changer le produit, en sélectionne au clavier, change de page dans la collection de sept rouges et vérifie le retour de focus. En profil mobile, il utilise également le toucher, ouvre Outils puis Calques et passe en paysage. Les essais utilisent Chromium sur ordinateur et en profil Pixel 7, ainsi que WebKit en profil iPhone 13. Les téléphones physiques et la cadence sur appareil restent à qualifier.

Le build de production passe le contrôle TypeScript. À compression gzip identique (niveau 6), le fichier JavaScript principal passe de 1 295 477 à 1 305 846 octets entre la version 12 et le build final, soit environ 10 Kio supplémentaires. Les 355 ressources référencées dans le stockage R2 sont conservées.

## Mise en ligne

La version 15 a été déployée avec la révision source Sites `e90b091b46dd8e945264a1f7c175724cd09419dd`. La page publique sert le module attendu `index-f8UxFFPP.js`. [Ouvrir l’étape Lèvres](https://makeup-lab-3d.jewoc.chatgpt.site/?step=lips)

Les deux parcours mobiles ont été rejoués sur ce domaine. En profils iPhone 13 et Pixel 7, les contrôles ont observé la préparation des shaders puis confirmé le choix effectif au pinceau, la pagination, le toucher et le retour du focus depuis Outils, Calques et Rendu. Les deux profils ont terminé sans erreur JavaScript. Les captures et résultats JSON sont dans `output/gpt-sites/2026-11-18-vercel-ui/production/`.

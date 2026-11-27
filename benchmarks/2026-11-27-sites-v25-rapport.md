# Makeup Lab 3D — publication Sites du 27 novembre 2026

La **v25** est publique depuis le 27 novembre à 18 h 30 min 53 s (heure de Paris). Sites confirme le statut `succeeded` et la politique d’accès public à la révision 2. [Makeup Lab 3D](https://makeup-lab-3d.jewoc.chatgpt.site)

- Source applicative `6c23cdc5a75f04db6d469a73cf8f60fa371f0cad` sur `main`. Quinze fichiers du studio reprennent les tutoriels pas à pas et le réglage « Zones » avec son bouton rapide.
- Commit du checkout Sites `ba376387c5576e5eba9e4fafc2cde347faefcdd9`. Archive locale SHA-256 `82f4d4e9a102b64f0420ef8b949535c3c7d62c948a5afbb0729c7ff39045b573`. [Archive Sites](/Volumes/Dev/Code/Makeup_Lab_3D/output/gpt-sites/2026-11-27-v25/site.tar.gz)
- Version sauvegardée `appgprj_6af90ebe81f881918cd70a00074e3bc8~appgver_4e1780b404fc81918a7a3ef2ac42717f`. Déploiement `appgdep_6b09be39580481918a64f937c530a61c`.

## Build et compatibilité

TypeScript et Vite passent via Portly (`tmp_2dc42ef6`). Le point d’entrée produit est `/assets/index-CDGV7cAz.js`. Vite signale un bundle principal de 2,59 Mo minifiés, 763 ko gzip. Les 19 tests ciblés sur les tutoriels, les contours et les aides du rail passent (`tmp_9b209956`).

Les 525 routes de la v24 hors point d’entrée conservent les mêmes entrées dans les deux archives (`tmp_87875a8d`). Elles incluent les 16 fichiers propres au build v24 sous `assets/`, les 355 objets R2 historiques et les 94 jumeaux sans perte. Le Worker, son manifeste d’hébergement et le chargeur WebP restent identiques. La publication réutilise les objets R2 existants.

Les 525 routes conservées répondent 200 sur le Site publié (`tmp_0e389723`). Les 76 fichiers embarqués ont la même taille et la même empreinte après téléchargement. Les 449 autres routes ont été contrôlées avec HEAD. [Vérification des routes](/Volumes/Dev/Code/Makeup_Lab_3D/output/gpt-sites/2026-11-27-v25/compat-production.json)

## Recette en production

Chrome for Testing, profil vierge, bureau 1440 × 900, WebGPU. Le parcours Portly `tmp_d2378264` charge le nouveau point d’entrée sans erreur console, erreur de page ni réponse HTTP d’erreur. Le profil de recette est isolé de l’onglet et de l’étude IndexedDB de l’utilisateur. [Résultat de la recette](/Volumes/Dev/Code/Makeup_Lab_3D/output/gpt-sites/2026-11-27-v25/production.json)

- Le tutoriel Teint s’ouvre sur « Pas 1 sur 6 ». « Suivant » affiche le deuxième pas. Échap ferme la boîte de dialogue et rend le focus au bouton d’ouverture. [Capture du tutoriel](/Volumes/Dev/Code/Makeup_Lab_3D/output/gpt-sites/2026-11-27-v25/tutoriel.png)
- Le réglage DialKit « Toutes les zones » affiche des contours pointillés autour des yeux, des joues et de la bouche. Le rendu change de 3 801 pixels avec un seuil de 2 niveaux par canal. La désactivation restaure l’image initiale au pixel près. [Pointillés actifs](/Volumes/Dev/Code/Makeup_Lab_3D/output/gpt-sites/2026-11-27-v25/zones-on.png)
- Avec l’exemple Soft glam, le bouton rapide apparait à l’étape Teint. Il active le mode « Zones du produit en main », mémorise ce choix et expose l’état actif via `aria-pressed`.

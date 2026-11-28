# Makeup Lab 3D — publication Sites v28 du 28 novembre 2026

La **v28** est publique depuis 20 h 04 min 38 s (Europe/Paris). Sites confirme le succès du déploiement `appgdep_6b0b25b1e83c81918a57d7c1dde6b20c` et l’accès public à la révision 2. [Makeup Lab 3D](https://makeup-lab-3d.jewoc.chatgpt.site)

## Source et compatibilité

- Source applicative `3c9164d3304b9fcb06764e8ad81fa65a857a0def` sur `main`, extraite avec `git archive` dans un dossier temporaire. Le build intègre les paillettes et nacres, le ménisque lacrymal, la diffusion selon la courbure, le conseil de forme des yeux issu des recettes draft16 et la suite du découpage du studio. Le banc d’étagère et l’étude UV1 s’exécutent hors du Site.
- TypeScript et Vite passent via Portly (`tmp_e7f7b930`). Le nouveau point d’entrée est `/assets/index-B_e98Xhz.js` (1,95 Mo minifiés, 617 ko gzip). Les 29 tests ciblés passent sur l’extraction (`tmp_e16bb3a6`).
- Commit du checkout Sites `e0eafde941a760a84036e5543b01c661ce9a92d6`. Version enregistrée `appgprj_6af90ebe81f881918cd70a00074e3bc8~appgver_dd3908ca84ec81919826c544f9c5a912`. L’archive locale porte le SHA-256 `f47b0875ba88184c0c420c6d0ef8f2c35bbfa35dc0ffb1ceacd151c85e8a5cce`. [Archive Sites](/Volumes/Dev/Code/Makeup_Lab_3D/output/gpt-sites/2026-11-28-v28/site.tar.gz)
- Les comparaisons avant empaquetage et avant publication (`tmp_75ef1c7a`, `tmp_66feef84`) confirment la conservation à l’identique des 589 fichiers de la v27 hors HTML d’entrée. Cela inclut `/assets/index-2V8mGsP_.js`, ses chunks, les 355 objets R2 historiques et les 94 jumeaux sans perte. Les clés R2, le manifeste d’hébergement, le code du Worker et le chargeur WebP `avatar-hair.ts` restent identiques. [Comparaison des manifestes](/Volumes/Dev/Code/Makeup_Lab_3D/output/gpt-sites/2026-11-28-v28/compat-local.json)

## Essayage photo

Les huit fichiers de la v27 restent servis sous `/assets/photo-tryon/`, dont Face Landmarker float16/1, MediaPipe Tasks Vision 1.2.2, leur licence et leur notice. Le build réutilise les fichiers préparés pour la v27. Le SHA-256 du modèle est `64184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff`. Les deux binaires sont servis en `application/wasm`.

## Recette en production

- Les 589 routes conservées répondent HTTP 200 (`tmp_1d45c2f7`). Les 140 fichiers embarqués ont la même taille et le même SHA-256, y compris les huit fichiers photo. Les 449 routes R2 répondent à HEAD et les tailles correspondent là où la réponse expose `Content-Length` (368 réponses). Un GLB historique et un WebP jumeau ont aussi été téléchargés et vérifiés par SHA-256. [Vérification des routes](/Volumes/Dev/Code/Makeup_Lab_3D/output/gpt-sites/2026-11-28-v28/compat-production.json)
- Chrome for Testing headless, profil vierge, bureau 1 440 × 900 et moteur WebGPU (`tmp_ea3e0057`). La page et le nouveau bundle répondent HTTP 200. Les 13 boutons du rail sont empilés à gauche du studio. Le tutoriel Teint passe de « Pas 1 sur 6 » à « Pas 2 sur 6 » et Échap rend le focus. « Mes looks » s’ouvre et se ferme. [Résultat de la recette](/Volumes/Dev/Code/Makeup_Lab_3D/output/gpt-sites/2026-11-28-v28/production.json)
- Sur Soft glam (156 gestes), les trois réglages sont désactivés au départ et s’activent sans erreur de console, de page ou de requête. « Paillettes et nacres » est dans Rendu → Pigments. « Ménisque lacrymal » et « Diffusion selon la courbure » sont dans Visage → Yeux et Visage → Peau.
- Le dialogue Photo affiche « Maquillage posé sur la photo. » avec un portrait synthétique local. TensorFlow Lite émet son message informatif XNNPACK au niveau erreur.

Le profil de recette est isolé de l’onglet et de l’étude IndexedDB de l’utilisateur. Le serveur studio du port 5194 est resté en service.

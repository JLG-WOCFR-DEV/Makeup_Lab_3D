# GPT Site — finition du 16 novembre 2026

Site existant : https://makeup-lab-3d.jewoc.chatgpt.site
Projet : `appgprj_6af90ebe81f881918cd70a00074e3bc8`.

La version 7 regroupe la finition v0.17 du front et du nez, l’estompe du film sec, le contact de mascara, les recettes draft5 et l’interface allégée. Le niveau graphique et les FPS sont à gauche d’annuler/rétablir ; l’aide de Teintes explique l’ajout à la trousse. Voir `2026-11-16-finition-studio-rapport.md` et les rapports spécialisés.

## Source et archive

Checkout dédié : `output/gpt-sites/makeup-lab-3d`.
Commit du Site : `437db04bd5062bf113cc5da9ea4a649edfaf5406`.
Version sauvegardée : `appgprj_6af90ebe81f881918cd70a00074e3bc8~appgver_9780af3204788191b2931a930d1745e5`.
Archive : `output/gpt-sites/2026-11-16-finition/site.tar.gz`.
SHA-256 retourné à la sauvegarde : `97da276fc573d753333e0ba7b80c5d19888e152a4e0ae565b076b2f878e814a6`.
Taille retournée : 15 687 680 octets, deux fichiers de déploiement.

Le helper Sites a ouvert le dépôt, créé le commit dédié, poussé et empaqueté. Le dépôt racine n’a reçu ni commit ni push. Les 236 fichiers source applicatifs contrôlés correspondent à la source locale, hors les deux adaptations d’assets propres au Site. Le chargeur de cheveux WebP publié reste conservé.

Le build produit 16 fichiers et conserve 362 entrées antérieures, dont les 355 objets R2 existants. Tous les chunks du Site version 6 restent disponibles pour ses onglets déjà ouverts. Les copies intégrées des versions plus anciennes sont retirées pour borner la taille du Worker. Aucun nouvel asset Epic n’est envoyé.

## Vérification locale

TypeScript et build de production réussis. Recette navigateur du build final : bureau 1440 × 900 et mobile 390 × 844, WebGPU, profils vierges, aucune erreur navigateur ni ressource absente.

- Étape Teint sans produit : aide visible ; un ajout réel fait apparaître le produit et ses outils.
- Textes retirés absents ; une seule indication FPS, à gauche d’annuler ; bouton graphique ouvrant Rendu.
- Six styles présents ; douze produits Soft glam disponibles sans refus de capacité.
- Dix-sept coiffures, chargement d’Afro compressé réussi.
- Quatre onglets mobiles et accès aux six styles.

Les preuves sont dans `output/gpt-sites/2026-11-16-finition/`. Les scripts utilisent leur propre profil et ne touchent pas à l’étude courante. La recette du site en ligne est décrite ci-dessous.

## Publication

Déploiement `appgdep_6afae51cc5b08191958ad5177f518965` : **succeeded**, 16 novembre 2026 à 12 h 12 min 44 s (Europe/Paris). La version 7 est publiée à l’adresse ci-dessus, avec le même accès public. Aucun changement d’audience.

L’onglet de travail de l’utilisateur n’est pas rechargé automatiquement : sa peinture peut ne pas être enregistrée. Pour prendre le nouveau code, enregistrer l’étude puis recharger cet onglet.

## Recette en production

Job Portly `tmp_3ed62397` réussi sur l’URL publiée : aide de Teintes, ajout réel, outils, barre graphique/FPS et ouverture Rendu vérifiés sur ordinateur et mobile. Six styles, douze produits Soft glam prêts, dix-sept coiffures et chargement Afro vérifiés. **Zéro erreur navigateur et zéro ressource manquante**.

Captures et rapports : `output/gpt-sites/2026-11-16-finition/production/`. Le test a fermé ses navigateurs isolés ; aucun rechargement de l’onglet utilisateur.

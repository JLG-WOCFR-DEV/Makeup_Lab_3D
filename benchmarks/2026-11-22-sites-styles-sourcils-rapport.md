# GPT Site — styles, sourcils et bijoux, 22 novembre 2026

Le build issu de `7afd955029e3deccd856f40cad468ef56693d967` (branche `codex/trousse-pinceaux-3d`) reprend la file des appuis, la peau périphérique v2 (MakeupLook v0.20), la queue des sourcils (v0.21, masque v8), les quatre recettes draft8 et le fard noir mat. Il inclut le dialogue « Tout effacer… », la gravité et le contact des pendantes (`jewelry-pendulum-v5`, `jewelry-contact-v4`), Three 0.187.0, Vite 8.3.6 et DialKit 2.2.0.

## Source et archive

La version 18 était publique avant cette intervention. Son déploiement `appgdep_6afe3832b0c08191a98bd4ea5046a7e4` correspond au commit Sites `1f702165f45d70b6da01ffbfa1787e5948305e94` et au Worker de `output/gpt-sites/2026-11-19-simulation/site-ombres.tar.gz`. La version 19 est issue du checkout dédié, préparé avec le helper Sites. Le dépôt principal n’a reçu aucun commit ni push.

- Commit Sites `a09c79b5d1c47dfaaa407d0d088c894d8052805c`.
- Version sauvegardée `appgprj_6af90ebe81f881918cd70a00074e3bc8~appgver_160c50654f248191b68135a3fbaca33e` (19).
- Archive locale `output/gpt-sites/2026-11-22-styles-sourcils/site.tar.gz`.
- SHA-256 du fichier local `c89b526fdcc244205edcb7c4b17a5dd7258e07e475806dd24bce318214720120`.
- SHA-256 retourné par Sites pour son tar `6752c65a164354c54f341331a01fccca468d2e3a55ef8fc65e1b654cb06d9721`, 21 309 440 octets et deux fichiers de déploiement.

Le build produit 28 fichiers et conserve les 27 fichiers sous `assets/` de la v18, dont 16 ne sont référencés que par le build précédent. Les 355 références R2 gardent les mêmes clés, empreintes, tailles et types. Le chargeur de coiffures WebP du Site est identique à celui de la v18.

## Sourcils

Le manifeste d’hébergement contient les neuf ajustements v1, déjà présents dans R2. Les précédentes mises à jour ont réutilisé ces fichiers. Aucun nouvel asset Epic n’a été téléversé. Pour ces neuf visages, le Worker répond 204 à une demande de manifeste v3 absent lorsque le manifeste v1 correspondant existe. Le chargeur du commit source reçoit une réponse sans JSON et charge le manifeste v1, ses positions vérifiées, le GLB et les atlas. La queue du masque v8 est disponible et les sourcils des neuf visages gardent la géométrie v1 en ligne. La racine rapprochée de la peau et l’allongement de 25 % de la v3 restent disponibles avec les assets du studio local.

## Vérification locale

TypeScript et build de production réussis (Portly `tmp_f1dbd73a`, puis build final `tmp_22ecb8a9`). Les 109 tests ciblés passent (15 fichiers, Portly `tmp_1d838f05`) sur les appuis, le rendu, la peau, le masque et le coiffage des sourcils, les bijoux, la capacité, les projets et le catalogue. Vite signale la taille du bundle principal, 5,35 Mo minifiés et 1,33 Mo gzip.

La recette du Worker final utilise Chrome WebGPU en profils vierges, sur bureau (1440 × 900) et mobile tactile émulé (390 × 844). Les 27 fichiers v18 répondent sous leur URL d’origine et leur SHA-256 correspond. Les six cartes de style sont présentes dans les deux tailles. Les six exemples ont été rejoués sur bureau et Smoky sur mobile. Les contrôles ont vérifié sur les deux tailles l’avertissement, Échap, « Garder mon maquillage », le retour du focus et la confirmation qui efface les 211 gestes du Smoky. Le modèle chaîne et perle a été posé au lobe gauche. Les sourcils Naturels de Neutre et l’atlas WebP de la coiffure Bob se chargent. Zéro erreur navigateur et zéro ressource manquante sur le parcours final des contrôles (Portly `tmp_a4522152`).

## Publication

Déploiement `appgdep_6b02c182db208191b9aa7f00486f26f9` **succeeded** le 22 novembre 2026 à 11 h 18 min 59 s (Europe/Paris). La version **19** est publique sur l’URL existante, avec le même accès public. [Makeup Lab 3D](https://makeup-lab-3d.jewoc.chatgpt.site)

La vérification HTTP en production confirme le nouveau bundle et les neuf réponses 204 pour le manifeste v3 optionnel, suivies de neuf manifestes v1 HTTP 200 comportant chacun six styles. Les navigateurs de recette ont leur propre stockage. Aucun onglet utilisateur n’a été rechargé.

## Recette en production

Le lot Portly `tmp_724568d2` réussit sur Chrome WebGPU, en deux profils vierges séparés (bureau 1440 × 900 et mobile tactile émulé 390 × 844). Les six exemples sont rejoués dans chaque profil. Le journal affiche 48 gestes pour Clean girl, 211 pour Smoky classique, 129 pour Old Hollywood, 56 pour Latte, 156 pour Soft glam et 172 pour Douyin. Ces exemples restent des journaux v0.18. Les quatre entrées de navigation mobile sont présentes.

Le dialogue « Tout effacer… » garde 211 gestes après Échap ou « Garder mon maquillage », restitue le focus au déclencheur et ramène le compteur à zéro après confirmation. Les deux profils chargent l’ajustement v1 des sourcils Naturels de Neutre, l’atlas WebP de Bob et affichent la pendante chaîne et perle au lobe gauche. Les 27 fichiers v18 ont été téléchargés sous leurs URL d’origine et leurs SHA-256 correspondent. **Zéro erreur navigateur et zéro ressource manquante** dans les deux parcours.

Captures et rapports dans `output/gpt-sites/2026-11-22-styles-sourcils/production/` et `output/gpt-sites/2026-11-22-styles-sourcils/local-controls/`.

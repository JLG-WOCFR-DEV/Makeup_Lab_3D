# Sydney — correction sur la photographie fournie

La capture de l’utilisateur montrait le préréglage sur **Tuya**. La première version ne choisissait pas de personnage de départ : ses petits déplacements ne pouvaient pas remplacer les proportions et la texture de cette base. La correction associe explicitement Sydney à **Vivian**, reprend les proportions sur la référence fournie et ajoute une coiffure dédiée. **Le résultat reste une approximation, pas un sosie fidèle ni une reconstruction 3D de la personne.**

## Sélection et compatibilité

- `portrait-bases-v2` ajoute Sydney → Vivian au mécanisme asynchrone existant. Le chargement de Vivian doit réussir avant la forme et les préférences. Un portrait dont la forme est placée sur une autre base est affiché « Personnalisé ».
- `face-portraits-v5` utilise `FACE_INSPIRATIONS_V2`. `FACE_PORTRAITS_V4` et `FACE_INSPIRATIONS_V1` restent disponibles ; les quatre portraits fictifs V3 et Scarlett V1 sont identiques.
- Les 26 champs de `local-face-shape-v3` et leurs gains ne changent pas. Les anciennes études conservent leurs valeurs ; seule une nouvelle sélection explicite applique la correction.
- `portrait-appearance-v4` associe `long-side-waves`, `beige-blond`, sourcils `full`/`brown`, iris `grey`. Les préférences restent séparées du profil et du MakeupLook. Le modèle de fibres choisi reste conservé.
- Le bouton de réapplication ne remplace ni le personnage ni la forme. Historique et import ne réappliquent pas l’apparence.

## Préparation locale du visage

La photographie a été copiée dans `output/sydney-reference/`, hors git, puis analysée localement par le Face Landmarker déjà installé. Aucun envoi extérieur ni téléchargement de modèle supplémentaire. `sydney-reference-fit.html`, `export-portrait-fit.ts` et `fit-sydney-reference.py` conservent cette préparation reproductible.

L’ajustement minimise une projection de repères sur les champs v3, avec caméra orthographique approximative, régularisation de la profondeur et poids réduits pour les zones masquées par les cheveux. La fente des lèvres est partiellement refermée dans la cible pour ne pas interpréter l’expression comme une épaisseur de lèvre. Les profondeurs, l’asymétrie, l’expression et les détails anatomiques ne sont pas reconstruits par cette méthode.

Neuf bases ont été calculées, puis Neutre, Vivian et Ada comparées dans le même rendu. Vivian a été retenue visuellement. L’erreur de projection n’est **pas** un score de ressemblance. Le relief des paupières a été ajusté manuellement dans les champs existants. La peau demeure la texture native de Vivian ; aucune photo n’est projetée sur son albédo.

## Coiffure ajoutée

`long-side-waves-v4` est une sculpture locale des cartes Epic `long-straight.glb` déjà installées : raie décalée, balayage latéral, longueurs frontales prolongées par bande connectée et grandes ondulations. Les bandes de nuque conservent leur côté ; les déplacements opposés des deux bords d’une bande avaient produit des croisements dans les essais intermédiaires, écartés du manifeste courant.

- Fichier final : `long-side-waves-v4.glb`, 2 051 844 octets, 34 790 triangles.
- Atlas Attribute et Tangent partagés avec Long Straight, inchangés, linéaires et `flipY=false`.
- 16 coiffures portées, plus « Sans cheveux » ; nouvelle vignette cadrée pour montrer les longueurs.
- Les 15 anciennes entrées, leurs fichiers et leurs vignettes sont conservés. Les essais de la nouvelle coupe restent des fichiers distincts non référencés. Aucun asset Epic ou dérivé n’est versionné.
- Animation du style par le chemin existant, amplitude de référence 2,3 mm, racines au scalp fixes. Les tests lisent maintenant le nom du GLB dans le manifeste, afin de vérifier réellement les fichiers versionnés servis.
- Le petit manifeste de coiffures est relu avec `cache: no-store`. Une copie ancienne en cache a effectivement masqué la nouvelle entrée pendant le contrôle navigateur. Les grands assets restent mis en cache normalement.

La coupe suit les grandes caractéristiques de la référence ; la répartition des mèches, leur couleur et leurs boucles ne sont pas identiques à la photo. Les longueurs peuvent dépasser le buste tronqué déjà présent dans le studio ; aucun corps complet n’a été ajouté.

## Vérifications

- 191 tests ciblés réussis : morphologie sur les neuf avatars, apparence, sélection, bibliothèque, préférences, matière et mouvement des cheveux.
- 18 tests de mouvement relancés sur le fichier final : racines immobiles, pointes mobiles à moins de 3 mm, UV inchangés, raycast et bornes de mouvement conservés.
- `verify-hair-assets.mjs --check` : hashes, triangles, UV, tangentes et 17 vignettes valides, sans réécrire le manifeste.
- `npm run build` réussi ; TypeScript des deux harness d’inspirations et de l’outil de projection également vérifié. Avertissement de taille de bundle préexistant.
- React Doctor local, sans API de score : aucune erreur, 51 avertissements sur l’ensemble du travail partagé. Ce décompte porte aussi sur les modifications concurrentes ; ce n’est pas un audit limité à cette correction.
- Preuve isolée `sydney-reference-proof.ts` : départ Tuya/V1, sélection asynchrone Sydney/V2 → Vivian, captures de face/trois quarts/longueurs, historique de forme, aller-retour `.makeup`, choix manuels conservés et hashes du look/champs/réserve inchangés. Aucune lecture ou écriture IndexedDB.
- Parcours du vrai sélecteur React : sélection de Sydney depuis Neutre, résultat Vivian / Longues ondulations / sourcils fournis / iris gris, sans erreur de chargement.

| Rendu | Peinture | Résultat |
| --- | --- | --- |
| WebGPU | Compute GPU | Réussi, aucun champ modifié |
| WebGPU | Référence CPU | Réussi, aucun champ modifié |
| WebGL2 | Référence CPU | Réussi, aucun champ modifié |

Les trois comptes rendus sont aussi conservés dans `2026-11-04-sydney-reference-mesures.json`. Leurs assertions portent sur l’intégration et la conservation des données, pas sur la ressemblance.

Les captures et comptes rendus détaillés sont dans `output/sydney-reference/`. Pour utiliser la correction dans une étude existante : recharger l’application, puis sélectionner à nouveau **Sydney Sweeney · 2026 — inspiration** dans « Modifier le visage ». Le simple rechargement ne remplace pas la forme sauvegardée.

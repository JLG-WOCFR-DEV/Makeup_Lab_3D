# Cils : séparation des brins et épaisseur — 3 novembre 2026

## Résultat visuel

Les plaques noires irrégulières des cartes Epic sont remplacées par des brins en volume. La première proposition a été jugée trop fine par l’utilisateur. Le réglage final `eyelash-fibres-v3` conserve davantage d’épaisseur sur le corps du cil et effile surtout la pointe ; v2 reste disponible dans le code pour comparaison.

Les références photographiques sont les [cils nus/maquillés de Maybelline](https://www.maybelline.com/eye-makeup/mascara/lash-sensational-firework-washable-mascara) et les [faux cils légers Ardell Naked 420](https://ardellshop.com/products/naked-lashes-420-4-pairs). La cible est une frange naturelle plus présente, sans reprendre l’effet de plaques ni ajouter une bande de faux cils. Les valeurs sont des choix de rendu ; elles ne sont pas des mesures extraites des photos. [Kerbiriou et al., 2024](https://doi.org/10.1111/cgf.15040) souligne notamment l’importance d’ajuster conjointement épaisseur, albédo et effet du flou photographique.

## Implémentation

Voir [EYELASH_DETAIL_MODEL.md](../EYELASH_DETAIL_MODEL.md). Les 211 cartes sources guident 303 brins : 184 en haut et 119 en bas, deux yeux réunis. Le maillage comporte 32 724 triangles, contre 1 722 triangles de cartes auparavant. Des sections triangulaires à normales lissées conservent une courbe de 18 segments tout en réduisant le coût de déformation par rapport au premier essai à cinq côtés.

La texture Epic sert à la couleur, plus au découpage de la silhouette. `makeupUV` garde les îlots et les bornes neutres ; `lashAtlasUV` reste distinct du guidage racine/pointe. Les racines du coiffage restent fixes. Le raycast natif vise seulement les brins, uniquement pour le mascara. Assets, champs physiques et format de projet inchangés.

## Validation

- Build de production et TypeScript réussis.
- **33 tests ciblés réussis** : 18 sur les neuf profils de cils, 11 sur le coiffage historique, 4 sur les surfaces étendues.
- Déterminisme, diamètre borné, corps plein à mi-longueur, pointes fines, sources et mapping inchangés.
- Morphologie et retour neutre exacts ; coiffage, racines fixes et avant/après exacts.
- Banc figé `scripts/build-eyelash-detail-proof.mjs` : vues de face, oblique et portrait, comparaison avec les cartes historiques, dépôt de mascara par événements de pointeur, annuler/rétablir et archive `.makeup` en mémoire.
- WebGPU compute, CPU sur WebGPU et CPU sur WebGL2 : dépôt réel réussi, champs et géométrie restaurés exactement par l’historique et le projet, retour neutre exact, aucune erreur navigateur/GPU.

Les premiers essais ont dépassé le délai des tests en incluant la préparation des champs de morphologie dans les assertions. La géométrie a été allégée et la préparation placée dans le hook de fixture, comme les tests de morphologie existants. Aucun timeout n’a été augmenté et les assertions de restauration restent bit à bit. Un premier parcours CPU n’avait pas sélectionné à nouveau le produit après le chargement de la trousse ; le banc le fait désormais explicitement, comme le parcours utilisateur.

Les résultats navigateur finaux sont conservés dans `2026-11-03-cils-finesse-mesures.json`, les captures dans `output/eyelash-detail/qualified-*-*.png`. Le banc utilise une origine distincte et n’accède pas à IndexedDB. L’étude principale n’a pas été modifiée.

## Limites

Ce sont des brins reconstruits à partir des guides de cartes, pas les courbes individuelles originales du groom Unreal. Leur longueur et leur implantation restent celles de ces guides ; aucune calibration par photo de l’utilisateur ni simulation de faux cils n’est ajoutée. La tenue individuelle du gel/mascara fait l’objet du travail parallèle sur le goupillon. Aucun objectif de FPS ou validation du P0 n’est déduit de ce lot. La suite globale n’a pas été relancée ; ses échecs antérieurs ne sont pas déclarés résolus. Aucun commit ni push.

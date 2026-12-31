# OP-34 · Pupilles sensibles à la lumière (30 décembre 2026)

En passant d'une ambiance sombre au plein soleil, les deux pupilles se resserrent progressivement. Modèle `eye-pupil-v1`, éteint par défaut. Aucune image n'a été regardée.

**Où** : réglages de rendu, mode Avancé, « Yeux · Pupilles sensibles à la lumière ». Préférence gardée hors look et hors projet.

## Ce qui change

- **Le diamètre vient de l'éclairage**, pas de la caméra. Chaque lumière du studio reçoit un niveau réel en lux ; la taille suit la formule de Stanley et Davies (1995). Ces lux sont des estimations par ambiance, pas des mesures.
- **Le mouvement** : court délai (0,22 s), fermeture vive, ouverture lente.
- **L'iris** : son bord reste fixe, les fibres se resserrent ou s'étirent entre lui et la pupille.
- **Le flash de téléphone ne ferme pas les pupilles** : il est plus court que le réflexe.
- Vignettes d'éclairage et images exportées prennent la taille définitive, sans attendre. Une photo ou une vidéo garde celle de l'instant.

## Contrôles

`node scripts/eye-pupil-drive.mjs`, ajouté à la recette complète, et `tests/eye-pupil.test.ts`. Les diamètres sont lus dans l'image rendue, sur les deux yeux.

| Contrôle | État |
|---|---|
| Diamètres : soirée 4,24 mm, softbox 2,84 mm, plein soleil 2,18 mm | validé, à 0,12 mm près environ (limite 0,25) |
| Yeux égaux, bord de l'iris fixe | validé, bord 0/255 |
| Exposition de la caméra ±1,5 IL | validé, sans effet |
| Regard de biais avec les caustiques | validé |
| Aller-retour (Neutre) | validé : fermeture 2,0 s, ouverture 7,2 s, puis le rendu se met au repos |
| Éteint : comparé à l'ancien code et au retour | validé, 0/255 |
| Visages et peinture : Neutre et Zuri en GPU, Neutre en CPU | validé |
| Essai 11 de la [revue à l'aveugle](2026-12-30-revue-aveugle-rapport.md) | validé |
| Budget | validé : JS initial 692 334 o, total 1 836 482 o, 29 pipelines au chargement |
| Recette rapide | validé : 10 contrôles sur 11 au premier passage ; le onzième, le lint, relancé seul après correction du script de contrôle des cheveux |
| Recette complète | non exécuté |
| Les sept autres visages en rendu | validé ([neuf visages](2026-12-30-neuf-visages-rapport.md)) |
| Coût (`PART=cost`) | **non exécuté** : charge du Mac au-dessus de 90, il faut moins de 4 |
| Avis sur l'image | non exécuté |

## Limites

- Allumer ou éteindre le réglage reconstruit le shader des yeux : environ 8 pipelines par bascule. Rien n'est ajouté au démarrage.
- La lecture du diamètre a été corrigée plusieurs fois pendant l'écriture du banc (cils, reflet au centre, bord sombre de l'iris). La limite de 0,25 mm n'a pas changé.

## Retour arrière

Éteindre le réglage rend l'image d'origine au bit près. Pour retirer le code : `eye-pupil.ts`, `offerIris` et `setPupil` (`eye-shading.ts`), `setEyePupil` (`avatar-surface.ts`), `syncEyePupil`, `stepPupils` et `settledPupils` (`studio.ts`).

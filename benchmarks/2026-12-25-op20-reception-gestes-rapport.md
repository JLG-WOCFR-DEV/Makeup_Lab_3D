# OP-20 · Isoler la réception des gestes (25 décembre 2026)

Demande : « oui, lance OP-20, et je valide le critère ». Aucun seuil baissé, aucune vérification retirée. Commité (`04ace1f`) et mis en ligne (`1798223915-c460`) après l'accord de l'utilisateur.

## En bref

Ce qui reçoit un appui, le retient, le met en file ou le refuse a quitté `studio.ts` (5 345 → environ 4 980 lignes) :

| Fichier | Rôle |
|---|---|
| `apps/web-studio/src/studio-gate.ts` | Tableau unique `GATE_RULES` : pour chaque attente, l'appui est posé, mis en file, retenu ou refusé |
| `apps/web-studio/src/press-intake.ts` | Réception d'un appui jusqu'au dépôt : attentes, file, stabilisateur, tapes. Ni rendu, ni solveur |

Les deux se testent sans navigateur (`tests/press-intake.test.ts`, `tests/studio-mirror-zone.test.ts`). Le format des études ne change pas.

## Cinq défauts anciens, corrigés

Tous existaient avant ce lot, donc aussi dans la version en ligne jusqu'à `1798206328-ae49`.

| Défaut | Effet |
|---|---|
| Symétrie sur une zone pas encore préparée : deux remplacements de moteur à la fois | Un geste sans son calque ; **l'étude ne se rouvrait plus** (« Calque absent du GPU ») |
| Trait posé sur un moteur en cours de remplacement | Le visage affiché et l'étude enregistrée différaient |
| Reflet en retard glissé au milieu du trait en cours | La fin du trait n'était pas peinte (jusqu'à 12 % d'écart) |
| Au doigt, tape suivie aussitôt d'un trait au même endroit | Le début du trait, ou tout le trait, était perdu |
| Appui pendant le tracé du guide de liner, ou quand une zone et des shaders se préparent ensemble | Mêlé au tracé, ou refusé sans un mot. Il attend maintenant son tour |

Chaque correction a son test, qui échoue si on la retire. Dans le vrai studio, l'ancienne version commençait le trait après une tape à 8,28 mm du doigt ; la nouvelle, à 0,00 mm.

## Contrôles

| Contrôle | État |
|---|---|
| Ancien et nouveau code comparés : 21 000 suites de gestes au hasard, 62 837 traits | validé : aucune différence inexpliquée ; 3 059 suites écartées, car elles touchent les défauts ci-dessus |
| Symétrie et zones dans le navigateur (`mirror-zone-drive`) | validé : 0,000 % d'écart entre l'étude et le visage |
| Stabilisateur : bureau, CPU, mobile | validé |
| Traits au démarrage : bureau et mobile (8 cas) | validé |
| Guide de liner, parcours complet, bureau | validé |
| Annuler à deux doigts, rétablir à trois | validé |
| Appui tenu, brouillon, interruption, mobile OP-09 | validé |
| Types, lint, format, validateurs | validé |
| Tests rapides (976) | validé : 973 verts sous charge ; les 3 autres avaient dépassé leur temps et passent, seuils inchangés, une fois le Mac calmé |
| Tests lents | validé (3 fichiers repris par la recette, Mac chargé) |
| Démarrage, accueil, galerie, réglages, accessibilité, mise en page : bureau et mobile | validé |
| Budget | validé : 670 331 o au démarrage pour 800 000, 1 771 830 o au total pour 1 940 000, 42 pipelines pour 42 |
| Parité Rust | validé : 248 678 o pour 250 000 ; la recette l'avait arrêtée à 15 minutes sous charge, elle passe seule en 61 s |
| Cheveux, salon, exemples de styles | **non exécuté** : code non touché par ce lot |
| Vrai doigt, vrai stylet, vrai téléphone | **non exécuté** : essai OP-19 |
| Mesure de performance | **non exécuté** : charge du Mac entre 7 et 150, il faut moins de 4 |

### Scripts remis d'aplomb

- `touch-history-drive` échouait aussi sur l'ancienne version : il visait trop près d'un bouton, auquel Chrome attribuait le contact. Il vise maintenant à 28 px de tout bouton.
- `stabilizer-drive` mobile a échoué une fois sur un long trait. Le Mac surchargé retardait les mouvements : le doigt simulé restait plus de 1,2 s sur place et la pipette s'ouvrait, à raison. Cet appui est maintenant reconnu à l'heure des événements et refait ; le contrôle est inchangé.
- `recette.mjs --complete` gagne trois contrôles : stabilisateur au doigt, symétrie et zones, annuler à deux doigts.

## Critère validé

Mouvement des coupes courtes (moins de 60 mm libres) : au moins 1 % de la longueur libre. Validé par l'utilisateur, inscrit dans le [rapport OP-18](2026-12-25-op18-controles-fiables-rapport.md) et dans `hair-strands-studio-drive.mjs`.

## Retour arrière

Annuler le commit du lot suffit : aucun format, aucune préférence, aucun modèle versionné n'a changé. Les études peintes avec cette version se rouvrent dans l'ancienne.

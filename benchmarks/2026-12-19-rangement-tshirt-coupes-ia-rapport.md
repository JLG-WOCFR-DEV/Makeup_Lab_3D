# Rangement du 7 décembre : t-shirt, coupes IA, sphère de test, ASTC 8×8

Quatre travaux finis mais jamais enregistrés traînaient dans le dossier. Ils sont relus, corrigés, testés et commités.

## T-shirt `avatar-tshirt-v1`

Le buste est habillé d'un t-shirt à col rond. Réglage « Vêtement · T-shirt » à l'étape Visage, préférence `makeup-lab.tshirt.v1`, activé par défaut, hors look et projet. Option absente = buste nu (bancs et tests historiques).

| Défaut trouvé | Correction |
|---|---|
| Encolure en centimètres de MakeupNeutral, alors que les bustes sont décalés de −8,6 cm (Tuya) à +7,5 cm (Zuri) : le tissu montait sur le cou ou couvrait à peine le buste | `tshirtFit()` lit quatre points du col par UV0 et recale hauteur et largeur |
| Ne suivait pas la morphologie : la peau couverte bouge jusqu'à 1,22 cm, plus que l'épaisseur du tissu (0,3 à 0,75 cm) | Même `FaceShape` que la peau, depuis le neutre |
| Le pinceau maquillait la peau cachée | `Studio.hit()` refuse un contact sous le tissu |
| Deux pipelines de trop au démarrage (43 pour 42) | Hors pré-passe d'occlusion : 42 |
| Compté dans les triangles même sans être demandé (22 tests en échec) | Créé à la première demande |

## Coupes IA et sphère de test

- « Coupes IA (SAFE-Hair) » dans la galerie, `makeup-lab.hair-ai.v1`, désactivée par défaut. Une coupe IA mémorisée redevient visible quand l'option est réactivée ; d'ici là, le carré s'affiche.
- « Sphère de test » : `hair-probe-v1` repousse les mèches guides, `hair-probe-deform-v1` écarte les cartes. Outil d'essai, retiré en quittant la galerie, cheveux rendus au bit près.

## ASTC 8×8

`?textures=astc8x8` : essai, inactif par défaut. Les deux couleurs (peau, yeux) se chargent. Ni qualité, ni mémoire, ni durée mesurées : ne pas l'activer par défaut sans ces mesures.

## Petits bugs corrigés

- `Studio.setKit()` refusait sans rien dire quand le studio était occupé ; il lève maintenant le motif, que l'interface affiche.
- Commentaire de `playLipFinish()` remis à sa place ; deux fichiers mal formatés ; un fichier vide qui faisait échouer le lint.

## Vérifications

| Contrôle | État |
|---|---|
| `tests/avatar-tshirt.test.ts` (neuf visages, morphologie, retrait exact), `tests/hair-probe.test.ts` | validé, 8/8 |
| `scripts/avatar-tshirt-drive.mjs` : Neutre, Tuya, Zuri, sphère, ASTC, WebGPU compute | validé, 20/20 |
| Budget | validé, 792 339 / 800 000 o et 1 928 178 / 1 940 000 o gzip, 42/42 pipelines, 3 inutilisés |
| Suite complète | validé, 2 587 réussis, 1 ignoré |
| Autres visages dans le navigateur, repli CPU, téléphone | non exécuté |

## Retour arrière

T-shirt : désactiver le réglage, ou retirer `tshirt` des options par défaut d'`App.tsx`. Coupes IA et sphère : annuler leur commit. Aucun format, look ou projet n'a changé.

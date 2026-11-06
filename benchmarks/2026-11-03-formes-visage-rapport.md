# Formes des yeux, paupières et lèvres — 3 novembre 2026

## Résultat

Dans **Le rendu → Modifier le visage**, six catégories se combinent :

| Catégorie | Choix, en plus de la forme d’origine |
| --- | --- |
| Taille des yeux | Petits yeux, grands yeux |
| Forme des yeux | En amande, ronds |
| Paupières | Tombantes, petites paupières (surface mobile peu visible) |
| Relief des yeux | Globuleux, enfoncés |
| Lèvres | Fines, pulpeuses ; Naturelles retrouve le volume d’origine |
| Contour de bouche | Ronde, allongée |

Les douze variantes sont relatives à l’avatar choisi. Les catégories touchent
des paramètres distincts ; changer les lèvres conserve les yeux et inversement.
Les curseurs restent accessibles dans « Ajuster finement ». Un curseur différent
du préréglage affiche « Personnalisé ». Une sélection est annulable en une action,
indépendamment des gestes de maquillage. « Visage neutre » est aussi annulable.

## Contrat et géométrie

`local-face-shape-v2` ajoute cinq champs à la v1 : rondeur des yeux, descente de
la paupière supérieure, recouvrement du pli, relief des yeux et épaisseur des
lèvres. Les onze champs et coefficients v1 restent inchangés. Le nouveau champ
d’épaisseur donne des lèvres fines plus distinctes que le volume historique,
dont le comportement est conservé. Voir `FACE_SHAPE_MODEL.md` pour les amplitudes.

Le parseur conserve strictement les deux modèles ; il ne migre pas une lecture
v1. Les nouveaux champs à zéro donnent les mêmes positions, normales et tangentes
que la v1 équivalente, bit pour bit. Le neutre restaure les attributs importés.
Indices et UV restent inchangés. Cils, contours des yeux et sourcils suivent la
morphologie ; le maquillage et ses réserves restent indépendants.

Le projet `.makeup` v2 sauvegarde les valeurs de `faceProfile`, sans nouveau
maillage ni identifiant de préréglage. Aucun changement de MakeupLook ni du
checkpoint. Aucun appel Epic, aucun asset source modifié. Le panneau de forme
édite l’état du projet et reste distinct des préférences de rendu DialKit.

## Vérifications

| Contrôle | Résultat |
| --- | --- |
| Build de production final | Réussi ; avertissement de taille des chunks conservé |
| Typage final | Réussi |
| Première suite ciblée : forme, presets, projets, sourcils, cou/cils | 55 réussites |
| Contrôles de presets après découpage par comportement | 146 réussites, neuf avatars, 3,16 s au dernier passage |
| 12 variantes sur chacun des neuf avatars | Géométrie distincte, aucun triangle retourné |
| Cinq nouveaux champs simultanément à −1 puis +1 | Orientation, normales, tangentes et signe W conservés |
| UV et retour au neutre | Identiques bit pour bit |
| WebGPU compute / CPU sur WebGPU / CPU sur WebGL2 | Trois parcours réussis, aucune erreur GPU |
| Historique de forme | Annuler/rétablir exact, indépendant du maquillage |
| `.makeup` | V1 et v2 du profil relus ; nouveaux champs restaurés sans perte du maquillage |
| Changement d’avatar | Profil et champs conservés sur Asha puis le canonique |
| Interface réelle | Combinaison amande/tombantes/pulpeuses, annulation de la dernière sélection, réglage clavier Personnalisé, remise au neutre |
| Mobile 375 × 812 | Panneau de 330 px, six contrôles de 330 × 44 px, aucun débordement horizontal |
| React Doctor 0.9.14 local, sans score distant | 0 erreur, aucun signal sur FaceEditor ; 11 autres avertissements conservés |

Les tests de géométrie regroupaient initialement tous les essais d’un visage dans
un seul cas. Deux cas ont dépassé les 5 secondes sous charge. Ils sont
désormais séparés par variante, avec préparation commune et comparaison des
tableaux via `sameBits()` ; aucun délai ni seuil n’a été augmenté. Une erreur de
typage transitoire dans `LightingZoom.tsx`, modifié en parallèle, a été corrigée
par cette autre session avant le dernier contrôle ; ce fichier n’a pas été édité
pour la présente tâche. La suite entière du dépôt n’a pas été exécutée.

Le harness `scripts/face-presets-proof.html` utilise une étude synthétique de
20 gestes, sans accès IndexedDB ni préférences. Il capture chaque variante,
compare les hashes des champs/journal, puis contrôle historique, archive et
changements d’avatar. La vraie interface est testée depuis une copie du build
sur une origine distincte. L’étude enregistrée de l’utilisateur reste intacte.

Mesures : `2026-11-03-formes-visage-mesures.json`. Captures locales :
`output/formes-2026-11-03/shapes-webgpu-eyes.png` et `shapes-webgpu-mouth.png`.
Les libellés ont ensuite été raccourcis pour le mobile, sans changer les valeurs
des formes. Les serveurs et onglets de preuve sont fermés après vérification.

## Limites

Déformation locale symétrique, sans nouvelle identité DNA, rig ou textures Epic.
Le recouvrement et la courbure des paupières sont approximatifs ; les préréglages
ne constituent pas une classification ou une simulation anatomique clinique.
Le mapping du maquillage reste expérimental. Les contrôles d’orientation des
triangles ne prouvent pas l’absence d’intersection pour toutes les combinaisons
arbitraires des seize curseurs, notamment aux extrêmes des anciens paramètres.
Les coiffures ne sont pas refittées par cette modification. Pas de qualification
1080p ou de performance globale ajoutée.

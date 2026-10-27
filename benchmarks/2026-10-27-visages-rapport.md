# Visages MetaHuman — 27 octobre 2026

Demande : proposer d’autres visages, plus soignés que MakeupNeutral, et un choix de visage dans le studio. L’utilisateur a autorisé le 26 octobre les requêtes Epic rig/textures pour de nouveaux visages ; `pipeline/metahuman/cloud-request-status.json` (`preset_faces_authorization`) conserve la réponse. Aucune condition contractuelle n’a été affichée ni acceptée par l’agent.

## Choix des presets

UE 5.8.4 installe 29 presets `MetaHumanCharacter` (`pipeline/metahuman/presets-inspection.json`), tous sans textures haute résolution. Aucune vignette exploitable n’étant exportable sans rendu Unreal, quatre presets ont été choisis à l’aveugle sur la carnation déclarée (`skin_settings.u` 0,21 à 0,95) : Vivian, Aoi, Lani, Zuri. Les rendus montrent deux visages jeunes (Vivian, Zuri) et deux visages âgés (Aoi, Lani), utiles pour une peau mature. Le pipeline est maintenant automatisé : un autre preset s’ajoute en rejouant la chaîne avec son nom.

## Chaîne

Voir la section « Visages presets » de `pipeline/metahuman/README.md`. Points notables :

- **Export DCC et mémoire.** L’export écrit toutes les cartes, corps compris. Son empreinte dépasse 9 Go puis augmente ; les jobs `portly temp` sont arrêtés (code 143) par la limite **globale** de 6 Go, car ils relèvent du groupe « Temporary » et non du projet. Relever la limite du projet (16 Go, puis désactivée) n’a donc rien changé ; elle a été remise sur `inherit`. Avec l’accord de l’utilisateur, les 4 exports DCC ont été lancés directement, l’un après l’autre, bornés à 30 min. Les autres étapes sont restées sous Portly ; la limite globale n’a pas été modifiée.
- **UV1 par UV0.** Les quatre têtes ont 59 426 triangles et exactement les mêmes points UV0 que MakeupNeutral. L’import glTF peut toutefois séparer quelques sommets (30 631 à 30 634), et l’export peut trianguler ou ordonner autrement les mêmes quads : chez Lani, 63 150 coins sur 178 278 n’ont pas le même UV0 que la référence au même indice. Le transfert apparie donc chaque coin par slot et UV0, et exige que les ensembles de points UV0 soient identiques. Comme pour la projection d’origine, un triangle n’est maquillable que si ses trois sommets sont projetés : les quatre visages ont exactement 113 067 coins hors atlas, comme MakeupNeutral.
- **Coiffures.** `face-hair-fit-v1` : similitude du crâne neutre vers le visage (Umeyama sur les sommets au-dessus de 1,60 m, appariés par UV0), puis écart radial résiduel des crânes sur la grille de `hair-profile.json`. Les rayons qui touchent les oreilles, la mâchoire ou les épaules donnaient des écarts bruts jusqu’à 162 mm (Aoi) : un médian 3×3, le prolongement de la dernière rangée du crâne (polaire ≤ 1,85) et une borne de ±15 mm les éliminent. Le studio applique l’ajustement au chargement, après les morph targets de flexion ; les bornes sont élargies du déplacement, les 15 coupes restent partagées.

| Visage | Sommets glTF | Coins ordonnés autrement | Coins hors atlas | GLB (octets) | Textures (octets) | Échelle | Résidu p95 (mm) | Écart radial p95 / max (mm) | Écart brut max (mm) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Vivian | 30 633 | 12 | 113 067 | 2 985 192 | 24 003 668 | 0,985 | 4,5 | 3,7 / 4,7 | 20 |
| Aoi | 30 631 | 0 | 113 067 | 2 985 020 | 24 610 050 | 1,021 | 4,7 | 4,8 / 7,4 | 162 |
| Lani | 30 634 | 63 150 | 113 067 | 2 985 272 | 25 732 587 | 0,950 | 4,7 | 3,9 / 4,8 | 20 |
| Zuri | 30 631 | 0 | 113 067 | 2 985 020 | 23 855 532 | 1,028 | 6,0 | 4,4 / 5,1 | 17 |

Les octets sont des tailles de fichiers, pas de la VRAM.

## Studio

`metahuman-faces.ts` (`METAHUMAN_FACES`, préférence `makeup-lab.face.v1`), `FaceGallery.tsx` sous le choix « Visage » quand le MetaHuman est affiché, `Studio.switchAvatar(id, metahumanFace)`. Changer de visage garde l’étude, les calques et la coupe. Le visage n’entre ni dans le MakeupLook ni dans le projet. Vignettes Blender hors ligne (`render-face-thumbnails.py`), sans cheveux.

## Vérifications

- Build et `npm test -- --maxWorkers=1` via Portly : 24 fichiers, 181 tests réussis, dont `tests/face-hair-fit.test.ts` (validation de l’ajustement, écart et dégagement du crâne, similitude sur la racine, bornes élargies). Les tests de mouvement des mèches restent inchangés : `scalpGap` garde l’arithmétique `Math.hypot` d’origine.
- Studio réel, WebGPU : les cinq visages chargés successivement sans erreur de console ; vue « Régions anatomiques » sur Zuri avec joues et lèvres au bon endroit ; carré court sur Zuri de face et de ¾ ; « Long lisse » sur Lani de face et de ¾, sans mèche qui traverse le crâne. WebGL2 : Zuri avec sa peau et sa coupe, sans erreur.
- La coupe (Carré court) a été remise, la préférence de visage effacée et l’étude enregistrée n’a été ni lue ni écrite.

## Limites

- Le mapping UV1 reste la projection frontale expérimentale de MakeupNeutral, sans validation anatomique propre à chaque visage ; les zones ont été vérifiées visuellement sur Zuri seulement.
- La convention de normale (`normalScale=(1,-1)`) est héritée de MakeupNeutral : même topologie et même export des tangentes, mais pas de preuve dédiée par visage.
- L’ajustement des coiffures est géométrique : il ne reproduit pas l’implantation propre à chaque groom Epic. Il a été vérifié à l’œil sur deux coupes.
- Le parcours de peinture n’a pas été rejoué sur les nouveaux visages, pour ne pas toucher à l’étude courante. Les harness automatisés existants ne couvrent que MakeupNeutral.
- Le coût GPU et la mémoire par visage ne sont pas mesurés.

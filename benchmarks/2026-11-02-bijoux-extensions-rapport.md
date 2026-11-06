# Bijoux — hélix, tragus, arcade et lèvres

Extension additive du 2 novembre 2026, `face-jewelry-extension-v1`. Le premier lot `face-jewelry-v1`, ses neuf attaches, ses dimensions et sa préférence locale restent lisibles et inchangés. Aucun asset Epic modifié.

## Choix dans le studio

Dans **Le rendu → Bijoux**, dix emplacements s’ajoutent aux neuf existants :

| Emplacement | Bijoux proposés |
| --- | --- |
| Hélix gauche / droit | Puce ronde, disque plat, petite créole |
| Tragus gauche / droit | Puce ronde, disque plat, anneau fin |
| Arcade gauche / droite | Barre courbe à boules ou à pointes |
| Labret central, gauche, droit | Puce ronde, disque plat, anneau fin |
| Médusa, au-dessus de la lèvre supérieure | Puce ronde, disque plat |

Chaque emplacement se désactive indépendamment. Les deux labrets latéraux permettent une paire. Les quatre finitions et la taille globale 80–120 % restent communes. Les nouveaux choix sont initialement désactivés ; les choix existants sont conservés. Préférence `makeup-lab.jewelry.v1`, sans ajout au MakeupLook ni au projet `.makeup`.

Les sélecteurs sont générés par `jewelry-dials.ts` dans DialKit, sans nouveau système de persistance. Le choix d’arcade a été activé puis remis à son état initial dans le studio. Contrôle mobile à 375 px : aucune largeur débordante, nouvelles cibles de 44 px ou plus ; libellé Médusa raccourci après inspection. Aucun geste ajouté ni enregistrement de l’étude courante.

## Attaches et géométrie

Les UV0 sont relevés sur la peau de MakeupNeutral, puis résolus dans chaque GLB par `JewelryAnchor`. Les indices ne sont jamais transférés d’un visage à l’autre. Les attaches des arcades ont été remontées après contrôle avec les cartes de sourcils Naturels. Le script `prepare-jewelry-extension-anchors.mjs` conserve le relevé miroir/centrage reproductible, sans écriture dans les assets.

`jewelry-extension.ts` construit les nouvelles pièces en mètres natifs : anneaux de rayon 3,5 mm à l’hélix, 2,8 mm au tragus, 6 mm au labret central et 4,5 mm aux labrets latéraux ; fil de 0,45 mm. Barre d’arcade courbe de 7 mm entre embouts, boules de rayon 1,1 mm ou cônes de hauteur 2,2 mm. Les disques ont une épaisseur de 0,6 mm. Les anciens bijoux conservent leur générateur.

Position barycentrique et repère de surface transporté pilotent une transformation rigide après chaque morphologie. La taille choisie par l’utilisateur reste constante ; les sommets métalliques ne sont pas déformés. Réinitialiser la forme ou retirer/réajouter un bijou restitue les mêmes matrices. Le métal intercepte les rayons sans devenir peignable. Les géométries remplacées sont libérées, ainsi que le matériau partagé à la destruction de l’avatar.

## Vérification

- **136 tests bijoux réussis**, couvrant les neuf visages du catalogue courant : Neutre, Vivian, Aoi, Lani, Zuri, Aera, Asha, Ada, Tuya. Onze paramètres aux deux extrêmes, combinaison de paramètres, retour exact, UV/indices inchangés, toutes les variantes, normales, échelle et libération des ressources.
- **Build TypeScript/Vite réussi.** Deux appels `lerp(...tupleUnion, seed)` du module fibres ont été remplacés par leurs deux arguments explicites pour lever TS2556, sans changement de calcul. Les 16 tests fibres passent aussi (152 tests ciblés au total).
- **React Doctor local** : 0 erreur, 10 avertissements sur d’autres modules, aucun dans les modules bijoux. Aucun envoi à l’API de score. La suite complète n’a pas été relancée ; ses échecs indépendants du premier lot restent documentés dans le rapport précédent.
- **Preuve navigateur** : voir `2026-11-02-bijoux-extensions-mesures.json` pour les résultats de la version finale sur WebGPU compute, CPU/WebGPU et CPU/WebGL2. Le harness figé ne lit ni n’écrit IndexedDB ; il vérifie le look et les champs au bit près, les retours pixel-identiques, chaque visage, les variantes et les lèvres déformées, puis le rendu avec cheveux et sourcils.

Captures et rapports locaux : `output/jewelry-extension-2026-11-02/`. La démonstration avec 19 bijoux utilise 17 360 triangles ; les octets de géométrie relus sont de la mémoire de tableaux CPU, pas une mesure de VRAM.

## Portée

Le suivi est celui de `local-face-shape-v1`, pas un rig d’expression Epic ni une simulation de tissus. Pas de collision dynamique bijoux/cheveux/sourcils ou entre bijoux : une combinaison très serrée et les formes extrêmes peuvent masquer un embout. Pas de labret vertical à deux attaches, de Monroe, de pendants animés ou de dimension individuelle dans ce lot. Les attaches et le métal suivent la forme ; aucun perçage réel de la peau n’est modélisé.

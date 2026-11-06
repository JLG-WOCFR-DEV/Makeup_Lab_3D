# Quatre portraits distincts, proportions adoucies — 3 novembre 2026

L’utilisateur jugeait les visages précédents exagérés et trop étirés. La palette
`face-portraits-v3` réduit les déformations combinées, et `portrait-appearance-v2`
donne aussi une apparence propre à Maëlle et Inès.

## Directions visuelles

| Portrait | Forme modérée | Coiffure | Sourcils | Iris |
| --- | --- | --- | --- | --- |
| Élise | Ovale équilibré, pommettes légèrement hautes, amande douce | Mi-long souple blond | Légèrement arqués, châtain clair | Vert |
| Clara | Cœur doux, menton délicat, paupières détendues | Long lisse blond | Naturels, bruns | Bleu |
| Maëlle | Ovale régulier, mâchoire souple, nez droit | Carré court brun | Fins, bruns | Gris |
| Inès | Contour doucement arrondi, joues naturelles | Carré bouclé auburn | Fournis, châtain clair | Noisette |

Les têtes ne sont plus allongées/comprimées pour différencier les personnages :
la variation globale appliquée aux axes du crâne reste ici inférieure à 1 %.
Les champs locaux sont aussi réduits : mâchoire et lèvres d’Élise, yeux et menton
de Clara, longueur visage/nez de Maëlle, joues et largeur d’Inès. Les silhouettes
et les couleurs des cheveux, les sourcils et les iris apportent une part de la
différenciation. Les quatre noms restent fictifs.

Repères photographiques regardés dans le navigateur pour replacer les amplitudes
dans des proportions plausibles : [portrait éditorial de référence A](https://celebmafia.com/scarlett-johansson-and-chris-evans-photoshoot-for-variety-2019-2892094/),
[portrait de distribution de référence B](https://osnplus.com/en-sa/cast/sydney-sweeney-2725),
[portrait au carré bouclé](https://www.listal.com/viewimage/28626415).
Observation artistique, sans mesure biométrique, copie locale ou image incluse
dans le produit. Ces repères n’établissent pas une reconstruction exacte : les
portraits partagent encore la peau et la base MetaHuman du personnage ouvert.

## Compatibilité

Seuls les assemblages de préréglages et leurs descriptions changent. Aucun
coefficient de `local-face-shape-v3`, shader, palette d’iris ou asset n’est
modifié. Les palettes V1 et V2 restent exportées pour l’historique.

Les nouvelles valeurs s’appliquent sur sélection explicite. Un projet déjà
enregistré conserve sa forme, peut afficher « Personnalisé », et n’est jamais
migré par reconnaissance du nom. La forme reste dans `.makeup`, les cinq choix
d’apparence dans leurs préférences locales existantes. Les associations d’Élise
et Clara restent les mêmes. Chaque détail reste modifiable dans « Le rendu ».

Le bouton de réapplication ne change que l’apparence. Les retouches de forme,
l’historique et l’import n’écrasent pas les choix manuels de cheveux/sourcils/iris.
Le neutre et une forme personnalisée n’appliquent aucune association.

## Qualification

- **162 tests réussis** dans l’état partagé final, trois fichiers : `portrait-appearance.test.ts`,
  `head-shape.test.ts`, `project.test.ts`, avec un worker via Portly.
- Sur les neuf vrais GLB : géométrie, normales, tangentes, UV et retour neutre
  conservés. Pour chaque portrait, l’écart RMS frontal au neutre reste inférieur
  à 65 % de celui de V2 ; déplacement maximal inférieur à 2,5 % de la hauteur
  totale du maillage neutre ; les six paires gardent un écart RMS supérieur à
  0,1 % de cette hauteur. Ce sont des garde-fous de déformation et de distinction,
  pas des scores de réalisme ou d’attractivité.
- L’ancien seuil « différences supérieures à 1,8× V1 » a été remplacé : il
  contredisait précisément le nouveau souhait de moins d’exagération.
- Les quatre coupes et styles de sourcils existent dans les assets installés.
  Quatre coupes, quatre styles de sourcils et quatre couleurs d’iris distincts ;
  mémorisation/restauration des préférences testée pour les quatre.
- **Build de production et harness statique réussis**, TypeScript compris.
  Une relecture finale a ensuite rencontré cinq déclarations inutilisées dans
  `scripts/hair-jitter-proof.ts`, créé simultanément par un autre chat. Ce
  fichier de preuve des cheveux n’est pas modifié dans cette intervention.
- Comparaison de face avant/après avec la même apparence, puis quatre profils,
  sous le même éclairage. Le parcours réel contrôle les chargements, le choix
  rapide des quatre portraits, la réapplication et les choix manuels après
  retouche, annulation/rétablissement et archive.
- WebGPU compute et CPU sur WebGL2 : champs peints et look inchangés, aucune
  erreur de shader capturée. Le harness couvre les quatre apparences ; les
  captures finales utilisent `hair-shading-v5`, le réglage courant du studio.
- Panneau réel : Maëlle chargée avec `bob` / `fine` / `grey`, puis Inès avec
  `bob-curly` / `full` / `hazel`. DialKit affiche Auburn, Fournis, Châtain clair
  et Noisette pour Inès. À 390 px : aucun débordement horizontal, bouton de
  réapplication de 44 px. La structure de l’interface n’a pas changé.

Sources : `scripts/portrait-appearance-proof.ts` et
`scripts/portrait-appearance-ui.tsx`, compilées par
`scripts/build-portrait-appearance-proof.mjs`. Preuves locales dans
`output/portraits-natural-proof/` ; logs `output/portraits-natural-*.log`.
L’étude synthétique isolée ne lit ni n’écrit IndexedDB. Aucun commit ni push.

Le registre global a aussi reçu des inspirations supplémentaires dans un autre
chat (`face-portraits-v4` / `portrait-appearance-v3`). Cette extension conserve
les quatre profils V3 et leurs apparences à l’identique. La comparaison cible
explicitement `FACE_PORTRAITS_V3` ; les identifiants globaux du registre peuvent
donc être plus récents dans les JSON de preuve. Les ajouts concurrents sont
préservés, sans être présentés ici comme faisant partie de cette demande.

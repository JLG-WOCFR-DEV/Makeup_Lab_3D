# Collections — vérification WebGPU terminée, 5 novembre 2026

La revérification laissée incomplète le 4 novembre est maintenant réussie.
Le même parcours s'exécute dans Chrome for Testing 156.0.8078.4, processus
isolé sans profil utilisateur, avec l'horloge native du navigateur.

## Résultats

| Contrôle | WebGPU compute | CPU sur WebGPU | CPU sur WebGL2 |
| --- | --- | --- | --- |
| Fin du parcours | 6,37 s | 7,64 s | 10,18 s |
| Erreurs GPU, page et console | 0 | 0 | 0 |
| Écart maximal des champs avec la référence CPU | 4,90 × 10⁻⁷ | 0 | 0 |
| Annuler/rétablir : buffers et réserves au bit près | Oui | Oui | Oui |
| Archive/réouverture : buffers et réserves au bit près | Oui | Oui | Oui |
| Mascara sur peau/cou, blush libre | Oui | Oui | Oui |
| Rouge et gloss refusés sur le front | Oui | Oui | Oui |
| Gel transparent sur peau | Oui | Oui | Oui |
| Écart du canal de brillance GPU/CPU | 0/255 | — | — |
| Maximum de buffers de sommets observé / limite | 7/8 | 7/8 | — |

Les durées décrivent ce parcours de qualification, pas un benchmark de rendu
ni un budget garanti. Les trois moteurs sont vérifiés explicitement : un
repli silencieux ne peut pas être compté comme une réussite WebGPU.

L'interface réelle figée passe aussi en WebGPU : rouge carmin, pagination,
rotation/recentrage du présentoir, ajout du mascara à la trousse, faux cils,
fermeture/libération puis réouverture du présentoir. Zéro erreur console,
zéro geste et aucune action Enregistrer dans ce parcours UI. Les quatre
images du parcours numérique montrent les applicateurs en situation.

## Cause et changements

Le dépassement initial de neuf buffers de sommets est documenté dans le
rapport `2026-11-04-visage-vivant-rapport.md` : il refusait le pipeline et
pouvait figer le processus GPU du panneau intégré. Les correctifs de
`lidUV` et du mapping cou sont déjà présents dans le code repris ; ils sont
confirmés ici, sans modifier de nouveau les shaders ou les solveurs.

- Nouveau pilote `scripts/collections-drive.mjs`, adapté du pilote de visage
  vivant : processus Chrome propre, états horodatés, erreurs remontées,
  images et rapport JSON, verdict non nul sur échec ou délai de 90 s.
- Le pilote observe les descripteurs de pipelines et refuse un dépassement
  avant de le soumettre au GPU. Les appels valides sont transmis inchangés.
- `scripts/collections-ui-proof.mjs` vérifie le parcours réel de l'interface
  sur l'origine de preuve, avec un profil temporaire.
- Le harness utilise désormais l'horloge native par défaut. Le mode masqué
  historique reste explicite avec `?timerFrames` ; le produit ne change pas
  d'ordonnanceur.
- Une favicon vide intégrée supprime le seul HTTP 404 du premier passage.
  Les erreurs ne sont pas filtrées pour obtenir un verdict positif.
- Le contrôle d'archive et d'historique compare désormais matière, scalaire
  **et réserves** au bit près, au lieu d'un contrôle partiel des buffers.
- Deux corrections de typage sans changement de comportement débloquent le
  build global : accès privé explicite dans la fixture de contact bijoux,
  et annotation de l'attribut lu par `Box3.setFromBufferAttribute` dans
  `morph-bounds.ts` (ses accesseurs sont communs aux attributs entrelacés).

## Tests et limite distincte

Build TypeScript/Vite réussi. Les cinq fichiers de tests concernés passent :
`skin-application`, `collection-models`, `neck-mapping-buffer`, `face-motion`
et `replay-cache`, soit **38 tests**.

La campagne a aussi exécuté `jewelry-root-contact` après sa correction de
typage : cinq tests passent, un échoue pour `waves`, forme non extrême,
avec un résidu de peau de 9,95 × 10⁻⁷ pour un seuil de 10⁻⁷. Total de cette
campagne : 43/44. Ce test de contact ne passe pas par le parcours WebGPU
des collections ; sa physique et son seuil n'ont pas été modifiés.
Le dépôt contient des développements concurrents, et aucune comparaison à
un arbre vierge n'a été faite. Ne pas annoncer la suite complète au vert.

## Reproduction

Via Portly, construire `node scripts/build-collections-proof.mjs`, puis
servir `output/collections-harness` avec un serveur temporaire lié à
127.0.0.1:5329. Exécuter séquentiellement via `portly temp` / `portly wait` :

```sh
node scripts/collections-drive.mjs webgpu
node scripts/collections-drive.mjs webgpu-cpu
node scripts/collections-drive.mjs webgl
node scripts/collections-ui-proof.mjs
```

Les chemins Chrome et Playwright existants sont réutilisés ; aucun logiciel
n'a été installé. `COLLECTIONS_PORT`, `COLLECTIONS_OUTPUT`, `CHROME_EXECUTABLE`
et `PLAYWRIGHT_MODULE` permettent de préciser l'environnement local.

Mesures et hashes des bundles figés :
`2026-11-05-collections-webgpu-mesures.json`. Captures :
`output/collections-webgpu-2026-11-05/`. Le serveur temporaire a été arrêté.
L'étude principale et les serveurs persistants sont conservés. Aucun asset
Epic, changement de modèle matière, commit ou push dans cette tâche.

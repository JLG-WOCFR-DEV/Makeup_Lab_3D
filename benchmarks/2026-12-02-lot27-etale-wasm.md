# Lot 27 · Étalement des films CPU en Rust/WASM

Le profil du dépôt sur la joue confirme le lot 24. Sur 31 échantillons, le solveur de dépôt prend entre 5 et 9 ms au total sur les deux moteurs de rendu, avec plus de 630 ms dans la composition, la copie et l’aperçu. Le portage vise l’étalement actif des films humides. Sur le look Soft glam au tick zéro, les 30 pas TypeScript ont pris de 1,37 à 1,80 s dans les essais sur les deux moteurs de rendu. Le séchage analytique seul a pris de 1,9 à 9,8 ms par appel.

## Comparaison appariée

Chrome sans fenêtre, WebGL2 sur Metal et peinture CPU. Soft glam contient 177 gestes. Le banc restaure chaque fois le même checkpoint contenant 34 calques de matière avec données. Il alterne TypeScript, WASM, WASM, TypeScript pour chaque cadence d’appel. Chaque valeur est la moyenne des deux passages correspondants. Les chronos entourent l’avancement des champs et comprennent les copies entre JS et WASM. La préparation du checkpoint et le rendu sont hors fenêtre.

| Avancement de 30 pas | TypeScript | WASM | Gain |
| --- | ---: | ---: | ---: |
| Un lot de 30 pas | 1 425 ms | 1 007 ms | 29 % |
| Trente appels d’un pas | 1 437 ms | 999 ms | 31 % |

La charge système était d’environ 50 sur une minute. Le gain est relatif à ce look et à ce Mac. La lecture interactive WebGL2 a progressé de 30 pas en 9,55 s sur la référence et en 7,00 s avec le noyau lors d’un passage par version. La composition des textures et la présentation continuent de peser sur ce parcours. L’essai n’atteint pas le temps réel.

## Fidélité des champs

Les huit passages du banc donnent des empreintes SHA-256 identiques pour le film, le champ scalaire historique et la réserve de l’estompeur. Un essai avec les deux bundles et le chemin normal `Studio.advanceSimulation(1)` retrouve aussi les mêmes trois empreintes après trente pas. Le film a effectivement changé depuis le checkpoint initial. Le chemin WebGL2 du bundle candidat n’a alloué aucun tampon de travail TypeScript pour cet étalement.

Le noyau Rust reconstruit localement pèse 6 503 octets avant encodage. Les 55 tests ciblés passent, dont la comparaison bit à bit des tuiles uniformes et adaptatives, les pas groupés, le refus de WebAssembly, les archives et la composition CPU. Les versions de look, les coefficients, les pas de simulation et le solveur GPU conservent leurs contrats.

La qualification historique `flow-qualification.html` passe aussi sur le vrai WebGPU actuel. Elle couvre onze contrôles CPU/GPU et retrouve un écart maximal de 1,06 × 10⁻⁶ au test des bords après 900 pas, sous sa tolérance de 10⁻⁵.

Le garde-fou de démarrage du lot 26 passe. Le JavaScript initial compressé mesure 792 176 octets pour un plafond de 800 000.

## Reproduction

- Lancer `scripts/lot23-paint.mjs` avec `PAINT_PROFILE_SIMULATION=1`, `PROOF_URL` vers un bundle de qualification, et `PAINT_OUTPUT` vers un fichier distinct par moteur. Le script mesure le glisser puis trois avances sans et avec étalement en ouvrant un Soft glam frais pour chaque mode.
- Servir le bundle de qualification sous Portly et lancer `node scripts/lot27-flow-drive.mjs "http://127.0.0.1:5530/?backend=webgl"`. Le résultat de la comparaison appariée est dans `output/lot27/flow-ab.json`.

# Bijoux 3D réutilisables — 3 novembre 2026

## Troisième collection — torsades et perle (3 novembre 2026)

Deux créations Blender locales, inspirées de photos consultées, sans mesh tiers ni texture photographique embarquée :

| Modèle | Référence photographique | Triangles | Partie articulée |
| --- | --- | ---: | --- |
| Créole torsadée (`atelier-twist-v1`) | [Mejuri Twisted Hoop Earrings — The RealReal](https://www.therealreal.com/products/jewelry/earrings/hoop/mejuri-twisted-hoop-earrings-p3ewj) | 6 592 | Créole autour de son raccord |
| Chaîne et perle (`atelier-pearl-chain-v1`) | [Mikimoto M Code — Rummele’s](https://www.rummeles.com/jewelry-collections/earrings/mikimoto-akoya-cultured-pearl-m-code-chain-earrings-meq10171axxk.html) | 5 824 | Chaîne et perle en un corps rigide |

- Sources éditables : `assets-source/jewelry/blender-photo-03-v1/atelier-twist.blend` et `atelier-pearl-chain.blend`, accompagnées de leurs GLB.
- Générateur : `scripts/jewelry/create-photo-collection-03.py`, Blender 5.2.1 LTS exécuté localement. Les torsades sont sculptées dans la géométrie ; la perle possède son matériau propre.
- Provenance, tailles, hashes SHA-256 : [`blender-photo-03-v1.json`](blender-photo-03-v1.json). Les 15 hashes des fichiers des deux collections précédentes restent identiques.
- Régime des fichiers générés : **création locale du projet, aucun mesh tiers**. Aucune nouvelle licence ouverte attribuée. Les photos servent de référence visuelle et ne sont pas redistribuées ; leurs droits ne deviennent pas ceux des modèles. Les noms commerciaux désignent uniquement les références, sans affiliation ni reproduction officielle revendiquée.
- Photos de travail non distribuées dans `output/jewelry-photo-references-03/`. Formes réinterprétées et simplifiées, sans photogrammétrie ni échelle certifiée de la marque.
- Réglages : taille 60–150 %, quatre métaux par emplacement ; perle blanche indépendante du métal. Nouveau mouvement amorti et correction des anneaux de lèvres : [`../../benchmarks/2026-11-03-bijoux-physique-rapport.md`](../../benchmarks/2026-11-03-bijoux-physique-rapport.md).


## Deuxième collection Blender depuis des photos

Trois créations locales supplémentaires sont produites par `scripts/jewelry/create-photo-collection-02.py`, avec le même réglage individuel de taille et de métal, les attaches UV0 et les contacts cou/cheveux. Le script réutilise les fonctions géométriques du premier générateur sans exécuter son lot ; les fichiers source/web de chaque ancien modèle restent inchangés.

| Choix dans le studio | Référence photo consultée | Création locale |
| --- | --- | --- |
| Pendante · maillons ovales | [Missoma Molten Ovate Triple Link, photo chez Zalando](https://www.zalando.de/missoma-molten-ovate-triple-link-drop-ohrringe-gold-coloured-0mi51l00h-f11.html) | Trois ovales polis dans des plans alternés, léger balancement du corps entier |
| Fleur · cristaux roses | [Swarovski Idyllia 5650563, photo chez Four Seasons Jewelry](https://fourseasonsjewelry.com/idyllia-stud-earrings-flower-pink-gold-tone-plated-5650563-swarovski/) | Cinq pétales facettés, cœur violet, éclat central, corbeilles et griffes ; corps rigide |
| Pendante · éventail | [Oliver Bonas Aida Fine Circle & Fan](https://www.oliverbonas.com/jewellery/aida-fine-circle-bar-fan-earrings) | Anneau fin, neuf franges plates à longueurs graduées, arêtes polies et anneaux de liaison ; léger balancement du corps entier |

Sources éditables et GLB : `assets-source/jewelry/blender-photo-02-v1/`. Géométries web : `apps/web-studio/src/data/atelier-links.json`, `atelier-blossom.json`, `atelier-fan.json`. Le manifeste [blender-photo-02-v1.json](blender-photo-02-v1.json) conserve les références, dimensions de pivot, nombres de triangles, fichiers et SHA-256. Les photos restent dans le dossier de travail `output/` et ne sont jamais empaquetées dans les modèles.

Les groupes `rose-crystal` et `amethyst` conservent la couleur des pierres lors d'un changement de métal. Les maillons et les franges sont des pièces distinctes dans le fichier Blender ; leur balancement web porte sur le corps assemblé, sans simulation séparée de chaque articulation. La fleur passe aussi par la protection de collision, avec une amplitude de balancement nulle. Les trous des anneaux restent géométriques et traversables par les rayons natifs.

Même provenance et même périmètre de droits que le premier lot : créations pour le projet, sans mesh tiers et sans nouvelle licence ouverte déclarée ; références photographiques externes, pas de modèle officiel de marque. Aucun fichier Sketchfab n'est utilisé. Voir [le rapport de qualification](../../benchmarks/2026-11-03-bijoux-collection-02-rapport.md).

```sh
/Applications/Portly.app/Contents/Resources/portly-cli temp '/Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup --disable-autoexec --python-exit-code 1 -P scripts/jewelry/create-photo-collection-02.py' --path /Volumes/Dev/Code/Makeup_Lab_3D --timeout 30m
```

## Créations Blender depuis des photos — lot actif

À la demande « pas de sketchfab, créer les avec blender à partir de photo », deux bijoux ont été modélisés dans Blender 5.2.1 LTS avec `scripts/jewelry/create-photo-models.py`. Ce sont des créations locales de Makeup Lab 3D : aucune géométrie Sketchfab ni reconstruction depuis le viewer d’un site. Les formes générales des photographies servent de référence visuelle ; les dimensions, le sertissage, le raccord au lobe et les détails sont adaptés au studio.

| Choix dans le studio | Référence photographique consultée | Géométrie locale |
| --- | --- | --- |
| Pendante · cristal poire | [Swarovski Stilla / Millenia 5636716, photo chez Charles Fish](https://charlesfish.co.uk/products/swarovski-millenia-pear-drop-hoop-earrings-5636716) | Petite créole pavée, goutte facettée, panier et trois griffes ; 476 triangles fixes + 2 794 mobiles |
| Créole · croisée pavée | [Pandora Crossover Pavé 293150C01](https://www.pandorashop.co.za/crossover-pave-hoop-earrings) | Deux rubans bombés croisés, 23 pierres, liserés et charnière ; 476 triangles fixes + 6 514 dans le corps rigide |

Les sources éditables `.blend` et les exports `.glb` se trouvent dans `assets-source/jewelry/blender-photo-v1/`. Le manifeste [blender-photo-v1.json](blender-photo-v1.json) conserve leurs tailles, SHA-256, pivots et références. Les géométries web sont `apps/web-studio/src/data/atelier-pear.json` et `atelier-crossover.json`. Le script les reproduit sans réseau ni photo embarquée. Les fichiers Blender contiennent aussi la caméra et les lumières de prévisualisation ; le GLB ne contient que les bijoux.

**Provenance et droits :** les maillages et leur script sont créés pour ce projet et livrés à son utilisateur. Aucun fichier 3D tiers n’entre dans ces deux modèles ; aucune licence de téléchargement Sketchfab ne leur est attribuée. Aucune nouvelle licence ouverte du projet n’est déclarée ici. Les photographies de produits restent des références externes, sans licence de réutilisation attribuée : elles ne sont ni redistribuées dans les assets ni utilisées comme textures. Les modèles ne portent pas de marque et ne sont pas présentés comme des produits officiels Swarovski ou Pandora. La notice CC0 du Grab3D ci-dessous ne concerne que cet ancien asset.

Exécution sous Portly, depuis la racine du dépôt :

```sh
/Applications/Portly.app/Contents/Resources/portly-cli temp '/Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup --disable-autoexec --python-exit-code 1 -P scripts/jewelry/create-photo-models.py' --path /Volumes/Dev/Code/Makeup_Lab_3D --timeout 30m
```

Les cristaux réfractifs sont distincts du métal : taille 60–150 % et quatre métaux par emplacement. Le raccord fixe utilise les attaches UV0 historiques ; le corps garde une géométrie rigide pendant la morphologie. La poire oscille, la créole croisée reste immobile. `pendant-contact-v1` teste les deux corps, en retirant l’enveloppe de balancement pour la créole rigide. En cas d’espace insuffisant, seul le corps est masqué, son raycast est exclu et l’interface explique le repli. Voir [le rapport Blender](../../benchmarks/2026-11-03-bijoux-blender-rapport.md).

## Modèle intégré : Drop Earrings — Grab3D

- [Fiche du modèle](https://grab3d.com/models/props/earrings/), auteur : Grab3D.
- [GLB original](https://grab3d.com/dl/earrings/earrings.glb), 1 284 904 octets, téléchargé le 3 novembre 2026.
- [Licence fournie](https://grab3d.com/dl/earrings/LICENSE.txt) : **CC0-1.0**, copie locale `Grab3D-CC0-LICENSE.txt`.
- [Manifeste source](https://grab3d.com/dl/earrings/manifest.json).
- SHA-256 original : `b20752ba111402ecbf59e48c18e7d554ab06d6d66b2d240a54c897e3c093c349`.

La licence fournie précise une création procédurale par scripts Blender, avec assistance IA à l’écriture du code. C’est un fichier publié et téléchargé, sans marque de joaillerie revendiquée.

L’original (14 770 triangles, deux bijoux et présentoir) reste dans `assets-source/jewelry/grab3d-earrings/`, ignoré par git. La préparation `scripts/jewelry/prepare-grab3d.py` retire le présentoir, conserve une boucle, la remet droite et sépare attache / pendant. Elle produit `apps/web-studio/src/data/grab3d-earrings.json` avec provenance et hash : 740 triangles fixes, 4 588 mobiles. Ce dérivé CC0 peut être versionné ; aucun asset Epic n’y figure. Le script refuse un hash source inattendu.

Le GLB est importé dans Blender 5.2.1 LTS en arrière-plan avec `--factory-startup --disable-autoexec`. La scène Blender ouverte par l’utilisateur n’est pas touchée. Réexécution depuis la racine du dépôt :

```sh
/Applications/Portly.app/Contents/Resources/portly-cli temp '/Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup --disable-autoexec -P scripts/jewelry/prepare-grab3d.py' --path /Volumes/Dev/Code/Makeup_Lab_3D --timeout 30m
```

Les textures baked du paquet ne sont pas reprises : trois matériaux PBR distincts représentent métal, perle et pierre. Le métal et la taille restent réglables individuellement dans « Perle et pierre · Grab3D ». La géométrie source n’est pas remplacée par une reconstruction paramétrique.

## Ancienne sélection Sketchfab — abandonnée le 3 novembre

L’utilisateur a abandonné ces téléchargements et demandé deux créations Blender à partir de photos. La préparation ci-dessous est une archive, sans prochaine connexion à effectuer. Il avait d’abord demandé leur intégration le 3 novembre, puis indiqué ne pas pouvoir se connecter à Sketchfab. Le bouton de téléchargement ouvre une connexion ; aucune session connectée n’est disponible dans les navigateurs consultés. **Aucun des deux modèles n’est intégré ou qualifié.** Les bijoux existants et l’étude courante restent inchangés.

Les métadonnées publiques de l’API officielle ont permis de confirmer la version précise de la licence : **CC BY 4.0 pour les deux modèles**, et leur disponibilité au téléchargement. Le [manifeste de préparation](sketchfab-pending.json) conserve UID, auteurs, URL, crédits et tâches restantes. Le [texte officiel CC BY 4.0](CC-BY-4.0-LICENSE.txt) est archivé depuis [Creative Commons](https://creativecommons.org/licenses/by/4.0/legalcode.txt). Les notices éventuellement présentes dans les paquets restent à vérifier lorsque les fichiers seront disponibles.

| Modèle | Auteur | Licence confirmée | Triangles / sommets source | État |
| --- | --- | --- | ---: | --- |
| [Earrings (Low Poly)](https://sketchfab.com/3d-models/earrings-low-poly-bf344c143b6b4738946923ec6377e173) | [game_travel](https://sketchfab.com/game_travel) | CC BY 4.0 | 5 400 / 2 732 | Téléchargement authentifié requis |
| [diamond crossover hoop earrings](https://sketchfab.com/3d-models/diamond-crossover-hoop-earrings-7a9e9fee80ac4c6d803680a4c62ce852) | [Syahdat setiawan / sadat_s](https://sketchfab.com/sadat_s) | CC BY 4.0 | 118 748 / 59 552 | Téléchargement authentifié requis ; optimisation à qualifier |

Preuves de métadonnées : [API Earrings](https://api.sketchfab.com/v3/models/bf344c143b6b4738946923ec6377e173), [API Crossover](https://api.sketchfab.com/v3/models/7a9e9fee80ac4c6d803680a4c62ce852). Aucun cookie, jeton ou identifiant n’a été lu ou enregistré. Les données publiques ne contiennent pas les archives 3D.

### Ancienne procédure de reprise (inactive)

1. Conserver les paquets originaux dans les `sourceDirectory` du manifeste, sans remplacer le Grab3D existant ; relever leurs hashes et les notices fournies.
2. Importer hors ligne dans Blender avec `--factory-startup --disable-autoexec`. Inspecter chaque géométrie avant de définir l’orientation, les unités, l’attache et les éventuelles articulations. Les pivots ne sont pas encore connus.
3. Séparer les groupes métal / pierres, préparer la géométrie web et qualifier l’optimisation des créoles lourdes. Ajouter uniquement les dérivés réels au catalogue `jewelryStyles()` et au chargeur `jewelry-import.ts`.
4. Afficher le titre, l’auteur, le lien Sketchfab, le lien CC BY 4.0 et les modifications effectivement réalisées. Les textes d’attribution de base figurent dans le manifeste ; ils ne prétendent pas qu’une adaptation a déjà été faite.
5. Réutiliser les attaches UV0, les réglages individuels et `pendant-contact-v1` pour les parties libres. Vérifier aussi les parties rigides contre le cou et les cheveux ; les attaches doivent rester fixes. Ne pas annoncer une qualification avant les essais sur les géométries importées.
6. Étendre les tests de bijoux et la preuve isolée aux deux modèles : neuf visages, morphologies extrêmes, tailles, métaux, pause, collisions, mémoire et trois backends. Conserver l’étude principale intacte.

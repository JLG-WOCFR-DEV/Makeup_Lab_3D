# Deux bijoux Blender depuis des photographies — 3 novembre 2026

L’utilisateur abandonne les deux téléchargements Sketchfab et demande une création Blender à partir de photos. Deux nouveaux choix sont intégrés dans DialKit → Bijoux → l’un des six lobes : **Pendante · cristal poire** et **Créole · croisée pavée**. Les bijoux existants restent disponibles.

## Création et provenance

Modélisation exécutée dans Blender **5.2.1 LTS**, en arrière-plan sous Portly, depuis une scène vide (`--factory-startup --disable-autoexec --python-exit-code 1`). Le connecteur Blender ne répondant pas, le binaire officiel installé a exécuté `scripts/jewelry/create-photo-models.py`. Aucune modification de la scène Blender ouverte par l’utilisateur.

- Poire : référence photographique [Stilla / Millenia 5636716, Swarovski chez Charles Fish](https://charlesfish.co.uk/products/swarovski-millenia-pear-drop-hoop-earrings-5636716). Créole pavée, anneau de liaison, cristal poire à table/couronne/pavillon, panier et trois griffes.
- Croisée : référence photographique [Crossover Pavé 293150C01, Pandora](https://www.pandorashop.co.za/crossover-pave-hoop-earrings). Deux rubans bombés croisés, liserés, 23 petites pierres facettées et charnière. Le raccord est adapté au lobe du studio.

Les photographies ont été consultées visuellement ; aucune texture photo n’entre dans les bijoux. Ces maillages sont des créations locales inspirées de formes générales, sans marque ni prétention de reproduction exacte. Les modèles ne sont pas des dérivés de fichiers Sketchfab : aucun n’a été téléchargé. Crédits, périmètre des droits, fichiers et SHA-256 sont conservés dans `pipeline/jewelry/README.md` et `pipeline/jewelry/blender-photo-v1.json`. Aucune licence CC BY ou CC0 provenant d’un autre modèle n’est attribuée à ces créations locales.

| Modèle | Attache fixe | Corps | Total | Livrables éditables |
| --- | ---: | ---: | ---: | --- |
| `atelier-pear-v1` | 476 triangles | 2 794 | 3 270 | `assets-source/jewelry/blender-photo-v1/atelier-pear.blend`, `.glb` |
| `atelier-crossover-v1` | 476 triangles | 6 514 | 6 990 | `assets-source/jewelry/blender-photo-v1/atelier-crossover.blend`, `.glb` |

Les JSON web exportés depuis Blender contiennent positions, normales de facettes/lissage, indices et groupes métal/cristal. Leurs coordonnées sont en mètres, Y vertical, Z vers l’extérieur. Le pivot relatif est `(0, −0,0015, 0,0026)`. Les sources Blender gardent le Z vertical habituel. Les `.blend` contiennent caméra et lumières de prévisualisation ; les GLB ne contiennent que les bijoux. Les fichiers sources sont sur `/Volumes/Dev`, ignorés par git ; les JSON et le script sont versionnables sans asset Epic.

## Intégration

- `jewelryStyles()` ajoute uniquement les deux choix de lobes. Même préférence v2, même lecture v1, hors MakeupLook et hors projet.
- Taille individuelle **60–150 %**, métaux argenté, or jaune, or rose et titane noir. Le matériau cristal reste partagé et indépendant du métal : rugosité 0,065, IOR 1,75, transmission 0,8, épaisseur web 1,5 mm. C’est un rendu PBR approché, sans simulation des caustiques d’un diamant.
- Les attaches UV0 suivent les neuf avatars et les changements de morphologie ; ni le métal ni les pierres ne sont étirés. Le corps de la poire oscille ; celui de la créole croisée conserve sa pose entre les frames.
- `JewelryCollision.fit(..., animated)` applique le même contrôle au corps rigide en ne considérant que les poses à gain nul. Les pendantes historiques gardent le comportement par défaut. Le compteur de corrections ne considère plus l’absence d’animation d’un corps rigide comme une correction de collision.
- Le raccord au lobe et le pivot restent fixes. Les corps cherchent une pose libre après changement de forme, coiffure ou taille. Si aucune pose ne passe, le corps est masqué, le picking l’ignore et le message explique le manque de place. Le message couvre désormais aussi les créoles.

La protection reste celle de `pendant-contact-v1` : peau réelle, enveloppes conservatrices des cartes de cheveux et de leurs flexions/fibres. Elle ne simule pas les forces ou les collisions entre bijoux. Les petites tiges d’attache traversent intentionnellement le lobe ; leur géométrie ne participe pas au test du corps libre.

## Vérifications

**309 tests réussis**, quatre fichiers (`jewelry`, `jewelry-import`, `jewelry-motion`, `jewelry-contact`), via Portly et `--maxWorkers=1`, 43,08 s. Les tests parcourent les types de bijoux sur les six lobes des neuf visages, contrôlent les attaches, la rigidité, les matériaux séparés, la libération des ressources, la validité des nouveaux indices/normales et la différence pendante animée/créole immobile. Les anciens contrôles morphologiques et de balancement restent inchangés.

La preuve isolée `scripts/jewelry-contact-proof.ts?blender&audit&sink=5221` exerce les nouveaux corps réels dans le Studio, avec 14 configurations par backend : neuf visages ; neutre sans cheveux puis Pixie, Chignon, Carré court, Ondulations et Longs lisses ; modifications simultanées de longueur/largeur du visage et largeur de tête ; undo/redo ; changement de taille et métal. Aucun accès à l’étude principale enregistrée.

| Backend de rendu / peinture | Résultat | Erreur maximale d’attache/pivot | Pause pixel-identique | Look et champs inchangés |
| --- | --- | ---: | --- | --- |
| WebGPU / WebGPU compute | Réussi | 0 | Oui | Oui, au bit près |
| WebGPU / CPU reference | Réussi | 0 | Oui | Oui, au bit près |
| WebGL2 / CPU reference | Réussi | 0 | Oui | Oui, au bit près |

Toutes les poses affichées sont certifiées libres par l’enveloppe de contact. Sans coiffure, avec Pixie et avec Chignon, les deux corps restent visibles ; sous Carré court, Ondulations et Longs lisses, les deux corps sont masqués faute de dégagement conservateur. L’inclinaison corrective maximale observée est de 40°. Le test ne prouve pas qu’une coiffure dense permet l’affichage de chaque bijou.

Le parcours réel de DialKit, sur l’origine isolée `127.0.0.1:5222`, sélectionne la poire en or à 100 % et la croisée argentée à 95 %, puis recharge la page : choix et apparences sont conservés séparément. Les nouvelles options et la notice de création Blender sont visibles. La page principale et son étude ne sont pas modifiées.

`npm run typecheck` final et build Vite du studio réussis. Un premier passage TypeScript avait rencontré sept erreurs dans le harness de cheveux concurrent `hair-jitter-proof.ts` ; elles ne sont plus présentes au contrôle final, sans modification de ce fichier par ce travail. React Doctor **0.9.14** en mode local `--no-score --json --no-parallel` : **0 erreur, 13 avertissements** dans l’ensemble du workspace, aucun dans les modules de bijoux ; complexité de `RenderDials.tsx` déjà signalée. Le build conserve son avertissement de gros chunks.

Mesures consolidées : `benchmarks/2026-11-03-bijoux-blender-mesures.json`. Captures, vidéo et journaux : `output/jewelry-blender-2026-11-03/` et `output/jewelry-blender-*.log`. Prévisualisations des sources : `atelier-pear-blender.png`, `atelier-crossover-blender.png`. Captures du vrai studio : `gpu-importe-debut.png`, `gpu-croisee-argent.png`, `gpu-importe-rose-150.png`, `gpu-croisee-or-150.png` et leurs variantes CPU/WebGL2.

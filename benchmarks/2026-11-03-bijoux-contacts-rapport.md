# Pendantes : contacts et fichier 3D CC0 — 3 novembre 2026

## Comportement livré

`pendant-contact-v1` protège les corps mobiles des pendantes goutte, barrette et « Perle et pierre · Grab3D ». L’attache UV0 reste au lobe ; le pivot ne se déplace pas. La protection choisit une orientation libre, puis conserve tout ou partie du balancement `pendant-sway-v1`. Elle privilégie un petit écartement avant de réduire l’amplitude.

Lorsqu’aucune pose ne passe, seul le corps suspendu est masqué. Un message explique de réduire sa taille ou de changer de coiffure. Le choix, le métal, la taille et l’attache sont conservés ; la pendante revient automatiquement lorsque l’espace se libère. Le mesh masqué ne bloque plus les rayons du pinceau.

Les changements de morphologie, y compris les dimensions de tête, réévaluent les contacts après mise à jour de la peau et de la coiffure. Le changement de coupe, de modèle ou de taille refait également l’ajustement. La phase de balancement continue ; une nouvelle pose de contact peut changer l’orientation de repos. Les géométries métalliques restent rigides.

## Protection géométrique

- En mètres natifs de l’avatar : marge de peau de 0,35 mm.
- Sondes sphériques couvrant des triangles entiers après subdivision et regroupement spatial de 0,8 mm. Les sondes touchant les 1,5 mm autour du pivot sont exclues : ce raccord appartient à la zone d’attache.
- BVH de tous les triangles de peau, distance orientée par la normale du triangle le plus proche. Les positions et les boîtes sont recalées sur les déformations sans reconstruire la hiérarchie.
- BVH local des cartes de cheveux : rectangles complets, enveloppe de toutes les flexions signées, plus 1,9 mm pour le décollement et le rayon maximaux des fibres v1/v2. La marge suit l’agrandissement de la coiffure. Le masque alpha utilisé pour le pinceau reste inchangé.
- L’enveloppe du balancement est incluse dans chaque sonde : rayon augmenté de `distanceAuPivot × 0,045 × gain`. La rotation libre actuelle reste sous cette borne. Les poses testent 0 à 85° et des gains de 1, 0,5 ou 0, avec priorité `angle + 12 × (1 − gain)`.
- Aucun parcours de triangles par frame. Pendant l’animation, seuls les quaternions des parties mobiles changent. Les arbres sont libérés avec l’avatar.

Cette protection est conservatrice : les parties transparentes des cartes sont également des obstacles. Certaines coupes couvrant les oreilles masquent donc les pendantes même lorsqu’une analyse fibre par fibre pourrait trouver un passage. Ce n’est pas une simulation des forces, du frottement ou du groom Unreal. Les contacts entre deux bijoux ne sont pas traités. Le raccord et la tige qui traversent volontairement le lobe ne sont pas des corps libres.

Une mesure exploratoire Node sur MakeupNeutral a observé environ 1,5 s pour la première construction de l’arbre de peau et 83 ms pour son recalage. Ce n’est ni un benchmark de navigateur ni une garantie de fluidité pendant les curseurs. Le lot n’ajoute aucun calcul de collision par frame.

## Fichier 3D importé

La géométrie vient du [GLB Drop Earrings de Grab3D](https://grab3d.com/models/props/earrings/), sous CC0-1.0. Le téléchargement et la licence sont conservés ; [le dossier de provenance](../pipeline/jewelry/README.md) documente aussi deux modèles Sketchfab repérés sous CC Attribution, non téléchargés.

Le présentoir et le second exemplaire sont retirés hors ligne ; l’original d’une boucle donne 740 triangles fixes et 4 588 mobiles. Les matériaux métal / perle / pierre restent séparés. Le réglage du métal n’altère donc pas la perle ni la pierre. Les textures baked sont remplacées par des matériaux PBR simples. La source précise une création procédurale par scripts Blender assistés pour le code ; aucune marque de joaillerie n’est revendiquée.

L’interface DialKit affiche « Perle et pierre · Grab3D », un lien source et CC0. Préférence additive `grab3d-drop` dans `face-jewelry-v2` ; anciens styles et préférence v1 inchangés. Les bijoux restent hors MakeupLook et hors projet. Les parcours de picking/maquillage acceptent désormais les tableaux de matériaux de ce modèle.

## Vérifications

Les trois parcours réussissent : WebGPU compute / rendu WebGPU, CPU / rendu WebGPU, CPU / rendu WebGL2. Résultats dans `2026-11-03-bijoux-contacts-mesures.json`, harness figé `scripts/build-jewelry-contact-proof.mjs`. Chacun vérifie neuf visages et cinq coiffures sur le neutre, soit 14 combinaisons : erreur maximale des pivots **0**, pause pixel-identique, look et champs/réserves inchangés au bit près, historique de forme exact. Le modèle importé balance visiblement.

Dans ces poses volontairement déformées : sans cheveux et avec pixie, les deux pendantes restent visibles ; avec chignon, une reste visible ; carré court, mi-long souple et long lisse déclenchent le repli des deux. Les corps visibles ont une enveloppe libre selon le modèle de contacts. Les masquages sont des résultats de protection explicites, pas des succès de simulation physique.

Captures et vidéo : `output/jewelry-contact-2026-11-03/`, notamment `gpu-importe-debut.png` et `grab3d-importe.mp4`. Les harness utilisent une étude synthétique et n’écrivent pas IndexedDB.

**304 tests ciblés réussis**, avec `npm test -- tests/jewelry.test.ts tests/jewelry-motion.test.ts tests/jewelry-contact.test.ts tests/jewelry-import.test.ts --maxWorkers=1`. Le contrôle TypeScript passe. Ils couvrent les neuf avatars, les 26 contrôles de forme à leurs deux extrêmes, les styles et emplacements, la rigidité du métal, les attaches et pivots, le retour exact au neutre, la continuité de phase, les contacts peau/cartes, les flexions signées, le repli en espace fermé, les groupes de matériaux importés et la libération des ressources.

Le parcours UI isolé sur le port 5222 a sélectionné le modèle importé, passé l’or jaune à l’or rose et réglé la taille de 90 à 95 % au clavier. Le lien source, CC0 et le message de protection avec le carré court sont présents. L’étude principale n’a pas été ouverte, remplacée ni enregistrée.

React Doctor 0.9.14 en mode local `--no-score --json --no-parallel` : zéro erreur, treize avertissements du workspace, aucun dans les modules de bijoux. Le panneau RenderDials conserve son avertissement de complexité. Le build de production réussit avec l’avertissement de taille de chunks déjà présent ; le JSON du bijou ajoute environ 696 ko avant minification/compression.

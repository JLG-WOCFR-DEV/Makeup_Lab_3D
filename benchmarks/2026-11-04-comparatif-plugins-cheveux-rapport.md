# Comparaison de solutions de cheveux temps réel — 4 novembre 2026

## Résultat

Le shader libre **Create Game Characters** fonctionne dans notre pipeline Three.js/WebGPU, après adaptation explicite des atlas Epic. Sur les deux coiffures testées, il donne des longueurs plus mates et plus lisses, mais une masse moins nuancée sous la lumière rasante et une implantation plus découpée. Il n'apporte pas de progrès global démontré par rapport au rendu du studio.

À cartes identiques, les coûts sont voisins dans ce relevé : **23,1 ms pour notre matériau, 23,2 ms pour le shader tiers**, contre **30,5 ms pour le studio avec ses fibres supplémentaires**. Ces chiffres sont la médiane de quatre médianes de blocs alternés, pour la scène complète à 1920 × 1080, avec attente de fin GPU. La charge du Mac varie : ce ne sont ni des mesures GPU isolées ni une garantie de cadence du produit.

**Recommandation :** conserver le rendu courant pour le moment ; utiliser le rendu plus mat du shader tiers comme référence de direction visuelle. Le prochain essai de qualité devrait porter sur une meilleure implantation et une géométrie de mèches préparée pour les gros plans. Hair Tool est un candidat pour ce travail d'asset, mais son achat et sa présence ne garantissent pas à eux seuls un meilleur résultat.

## Ce qui a réellement été essayé

| Solution | Niveau de preuve dans cette comparaison |
| --- | --- |
| Studio, `hair-shading-v11`, cartes + fibres | Rendu réel dans le banc isolé, 16 situations visuelles et mesure animée 1080p |
| Studio, même v11, cartes seules | Même géométrie de cartes et mêmes textures que le tiers ; 16 situations et mesure animée 1080p |
| Create Game Characters, shader MIT | 16 situations et mesure animée 1080p ; source publique intacte, intégrée uniquement au banc |
| Frostbitten Hair WebGPU, MIT | Démonstration publique exécutée sur le Mac ; scène Sintel différente, sans import de nos assets |
| Hair Tool pour Blender | Documentation et prix consultés ; aucun achat, aucune coiffure produite avec ce plugin |
| Unreal Groom / TressFX | Comparaison des capacités documentées ; aucun rendu natif de ces moteurs effectué pour ce rapport |

La source du studio contient déjà v11, avec variation par mèche, au moment du test. C'est cette version présente dans le dossier qui est comparée, et non la v10 décrite dans le premier échange. Les hashes des sources du banc sont conservés dans `output/hair-plugin-comparison/source-hashes.json`.

## Protocole

- Machine du projet : Mac mini M4, 24 Go unifiés ; backend réellement obtenu `apple · metal-3`, WebGPU, Chrome for Testing 156.0.8078.4, Three r186. Plusieurs autres applications/serveurs étaient actifs.
- Avatar MakeupNeutral, forme neutre, étude vide propre au banc ; ni IndexedDB ni préférences du studio principal.
- Deux coiffures Epic existantes : `long-straight` et `bob-curly`. Le banc vérifie le style effectivement chargé avant chaque capture.
- Deux vues, trois quarts et profil ; ambiances Studio doux et lumière rasante ; teintes brun et blond. **2 × 2 × 2 × 2 = 16 situations, trois variantes, donc 48 captures et 16 planches.**
- Captures : 960 × 800, DPR 1 ; visage et cheveux immobiles. Même position de caméra, éclairage, exposition, tone mapping et tête pour chaque triplet.
- Les cartes sont les mêmes objets et buffers géométriques dans les trois variantes. Le long lisse compte 34 790 triangles de cartes ; le carré bouclé 29 944. Le rendu complet ajoute ses fibres géométriques. Les clones du shader tiers partagent la géométrie et ajoutent une passe, pas une nouvelle coiffure.
- Les palettes brun/blond sont propres à chaque modèle : le studio utilise l'absorption de mélanine, le tiers ses presets `Brown` / `Blonde`. Elles ne sont pas colorimétriquement équivalentes. Les différences de clarté ne constituent donc pas une mesure de précision de la couleur.

### Adaptation du shader tiers

Source : [creategamecharacters/threejs-hair-shader](https://github.com/creategamecharacters/threejs-hair-shader), commit `f0d6cf0d4d309c55b9c5d11370e0a04d04ad05d3`, daté du 1er octobre 2026. Source et licence MIT téléchargées dans `output/hair-plugin-comparison/vendor/` ; aucune modification du fichier tiers.

L'atlas du plugin attend R couverture, G racine-pointe, B variation. Notre atlas Epic encode R couverture, G profondeur, B variation ; la progression racine-pointe se trouve dans A de Tangent. Le banc construit un atlas linéaire adapté et rééchantillonne ce dernier canal par interpolation bilinéaire. Pour le flux anisotrope : R conservé, G inversé une fois selon notre convention glTF, B fixé à 1 pour la force ; rotation additionnelle nulle, car la direction est déjà fournie par l'atlas. `flipY=false`, mipmaps et anisotropie de filtrage 8.

Le plugin utilise ses deux passes MSAA, opaque alpha-to-coverage et frange transparente. Les clones de frange sont exclus de notre carte d'ombre profonde pour ne pas compter deux fois la même chevelure. L'ombre de la coiffure sur la tête reste fournie par le pipeline commun. Le tiers garde son matériau physique et son occlusion propre : nous ne lui greffons ni nos lobes capillaires ni notre diffusion volumique ni notre stabilisation temporelle. C'est un essai d'intégration du shader dans notre environnement, pas une reproduction du site de son auteur.

## Appréciation des images

| Aspect | Observation sur ces captures |
| --- | --- |
| Longueurs sous Studio doux | Tiers plus mat, régulier et visuellement doux. Studio plus contrasté et plus détaillé, parfois trop brillant. |
| Blond | Studio plus clair et plus nuancé par les reflets ; tiers plus brun/beige uniforme. La différence de palette interdit un verdict colorimétrique. |
| Implantation | Le tiers révèle des découpes épaisses sur le front, particulièrement sur le long lisse. Notre traitement masque mieux ces limites de cartes. |
| Lumière rasante | Le studio conserve davantage de variation et de lumière dans les mèches ; le tiers devient plus uniforme et sombre. |
| Ajout des fibres du studio | Leur effet est subtil à l'échelle de la planche ; elles ajoutent des brins fins et du détail, avec un coût mesurable. Elles ne corrigent pas la structure générale des cartes. |

Il s'agit d'une appréciation visuelle, sans photographie étalon, sans test utilisateur aveugle et sans score de « photoréalisme ». La stabilité perceptuelle en rotation n'a pas été quantifiée ici ; les mesures animées ci-dessous portent sur le coût.

Planches finales dans `output/hair-plugin-comparison/final/`, notamment :

- `compare-long-straight-three-softbox-brown.png`
- `compare-long-straight-three-softbox-blond.png`
- `compare-long-straight-profile-raking-brown.png`
- `compare-bob-curly-three-softbox-blond.png`

## Coût de rendu animé en 1080p

Long lisse brun, Studio doux, vue trois quarts. Quatre blocs par variante, ordre inversé un bloc sur deux. Huit images de chauffe puis quarante mesurées par bloc, soit **480 images mesurées**. Animation déterministe des cheveux de t = 2 s par pas de 1/60 s ; le coût de l'actualisation CPU des morphs est hors chronométrage. Chronométrage de la soumission des ombres et du rendu, suivi de `GPUQueue.onSubmittedWorkDone()` ; captures PNG hors mesure.

| Variante | Médiane des médianes | Étendue des médianes de blocs | Étendue des p95 de blocs | Appels de dessin |
| --- | ---: | ---: | ---: | ---: |
| Studio v11 complet | 30,5 ms | 26,1–35,3 ms | 36,4–41,9 ms | 33 |
| Studio v11 cartes seules | 23,1 ms | 20,7–26,9 ms | 28,9–32,0 ms | 25 |
| Shader tiers, cartes | 23,2 ms | 22,5–28,7 ms | 32,1–36,4 ms | 28 |

L'écart de 0,1 ms entre les deux rendus de cartes est inférieur aux fluctuations de cette session. Le tiers ne démontre donc pas de gain de performance à géométrie comparable. Le rendu complet est plus coûteux, mais il affiche davantage de géométrie et emploie un traitement différent. Aucune des trois variantes ne démontre ici un budget stable de 16,7 ms correspondant à 60 images/s ; les p95 du complet dépassent également 33,3 ms. Ne pas convertir ces temps en FPS garantis de l'interface complète.

Mesures brutes : `2026-11-04-comparatif-plugins-cheveux-mesures.json` et `output/hair-plugin-comparison/final/report.json`.

## Frostbitten : une piste qui fonctionne, pas un remplacement prêt

La [démonstration publique](https://scthe.github.io/frostbitten-hair-webgpu/) a rendu et animé 11 400 fibres à 16 points par fibre, à 960 × 800, sans erreur navigateur remontée. Son compteur affichait **28,74 images/s / 34,80 ms à l'instant de la capture**. Ce relevé ponctuel n'est pas un benchmark stabilisé et n'est pas comparable directement aux chiffres du studio : tête, cheveux, lumières et moteur diffèrent. Capture et journal : `output/hair-plugin-comparison/frostbitten/`.

Le projet fournit une rasterisation de fibres et une transparence spécialisée. Son auteur précise que la transmission TT est désactivée par défaut faute de carte de profondeur lumineuse, que la diffusion multiple est approchée et que certains scintillements subsistent. La démonstration violette stylisée ne prouve pas un résultat ultra réaliste ; porter ce système dans notre composition Three.js et notre picking serait un développement. [README de l'auteur](https://github.com/Scthe/frostbitten-hair-webgpu)

## Solutions non rendues dans cet essai

**Hair Tool** est un outil de création de cartes, UV et textures, avec édition de mèches et presets. Son intérêt pour nous concerne la qualité des assets et du travail de coiffure, pas une amélioration automatique du rendu à l'exécution. Prix observé : à partir de 52 USD en licence standard. Aucun rendu Hair Tool ne peut être présenté comme testé ici. [Documentation](https://joseconseco.github.io/HairTool_3_Documentation/) ; [boutique de l'auteur](https://bartoszstyperek.gumroad.com/l/hairtool?layout=profile&recommended_by=more_like_this)

**Unreal Groom** reste une référence pertinente pour un essai ultérieur de fibres complètes : pipeline spécialisé de visibilité, ombres, transmission et simulation. Il ne se transfère pas avec un GLB. Le support macOS M2+ avec SM6 est documenté, mais la cadence de notre scène native n'a pas été mesurée ici. **TressFX** est aussi une bibliothèque de simulation/rendu spécialisée, proposée notamment en DirectX/Vulkan et pour Unreal ; elle n'est pas un matériau Three.js prêt à substituer. [Pipeline Epic](https://dev.epicgames.com/documentation/unreal-engine/groom-scalability-and-performance-with-unreal-engine) ; [plateformes Epic](https://dev.epicgames.com/documentation/unreal-engine/groom-platform-support-in-unreal-engine) ; [AMD TressFX](https://gpuopen.com/tressfx/)

## Validation et reproduction

Le build Vite final réussit. Le parcours final ne remonte aucune erreur JavaScript, WebGPU ou ressource HTTP. Les signatures du look et des deux champs Float32 sont identiques avant et après les comparaisons. Aucun code de production, asset Epic, préférence ou étude sauvegardée n'a été modifié. Les ajouts se limitent aux scripts isolés et à ce rapport ; aucun commit ni push.

Les essais exploratoires `smoke`, `results` et `curly` ne sont pas les preuves finales. Le premier comportait une requête favicon 404 corrigée. Le premier lancement demandé sur le carré bouclé avait conservé le long lisse à cause d'un objet d'options partagé dans le banc ; le constructeur reçoit désormais une copie et chaque capture vérifie la coupe réellement chargée. Le parcours `final`, relancé après ces corrections, est la seule preuve utilisée pour les conclusions et les chiffres finaux.

Sources du banc : `scripts/hair-plugin-comparison.ts`, `scripts/build-hair-plugin-comparison.mjs`, `scripts/hair-plugin-comparison-drive.mjs`, `scripts/hair-frostbitten-audit.mjs`. Le shader tiers est à récupérer depuis le commit exact ci-dessus, avec sa licence, sous `output/hair-plugin-comparison/vendor/` avant le build.

Toutes les commandes sont des jobs temporaires Portly :

1. `node scripts/build-hair-plugin-comparison.mjs`
2. `python3 -m http.server 5283 --bind 127.0.0.1 --directory output/hair-plugin-comparison/site`
3. `node scripts/hair-plugin-comparison-drive.mjs 'styles=long-straight,bob-curly&views=three,profile&lights=softbox,raking&tints=brown,blond&timing' final`
4. Après la mesure, `node scripts/hair-frostbitten-audit.mjs` si une nouvelle vérification de la démonstration publique est souhaitée.

Arrêter le serveur temporaire après usage. Ne pas lancer d'autres bancs GPU pendant la mesure.

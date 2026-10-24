# Pigment, film et séchage — 24 octobre 2026

Les nouveaux dépôts du studio suivent séparément pigment, liant et véhicule.
Le séchage réduit le véhicule sans retirer le pigment ni le liant. Épaisseur
relative, humidité et intensité spéculaire modifient rugosité et clearcoat.
L’estompe déplace ces composants avec une mobilité dépendant de l’humidité,
de la viscosité et du paramètre spread. Cette étape fait progresser J4 ; elle
ne termine ni J4 ni le P0 complet.

## Modèle surface-film-v1

Les quantités restent normalisées dans l’aire UV. Ce ne sont ni des grammes,
ni des micromètres, ni une formulation cosmétique mesurée. Une dose de matière
est répartie en trois fractions dont la somme vaut 1 :

- Poudre : pigment = pigmentStrength ; véhicule nul ; reste en liant.
- Crème : pigment = 0,45 × pigmentStrength ; véhicule = 0,65 × wetness, borné
  par la fraction restante ; reste en liant.
- Gloss : pigment nul ; véhicule = 0,65 × wetness ; reste en liant.

L’épaisseur relative par texel est la somme des trois composants présents.
La couleur optique du produit reste dans les paramètres, jamais dans le champ
de masse pigmentaire. Le rendu combine une absorption RGB paramétrique et
l’empilement des couches ; aucun mélange spectral calibré n’est revendiqué.

Le véhicule suit une décroissance exponentielle : taux de prototype 0,035/s
pour la crème, 0,012/s pour le gloss, zéro pour la poudre. Ce sont des choix
de simulation, pas des temps de séchage de produits réels. Le liant résiduel du
gloss continue à produire du reflet. L’intensité spéculaire du produit pondère
son clearcoat. Le séchage ne décolore pas le pigment.

Sur GPU, un buffer vec4 distinct stocke pigment, liant, véhicule et un bilan
véhicule + matière libérée. Le dernier canal reste invariant pendant le
séchage ; la quantité libérée est obtenue par différence, sans cumuler de
petites pertes à chaque frame. La gomme libère aussi la matière retirée.
Le transport par estompe conserve les composants ; le compteur libéré reste
un bilan, pas un composant optique. Le buffer scalaire historique est conservé
pour les anciens gestes. Aucun champ de peinture CPU n’est créé en mode GPU.

Les dépôts, l’estompe, la gomme, le séchage et la composition sont calculés sur
GPU. Le budget scalaire du pinceau conserve son planificateur CPU depuis le
masque immuable. Le repli CPU applique les mêmes équations avec ses tableaux.
L’écoulement autonome et la diffusion entre gestes ne sont pas encore implémentés.

## Temps et format portable

`MakeupLook` v0.3 ajoute une horloge de simulation à 30 ticks/s et les ticks
d’arrivée des échantillons des nouveaux gestes. Les empreintes rééchantillonnées
prennent le tick de l’échantillon qui les a émises. Le rejeu entrelace les
empreintes et le séchage aux mêmes instants. La décroissance est intégrée
analytiquement entre ticks, ce qui permet « +30 s » sans exécuter 900 frames.
Les écarts d’arrondi sont bornés par les comparaisons CPU/GPU et les tests longs.

Le temps s’écoule en lecture dans une page active. Une page masquée ne rattrape
pas le temps réel passé en arrière-plan. Import, undo/redo et avance manuelle
mettent la lecture en pause pour inspecter un état stable. Le chargement d’un
autre avatar suspend temporairement l’horloge. Limite actuelle : une heure
de temps simulé par étude. Les gestes historiques ne sont pas réinterprétés.

Le schéma autonome est `packages/domain/schemas/makeup-look.v0.3.schema.json`.
Il conserve les réserves v0.2 et accepte un préfixe de gestes historiques,
suivi de gestes marqués surface-film-v1. Les versions v0.1 et v0.2 restent
lisibles avec leurs solveurs d’origine. Les chronologies décroissantes,
échantillons sans tick, modèles inconnus et temps hors domaine sont refusés.
Les constantes du modèle sont couvertes par une référence de paramètres figée.

## Vérifications

43 tests passent, dont onze pour les composants, le temps, la conservation,
la mobilité humide/sèche, les paramètres versionnés et les chronologies
invalides. Un test CPU avance 18 000 ticks et conserve pigment, liant et bilan.
TypeScript et build Vite passent. React Doctor reste à 92/100, scan complet
terminé avec code 0 ; le dossier n’a pas de base HEAD pour un scan différentiel.

`scripts/film-qualification.html` vérifie les vrais buffers GPU à 128², leurs
cartes de couleur, rugosité et clearcoat, ainsi que la référence CPU. Le
protocole rejoue d’abord les qualifications v0.1 et v0.2. Résultats enregistrés
dans `benchmarks/2026-10-24-film-gpu.json` :

- Écart maximal de champ CPU/GPU : 6,408 × 10⁻⁷, sous seuil 10⁻⁵.
- Écarts des cartes optiques : 0/255 sur cette exécution.
- Dépôts, 30 s de séchage, estompe et gomme passent avec bilan à 10⁻⁸.
- Pigment et liant GPU restent strictement identiques pendant le séchage.
- 18 000 avances GPU successives sont comparées à dix minutes d’intégration
  analytique CPU ; le bilan et la réouverture à cet instant passent.

Ce dernier essai est un contrôle du solveur sur dix minutes simulées, pas une
démonstration interactive de dix minutes ni un benchmark 1080p.

Le vrai Studio est ensuite vérifié sur le canonique et le MetaHuman à 840 × 700,
DPR 1 : deux allers-retours, JSON exact à temps arrêté, quatre régions visibles,
undo/redo, import/rejeu, recharge sans modifier la peau et séchage de 30 s.
Les trois parcours passent : WebGPU compute, CPU sur WebGPU et CPU sur WebGL2.
Rapports : `2026-10-24-film-avatar-{gpu,cpu,webgl}.json`. Le navigateur intégré
expose Chromium 155 / Apple Metal sur le Mac mini M4. Les contrôles ne constituent
pas une mesure de qualité physique ou de photoréalisme.

Le contrôle de console a détecté une erreur de génération TSL au démarrage :
une branche `Else` renvoyait implicitement le nœud d’affectation, ensuite demandé
comme valeur flottante. Son corps est maintenant une instruction sans retour.
Le harness GPU a d’abord échoué sur le message exact, puis réussi après correction.
Les harness GPU et Studio refusent désormais ce message ; leurs quatre rapports
finaux contiennent `shaderGenerationErrors: []`. Build et 43 tests ont été
relancés avec succès via Portly (`tmp_ff7cb91d`). Aucune instrumentation temporaire
de pile d’appel ne demeure dans le produit.

Dans l’UI, le rouge puis le gloss ont aussi été peints à la souris sur les
lèvres. La commande +30 s a fait passer l’affichage de 0,0 à 30,0 s. Captures :
`output/playwright/film-ui-fresh.jpg`, `film-ui-dry.jpg` et comparaison
`film-fresh-dry.jpg`. La couleur pigmentaire persiste et les reflets évoluent.
Le relevé des commandes visibles est dans `benchmarks/2026-10-24-film-ui.json`.

Le stockage GPU principal estimé est de 6 202 368 octets pour les deux buffers,
le masque RGBA et l’aperçu à 1024². Ce nombre exclut géométrie, textures natives,
pipeline et autres allocations ; il ne mesure pas la VRAM totale. Le chunk
principal du build mesure environ 391 ko gzip ; le GLTFLoader reste séparé.
Les 20 sommes SHA256 de l’archive reçue restent conformes.

## Travail restant

Le modèle est une approximation paramétrique non calibrée. Restent notamment
l’écoulement/diffusion autonome, le prélèvement par le pinceau, l’empreinte en
surface réelle, les presets de démonstration et les références visuelles.
Les matériaux avancés de peau, les profils du mapping, les checkpoints binaires,
IndexedDB, les archives .makeup, la recette de performance 1080p et le pont
image/vidéo restent dans le périmètre du P0.

La caméra live est une phase ultérieure ; aucune capture personnelle n’a été
activée ni envoyée par cette étape.

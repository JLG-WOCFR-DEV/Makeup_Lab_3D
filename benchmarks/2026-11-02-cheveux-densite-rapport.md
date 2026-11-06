# Cheveux : densité réglable et reflets — 2 novembre 2026

État de l’art, sources et décisions : [2026-11-02-cheveux-etat-art.md](2026-11-02-cheveux-etat-art.md).

## Livraison

`hair-shading-v3`, nouveau défaut quand aucun modèle n’a été mémorisé. DialKit, rubrique Cheveux :

- Qualité **Fibres · densité réglable** ; les trois rendus précédents restent disponibles.
- **Densité · %** : 65 à 200, défaut 135, pas de 5.
- **Douceur des reflets** : 22 à 55, défaut 36, pas de 1.
- **Valeurs des cheveux** : rétablit les deux valeurs sans changer la coupe ni la teinte.

Préférences indépendantes du look et du projet, sous `makeup-lab.hair-appearance.v1`. Les anciennes préférences de qualité et de couleur restent lisibles. Aucune nouvelle dépendance, aucun asset Epic réexporté, aucun commit ni push.

La base `hair-shading-v2` / `hair-scalp-v1` provient du commit local `950753f` de `claude/cheveux-v2` (rapport du 31 octobre repris avec elle). Intégration manuelle des fichiers partagés pour conserver les changements contemporains concernant les yeux, les taches de rousseur, les sourcils et les applicateurs. Travail dans le dossier principal déjà sur la branche `codex/trousse-pinceaux-3d` ; le worktree source n’a pas été modifié.

## Contrats

`HAIR_APPEARANCE` borne les valeurs et fournit leur défaut. Le shader v3 utilise `1 − (1 − couverture)^densité` pour les fibres et le cuir chevelu. La profondeur optique de l’ombre est multipliée par la densité **après** l’accumulation half float, à la lecture : les passes avant MAX et couches additives historiques restent inchangées. La largeur longitudinale R/TT/TRT et le flou IBL suivent le réglage de douceur.

Le picking applique la même densification à la couverture bilinéaire ; un espace de couverture nulle reste vide. Les positions, UV, indices, tangentes, morph targets de flexion et l’ajustement aux visages ne changent pas. Les coupes restent chargées à la demande, LRU de trois, avec libération des textures de cuir chevelu. Le calcul de la carte 256² se fait dans un worker.

Les coefficients v1/v2 et les couleurs historiques sont conservés. L’extension v3 porte `hair-appearance-v1`. Elle n’ajoute pas de fibres géométriques et n’épaissit pas le volume de la coupe : c’est une densité **optique**, qui réduit la visibilité au travers des mèches existantes.

## Vérifications automatisées

- Build TypeScript + Vite final réussi via Portly (`tmp_1d66ec48`). Avertissement de taille des chunks conservé.
- **61/61 tests ciblés, huit fichiers**, incluant la surface MetaHuman réelle et ses quinze coiffures, le picking, les morph targets, les ajustements aux visages, la bibliothèque, le cuir chevelu et les préférences.
- Nouvelle suite `hair-appearance.test.ts` : monotonie de couverture, trous préservés, loi de transmittance, paramètres invalides/stockage corrompu, picking réel à deux densités, géométrie identique au bit près, anciens modes non affectés.
- Suite générale au moment du contrôle : **293 réussites / 6 échecs**. Les cinq assertions anatomiques Aoi/Lani/Zuri et la sonde `zz-probe-lips` sans `PROBE_OUT` étaient déjà signalées dans le rapport de la trousse du 2 novembre. Aucun de leurs seuils ou tests n’a été changé ici. Ce résultat n’est pas présenté comme une suite entièrement verte.
- React Doctor **local**, `--no-score --json --no-parallel` : aucune erreur, huit avertissements dans le contrôle effectué. La complexité de `RenderDials`, les recherches `.find(...)!` et les chargements séquentiels restent visibles ; ces derniers bornent la mémoire. Aucun envoi à l’API de score.

## Preuves navigateur

`scripts/hair-density-proof.html` crée une étude synthétique isolée, sans accès à l’IndexedDB de l’utilisateur. Récepteur local `scripts/capture-sink.mjs` sous Portly, sur 127.0.0.1 ; résultats dans `output/hair-density-2026-11-02/` (ignoré par git). Rapports numériques conservés dans `2026-11-02-cheveux-densite-webgpu.json`, `-webgl.json` et `-webgpu-cpu.json`.

Chromium intégré 156, macOS, WebGPU Apple Metal 3 et WebGL2. Images de comparaison 960 × 800, DPR 1, animations de cheveux arrêtées, matière figée, minuterie de rendu pour le panneau masqué.

- **Trois coupes** : carré court, carré à frange, boucles serrées.
- **Deux éclairages** : studio doux et soirée ; **deux vues** : face et trois-quarts droit.
- Quatre colonnes : ancien v1, v3 à 65 %, 135 %, 200 %. Soit 48 captures par backend et 12 planches.
- **Zéro pixel différent** pendant la pause sur chaque coupe et chaque backend.
- **Zéro pixel différent** après 135 → 200 → 135 %.
- Look JSON et hashes des champs Float32 inchangés avant/après ; zéro erreur de console ou GPU.
- Sans cheveux → retour à la coupe fonctionne ; aucune erreur de carte d’ombre libérée.
- **CPU sur WebGPU**, carré court, deux vues et deux éclairages : mêmes contrôles réussis, couverture identique à celle du compute WebGPU, pause et retour à zéro pixel différent, champs inchangés.
- Les variations de douceur affectent environ 45 000 à 64 000 pixels selon la coupe. La carte profonde affecte environ 25 500 à 34 500 pixels.

Contrôle supplémentaire : rendu de couverture seule, cheveux noirs sur fond blanc, même shader d’opacité et même caméra. La somme des pixels couverts augmente strictement à 65 / 100 / 135 / 200 %. Ce contrôle distingue une densification réelle de la visibilité d’un simple assombrissement de la couleur.

| Coupe | Couverture à 65 % (WebGPU) | À 135 % | À 200 % | Gain 65 → 200 % |
| --- | ---: | ---: | ---: | ---: |
| Carré court | 184 817 | 200 618 | 206 752 | 11,9 % |
| Carré à frange | 164 636 | 183 474 | 189 500 | 15,1 % |
| Boucles serrées | 142 797 | 163 280 | 170 785 | 19,6 % |

Ce sont des équivalents de pixels couverts dans la vue de preuve, pas des nombres de cheveux. Les couvertures WebGL2 donnent des gains de 11,9 / 15,0 / 19,7 %.

Un premier contrôle de pause a échoué : quelques dizaines de pixels des lèvres variaient d’un niveau. Le diagnostic a montré le même phénomène en v1/v2/v3, avec et sans ombres, caméra stable mais champs matière changeants. Cause : le snapshot conservait l’état précédant `load()` et le test relançait involontairement le séchage. Le harness reprend la séquence de pause qualifiée dans la preuve précédente ; **aucune tolérance d’image n’a été ajoutée**.

## Interface

Parcours réel : 135 → 140 et 36 → 37 au clavier ; rechargement conservant 140/37 ; remise à zéro 135/36 ; passage à v1 masquant les réglages de densité/douceur, retour à v3 les retrouvant. Cibles des deux curseurs : **44 px** sur bureau et à 375 px. Aucun débordement horizontal à 375 px. La borne haute de douceur est arrondie explicitement pour éviter que `0,55 × 100` soit affiché comme un nombre à nombreuses décimales par DialKit. Ni `persist`, ni nouvel import CSS externe.

## Coût et limites

Pas de nouvelle passe de rendu par rapport à la base capillaire ; densité et douceur passent par uniforms, sans recompilation au déplacement du curseur. Une carte RGBA8 256² représente 256 Kio de données, soit 768 Kio pour trois cartes en cache ; estimation des données, **pas mesure de VRAM**. Les copies et données temporaires des workers s’ajoutent durant le calcul.

Mesure exploratoire 1920 × 1080, DPR 1, 30 images après cinq images de chauffe, soumission + attente de la file GPU : WebGPU v1/v3 médianes 94,7/78,0 ms ; WebGL2 39,0/38,6 ms. Plusieurs studios étaient actifs et le panneau masqué. **Ces valeurs ne qualifient pas les performances ni un gain de vitesse** ; elles sont conservées avec leur contexte. Il faut un profilage isolé avec timestamps GPU pour fixer un budget 1080p. Le P0 reste incomplet.

Le grain de silhouette reste visible en gros plan. Les reflets et la diffusion dans la masse ne sont pas calibrés. L’ombre profonde ne couvre que la lumière clé. Le cuir chevelu mesuré suit les UV de la peau mais n’est pas recalculé après chaque modification de morphologie. Les fibres géométriques de lisière et une meilleure composition sous-pixel restent les prochaines améliorations de qualité.

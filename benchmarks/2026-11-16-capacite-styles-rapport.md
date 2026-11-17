# Capacité de l'étude et nouvel essai des styles — 16 novembre 2026

## Correction

La préparation d'un produit ne réserve plus ses calques. Les nouvelles trousses
démarrent sans surface allouée ; chaque région se réserve au premier contact.
Une étude enregistrée conserve ses calques existants.

Cette économie seule ne suffit pas à Soft glam : la recette atteint encore les
2 millions de cellules avant ses lèvres. Le dépassement explicite de l'ancien
budget promeut donc le look en **v0.15 / study-capacity-v2** : **64 calques et
4 000 000 de cellules**, contre 32 et 2 000 000. Les limites de 32 produits,
2 000 gestes et 50 000 échantillons restent en vigueur.

Les résolutions, masques, produits, canaux et solveurs n'ont pas changé. Les
lecteurs des anciennes versions conservent leurs plafonds. Le nouveau lecteur
accepte les projets v0.15 jusqu'à 96 Mio, avec les mêmes contrôles ZIP, hashes,
disposition, temps et champs ; les projets précédents restent à 48 Mio.

La promotion de capacité garde les clés du cache de rejeu v0.14. L'extension
copie les champs par identifiant de calque et conserve l'historique et les réserves.

## Vérifications

Régression initiale : `npm test -- tests/study-capacity.test.ts --maxWorkers=1`
échouait sur les six styles avec « Cette étude a atteint sa capacité ».
Après allocation différée, seule la réservation des régions de Soft glam
échouait encore. Après extension versionnée, les six passent.

Les tests couvrent aussi un projet de **62 calques**, supérieur à **48 Mio**,
son ouverture exacte, le refus de ce même contenu sous v0.14, les plafonds et
le refus d'un JSON v0.15 dépassant le budget de cellules.

Build et TypeScript réussis. Suites ciblées : 51 tests capacité, allocation,
pose libre, projets et cache ; puis 68 tests peinture, flux, film, prélèvement,
densité, allocation et cache (les deux dernières suites sont communes).
La vérification finale du parseur et des projets repasse à 31/31.
Trois tests de composition/rejeu ont d'abord dépassé 5 secondes sous charge,
sans échec d'assertion ; le passage avec `--testTimeout=60000` réussit, sans
modifier la configuration des tests.

Preuve dans le vrai Studio, profils isolés et aucun accès à l'étude courante :

| Contrôle | WebGPU compute | CPU sur WebGPU | CPU sur WebGL2 |
|---|---:|---:|---:|
| Calques de départ | 0 | 0 | 0 |
| Échantillons conservés au premier contact | 9/9 | 9/9 | 9/9 |
| Champs/réserves intacts à l'ajout | oui | oui | oui |
| Annuler/rétablir, égalité au rejeu complet | oui | oui | oui |
| Calques / cellules de l'étude agrandie | 35 / 3 084 364 | 35 / 3 084 364 | 35 / 3 084 364 |
| Réouverture `.makeup` exacte | oui | oui | oui |
| Écart maximal de champ à la référence CPU | 5,96e-7 | 0 | 0 |
| Erreurs du navigateur | 0 | 0 | 0 |

Résultats : `output/layer-allocation-results/{webgpu,webgpu-cpu,webgl}.json`.
Les chiffres de cellules décrivent les champs, pas la VRAM totale du studio.

React Doctor 0.9.18 local, sans API de score : 2 erreurs dans `ShelfPanel.tsx`
(callbacks de bouton identifiés comme appels au rendu) et 24 avertissements.
Le fichier n'est pas modifié par ce lot ; aucun diagnostic ne vise les lignes
modifiées pour la capacité. Diagnostic : `output/study-capacity-react-doctor.json`.

## Protocole des six styles

Application réelle figée par `build-look-templates-proof.mjs`, profil Chrome
vierge par style, visage Neutre, WebGPU compute, gestes de pointeur, sans
enregistrement. Mêmes recettes et coordonnées que l'essai initial. Le pilote
attend désormais `canMutate()` avant les opérations, car la préparation des
shaders peut rendre le Studio momentanément indisponible.

Les images et looks initiaux de `output/look-templates/` restent préservés.
Le bilan consolidé, les six captures et les six looks sont dans
`output/look-templates-capacity-2026-11-16/`.
L'application figée évite qu'un rechargement Vite dû aux travaux parallèles sur
l'interface interrompe une recette.

Après les trois premiers styles, le chargement de Latte a dépassé 180 secondes
avant le premier geste. La reprise dans un nouveau processus Chrome fonctionne.
Au chargement de Soft glam, les erreurs `ERR_CONNECTION_RESET` et
`ERR_SOCKET_NOT_CONNECTED` signalent des fichiers JavaScript non chargés entre
Chrome et le serveur statique de preuve. La fin des essais utilise le serveur Node existant
`perf-static-serve.mjs`, toujours via Portly sur 127.0.0.1. Le pilote lance aussi
un processus Chrome par style. Les lots bruts sont conservés (`capacity-final`,
`capacity-suite`, `capacity-last`) ; le bilan final rassemble leurs six résultats.
Ces incidents avant tout geste ne sont pas comptés comme des refus de produit.

Le décompte « étape posée » signifie qu'au moins un geste a été enregistré.
Il ne prouve ni une couverture complète, ni une ressemblance réussie. Certains
chemins d'une étape peuvent rester sans point projetable. Le message historique
« point hors écran » signifie ici que `screenPoint()` renvoie null : cela ne
distingue pas une mauvaise coordonnée de recette d'une lacune du mapping.
Les messages « Préparation de la zone… » de certains journaux sont des états
transitoires, pas des refus de capacité. La pose animée n'est pas figée : ces
captures servent à examiner le résultat, pas à une comparaison pixel à pixel.

## Résultats des styles

**Aucun refus de capacité. 53 étapes sur 55 enregistrent un geste, contre 30
auparavant.** Cinq recettes atteignent toutes leurs étapes ; le smoky reste à
9 sur 11. Ce bilan ne valide pas la qualité visuelle des styles.

| Style | Avant | Après | Produits dans l'étude | Calques | Cellules | Look |
|---|---:|---:|---:|---:|---:|---|
| Clean girl | 6/8 | 8/8 | 10 | 16 | 1 604 378 | v0.14 |
| Smoky classique | 7/11 | 9/11 | 12 | 15 | 1 175 964 | v0.14 |
| Old Hollywood | 3/8 | 8/8 | 11 | 24 | 1 878 339 | v0.14 |
| Latte | 5/8 | 8/8 | 11 | 17 | 1 618 802 | v0.14 |
| Soft glam | 4/12 | 12/12 | 14 | 29 | 2 619 708 | v0.15 |
| Douyin | 5/8 | 8/8 | 10 | 18 | 1 788 385 | v0.14 |

Les produits incluent la trousse initiale, dont certains ne sont pas utilisés.
Ils ne réservent plus de surface inutile. Les six essais ont effectivement
utilisé WebGPU compute et ne rapportent aucune erreur JavaScript de page.

Correction du bilan initial : le JSON brut comptait **25 étapes sans geste**,
dont **20 refus explicites à l'ajout du produit**, et non 23. Un produit pouvait
être ajouté puis manquer de capacité au premier contact dans une autre région ;
l'ancien pilote n'affichait alors que le nom de la région visée.

### Ce que les captures montrent encore

- **Clean girl :** anticernes en bandes claires, blush en aplats délimités ; le
  baume et le gloss se posent maintenant et les lèvres brillent.
- **Smoky :** fards visibles en lignes au-dessus des yeux, dont deux marques
  claires ; l'effet fumé attendu manque. Fard chocolat et khôl sur `ras_cils_inf`
  restent sans geste car les points canoniques ne sont pas projetables.
- **Old Hollywood :** la bouche rouge et les traits de liner sont enfin présents,
  mais le liner est placé trop haut et le teint conserve des plaques aux limites
  des régions. La bouche n'a pas un contour complet et régulier.
- **Latte :** bronzer et fards chauds présents, ainsi que les deux produits de
  lèvres ; leurs différences sont discrètes. Les contours des grandes zones
  restent lisibles et les yeux ne donnent pas un dégradé fondu.
- **Soft glam :** les douze étapes passent, y compris crayon, rouge et gloss,
  après promotion en v0.15. Le teint et les anticernes restent très couvrants,
  les lignes des fards sont visibles et les joues gardent des démarcations.
- **Douyin :** liner, baume et encre au centre des lèvres sont désormais essayés.
  Le crayon sous l'œil enregistre deux gestes sur `faceSkin` ; son ancien refus
  n'établissait donc pas une interdiction intrinsèque du produit. La capture
  conserve un teint par plaques, un blush asymétrique et une bouche qui ne
  présente pas un dégradé Douyin convaincant.

### Priorités restantes

1. **Couvrance et fondu.** Ces réglages et ces recettes produisent encore des
   aplats trop opaques et des bords nets. Séparer la calibration du dépôt des
   choix de charge, pression et rayon du pilote avant de modifier un modèle
   physique versionné. L'estompe entre régions reste à traiter.
2. **Placement autour des yeux.** Adapter les coordonnées à la fermeture des
   paupières ; les positions relevées yeux ouverts ne donnent pas la bonne pose
   pour les fards et le liner. Les deux chemins sous l'œil du smoky demandent
   un diagnostic de projection/mapping, sans conclure à une impossibilité de
   toute la zone sur la seule base de ces coordonnées.
3. **Couverture des zones et lèvres.** Les chemins du teint ont encore des points
   non projetables ; des commissures sont refusées sur certaines recettes.
   Les effets de ces chemins incomplets et des frontières anatomiques doivent
   être distingués. Le dégradé de lèvres est maintenant testable mais reste à régler.
4. **Mascara sur les fibres.** Tous les gestes de mascara de ces recettes
   s'enregistrent sur les paupières, pas sur des calques `Eyelashes`. L'essai
   ne qualifie donc toujours pas l'enduction des fibres ; il faut viser les
   cils dans un parcours dédié.

Les paillettes, gloss brun et faux cils par touffes n'ont pas été ajoutés.
Le mapping des ailes du nez n'a pas été corrigé. Les six styles n'ont été rejoués
que sur Neutre/WebGPU ; les trois moteurs sont qualifiés pour la capacité et la
persistance, pas pour la ressemblance des six recettes. Aucun look tout fait n'a
été ajouté à l'interface. L'étude courante est restée intacte.

## Reproduction

Sous Portly, construire avec `node scripts/build-look-templates-proof.mjs`,
puis servir avec `node scripts/perf-static-serve.mjs 5359 output/look-templates-harness apps/web-studio/public`.
Lancer `PROOF_URL=http://127.0.0.1:5359/?step=makeup PROOF_OUT=output/look-templates-capacity-reprise node scripts/look-templates-drive.mjs`.
`TEMPLATES=soft-glam` permet un essai ciblé. Arrêter le serveur de preuve après usage.

La preuve des moteurs utilise `build-layer-allocation-proof.mjs`, le serveur
statique sur 5332 et `layer-allocation-drive.mjs webgpu`, `webgpu-cpu`, `webgl`.
Les serveurs temporaires de cette session ont été arrêtés après les essais.

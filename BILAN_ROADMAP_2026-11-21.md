# Bilan et feuille de route — 21 novembre 2026

Rédigé par Claude (Opus 5.5) à la demande de l’utilisateur, puis soumis à une
revue indépendante (Codex `gpt-6.2-astra`) : voir § 6. Ce document s’ajoute aux
précédents (`BILAN_PROPOSITIONS_2026-10-24.md`, `PLAN_AMELIORATION_2026-11-10.md`)
sans les remplacer. `AGENTS.md` prime en cas de conflit.

Le document sépare ce qui a été **mesuré aujourd’hui**, ce qui est **repris des
rapports**, et ce qui est **déduit**.

---

## 1. État vérifié le 21 novembre

**Mesuré aujourd’hui** (Portly `tmp_04add27c`, charge du Mac 7,8 au départ) :

- `tsc --noEmit` passe sur l’arbre de travail courant.
- Vitest : **1 784 tests sur 1 785 passent, dans 119 fichiers sur 120**
  (`--maxWorkers=2`, sonde locale `zz-probe-lips` exclue comme d’habitude).
  Attention : la commande passait par `| tail`, donc Portly a affiché un code de sortie 0
  malgré l’échec. Les prochaines recettes doivent conserver le code de sortie de Vitest.
- Seul échec : `tests/studio-render-frame.test.ts`. Le travail non commité
  remplace `StudioLighting.pipeline` par `pipelines[2]` (une chaîne avec AO et une sans,
  pour qu’Auto bascule sans recompiler). Le fixture du test simule encore
  `pipeline` au lieu de `pipelines` : `TypeError` à `studio-lighting.ts:207` (`outputFor` est hérité du prototype).
  C’est un **fixture périmé**, pas une régression du produit. Ce test est le garde-fou
  rouge/vert de la pause cheveux (`AGENTS.md`, « Pause du 4 novembre ») : il doit
  être réparé, pas retiré.
- Le retrait de `pipeline.needsUpdate = true` au changement de tone mapping est
  sans risque : `RenderPipeline` de Three 0.186 compare `_toneMapping` à chaque
  rendu et se reconstruit seul (`RenderPipeline.js:218`).

**État du dépôt :**

- Branche `codex/trousse-pinceaux-3d`, 40 commits d’avance sur `main`, dernier commit
  `20f654e` (17 novembre).
- **39 fichiers modifiés et environ 25 nouveaux fichiers non commités**, fruit de
  plusieurs sessions du 18 et du 19 novembre : MakeupLook v0.19 et `outer-skin.ts`
  (peau périphérique), `skin-translucency-v2`, exemples de styles, nuancier
  Vercel UI (`@ui-sdk/* 0.1.0-beta.10`), corrections du parcours des teintes,
  cadence Auto et mobile.
- Le GPT Site public (version 18) a été construit à partir de ce travail non commité. **La
  version en ligne n’a donc aucun commit équivalent dans le dépôt.**
- La fusion R0 existe déjà sur `claude/integration-r0` (`b2937ac`, qui contient `claude/three-r188`).
  L’utilisateur a tranché le 11 novembre : les reflets continus gardent v13, le dégradé devient v16.
  Cette branche n’est pas encore rapprochée des travaux du 15 au 19 novembre (picking, qualité
  graphique), et Three reste en `0.186.1` sur la ligne principale.

## 2. Bilan fonctionnel

### Ce qui fonctionne et est qualifié (d’après les rapports)

| Domaine | État |
| --- | --- |
| Moteur de peinture | WebGPU compute, CPU sur WebGPU, CPU sur WebGL2 ; checkpoints et rejeux bit à bit, CPU/GPU dans les tolérances des bancs (champs ≈ 1e-6, composition 0/255). Physique versionnée : réserve finie, film P/B/V/W, étalement, prélèvement, surface continue v0.16, frontière v0.17, réponse matière v0.18, peau périphérique v0.19 |
| Persistance | `.makeup` v1/v2, `paint-f32-v2`, import ZIP dans un worker borné, IndexedDB sur action explicite, cache de rejeu `replay-cache-v1` |
| Avatars | 9 MetaHumans avec textures natives, UV1 transféré par UV0, cou, yeux, cils, sourcils |
| Morphologie | `local-face-shape-v3`, 26 champs, presets disjoints, portraits fictifs |
| Cheveux | 16 coupes plus Sans cheveux, cartes Epic, fibres, shading v1 à v15, contact avec les bijoux |
| Rendu | 15 ambiances, peau vivante, translucidité v2, KM pigments, yeux v2/v3, taches de rousseur, vitiligo |
| Accessoires | 19 attaches de bijoux, 3 collections Blender, pendule à 240 Hz |
| Interface | Parcours en 12 étapes, étagère 3D, DialKit, aides débutant, styles avec exemples rejouables, mobile en 4 panneaux, Auto 30 FPS |

### Ce qui reste fragile ou non prouvé

1. **Réalisme du maquillage.** Les six styles réussissent 67/67 étapes et 481 gestes,
   mais les rapports du 16 novembre jugent encore insuffisants le fondu,
   la couvrance au premier passage et les transitions entre zones. Les paillettes, les touffes de cils
   et la virgule Hollywood fine ne sont pas reproduites. La réussite des gestes ne prouve pas
   un résultat professionnel.
2. **Performance réelle.** Le mode Auto tient 30 FPS en *simulation* : Pixel 7 Chrome
   avec CPU ×4 et iPhone 13 WebKit, sur le GPU du Mac. Aucun téléphone physique n’a été mesuré.
   L’ouverture à froid prend 30 à 47 s. Le repli CPU reste à 12 FPS en peinture. Les objectifs du cahier
   (60 img/s médiane, retour pinceau ≤ 50 ms P95 sur bureau) ne sont pas qualifiés.
3. **Mapping frontal expérimental.** Il produit des triangles étirés aux ailes du nez et des replis
   hérités par le raccord alaire. L’atlas n’est pas bijectif.
4. **Sujets restés ouverts au 17 novembre.** Les premiers échantillons d’un geste
   commencé pendant l’ajout asynchrone d’une teinte partent avec l’ancienne teinte.
   Annuler ou rétablir affiche encore « Préparation du rendu ». Le mascara est à reconcevoir :
   zigzag à la racine, puis tiré vers les pointes.
5. **Dette d’outillage.** `layer-allocation-proof` attend encore 0.15.0. `shelf-ui-proof`
   vise l’ancien rail. `zz-probe-lips` n’est pas suivi. La règle d’épinglage « publiée
   depuis deux semaines » reste à vérifier pour `@ui-sdk/*` beta.10.
6. **Prolifération des versions.** Le look compte 19 versions de schéma. Les cheveux
   comptent 15 modèles de shading et environ 11 clés de préférences. Chaque version est
   justifiée, mais leur coût de maintenance croît : tests, bancs et code mort de comparaison.
7. **P0 non déclaré complet.** Il manque toujours la qualification de performance publiée, la matrice F-001…F-010 /
   T-001…T-020, le pont image/vidéo et la calibration (ColorChecker, physique).

## 3. Corrections de bugs à valider (18–19 novembre, non commitées)

Ces corrections sont celles que la revue indépendante doit confirmer :

| # | Défaut | Correction | Rapport |
| --- | --- | --- | --- |
| C1 | Avec Rotation actif, toucher la teinte déjà au pinceau ne repassait pas en dépôt | La sélection d’une teinte présente revient en dépôt et en vue Matières, sauf pour les faux cils | `2026-11-18-sites-parcours-teintes` |
| C2 | Sur mobile, l’étape Teint vide affichait le rouge à lèvres, et Peindre basculait vers Lèvres | Le bouton « Choisir une teinte » ouvre la collection de l’étape | idem |
| C3 | Translucidité : facettes orange et noires derrière l’oreille | `skin-translucency-v2` : courbure lissée sur le maillage et texture indexée par sommet | `2026-11-18-translucidite-oreilles` |
| C4 | Mode Auto : 23 à 28 reconstructions des fibres et des relectures GPU par glisser d’anticernes | Suivi séparé du mascara et du gel ; statistiques différées au relâchement | `2026-11-18-auto-30-style-coiffe` |
| C5 | Mobile : pause de 2 s au premier tracé sur un exemple, voile de 3,5 à 10 s au franchissement du seuil AO par Auto | Régions du premier produit préparées avant le rejeu ; deux chaînes d’éclairage compilées d’avance | `2026-11-19-simulation-mobile` |
| C6 | Le pinceau ne prenait ni les lobes d’oreille ni la base du cou | Îlot de peau périphérique, masque v6 et look v0.19, coordonnée calculée au fragment | `2026-11-18-exemples-peau-peripherique` |
| C7 | Fixtures de peau et de cheveux sans UV1 | Les fixtures fournissent UV1 et les repères canoniques | `2026-11-18-sites-parcours-teintes` |
| C8 | ~~`ShelfPanel`~~ : attribution erronée, `onClick={use}` date du 7 novembre (`61f7889`), simple diagnostic statique | — | idem |

Plus les trois corrections déjà commitées du 17 novembre (`2dc9923`, `20f654e`) :
teinte cliquée sans effet, préparation du rendu à chaque produit, voile à chaque
nouvelle zone et pause de compilation du shader de peau (table des calques).

## 4. Feuille de route

Les priorités sont ordonnées par risque. Chaque lot respecte les règles d’exécution
du § 0 de `PLAN_AMELIORATION_2026-11-10.md` : worktree dédié, invariants bit à bit,
rapport et ligne dans `AGENTS.md`.

### Vague 0 — remettre le dépôt d’aplomb (1 à 2 jours, bloquante)

- **V0.1** Réparer le fixture de `studio-render-frame` : `pipelines`, `outputFor`.
  Le test doit redevenir rouge si une présentation réutilise une passe FRAME.
- **V0.2** Commiter le travail des 18 et 19 novembre **sur demande de l’utilisateur**,
  en commits thématiques et par chemins nommés : peau périphérique v0.19, translucidité v2,
  cadence Auto et mobile, nuancier Vercel UI, exemples de styles. Ainsi la version
  publique 18 correspondra à un commit.
- **V0.3** Documenter dans `AGENTS.md` la peau périphérique (v0.19, masque v6, `outer-skin.ts`),
  les deux chaînes d’éclairage et le nuancier `@ui-sdk`. `@ui-sdk/* 0.1.0-beta.10` est publié le 18 novembre : il n’aura deux semaines que le 2 décembre
  (la règle d’`AGENTS.md` vise DialKit ; à étendre ou non selon l’utilisateur).
- **V0.4** Réparer les preuves périmées : `layer-allocation-proof` attend v0.18 sur son parcours (pas v0.19), plus un scénario v0.19 séparé qui touche la périphérie ; `shelf-ui-proof`
  sur le nouveau rail. Archiver ou supprimer `zz-probe-lips` avec l’accord de son auteur.
- **V0.5** Rapprocher `claude/integration-r0` (fusion R0 déjà faite, choix v13/v16 déjà tranché)
  des travaux du 15 au 19 novembre, en particulier les deux implémentations du picking et de la qualité graphique.
  Le passage à un Three publié est un lot distinct.
- **V0.6** Traçabilité de la publication : relier la révision principale, la révision Sites
  (`1f702165…`) et l’empreinte de l’archive déployée (`index-BMXAnS5T.js`).

### Vague 1 — fiabilité ressentie (1 à 2 semaines)

- **F1 — fait le 21 novembre (`2026-11-21-file-appuis-rapport.md`) (défaut A1 du § 6)** Intégrité des gestes pendant une allocation : la file
  `layerJob` doit garder l’identité de l’appui, ses options (produit) et sa fin ou son annulation.
  Preuves : deux taps rapides, changement de produit et `pointercancel` sous allocation de région retardée.
- **F1b — fait le 21 novembre (`2026-11-21-peau-peripherique-domaine-rapport.md`, v0.20) (défaut A2)** Peau périphérique : partager le domaine visible `outerSkinUV` entre budget,
  dépôt, estompe, transport et rendu, dans un nouveau modèle versionné ; la v0.19 publiée garde son rejeu.
- **F1c — fait le 21 novembre (défauts A3, A4)** Relecture des fibres acceptée en ordre monotone sous simulation active ;
  libérer `basePasses` dans `StudioLighting.dispose()`.
- **F2** Annuler ou rétablir sans voile « Préparation du rendu » : même méthode que
  `takeOver()` pour les moteurs reconstruits par l’historique.
- **F3** Ouverture à froid : décomposer d’abord réseau, décodage, rejeu des 48 gestes et préparation AO,
  puis fixer la cible (15 s proposé). Mesurer bureau et téléphone physique avant d’optimiser. Leviers :
  ordre de chargement, coupe différée, rejeu en tranches visibles, compilation par étapes.
- **F4** Qualification sur appareils physiques : au moins un iPhone sous Safari et un Android
  de milieu de gamme. Mesurer la cadence, la chauffe sur 10 min et la mémoire. Ne rien
  annoncer comme qualifié sur mobile avant cette étape.
- **F5** Qualification de performance publiée sur bureau (lot P0 du plan du 10 novembre),
  avec une charge du Mac inférieure à 4.

### Vague 2 — qualité du maquillage (2 à 4 semaines, cœur produit)

- **Q5 en premier** : partir des mesures existantes (couvrance v2 déjà progressive : 19,7 % après un
  passage, 48 % après trois ; bord du Smoky, dégradé Douyin) pour isoler les produits, frontières et poses
  qui échouent encore. Un nouveau solveur n’est justifié que pour un écart reproduit.
- **Q1** Couvrance des produits encore trop couvrants au premier passage, une fois identifiés par Q5.
- **Q2** Fondu entre zones : un dépôt et une estompe qui franchissent les frontières de
  régions pour la peau. Il s’appuie sur la surface continue v0.16 et l’étend à toutes les paires voisines.
- **Q3** Mascara v2 : zigzag à la racine, tiré vers les pointes, couches fines et effet volumateur.
- **Q4** Mapping : prototype de correspondance bijective nez/paupières recetté sur les neuf visages
  avant d’engager un nouveau contrat de look, les checkpoints et le futur pont caméra.
- **Q5** Banc de qualité visuelle : captures de référence par style et métriques de bord
  et de fondu suivies dans le temps, pour cesser de juger chaque recette à l’œil.

### Vague 3 — P0 complet et pont caméra (4 semaines et plus)

- **P1 (à démarrer dès la vague 1)** Matrice de conformité F-001…F-010 / T-001…T-020 : elle désigne le
  travail manquant (opacité des calques, applicateurs, recette anatomique peinte).
- **P2** Pont image/vidéo, en deux temps (photo fixe locale, puis clip avec suivi, occlusions, perte de visage) : appliquer un `MakeupLook` à une photo ou à un clip par
  correspondance MediaPipe vers UV1. C’est la promesse « essayage caméra » du cadrage.
- **P3** Calibration : ColorChecker pour les pigments, puis mesures réelles de produits.
- **P4** Consolidation des versions : geler les modèles de comparaison anciens derrière
  un module « historique » et réduire les clés de préférences par migration lisible.
  Aucun format de look n’est réinterprété.

### Hors priorité

- MetaHuman Maker (`PLAN_AMELIORATION`, § 6) : il cible Windows et Blender 5.2. À évaluer
  seulement après Q4.
- Physique calibrée du film et simulation du groom Unreal : la valeur pour l’utilisateur est faible
  tant que Q1, Q2 et Q5 ne sont pas faits.

## 5. Risques transverses

- **Checkout partagé entre sessions** : toute vague commence par un worktree.
  Ne jamais utiliser `git add -u`.
- **Charge du Mac** : à 8 au moment de ce bilan, elle invalide les mesures de performance
  au-delà de 4.
- **Publication sans commit** : ne pas republier le Site avant V0.2.

## 6. Revue indépendante (Codex `gpt-6.2-astra`, 21 novembre)

Revue en lecture seule, avec une sonde CPU en mémoire (Portly `tmp_2706c6df`). Les corrections du bilan qui en découlent sont intégrées plus haut.

**Verdicts sur les corrections**

| Correction | Verdict |
| --- | --- |
| C1 teinte active après Rotation | Validée |
| C2 Teint mobile vide | Validée |
| C3 translucidité des oreilles | Validée (saut 80 → 6/255) |
| C4 fibres pendant l’anticernes | Validée en simulation suspendue (voir A3) |
| C5 première retouche, bascule AO | Validée pour le scénario v18 mesuré |
| C6 lobes et base du cou | **À revoir** (voir A2) |
| C7 fixtures UV1 | Validée |
| C8 React Doctor | Attribution erronée, retirée |
| 17 nov. : teinte sans effet, préparation par produit, table des calques | Validées |
| 17 nov. : voile par nouvelle zone | Validée pour l’affichage, à revoir pour les gestes (A1) |

**Défauts nouveaux**

- **A1 (élevée)** Pendant `layerJob`, la file ne garde ni l’identité de l’appui ni sa fin ou son annulation
  (`studio.ts:114`, `454`, `482`, `1220`). Deux taps rapides peuvent être rejoués comme un seul trait,
  un `pointercancel` peut laisser un dépôt. Constat par lecture du code.
- **A2 (élevée)** v0.19 : le masque accepte tout le rectangle de l’îlot (`model.ts:95`) alors que le rendu
  rejette une partie (`outer-skin.ts:8`). Sur un dépôt synthétique de rayon 0,007 près du bord :
  283/588 cellules et 45,4 % du pigment sont invisibles. Mesuré par la sonde CPU.
- **A3 (moyenne)** La relecture des fibres n’est acceptée que si la révision n’a pas bougé
  (`studio.ts:713`). Sous simulation active, elle peut être rejetée en continu jusqu’à la pause. Déduit du code.
- **A4 (moyenne)** `StudioLighting.dispose()` ne libère pas `basePasses` (vérifié : `studio-lighting.ts:77`, `101`).
  Le préchauffage AO matérialise désormais les deux cibles beauté. Mémoire résiduelle non mesurée.
- **A5 (qualification)** `| tail` masquait le code de sortie de Vitest dans Portly.

**Plan** : Astra avance la matrice P1, propose de commencer la vague 2 par le banc Q5 sur les mesures
existantes, de mesurer avant d’optimiser l’ouverture à froid, et corrige l’état de R0 (fusion déjà faite).
